import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Plus, Trash2, Send, Terminal, ChevronUp, ChevronDown,
  Paperclip, Code, Info, Settings, MessageSquare,
  ArrowUp, Code2, Rocket, Layers, Palette, CircleUserRound, MonitorIcon, FileUp, ImageIcon,
  Radio, Play, Square, Save, Key, Moon, Sun, Brain, ScrollText,
  PanelLeftClose, PanelLeftOpen, Search
} from 'lucide-react';
import { MarkdownRenderer } from '@/components/ui/markdown-renderer';
import { SplineScene } from '@/components/ui/SplineScene';
import { ChatAmbientBackground } from '@/components/ui/ChatAmbientBackground';

// ── Types ──
interface ToolCall {
  name: string;
  content: string;
  status: 'running' | 'ok' | 'error';
  expanded?: boolean;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  tools?: ToolCall[];
}

interface SessionInfo {
  key: string;
  created_at: string;
  updated_at: string;
  metadata?: {
    title?: string;
    [key: string]: any;
  };
}

// ── Local Settings Interface (for UI state) ──
interface AppSettings {
  theme: 'dark' | 'light';
  memories: string[];
  customRules: string;
  showToolCalls: boolean;
  streamResponses: boolean;
}

const defaultSettings: AppSettings = {
  theme: 'dark',
  memories: [],
  customRules: '',
  showToolCalls: true,
  streamResponses: true,
};

function loadLocalSettings(): AppSettings {
  try {
    const raw = localStorage.getItem('nanobot-settings');
    if (raw) return { ...defaultSettings, ...JSON.parse(raw) };
  } catch { /* ignore */ }
  return { ...defaultSettings };
}

function saveLocalSettings(s: AppSettings) {
  localStorage.setItem('nanobot-settings', JSON.stringify(s));
}

// ── Auto-resize hook ──
function useAutoResize(minH: number, maxH: number) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const adjust = useCallback((reset?: boolean) => {
    const el = ref.current;
    if (!el) return;
    if (reset) { el.style.height = `${minH}px`; return; }
    el.style.height = `${minH}px`;
    el.style.height = `${Math.min(el.scrollHeight, maxH)}px`;
  }, [minH, maxH]);
  useEffect(() => { if (ref.current) ref.current.style.height = `${minH}px`; }, [minH]);
  return { ref, adjust };
}

// ── Quick Action Pill ──
function QuickAction({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button className="quick-action-btn" onClick={onClick}>
      {icon}
      <span>{label}</span>
    </button>
  );
}

// ═══════════════════════════════════════════
//  APP
// ═══════════════════════════════════════════
function App() {
  // Navigation
  const [activeTab, setActiveTab] = useState<'chat' | 'gateway' | 'status' | 'settings'>('chat');

  // Sidebar and Search state
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [chatSearchQuery, setChatSearchQuery] = useState('');

  // Chat state
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [activeSession, setActiveSession] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [activeTools, setActiveTools] = useState<ToolCall[]>([]);
  const [hasStartedChat, setHasStartedChat] = useState(false);

  const getSessionTitle = (sessionKey: string) => {
    const s = sessions.find(x => x.key === sessionKey);
    if (s && s.metadata?.title) {
      return s.metadata.title;
    }
    // Formatter fallback
    if (sessionKey.startsWith('webui:chat_')) {
      return `Chat ${sessionKey.replace('webui:chat_', '')}`;
    }
    return sessionKey.replace('webui:', '').replace('cli:', '');
  };

  // Settings & Config state
  const [localSettings, setLocalSettings] = useState<AppSettings>(loadLocalSettings);
  const [configData, setConfigData] = useState<any>(null);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  // Gateway status state
  const [gatewayRunning, setGatewayRunning] = useState(false);
  const [enabledChannels, setEnabledChannels] = useState<string[]>([]);
  const [gatewayActionLoading, setGatewayActionLoading] = useState(false);

  // Logs state
  const [logs, setLogs] = useState<string[]>([]);
  const logsEndRef = useRef<HTMLDivElement>(null);

  // Channel configuration active view
  const [selectedChannel, setSelectedChannel] = useState<string>('telegram');

  const chatEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const welcomeTextarea = useAutoResize(48, 150);
  const chatTextarea = useAutoResize(22, 180);

  const apiBase = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
    ? 'http://127.0.0.1:8000' : window.location.origin;

  // Apply theme
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', localSettings.theme);
  }, [localSettings.theme]);

  // Load configuration & initial session on startup
  useEffect(() => {
    setActiveSession(`webui:chat_${Date.now()}`);
    loadSessions();
    fetchConfig();
    fetchGatewayStatus();
  }, []);

  // Poll Logs & Gateway Status when corresponding tabs are active
  useEffect(() => {
    if (activeTab === 'status') {
      fetchLogs();
      const interval = setInterval(fetchLogs, 1000);
      return () => clearInterval(interval);
    }
  }, [activeTab]);

  useEffect(() => {
    if (activeTab === 'gateway') {
      fetchGatewayStatus();
      const interval = setInterval(fetchGatewayStatus, 2000);
      return () => clearInterval(interval);
    }
  }, [activeTab]);

  // Scroll logs to bottom
  useEffect(() => {
    if (activeTab === 'status') {
      logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs, activeTab]);

  const fetchConfig = async () => {
    try {
      const res = await fetch(`${apiBase}/api/config`);
      if (res.ok) setConfigData(await res.json());
    } catch { /* ignore */ }
  };

  const fetchGatewayStatus = async () => {
    try {
      const res = await fetch(`${apiBase}/api/gateway/status`);
      if (res.ok) {
        const data = await res.json();
        setGatewayRunning(data.running);
        setEnabledChannels(data.enabled_channels || []);
      }
    } catch { /* ignore */ }
  };

  const fetchLogs = async () => {
    try {
      const res = await fetch(`${apiBase}/api/logs`);
      if (res.ok) {
        const data = await res.json();
        setLogs(data.logs || []);
      }
    } catch { /* ignore */ }
  };

  const handleSaveConfig = async (updatedConfig = configData) => {
    if (!updatedConfig) return;
    setSaveStatus('saving');
    try {
      const res = await fetch(`${apiBase}/api/config`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedConfig),
      });
      if (res.ok) {
        setSaveStatus('saved');
        setConfigData(updatedConfig);
        setTimeout(() => setSaveStatus('idle'), 2000);
      } else {
        setSaveStatus('error');
      }
    } catch {
      setSaveStatus('error');
    }
  };

  const toggleGateway = async () => {
    setGatewayActionLoading(true);
    const endpoint = gatewayRunning ? 'stop' : 'start';
    try {
      const res = await fetch(`${apiBase}/api/gateway/${endpoint}`, { method: 'POST' });
      if (res.ok) {
        await fetchGatewayStatus();
      }
    } catch { /* ignore */ }
    setGatewayActionLoading(false);
  };

  const updateLocalSettings = (patch: Partial<AppSettings>) => {
    const updated = { ...localSettings, ...patch };
    setLocalSettings(updated);
    saveLocalSettings(updated);
  };

  const loadSessions = async () => {
    try {
      const res = await fetch(`${apiBase}/api/sessions`);
      if (res.ok) setSessions(await res.json());
    } catch { /* ignore */ }
  };

  const loadHistory = async (key: string) => {
    try {
      const res = await fetch(`${apiBase}/api/session/${encodeURIComponent(key)}`);
      if (!res.ok) return;
      const data = await res.json();
      const msgs: ChatMessage[] = data.messages
        .filter((m: any) => m.role === 'user' || m.role === 'assistant')
        .map((m: any, i: number) => ({
          id: `msg-${i}-${Date.now()}`,
          role: m.role,
          content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content),
          timestamp: m.timestamp ? new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '',
          tools: m.tool_calls?.map((t: any) => ({ name: t.function?.name || 'tool', content: JSON.stringify(t.function?.arguments || {}), status: 'ok' as const })) || [],
        }));
      setMessages(msgs);
      setHasStartedChat(msgs.length > 0);
    } catch { /* ignore */ }
  };

  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, activeTools]);

  const createNewSession = () => {
    setActiveSession(`webui:chat_${Date.now()}`);
    setMessages([]);
    setHasStartedChat(false);
    setInput('');
  };

  const switchToSession = (key: string) => {
    setActiveSession(key);
    loadHistory(key);
  };

  const deleteSession = async (key: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const res = await fetch(`${apiBase}/api/session/${encodeURIComponent(key)}`, { method: 'DELETE' });
      if (res.ok) {
        await loadSessions();
        if (activeSession === key) createNewSession();
      }
    } catch { /* ignore */ }
  };

  // ── Send Message ──
  const handleSend = async (customMessage?: string) => {
    const text = customMessage || input;
    if (!text.trim() || isStreaming) return;

    setInput('');
    welcomeTextarea.adjust(true);
    chatTextarea.adjust(true);
    setIsStreaming(true);
    setActiveTools([]);
    setHasStartedChat(true);

    const userMsgId = `user-${Date.now()}`;
    const assistantMsgId = `assistant-${Date.now()}`;

    setMessages(prev => [
      ...prev,
      { id: userMsgId, role: 'user', content: text, timestamp: now() },
      { id: assistantMsgId, role: 'assistant', content: '', timestamp: now(), tools: [] },
    ]);

    try {
      const contextParts: string[] = [];
      if (localSettings.customRules) contextParts.push(`[User Rules]\n${localSettings.customRules}`);
      if (localSettings.memories.length) contextParts.push(`[User Memories]\n${localSettings.memories.join('\n')}`);

      const response = await fetch(`${apiBase}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: contextParts.length ? `${contextParts.join('\n\n')}\n\n---\n\n${text}` : text,
          session_id: activeSession,
        }),
      });
      if (!response.ok) throw new Error(`${response.status}`);

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let buffer = '', content = '', tools: ToolCall[] = [];
      if (!reader) return;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const t = line.trim();
          if (!t || !t.startsWith('data: ')) continue;
          try {
            const ev = JSON.parse(t.substring(6));
            if (ev.type === 'token') {
              content += ev.content;
              setMessages(p => p.map(m => m.id === assistantMsgId ? { ...m, content } : m));
            } else if (ev.type === 'progress' && ev.tool_hint) {
              const name = (ev.content || '').split('(')[0] || 'tool';
              tools = [...tools, { name, content: ev.content, status: 'running', expanded: false }];
              setActiveTools(tools);
              setMessages(p => p.map(m => m.id === assistantMsgId ? { ...m, tools } : m));
            } else if (ev.type === 'stream_end') {
              tools = tools.map(t => t.status === 'running' ? { ...t, status: 'ok' } : t);
              setActiveTools(tools);
              setMessages(p => p.map(m => m.id === assistantMsgId ? { ...m, tools } : m));
            } else if (ev.type === 'done') {
              if (ev.content && !content) content = ev.content;
              tools = tools.map(t => t.status === 'running' ? { ...t, status: 'ok' } : t);
              setActiveTools([]);
              setMessages(p => p.map(m => m.id === assistantMsgId ? { ...m, content, tools } : m));
              loadSessions();
            } else if (ev.type === 'error') {
              content += `\n\n> ⚠️ ${ev.content}`;
              setActiveTools([]);
              setMessages(p => p.map(m => m.id === assistantMsgId ? { ...m, content } : m));
            }
          } catch { /* skip */ }
        }
      }
    } catch {
      setMessages(p => p.map(m => m.id === assistantMsgId ? { ...m, content: 'Failed to connect. Make sure `nanobot ui` is running.' } : m));
    } finally {
      setIsStreaming(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
  };

  const toggleToolExpanded = (msgId: string, idx: number) => {
    setMessages(p => p.map(m => {
      if (m.id !== msgId || !m.tools) return m;
      return { ...m, tools: m.tools.map((t, i) => i === idx ? { ...t, expanded: !t.expanded } : t) };
    }));
  };

  const handleFileUpload = () => fileInputRef.current?.click();
  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const c = reader.result as string;
      setInput(prev => prev + `\n\n[File: ${file.name}]\n\`\`\`\n${c.length > 500 ? c.slice(0, 500) + '...' : c}\n\`\`\``);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const now = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  // ── Helper updates for nested config ──
  const updateNestedConfig = (path: string, val: any) => {
    if (!configData) return;
    const updated = { ...configData };
    const keys = path.split('.');
    let current = updated;
    for (let i = 0; i < keys.length - 1; i++) {
      if (!current[keys[i]]) current[keys[i]] = {};
      current[keys[i]] = { ...current[keys[i]] };
      current = current[keys[i]];
    }
    current[keys[keys.length - 1]] = val;
    setConfigData(updated);
  };

  const updateMemoryList = (newMemList: string[]) => {
    updateLocalSettings({ memories: newMemList });
  };

  return (
    <div className="app-container">
      <input ref={fileInputRef} type="file" style={{ display: 'none' }} onChange={handleFileSelected}
        accept=".txt,.py,.js,.ts,.tsx,.jsx,.json,.md,.csv,.yaml,.yml,.toml,.cfg,.ini,.log,.html,.css,.sql,.sh,.bat,.ps1" />

      {/* ── Sidebar ── */}
      <aside className={`sidebar ${isSidebarOpen ? '' : 'collapsed'}`}>
        <div className="sidebar-header">
          <div className="logo-section">
            <img src="/logo.png" alt="Nanobot Logo" style={{ width: 24, height: 24, borderRadius: 6, filter: 'drop-shadow(0 0 8px rgba(134, 59, 255, 0.3))' }} />
            <span className="logo-text" style={{ fontWeight: 700, letterSpacing: '-0.02em', background: 'linear-gradient(135deg, #ffffff 0%, var(--accent-blue) 100%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>Nanobot</span>
          </div>
          <button className="sidebar-toggle-btn" onClick={() => setIsSidebarOpen(false)} title="Close sidebar">
            <PanelLeftClose className="w-4 h-4" />
          </button>
        </div>

        {/* Profile Card */}
        <div className="profile-card">
          <div className="profile-info">
            <img 
              src="/avatar.png" 
              alt="User Profile" 
              className="profile-avatar" 
            />
            <div className="profile-meta">
              <span className="profile-name">Satish</span>
              <span className="profile-status">Active</span>
            </div>
          </div>
          <button className="profile-settings-btn" onClick={() => setActiveTab('settings')} title="Settings">
            <Settings className="w-4 h-4" />
          </button>
        </div>

        {/* Search Chats */}
        <div className="search-container">
          <Search className="w-3.5 h-3.5 search-icon" />
          <input 
            type="text" 
            placeholder="Search for chats..." 
            className="search-input"
            value={chatSearchQuery}
            onChange={e => setChatSearchQuery(e.target.value)}
          />
        </div>

        {/* FEATURES Section */}
        <div className="sidebar-section">
          <div className="sidebar-section-title">Features</div>
          <div className="sidebar-nav">
            <button
              onClick={() => setActiveTab('chat')}
              className={`nav-tab-btn ${activeTab === 'chat' ? 'active' : ''}`}
            >
              <MessageSquare className="w-4 h-4" />
              <span>AI Assistant</span>
            </button>
            <button
              onClick={() => setActiveTab('gateway')}
              className={`nav-tab-btn ${activeTab === 'gateway' ? 'active' : ''}`}
            >
              <Radio className="w-4 h-4" />
              <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                <span>Gateway & Channels</span>
                {gatewayRunning && (
                  <span className="green-dot-indicator" style={{ position: 'relative', width: 6, height: 6, borderRadius: '50%', background: 'var(--green-dot)' }} />
                )}
              </span>
            </button>
            <button
              onClick={() => setActiveTab('status')}
              className={`nav-tab-btn ${activeTab === 'status' ? 'active' : ''}`}
            >
              <Terminal className="w-4 h-4" />
              <span>Status & Logs</span>
            </button>
            <button
              onClick={() => setActiveTab('settings')}
              className={`nav-tab-btn ${activeTab === 'settings' ? 'active' : ''}`}
            >
              <Settings className="w-4 h-4" />
              <span>Config & Settings</span>
            </button>
          </div>
        </div>

        {/* CHAT HISTORY Section */}
        <div className="sidebar-section history-section">
          <div className="sidebar-section-title">Chat History</div>
          {activeTab === 'chat' ? (
            <>
              <button className="new-chat-btn" onClick={createNewSession}>
                <Plus className="w-3.5 h-3.5" /><span>New chat</span>
              </button>
              <div className="session-list">
                {sessions
                  .filter(s => {
                    const title = getSessionTitle(s.key).toLowerCase();
                    return title.includes(chatSearchQuery.toLowerCase());
                  })
                  .map(s => (
                    <div key={s.key} onClick={() => switchToSession(s.key)}
                      className={`session-item ${activeSession === s.key ? 'active' : ''}`}>
                      <MessageSquare className="w-3.5 h-3.5 session-icon" />
                      <span className="session-text">
                        {getSessionTitle(s.key)}
                      </span>
                      <button onClick={e => deleteSession(s.key, e)} className="delete-btn" title="Delete chat">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
              </div>
            </>
          ) : (
            <div className="active-env-info">
              Active Environment:<br />
              <code>
                {configData?.agents?.defaults?.workspace?.substring(0, 24)}...
              </code>
            </div>
          )}
        </div>
      </aside>

      {/* ── Main Panel ── */}
      <main className="main-chat-container">

        {/* ════ CHAT TAB VIEW ════ */}
        {activeTab === 'chat' && (
          <>
            <header className="chat-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                {!isSidebarOpen && (
                  <button className="sidebar-toggle-btn-open" onClick={() => setIsSidebarOpen(true)} title="Open sidebar">
                    <PanelLeftOpen className="w-4 h-4" />
                  </button>
                )}
                <span className="active-session-title">{getSessionTitle(activeSession)}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--green-dot)', display: 'inline-block' }} />
                Online
              </div>
            </header>

            {!hasStartedChat ? (
              <div className="welcome-screen">
                {/* Hero Section — Split Layout */}
                <div className="welcome-hero">
                  {/* Left: Text + Spotlight */}
                  <div className="welcome-text-section">
                    <div className="welcome-spotlight" />
                    <div className="welcome-text-content">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 16 }}>
                        <img src="/logo.png" alt="Nanobot Logo" style={{ width: 64, height: 64, borderRadius: 16, filter: 'drop-shadow(0 0 20px rgba(134, 59, 255, 0.45))' }}
                          onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                        <h1 className="welcome-title" style={{ margin: 0, fontSize: '3.5rem', fontWeight: 800 }}>Nanobot</h1>
                      </div>
                      <p className="welcome-subtitle">Your intelligent AI assistant.<br />Build, explore, and automate — interactively.</p>
                    </div>
                  </div>

                  {/* Right: Interactive 3D Robot */}
                  <div className="welcome-spline-section">
                    <SplineScene
                      scene="https://prod.spline.design/kZDDjO5HuC9GJUM2/scene.splinecode"
                      className="spline-scene"
                    />
                  </div>
                </div>

                {/* Input + Quick Actions */}
                <div className="welcome-input-section">
                  <div className="welcome-input-box">
                    <textarea
                      ref={welcomeTextarea.ref}
                      value={input}
                      onChange={e => { setInput(e.target.value); welcomeTextarea.adjust(); }}
                      onKeyDown={handleKeyDown}
                      disabled={isStreaming}
                      placeholder="What can I help you build today?"
                      className="welcome-textarea"
                      style={{ overflow: 'hidden' }}
                    />
                    <div className="welcome-input-footer">
                      <button className="input-action-btn" onClick={handleFileUpload} title="Attach file">
                        <Paperclip className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleSend()}
                        disabled={isStreaming || !input.trim()}
                        className="send-btn"
                        style={{ width: 34, height: 34, borderRadius: 8 }}
                      >
                        {isStreaming ? (
                          <div className="streaming-loader">
                            <div className="streaming-dot" /><div className="streaming-dot" /><div className="streaming-dot" />
                          </div>
                        ) : <ArrowUp className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Quick Actions */}
                  <div className="quick-actions">
                    <QuickAction icon={<Code2 className="w-3.5 h-3.5" />} label="Generate Code" onClick={() => handleSend('Generate a Python script that...')} />
                    <QuickAction icon={<Rocket className="w-3.5 h-3.5" />} label="Run Command" onClick={() => handleSend('Run a system check')} />
                    <QuickAction icon={<Layers className="w-3.5 h-3.5" />} label="List Files" onClick={() => handleSend('List the workspace directory')} />
                    <QuickAction icon={<Palette className="w-3.5 h-3.5" />} label="Explain Code" onClick={() => handleSend('Explain how the agent loop works')} />
                    <QuickAction icon={<CircleUserRound className="w-3.5 h-3.5" />} label="About You" onClick={() => handleSend('What tools do you have access to?')} />
                    <QuickAction icon={<MonitorIcon className="w-3.5 h-3.5" />} label="Web Search" onClick={() => handleSend('Search the web for latest AI news')} />
                    <QuickAction icon={<FileUp className="w-3.5 h-3.5" />} label="Upload Docs" onClick={handleFileUpload} />
                    <QuickAction icon={<ImageIcon className="w-3.5 h-3.5" />} label="Weather" onClick={() => handleSend('Get current weather in Paris')} />
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className="chat-window" style={{ position: 'relative' }}>
                  <ChatAmbientBackground isStreaming={isStreaming} />
                  <div style={{ maxWidth: 720, width: '100%', margin: '0 auto', position: 'relative', zIndex: 1 }}>
                    {messages.map(msg => (
                      <div key={msg.id} className={`chat-turn ${msg.role === 'user' ? 'user' : 'agent'}`}>
                        <div className="avatar">{msg.role === 'user' ? 'U' : 'N'}</div>
                        <div className="bubble">
                          <div className="bubble-content">
                            {msg.role === 'assistant' ? (
                              msg.content ? <MarkdownRenderer content={msg.content} />
                              : isStreaming && msg.id.startsWith('assistant') ? <span style={{ color: 'var(--text-muted)' }}>Thinking…</span>
                              : null
                            ) : (
                              <span style={{ whiteSpace: 'pre-wrap' }}>{msg.content}</span>
                            )}
                          </div>

                          {localSettings.showToolCalls && msg.tools && msg.tools.length > 0 && (
                            <div className="tool-progress-container">
                              {msg.tools.map((tool, idx) => (
                                <div key={idx} style={{ border: '1px solid var(--border-primary)', borderRadius: 'var(--radius-sm)', background: 'var(--bg-elevated)', overflow: 'hidden' }}>
                                  <button onClick={() => toggleToolExpanded(msg.id, idx)}
                                    style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 10px', fontSize: '0.75rem', fontWeight: 500, fontFamily: 'var(--font-sans)', color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                      <Terminal style={{ width: 12, height: 12, color: 'var(--accent-blue)' }} />
                                      <code style={{ fontFamily: 'var(--font-mono)', fontSize: '0.6875rem', color: 'var(--text-secondary)', background: 'none', padding: 0 }}>{tool.name}</code>
                                      {tool.status === 'running' && <span style={{ width: 5, height: 5, borderRadius: '50%', background: 'var(--accent-blue)', display: 'inline-block', animation: 'bounce 1.4s infinite' }} />}
                                    </div>
                                    {tool.expanded ? <ChevronUp style={{ width: 12, height: 12 }} /> : <ChevronDown style={{ width: 12, height: 12 }} />}
                                  </button>
                                  {tool.expanded && (
                                    <div style={{ padding: '8px 10px', borderTop: '1px solid var(--border-subtle)', background: 'var(--bg-surface)', fontFamily: 'var(--font-mono)', fontSize: '0.6875rem', color: 'var(--text-muted)', maxHeight: 160, overflowY: 'auto', lineHeight: 1.5 }}>
                                      <pre style={{ margin: 0, padding: 0, border: 'none', background: 'transparent', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>{tool.content}</pre>
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}

                    {isStreaming && activeTools.some(t => t.status === 'running') && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-primary)', background: 'var(--bg-elevated)', width: 'fit-content', fontSize: '0.75rem', color: 'var(--text-muted)', margin: '0 auto' }}>
                        <span style={{ position: 'relative', display: 'flex', width: 7, height: 7 }}>
                          <span style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: 'var(--accent-blue)', opacity: 0.5, animation: 'bounce 1.4s infinite' }} />
                          <span style={{ position: 'relative', width: 7, height: 7, borderRadius: '50%', background: 'var(--accent-blue)' }} />
                        </span>
                        Running tools…
                      </div>
                    )}
                  </div>
                  <div ref={chatEndRef} />
                </div>

                {/* In-chat Input */}
                <div className="chat-input-container">
                  <div className="chat-input-wrapper">
                    <textarea
                      ref={chatTextarea.ref}
                      value={input}
                      onChange={e => { setInput(e.target.value); chatTextarea.adjust(); }}
                      onKeyDown={handleKeyDown}
                      disabled={isStreaming}
                      rows={1}
                      className="chat-textarea"
                      placeholder={isStreaming ? 'Working…' : 'Message nanobot…'}
                    />
                    <div className="chat-input-footer">
                      <div className="input-actions-left">
                        <button className="input-action-btn" title="Attach file" onClick={handleFileUpload}><Paperclip className="w-3.5 h-3.5" /></button>
                        <button className="input-action-btn" title="Insert code block" onClick={() => setInput(prev => prev + '\n```\n\n```')}><Code className="w-3.5 h-3.5" /></button>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ fontSize: '0.6875rem', color: 'var(--text-faint)', fontVariantNumeric: 'tabular-nums' }}>{input.length}/2000</span>
                        <button onClick={() => handleSend()} disabled={isStreaming || !input.trim()} className="send-btn">
                          {isStreaming ? <div className="streaming-loader"><div className="streaming-dot" /><div className="streaming-dot" /><div className="streaming-dot" /></div> : <Send className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, fontSize: '0.6875rem', color: 'var(--text-faint)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <Info style={{ width: 11, height: 11 }} />
                      <span><kbd style={{ padding: '1px 4px', background: 'var(--bg-surface)', border: '1px solid var(--border-primary)', borderRadius: 3, fontSize: '0.6rem', fontFamily: 'var(--font-sans)' }}>↵</kbd> send · <kbd style={{ padding: '1px 4px', background: 'var(--bg-surface)', border: '1px solid var(--border-primary)', borderRadius: 3, fontSize: '0.6rem', fontFamily: 'var(--font-sans)' }}>⇧↵</kbd> newline</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <span style={{ width: 5, height: 5, borderRadius: '50%', background: 'var(--green-dot)', display: 'inline-block' }} />
                      Operational
                    </div>
                  </div>
                </div>
              </>
            )}
          </>
        )}

        {/* ════ GATEWAY & CHANNELS TAB VIEW ════ */}
        {activeTab === 'gateway' && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, padding: 24, overflowY: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24, borderBottom: '1px solid var(--border-primary)', paddingBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                {!isSidebarOpen && (
                  <button className="sidebar-toggle-btn-open" onClick={() => setIsSidebarOpen(true)} title="Open sidebar">
                    <PanelLeftOpen className="w-4 h-4" />
                  </button>
                )}
                <div>
                  <h1 style={{ fontSize: '1.25rem', fontWeight: 600, color: 'var(--text-primary)' }}>Gateway Control Center</h1>
                  <p style={{ fontSize: '0.8125rem', color: 'var(--text-muted)', marginTop: 4 }}>Manage integration channels connecting nanobot to WeChat, Telegram, WhatsApp, and more.</p>
                </div>
              </div>
              <button
                onClick={toggleGateway}
                disabled={gatewayActionLoading}
                style={{
                  display: 'flex', alignItems: 'center', gap: 8, padding: '10px 20px', borderRadius: 8,
                  border: 'none', cursor: 'pointer', fontSize: '0.875rem', fontWeight: 500, fontFamily: 'var(--font-sans)',
                  background: gatewayRunning ? 'var(--red-soft, #ef4444)' : 'var(--accent-blue)', color: 'white',
                  transition: 'opacity 0.2s', opacity: gatewayActionLoading ? 0.6 : 1
                }}
              >
                {gatewayRunning ? <Square className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span>{gatewayRunning ? 'Stop Gateway Service' : 'Start Gateway Service'}</span>
              </button>
            </div>

            {/* Status card */}
            <div style={{
              background: 'var(--bg-elevated)', border: '1px solid var(--border-primary)', borderRadius: 12,
              padding: 20, display: 'flex', alignItems: 'center', gap: 24, marginBottom: 24
            }}>
              <div style={{
                width: 48, height: 48, borderRadius: 24, display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: gatewayRunning ? 'rgba(34, 197, 94, 0.1)' : 'rgba(100, 116, 139, 0.1)'
              }}>
                <Radio className="w-6 h-6" style={{ color: gatewayRunning ? 'var(--green-dot, #22c55e)' : 'var(--text-muted)' }} />
              </div>
              <div>
                <div style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>SERVICE STATE</div>
                <div style={{ fontSize: '1.125rem', fontWeight: 600, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                  <span>{gatewayRunning ? 'Active & Listening' : 'Inactive / Stopped'}</span>
                  <span style={{
                    width: 8, height: 8, borderRadius: '50%',
                    background: gatewayRunning ? 'var(--green-dot, #22c55e)' : '#64748b',
                    boxShadow: gatewayRunning ? '0 0 10px var(--green-dot)' : 'none'
                  }} />
                </div>
              </div>
              <div style={{ borderLeft: '1px solid var(--border-primary)', height: 40 }} />
              <div>
                <div style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>ACTIVE CHANNELS</div>
                <div style={{ fontSize: '1.125rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: 4 }}>
                  {enabledChannels.length > 0 ? enabledChannels.map(c => c.toUpperCase()).join(', ') : 'None'}
                </div>
              </div>
            </div>

            {/* Main configuration settings for channels */}
            {configData && (
              <div style={{ display: 'flex', flex: 1, minHeight: 0, gap: 24 }}>
                {/* Channels sidebar selector */}
                <div style={{ width: 180, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)', padding: '0 8px 8px' }}>CHANNELS</div>
                  {['telegram', 'whatsapp', 'slack', 'discord', 'email', 'weixin', 'feishu', 'dingtalk', 'qq'].map(chan => {
                    const isEnabled = configData.channels[chan]?.enabled;
                    return (
                      <button
                        key={chan}
                        onClick={() => setSelectedChannel(chan)}
                        style={{
                          display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%',
                          padding: '10px 12px', borderRadius: 8, border: 'none', cursor: 'pointer',
                          background: selectedChannel === chan ? 'var(--bg-hover)' : 'transparent',
                          color: selectedChannel === chan ? 'var(--text-primary)' : 'var(--text-muted)',
                          fontSize: '0.8125rem', fontFamily: 'var(--font-sans)', textAlign: 'left', transition: 'all 0.12s'
                        }}
                      >
                        <span style={{ fontWeight: selectedChannel === chan ? 500 : 400 }}>
                          {chan.charAt(0).toUpperCase() + chan.slice(1)}
                        </span>
                        <span style={{
                          fontSize: '0.625rem', padding: '2px 6px', borderRadius: 4,
                          background: isEnabled ? 'rgba(34,197,94,0.1)' : 'rgba(255,255,255,0.04)',
                          color: isEnabled ? '#22c55e' : 'var(--text-faint)'
                        }}>
                          {isEnabled ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Selected channel credentials form */}
                <div style={{
                  flex: 1, background: 'var(--bg-elevated)', border: '1px solid var(--border-primary)', borderRadius: 12,
                  padding: 24, display: 'flex', flexDirection: 'column', minHeight: 0
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20, borderBottom: '1px solid var(--border-subtle)', paddingBottom: 16 }}>
                    <h2 style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                      {selectedChannel.charAt(0).toUpperCase() + selectedChannel.slice(1)} Integration Config
                    </h2>
                    {/* Toggle Channel Switch */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>Enable Channel</span>
                      <button
                        onClick={() => {
                          const currentEnabled = configData.channels[selectedChannel]?.enabled;
                          updateNestedConfig(`channels.${selectedChannel}.enabled`, !currentEnabled);
                        }}
                        style={{
                          width: '40px', height: '22px', borderRadius: '11px', border: 'none', cursor: 'pointer', padding: '2px',
                          background: configData.channels[selectedChannel]?.enabled ? 'var(--accent-blue)' : 'var(--border-primary)',
                          transition: 'background 0.15s', position: 'relative'
                        }}
                      >
                        <div style={{
                          width: '18px', height: '18px', borderRadius: '50%', background: 'white', transition: 'transform 0.15s',
                          transform: configData.channels[selectedChannel]?.enabled ? 'translateX(18px)' : 'translateX(0)'
                        }} />
                      </button>
                    </div>
                  </div>

                  <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
                    {/* Render different fields depending on channel selected */}
                    {selectedChannel === 'telegram' && (
                      <>
                        <div>
                          <label style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>Bot API Token</label>
                          <input
                            type="password"
                            value={configData.channels.telegram?.token || ''}
                            onChange={e => updateNestedConfig('channels.telegram.token', e.target.value)}
                            placeholder="e.g. 123456789:ABCdefGhI..."
                            style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border-primary)', background: 'var(--bg-surface)', color: 'var(--text-primary)', borderRadius: 8, outline: 'none', fontSize: '0.8125rem' }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>Allowed Chat/User IDs (JSON string array)</label>
                          <input
                            type="text"
                            value={JSON.stringify(configData.channels.telegram?.allowFrom || [])}
                            onChange={e => {
                              try {
                                const parsed = JSON.parse(e.target.value);
                                if (Array.isArray(parsed)) updateNestedConfig('channels.telegram.allowFrom', parsed);
                              } catch { /* wait for full parse */ }
                            }}
                            placeholder='e.g. ["1234567", "987654"]'
                            style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border-primary)', background: 'var(--bg-surface)', color: 'var(--text-primary)', borderRadius: 8, outline: 'none', fontSize: '0.8125rem' }}
                          />
                        </div>
                      </>
                    )}

                    {selectedChannel === 'whatsapp' && (
                      <>
                        <div>
                          <label style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>Bridge WebSocket URL</label>
                          <input
                            type="text"
                            value={configData.channels.whatsapp?.bridgeUrl || ''}
                            onChange={e => updateNestedConfig('channels.whatsapp.bridgeUrl', e.target.value)}
                            placeholder="ws://localhost:3001"
                            style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border-primary)', background: 'var(--bg-surface)', color: 'var(--text-primary)', borderRadius: 8, outline: 'none', fontSize: '0.8125rem' }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>Bridge Token (Optional)</label>
                          <input
                            type="password"
                            value={configData.channels.whatsapp?.bridgeToken || ''}
                            onChange={e => updateNestedConfig('channels.whatsapp.bridgeToken', e.target.value)}
                            style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border-primary)', background: 'var(--bg-surface)', color: 'var(--text-primary)', borderRadius: 8, outline: 'none', fontSize: '0.8125rem' }}
                          />
                        </div>
                      </>
                    )}

                    {selectedChannel === 'slack' && (
                      <>
                        <div>
                          <label style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>Bot OAuth Token</label>
                          <input
                            type="password"
                            value={configData.channels.slack?.botToken || ''}
                            onChange={e => updateNestedConfig('channels.slack.botToken', e.target.value)}
                            placeholder="xoxb-..."
                            style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border-primary)', background: 'var(--bg-surface)', color: 'var(--text-primary)', borderRadius: 8, outline: 'none', fontSize: '0.8125rem' }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>App App-Level Token (Socket Mode)</label>
                          <input
                            type="password"
                            value={configData.channels.slack?.appToken || ''}
                            onChange={e => updateNestedConfig('channels.slack.appToken', e.target.value)}
                            placeholder="xapp-..."
                            style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border-primary)', background: 'var(--bg-surface)', color: 'var(--text-primary)', borderRadius: 8, outline: 'none', fontSize: '0.8125rem' }}
                          />
                        </div>
                      </>
                    )}

                    {selectedChannel === 'discord' && (
                      <>
                        <div>
                          <label style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>Bot User Token</label>
                          <input
                            type="password"
                            value={configData.channels.discord?.token || ''}
                            onChange={e => updateNestedConfig('channels.discord.token', e.target.value)}
                            style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border-primary)', background: 'var(--bg-surface)', color: 'var(--text-primary)', borderRadius: 8, outline: 'none', fontSize: '0.8125rem' }}
                          />
                        </div>
                      </>
                    )}

                    {selectedChannel === 'email' && (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                        <div>
                          <label style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>IMAP Host</label>
                          <input type="text" value={configData.channels.email?.imapHost || ''} onChange={e => updateNestedConfig('channels.email.imapHost', e.target.value)}
                            style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border-primary)', background: 'var(--bg-surface)', color: 'var(--text-primary)', borderRadius: 8, outline: 'none', fontSize: '0.8125rem' }} />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>IMAP Port</label>
                          <input type="number" value={configData.channels.email?.imapPort || 993} onChange={e => updateNestedConfig('channels.email.imapPort', parseInt(e.target.value))}
                            style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border-primary)', background: 'var(--bg-surface)', color: 'var(--text-primary)', borderRadius: 8, outline: 'none', fontSize: '0.8125rem' }} />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>SMTP Host</label>
                          <input type="text" value={configData.channels.email?.smtpHost || ''} onChange={e => updateNestedConfig('channels.email.smtpHost', e.target.value)}
                            style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border-primary)', background: 'var(--bg-surface)', color: 'var(--text-primary)', borderRadius: 8, outline: 'none', fontSize: '0.8125rem' }} />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>SMTP Port</label>
                          <input type="number" value={configData.channels.email?.smtpPort || 587} onChange={e => updateNestedConfig('channels.email.smtpPort', parseInt(e.target.value))}
                            style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border-primary)', background: 'var(--bg-surface)', color: 'var(--text-primary)', borderRadius: 8, outline: 'none', fontSize: '0.8125rem' }} />
                        </div>
                        <div style={{ gridColumn: 'span 2' }}>
                          <label style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>Email Login Username</label>
                          <input type="text" value={configData.channels.email?.imapUsername || ''} onChange={e => { updateNestedConfig('channels.email.imapUsername', e.target.value); updateNestedConfig('channels.email.smtpUsername', e.target.value); }}
                            style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border-primary)', background: 'var(--bg-surface)', color: 'var(--text-primary)', borderRadius: 8, outline: 'none', fontSize: '0.8125rem' }} />
                        </div>
                        <div style={{ gridColumn: 'span 2' }}>
                          <label style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>Email Login Password</label>
                          <input type="password" value={configData.channels.email?.imapPassword || ''} onChange={e => { updateNestedConfig('channels.email.imapPassword', e.target.value); updateNestedConfig('channels.email.smtpPassword', e.target.value); }}
                            style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border-primary)', background: 'var(--bg-surface)', color: 'var(--text-primary)', borderRadius: 8, outline: 'none', fontSize: '0.8125rem' }} />
                        </div>
                      </div>
                    )}

                    {['weixin', 'feishu', 'dingtalk', 'qq'].includes(selectedChannel) && (
                      <div style={{ padding: '20px 0', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.8125rem' }}>
                        Configure the `{selectedChannel}` parameters in the main `config.json` manually or update via settings API. Advanced GUI inputs coming soon.
                      </div>
                    )}
                  </div>

                  <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 16, marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
                    <button
                      onClick={() => handleSaveConfig()}
                      disabled={saveStatus === 'saving'}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 6, padding: '8px 16px', borderRadius: 8,
                        background: 'var(--accent-blue)', color: 'white', border: 'none', cursor: 'pointer',
                        fontSize: '0.8125rem', fontWeight: 500, transition: 'all 0.15s'
                      }}
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>
                        {saveStatus === 'saving' ? 'Saving...' :
                         saveStatus === 'saved' ? 'Config Saved!' :
                         saveStatus === 'error' ? 'Error Saving!' : 'Save Integration'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ════ STATUS & LIVE LOGS TAB VIEW ════ */}
        {activeTab === 'status' && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, padding: 24, overflowY: 'auto' }}>
            <div style={{ marginBottom: 24, borderBottom: '1px solid var(--border-primary)', paddingBottom: 16, display: 'flex', alignItems: 'center', gap: 12 }}>
              {!isSidebarOpen && (
                <button className="sidebar-toggle-btn-open" onClick={() => setIsSidebarOpen(true)} title="Open sidebar">
                  <PanelLeftOpen className="w-4 h-4" />
                </button>
              )}
              <div>
                <h1 style={{ fontSize: '1.25rem', fontWeight: 600, color: 'var(--text-primary)' }}>System Diagnostics</h1>
                <p style={{ fontSize: '0.8125rem', color: 'var(--text-muted)', marginTop: 4 }}>Verify environment paths, active agents, and check runtime server logs.</p>
              </div>
            </div>

            {/* Diagnostic stats */}
            {configData && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16, marginBottom: 24 }}>
                <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-primary)', borderRadius: 10, padding: 16 }}>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Active Model</div>
                  <div style={{ fontSize: '0.9375rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: 4 }}>{configData.agents?.defaults?.model || 'Unknown'}</div>
                </div>
                <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-primary)', borderRadius: 10, padding: 16 }}>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Active Provider</div>
                  <div style={{ fontSize: '0.9375rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: 4 }}>{configData.agents?.defaults?.provider?.toUpperCase() || 'Unknown'}</div>
                </div>
                <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-primary)', borderRadius: 10, padding: 16 }}>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Workspace Root</div>
                  <div style={{ fontSize: '0.75rem', fontFamily: 'monospace', color: 'var(--text-secondary)', marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis' }}>{configData.agents?.defaults?.workspace}</div>
                </div>
              </div>
            )}

            {/* Logs console */}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 250 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                <span style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Live Server Terminal Logs</span>
                <span style={{ fontSize: '0.6875rem', color: 'var(--text-faint)' }}>Auto-updating (1s intervals)</span>
              </div>
              <div style={{
                flex: 1, background: '#0a0f1d', border: '1px solid #1a2333', borderRadius: 8,
                padding: 16, fontFamily: 'monospace', fontSize: '0.75rem', color: '#a5b4fc',
                overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6,
                boxShadow: 'inset 0 0 16px rgba(0,0,0,0.8)', lineBreak: 'anywhere'
              }}>
                {logs.length === 0 && <div style={{ color: 'var(--text-faint)' }}>Waiting for log updates...</div>}
                {logs.map((log, idx) => {
                  let color = '#a5b4fc';
                  if (log.includes('| ERROR')) color = '#f87171';
                  else if (log.includes('| WARNING')) color = '#fbbf24';
                  else if (log.includes('| INFO')) color = '#34d399';
                  else if (log.includes('| DEBUG')) color = '#60a5fa';
                  return (
                    <div key={idx} style={{ color, whiteSpace: 'pre-wrap' }}>{log}</div>
                  );
                })}
                <div ref={logsEndRef} />
              </div>
            </div>
          </div>
        )}

        {/* ════ CONFIG & SETTINGS TAB VIEW ════ */}
        {activeTab === 'settings' && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, padding: 24, overflowY: 'auto' }}>
            <div style={{ marginBottom: 24, borderBottom: '1px solid var(--border-primary)', paddingBottom: 16, display: 'flex', alignItems: 'center', gap: 12 }}>
              {!isSidebarOpen && (
                <button className="sidebar-toggle-btn-open" onClick={() => setIsSidebarOpen(true)} title="Open sidebar">
                  <PanelLeftOpen className="w-4 h-4" />
                </button>
              )}
              <div>
                <h1 style={{ fontSize: '1.25rem', fontWeight: 600, color: 'var(--text-primary)' }}>Application Configuration</h1>
                <p style={{ fontSize: '0.8125rem', color: 'var(--text-muted)', marginTop: 4 }}>Configure theme, system prompts, memories, and LLM Provider API keys.</p>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 24 }}>
              {/* Left Column: General & LLM provider key configurations */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
                {/* General Settings */}
                <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-primary)', borderRadius: 12, padding: 20 }}>
                  <h2 style={{ fontSize: '0.9375rem', fontWeight: 600, color: 'var(--text-primary)', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Sun className="w-4.5 h-4.5" />
                    <span>General Settings</span>
                  </h2>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <div>
                      <label style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 8 }}>Interface Theme</label>
                      <div style={{ display: 'flex', gap: 8 }}>
                        {(['dark', 'light'] as const).map(t => (
                          <button
                            key={t}
                            onClick={() => updateLocalSettings({ theme: t })}
                            style={{
                              flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                              padding: '10px', borderRadius: 8,
                              border: `1px solid ${localSettings.theme === t ? 'var(--accent-blue)' : 'var(--border-primary)'}`,
                              background: localSettings.theme === t ? 'var(--accent-subtle)' : 'transparent',
                              color: localSettings.theme === t ? 'var(--accent-blue)' : 'var(--text-muted)',
                              cursor: 'pointer', fontSize: '0.8125rem', fontWeight: 500, transition: 'all 0.12s'
                            }}
                          >
                            {t === 'dark' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
                            <span>{t.charAt(0).toUpperCase() + t.slice(1)}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                      <div>
                        <div style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-primary)' }}>Show tool executions</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 2 }}>Display agent tool executions in details</div>
                      </div>
                      <button
                        onClick={() => updateLocalSettings({ showToolCalls: !localSettings.showToolCalls })}
                        style={{
                          width: '40px', height: '22px', borderRadius: '11px', border: 'none', cursor: 'pointer', padding: '2px',
                          background: localSettings.showToolCalls ? 'var(--accent-blue)' : 'var(--border-primary)',
                          transition: 'background 0.15s', position: 'relative'
                        }}
                      >
                        <div style={{
                          width: '18px', height: '18px', borderRadius: '50%', background: 'white', transition: 'transform 0.15s',
                          transform: localSettings.showToolCalls ? 'translateX(18px)' : 'translateX(0)'
                        }} />
                      </button>
                    </div>
                  </div>
                </div>

                {/* LLM Provider API Keys */}
                {configData && (
                  <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-primary)', borderRadius: 12, padding: 20 }}>
                    <h2 style={{ fontSize: '0.9375rem', fontWeight: 600, color: 'var(--text-primary)', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Key className="w-4.5 h-4.5" />
                      <span>LLM Provider API Keys</span>
                    </h2>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                      {/* Active Model config */}
                      <div>
                        <label style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>Model Provider</label>
                        <select
                          value={configData.agents?.defaults?.provider || 'gemini'}
                          onChange={e => updateNestedConfig('agents.defaults.provider', e.target.value)}
                          style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border-primary)', background: 'var(--bg-surface)', color: 'var(--text-primary)', borderRadius: 8, outline: 'none', fontSize: '0.8125rem' }}
                        >
                          <option value="gemini">Gemini (Google)</option>
                          <option value="openai">OpenAI</option>
                          <option value="anthropic">Anthropic (Claude)</option>
                          <option value="deepseek">DeepSeek</option>
                          <option value="openrouter">OpenRouter</option>
                          <option value="groq">Groq</option>
                        </select>
                      </div>

                      <div>
                        <label style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>Model Name</label>
                        <input
                          type="text"
                          value={configData.agents?.defaults?.model || ''}
                          onChange={e => updateNestedConfig('agents.defaults.model', e.target.value)}
                          placeholder="e.g. gemini-2.5-flash"
                          style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border-primary)', background: 'var(--bg-surface)', color: 'var(--text-primary)', borderRadius: 8, outline: 'none', fontSize: '0.8125rem' }}
                        />
                      </div>

                      <div style={{ borderTop: '1px solid var(--border-subtle)', margin: '8px 0' }} />

                      {/* API Keys */}
                      <div>
                        <label style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>Gemini API Key</label>
                        <input
                          type="password"
                          value={configData.providers?.gemini?.apiKey || ''}
                          onChange={e => updateNestedConfig('providers.gemini.apiKey', e.target.value)}
                          style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border-primary)', background: 'var(--bg-surface)', color: 'var(--text-primary)', borderRadius: 8, outline: 'none', fontSize: '0.8125rem' }}
                        />
                      </div>

                      <div>
                        <label style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>OpenAI API Key</label>
                        <input
                          type="password"
                          value={configData.providers?.openai?.apiKey || ''}
                          onChange={e => updateNestedConfig('providers.openai.apiKey', e.target.value)}
                          style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border-primary)', background: 'var(--bg-surface)', color: 'var(--text-primary)', borderRadius: 8, outline: 'none', fontSize: '0.8125rem' }}
                        />
                      </div>

                      <div>
                        <label style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>Anthropic API Key</label>
                        <input
                          type="password"
                          value={configData.providers?.anthropic?.apiKey || ''}
                          onChange={e => updateNestedConfig('providers.anthropic.apiKey', e.target.value)}
                          style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border-primary)', background: 'var(--bg-surface)', color: 'var(--text-primary)', borderRadius: 8, outline: 'none', fontSize: '0.8125rem' }}
                        />
                      </div>

                      <div>
                        <label style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>DeepSeek API Key</label>
                        <input
                          type="password"
                          value={configData.providers?.deepseek?.apiKey || ''}
                          onChange={e => updateNestedConfig('providers.deepseek.apiKey', e.target.value)}
                          style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border-primary)', background: 'var(--bg-surface)', color: 'var(--text-primary)', borderRadius: 8, outline: 'none', fontSize: '0.8125rem' }}
                        />
                      </div>

                      <div>
                        <label style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>Groq API Key</label>
                        <input
                          type="password"
                          value={configData.providers?.groq?.apiKey || ''}
                          onChange={e => updateNestedConfig('providers.groq.apiKey', e.target.value)}
                          style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--border-primary)', background: 'var(--bg-surface)', color: 'var(--text-primary)', borderRadius: 8, outline: 'none', fontSize: '0.8125rem' }}
                        />
                      </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 20 }}>
                      <button
                        onClick={() => handleSaveConfig()}
                        disabled={saveStatus === 'saving'}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 6, padding: '8px 16px', borderRadius: 8,
                          background: 'var(--accent-blue)', color: 'white', border: 'none', cursor: 'pointer',
                          fontSize: '0.8125rem', fontWeight: 500, transition: 'all 0.15s'
                        }}
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{saveStatus === 'saving' ? 'Saving...' : 'Save Settings'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Right Column: Custom rules & memories */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
                {/* Custom rules */}
                <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-primary)', borderRadius: 12, padding: 20 }}>
                  <h2 style={{ fontSize: '0.9375rem', fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <ScrollText className="w-4.5 h-4.5" />
                    <span>Custom System Rules</span>
                  </h2>
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: 16 }}>Set rules the agent should always follow during conversations.</p>
                  <textarea
                    value={localSettings.customRules}
                    onChange={(e) => updateLocalSettings({ customRules: e.target.value })}
                    rows={6}
                    placeholder={"e.g.,\n- Respond concisely.\n- Use TypeScript for code blocks.\n- Explain errors step-by-step."}
                    style={{
                      width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid var(--border-primary)',
                      background: 'var(--bg-surface)', color: 'var(--text-primary)', fontSize: '0.8125rem',
                      fontFamily: 'var(--font-sans)', outline: 'none', resize: 'vertical', lineHeight: '1.5'
                    }}
                  />
                </div>

                {/* Agent memories */}
                <div style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-primary)', borderRadius: 12, padding: 20 }}>
                  <h2 style={{ fontSize: '0.9375rem', fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Brain className="w-4.5 h-4.5" />
                    <span>Agent Memories</span>
                  </h2>
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: 16 }}>Facts nanobot remembers about you across sessions.</p>

                  <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
                    <input
                      id="new-mem-input"
                      placeholder="e.g. My nickname is Satish"
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          const inputVal = e.currentTarget.value.trim();
                          if (inputVal) {
                            updateMemoryList([...localSettings.memories, inputVal]);
                            e.currentTarget.value = '';
                          }
                        }
                      }}
                      style={{
                        flex: 1, padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border-primary)',
                        background: 'var(--bg-surface)', color: 'var(--text-primary)', fontSize: '0.8125rem', outline: 'none'
                      }}
                    />
                    <button
                      onClick={() => {
                        const inputEl = document.getElementById('new-mem-input') as HTMLInputElement;
                        const val = inputEl?.value.trim();
                        if (val) {
                          updateMemoryList([...localSettings.memories, val]);
                          inputEl.value = '';
                        }
                      }}
                      style={{
                        padding: '8px 14px', borderRadius: 8, background: 'var(--accent-blue)', color: 'white',
                        border: 'none', cursor: 'pointer', fontSize: '0.8125rem', fontWeight: 500
                      }}
                    >
                      Add
                    </button>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {localSettings.memories.length === 0 && (
                      <div style={{ fontSize: '0.8125rem', color: 'var(--text-faint)', padding: '16px 0', textAlign: 'center' }}>
                        No memories recorded.
                      </div>
                    )}
                    {localSettings.memories.map((mem, idx) => (
                      <div key={idx} style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        padding: '8px 12px', borderRadius: 8, background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)'
                      }}>
                        <span style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>{mem}</span>
                        <button
                          onClick={() => updateMemoryList(localSettings.memories.filter((_, i) => i !== idx))}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
