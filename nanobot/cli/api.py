"""Local FastAPI application serving as a bridge between nanobot and the React Web UI."""

from __future__ import annotations

import asyncio
from collections import deque
import json
import logging
from pathlib import Path
from typing import Any, AsyncGenerator

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from loguru import logger as loguru_logger
from pydantic import BaseModel

from nanobot.agent.loop import AgentLoop
from nanobot.bus.queue import MessageBus
from nanobot.cron.service import CronService
from nanobot.session.manager import SessionManager
from nanobot.config.schema import Config

logger = logging.getLogger("nanobot.api")

# Log Collector Buffer
LOG_BUFFER = deque(maxlen=200)

def log_collector(message):
    LOG_BUFFER.append(str(message).strip())

# Route all loguru logs to our collectors
loguru_logger.add(log_collector, format="{time:YYYY-MM-DD HH:mm:ss} | {level: <8} | {name}:{function}:{line} - {message}")

# Redirect standard logging logs to our deque buffer
class DequeHandler(logging.Handler):
    def __init__(self, buffer):
        super().__init__()
        self.buffer = buffer

    def emit(self, record):
        try:
            msg = self.format(record)
            self.buffer.append(msg)
        except Exception:
            self.handleError(record)

std_handler = DequeHandler(LOG_BUFFER)
std_handler.setFormatter(logging.Formatter("%(asctime)s | %(levelname)-8s | %(name)s:%(funcName)s:%(lineno)d - %(message)s"))
logging.getLogger().addHandler(std_handler)


class ChatRequest(BaseModel):
    message: str
    session_id: str = "cli:direct"


class GatewayManager:
    """Manages the background execution of the gateway loop (cron, heartbeat, agent run, and channel listener)."""
    
    def __init__(self, config: Config, provider: Any, session_manager: SessionManager, cron: CronService):
        self.config = config
        self.provider = provider
        self.session_manager = session_manager
        self.cron = cron
        self.bus = MessageBus()
        self.agent = None
        self.channels = None
        self.heartbeat = None
        self._running_task = None
        self._running = False

    def is_running(self) -> bool:
        return self._running

    async def start(self):
        if self._running:
            return

        from nanobot.config.loader import load_config
        self.config = load_config()

        from nanobot.agent.loop import AgentLoop
        from nanobot.channels.manager import ChannelManager
        from nanobot.heartbeat.service import HeartbeatService
        from nanobot.cron.types import CronJob

        # Create new agent loop and channels with fresh config settings
        self.agent = AgentLoop(
            bus=self.bus,
            provider=self.provider,
            workspace=self.config.workspace_path,
            model=self.config.agents.defaults.model,
            max_iterations=self.config.agents.defaults.max_tool_iterations,
            context_window_tokens=self.config.agents.defaults.context_window_tokens,
            web_search_config=self.config.tools.web.search,
            web_proxy=self.config.tools.web.proxy or None,
            exec_config=self.config.tools.exec,
            cron_service=self.cron,
            restrict_to_workspace=self.config.tools.restrict_to_workspace,
            session_manager=self.session_manager,
            mcp_servers=self.config.tools.mcp_servers,
            channels_config=self.config.channels,
            timezone=self.config.agents.defaults.timezone,
        )

        self.channels = ChannelManager(self.config, self.bus)

        # Heartbeat setup
        hb_cfg = self.config.gateway.heartbeat
        async def on_heartbeat_execute(tasks: str) -> str:
            resp = await self.agent.process_direct(
                tasks,
                session_key="heartbeat",
                on_progress=lambda *a, **k: None,
            )
            return resp.content if resp else ""

        async def on_heartbeat_notify(response: str) -> None:
            enabled = self.channels.enabled_channels
            if enabled:
                from nanobot.bus.events import OutboundMessage
                await self.bus.publish_outbound(OutboundMessage(
                    channel=enabled[0],
                    chat_id="direct",
                    content=response
                ))

        self.heartbeat = HeartbeatService(
            workspace=self.config.workspace_path,
            provider=self.provider,
            model=self.agent.model,
            on_execute=on_heartbeat_execute,
            on_notify=on_heartbeat_notify,
            interval_s=hb_cfg.interval_s,
            enabled=hb_cfg.enabled,
            timezone=self.config.agents.defaults.timezone,
        )

        # Cron setup
        async def on_cron_job(job: CronJob) -> str | None:
            resp = await self.agent.process_direct(
                job.payload.message,
                session_key=f"cron:{job.id}",
                channel=job.payload.channel or "cli",
                chat_id=job.payload.to or "direct",
            )
            return resp.content if resp else ""
        self.cron.on_job = on_cron_job

        async def _run_loop():
            try:
                await self.cron.start()
                await self.heartbeat.start()
                await asyncio.gather(
                    self.agent.run(),
                    self.channels.start_all(),
                )
            except asyncio.CancelledError:
                pass
            except Exception as e:
                logger.error(f"Gateway loop crashed: {e}")
            finally:
                self.agent.stop()
                await self.agent.close_mcp()
                self.heartbeat.stop()
                self.cron.stop()
                await self.channels.stop_all()

        self._running_task = asyncio.create_task(_run_loop())
        self._running = True
        logger.info("Gateway service successfully started via UI dashboard.")

    async def stop(self):
        if not self._running:
            return

        if self._running_task:
            self._running_task.cancel()
            try:
                await self._running_task
            except asyncio.CancelledError:
                pass
            except Exception:
                pass
            self._running_task = None

        self._running = False
        logger.info("Gateway service stopped via UI dashboard.")


def create_app(
    config: Config,
    provider: Any,
    session_manager: SessionManager,
    cron: CronService,
    gateway_manager: GatewayManager | None = None
) -> FastAPI:
    app = FastAPI(title="nanobot Local Web API", version="0.1.0")

    # Enable CORS for local development
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Initialize Agent Loop
    bus = MessageBus()
    agent_loop = AgentLoop(
        bus=bus,
        provider=provider,
        workspace=config.workspace_path,
        model=config.agents.defaults.model,
        max_iterations=config.agents.defaults.max_tool_iterations,
        context_window_tokens=config.agents.defaults.context_window_tokens,
        web_search_config=config.tools.web.search,
        web_proxy=config.tools.web.proxy or None,
        exec_config=config.tools.exec,
        cron_service=cron,
        restrict_to_workspace=config.tools.restrict_to_workspace,
        session_manager=session_manager,
        mcp_servers=config.tools.mcp_servers,
        channels_config=config.channels,
        timezone=config.agents.defaults.timezone,
    )

    @app.on_event("startup")
    async def startup_event():
        # Capture all uvicorn and app loggers
        for name in ("uvicorn", "uvicorn.error", "uvicorn.access", "fastapi", "nanobot.api", "nanobot"):
            l = logging.getLogger(name)
            l.addHandler(std_handler)
            l.setLevel(logging.INFO)
            l.propagate = True
        logger.info("FastAPI application started. Diagnostic log collectors active.")

    @app.get("/api/sessions")
    async def get_sessions():
        """List all previous sessions."""
        try:
            return session_manager.list_sessions()
        except Exception as e:
            logger.exception("Error listing sessions")
            raise HTTPException(status_code=500, detail=str(e))

    @app.get("/api/session/{key:path}")
    async def get_session(key: str):
        """Fetch message history for a given session."""
        try:
            session = session_manager.get_or_create(key)
            if not session:
                raise HTTPException(status_code=404, detail="Session not found")
            return {
                "key": session.key,
                "messages": session.messages,
                "created_at": session.created_at.isoformat(),
                "updated_at": session.updated_at.isoformat(),
                "metadata": session.metadata,
            }
        except HTTPException:
            raise
        except Exception as e:
            logger.exception("Error loading session")
            raise HTTPException(status_code=500, detail=str(e))

    @app.delete("/api/session/{key:path}")
    async def delete_session(key: str):
        """Clear session message history."""
        try:
            session = session_manager.get_or_create(key)
            if session:
                session.clear()
                session_manager.save(session)
                session_manager.invalidate(key)
            return {"status": "ok"}
        except Exception as e:
            logger.exception("Error deleting session")
            raise HTTPException(status_code=500, detail=str(e))

    # --- Configuration APIs ---
    @app.get("/api/config")
    async def get_config():
        """Get the current loaded configuration."""
        from nanobot.config.loader import load_config
        return load_config().model_dump(mode="json", by_alias=True)

    @app.put("/api/config")
    async def update_config(request: Request):
        """Save a new config file and apply updates dynamically in memory."""
        try:
            body = await request.json()
            from nanobot.config.schema import Config as SchemaConfig
            from nanobot.config.loader import save_config
            new_config = SchemaConfig.model_validate(body)
            save_config(new_config)

            # Dynamically update the LLM provider configuration
            from nanobot.cli.commands import _make_provider
            updated_provider = _make_provider(new_config)

            def _sync_agent_loop(loop):
                loop.model = new_config.agents.defaults.model
                loop.max_iterations = new_config.agents.defaults.max_tool_iterations
                loop.context_window_tokens = new_config.agents.defaults.context_window_tokens
                loop.web_search_config = new_config.tools.web.search
                loop.web_proxy = new_config.tools.web.proxy or None
                loop.exec_config = new_config.tools.exec
                loop.restrict_to_workspace = new_config.tools.restrict_to_workspace
                loop.mcp_servers = new_config.tools.mcp_servers
                loop.channels_config = new_config.channels
                loop.timezone = new_config.agents.defaults.timezone
                
                # Recursively propagate provider and model to internal runner/subagent instances
                loop.provider = updated_provider
                if hasattr(loop, "runner") and loop.runner:
                    loop.runner.provider = updated_provider
                if hasattr(loop, "subagents") and loop.subagents:
                    loop.subagents.provider = updated_provider
                    loop.subagents.model = new_config.agents.defaults.model
                    if hasattr(loop.subagents, "runner") and loop.subagents.runner:
                        loop.subagents.runner.provider = updated_provider

            # Sync the main UI agent loop
            _sync_agent_loop(agent_loop)

            # Sync the gateway manager and active services if present
            if gateway_manager:
                gateway_manager.provider = updated_provider
                if hasattr(gateway_manager, "agent") and gateway_manager.agent:
                    _sync_agent_loop(gateway_manager.agent)
                if hasattr(gateway_manager, "heartbeat") and gateway_manager.heartbeat:
                    gateway_manager.heartbeat.provider = updated_provider
                    gateway_manager.heartbeat.model = new_config.agents.defaults.model

            return {"status": "ok"}
        except Exception as e:
            logger.exception("Error updating config")
            raise HTTPException(status_code=400, detail=str(e))

    # --- Gateway control APIs ---
    @app.get("/api/gateway/status")
    async def get_gateway_status():
        is_running = False
        enabled = []
        if gateway_manager:
            is_running = gateway_manager.is_running()
            if gateway_manager.channels:
                enabled = gateway_manager.channels.enabled_channels
        return {
            "running": is_running,
            "enabled_channels": enabled
        }

    @app.post("/api/gateway/start")
    async def start_gateway():
        if not gateway_manager:
            raise HTTPException(status_code=400, detail="Gateway manager not available")
        try:
            await gateway_manager.start()
            return {"status": "ok"}
        except Exception as e:
            logger.exception("Error starting gateway")
            raise HTTPException(status_code=500, detail=str(e))

    @app.post("/api/gateway/stop")
    async def stop_gateway():
        if not gateway_manager:
            raise HTTPException(status_code=400, detail="Gateway manager not available")
        try:
            await gateway_manager.stop()
            return {"status": "ok"}
        except Exception as e:
            logger.exception("Error stopping gateway")
            raise HTTPException(status_code=500, detail=str(e))

    # --- Live log viewer API ---
    @app.get("/api/logs")
    async def get_logs():
        """Retrieve recent circular logger outputs."""
        return {"logs": list(LOG_BUFFER)}

    @app.post("/api/chat")
    async def chat(request: ChatRequest):
        """Run the agent loop with Server-Sent Events (SSE) streaming."""
        queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue()

        async def _on_progress(content: str, *, tool_hint: bool = False) -> None:
            await queue.put({
                "type": "progress",
                "content": content,
                "tool_hint": tool_hint
            })

        async def _on_stream(delta: str) -> None:
            await queue.put({
                "type": "token",
                "content": delta
            })

        async def _on_stream_end(*, resuming: bool = False) -> None:
            await queue.put({
                "type": "stream_end",
                "resuming": resuming
            })

        # Process the message direct in a separate task so we can stream events immediately
        async def run_agent():
            try:
                await agent_loop._connect_mcp()
                response = await agent_loop.process_direct(
                    content=request.message,
                    session_key=request.session_id,
                    on_progress=_on_progress,
                    on_stream=_on_stream,
                    on_stream_end=_on_stream_end,
                )
                await queue.put({
                    "type": "done",
                    "content": response.content if response else ""
                })
            except Exception as e:
                logger.exception("Error in agent execution")
                await queue.put({
                    "type": "error",
                    "content": str(e)
                })

        async def event_generator() -> AsyncGenerator[str, None]:
            agent_task = asyncio.create_task(run_agent())
            try:
                while True:
                    event = await queue.get()
                    yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"
                    if event["type"] in ("done", "error"):
                        break
            except asyncio.CancelledError:
                agent_task.cancel()
                raise
            finally:
                await agent_loop.close_mcp()

        return StreamingResponse(event_generator(), media_type="text/event-stream")

    return app

