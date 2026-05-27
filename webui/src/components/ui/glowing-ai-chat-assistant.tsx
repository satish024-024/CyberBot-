import React, { useState, useRef, useEffect } from 'react';
import { Paperclip, Link, Code, Send, Info, Bot, X, Terminal, ChevronDown, ChevronUp } from 'lucide-react';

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

const FloatingAiAssistant = () => {
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [charCount, setCharCount] = useState(0);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: 'Hello! I am nanobot 🐈, your personal AI assistant. How can I help you explore, write code, or automate tasks today?',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }
  ]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [activeTools, setActiveTools] = useState<ToolCall[]>([]);
  
  const maxChars = 2000;
  const chatRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const apiBase = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
    ? 'http://127.0.0.1:8000'
    : window.location.origin;

  // Auto scroll to bottom
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (isChatOpen) {
      setTimeout(scrollToBottom, 50);
    }
  }, [isChatOpen, messages, activeTools]);

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    setMessage(value);
    setCharCount(value.length);
  };

  const handleSend = async () => {
    if (!message.trim() || isStreaming) return;

    const userMessageText = message;
    setMessage('');
    setCharCount(0);
    setIsStreaming(true);
    setActiveTools([]);

    // Add user message to state
    const userMsgId = `user-${Date.now()}`;
    const newMessages: ChatMessage[] = [
      ...messages,
      {
        id: userMsgId,
        role: 'user',
        content: userMessageText,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      }
    ];
    setMessages(newMessages);

    // Prepare placeholder assistant message
    const assistantMsgId = `assistant-${Date.now()}`;
    const assistantMsg: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      tools: []
    };
    
    setMessages(prev => [...prev, assistantMsg]);

    try {
      const response = await fetch(`${apiBase}/api/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: userMessageText,
          session_id: 'webui:direct'
        }),
      });

      if (!response.ok) {
        throw new Error(`Server responded with ${response.status}`);
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let currentContent = '';
      let currentTools: ToolCall[] = [];

      if (!reader) return;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith('data: ')) continue;

          try {
            const event = JSON.parse(trimmed.substring(6));

            if (event.type === 'token') {
              currentContent += event.content;
              
              // Update assistant message content
              setMessages(prev => 
                prev.map(msg => 
                  msg.id === assistantMsgId 
                    ? { ...msg, content: currentContent } 
                    : msg
                )
              );
            } else if (event.type === 'progress') {
              const isTool = event.tool_hint;
              const content = event.content;

              if (isTool) {
                // Update active tools
                const toolName = content.split('(')[0] || 'tool';
                const newTool: ToolCall = {
                  name: toolName,
                  content: content,
                  status: 'running',
                  expanded: false
                };
                
                currentTools = [...currentTools, newTool];
                setActiveTools(currentTools);

                setMessages(prev => 
                  prev.map(msg => 
                    msg.id === assistantMsgId 
                      ? { ...msg, tools: currentTools } 
                      : msg
                  )
                );
              }
            } else if (event.type === 'stream_end') {
              // Finalize tools from current batch
              currentTools = currentTools.map(t => 
                t.status === 'running' ? { ...t, status: 'ok' } : t
              );
              setActiveTools(currentTools);
              
              setMessages(prev => 
                prev.map(msg => 
                  msg.id === assistantMsgId 
                    ? { ...msg, tools: currentTools } 
                    : msg
                )
              );
            } else if (event.type === 'done') {
              // Complete turn
              if (event.content && !currentContent) {
                currentContent = event.content;
              }
              
              currentTools = currentTools.map(t => 
                t.status === 'running' ? { ...t, status: 'ok' } : t
              );
              setActiveTools([]);

              setMessages(prev => 
                prev.map(msg => 
                  msg.id === assistantMsgId 
                    ? { ...msg, content: currentContent, tools: currentTools } 
                    : msg
                )
              );
            } else if (event.type === 'error') {
              currentContent += `\n\n[Error: ${event.content}]`;
              setActiveTools([]);
              
              setMessages(prev => 
                prev.map(msg => 
                  msg.id === assistantMsgId 
                    ? { ...msg, content: currentContent } 
                    : msg
                )
              );
            }
          } catch (e) {
            console.error('Failed to parse SSE JSON line:', trimmed, e);
          }
        }
      }
    } catch (err) {
      console.error('Chat error:', err);
      setMessages(prev => 
        prev.map(msg => 
          msg.id === assistantMsgId 
            ? { ...msg, content: 'Sorry, I encountered a connection issue with the local agent server. Make sure "nanobot ui" is running.' } 
            : msg
        )
      );
    } finally {
      setIsStreaming(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const toggleToolExpanded = (msgId: string, toolIndex: number) => {
    setMessages(prev => 
      prev.map(msg => {
        if (msg.id !== msgId || !msg.tools) return msg;
        const updatedTools = msg.tools.map((t, idx) => 
          idx === toolIndex ? { ...t, expanded: !t.expanded } : t
        );
        return { ...msg, tools: updatedTools };
      })
    );
  };

  // Close chat when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (chatRef.current && !chatRef.current.contains(event.target as Node)) {
        const target = event.target as HTMLElement;
        if (!target.closest('.floating-ai-button')) {
          setIsChatOpen(false);
        }
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  return (
    <div className="fixed bottom-6 right-6 z-50">
      {/* Floating 3D Glowing AI Logo */}
      <button 
        className={`floating-ai-button relative w-16 h-16 rounded-full flex items-center justify-center transition-all duration-500 transform ${
          isChatOpen ? 'rotate-90' : 'rotate-0'
        }`}
        onClick={() => setIsChatOpen(!isChatOpen)}
        style={{
          background: 'linear-gradient(135deg, rgba(99,102,241,0.8) 0%, rgba(168,85,247,0.8) 100%)',
          boxShadow: '0 0 20px rgba(139, 92, 246, 0.7), 0 0 40px rgba(124, 58, 237, 0.5), 0 0 60px rgba(109, 40, 217, 0.3)',
          border: '2px solid rgba(255, 255, 255, 0.2)',
        }}
      >
        <div className="absolute inset-0 rounded-full bg-gradient-to-b from-white/20 to-transparent opacity-30"></div>
        <div className="absolute inset-0 rounded-full border-2 border-white/10"></div>
        <div className="relative z-10">
          { isChatOpen ? <X className="w-6 h-6 text-white" /> :  <Bot className="w-8 h-8 text-white animate-pulse" />}
        </div>
        <div className="absolute inset-0 rounded-full animate-ping opacity-20 bg-indigo-500"></div>
      </button>

      {/* Chat Interface */}
      {isChatOpen && (
        <div 
          ref={chatRef}
          className="absolute bottom-20 right-0 w-[420px] sm:w-[480px] max-w-[90vw] transition-all duration-300 origin-bottom-right"
          style={{
            animation: 'popIn 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards',
          }}
        >
          <div className="relative flex flex-col h-[580px] rounded-3xl bg-gradient-to-br from-zinc-900/90 to-zinc-950/95 border border-zinc-800/80 shadow-2xl backdrop-blur-3xl overflow-hidden">
            
            {/* Header */}
            <div className="flex items-center justify-between px-6 pt-4 pb-3 border-b border-zinc-800/60 bg-zinc-900/30">
              <div className="flex items-center gap-2">
                <div className="w-2.5 h-2.5 rounded-full bg-green-500 animate-pulse"></div>
                <span className="text-sm font-semibold text-zinc-200">nanobot Agent</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 text-xs font-semibold bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 rounded-2xl">
                  Local App
                </span>
                <button 
                  onClick={() => setIsChatOpen(false)}
                  className="p-1.5 rounded-full hover:bg-zinc-800/80 transition-colors"
                >
                  <X className="w-4 h-4 text-zinc-400" />
                </button>
              </div>
            </div>

            {/* Messages Body */}
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
              {messages.map((msg) => (
                <div 
                  key={msg.id} 
                  className={`flex gap-3 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}
                >
                  <div 
                    className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shadow-md ${
                      msg.role === 'user' 
                        ? 'bg-zinc-700 text-zinc-100' 
                        : 'bg-gradient-to-tr from-indigo-600 to-purple-500 text-white'
                    }`}
                  >
                    {msg.role === 'user' ? 'U' : 'N'}
                  </div>

                  <div className={`flex flex-col max-w-[78%] gap-1`}>
                    <div 
                      className={`px-4 py-3 rounded-2xl text-sm leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-indigo-600 text-white rounded-tr-none'
                          : 'bg-zinc-800/70 border border-zinc-800 text-zinc-100 rounded-tl-none shadow-lg'
                      }`}
                    >
                      {/* Text render */}
                      <span className="whitespace-pre-wrap">{msg.content || (isStreaming && msg.id.startsWith('assistant') && !msg.tools?.length ? 'Thinking...' : '')}</span>
                    </div>

                    {/* Tools section */}
                    {msg.tools && msg.tools.length > 0 && (
                      <div className="mt-2 space-y-2">
                        {msg.tools.map((tool, idx) => (
                          <div 
                            key={idx}
                            className="border border-zinc-800/60 rounded-xl bg-zinc-950/40 overflow-hidden"
                          >
                            <button
                              onClick={() => toggleToolExpanded(msg.id, idx)}
                              className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-zinc-400 hover:bg-zinc-800/30 transition-colors"
                            >
                              <div className="flex items-center gap-2">
                                <Terminal className="w-3.5 h-3.5 text-indigo-400" />
                                <span>Using tool: <code className="text-zinc-300 font-semibold">{tool.name}</code></span>
                                {tool.status === 'running' && (
                                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-ping"></span>
                                )}
                              </div>
                              {tool.expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            </button>
                            
                            {tool.expanded && (
                              <div className="px-3 pb-3 pt-1 border-t border-zinc-900 bg-zinc-950 text-[10px] font-mono text-zinc-500 overflow-x-auto max-h-[150px]">
                                {tool.content}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    <span className="text-[10px] text-zinc-500 self-end px-1">{msg.timestamp}</span>
                  </div>
                </div>
              ))}
              
              {/* Active executing tools logs outside messages */}
              {isStreaming && activeTools.some(t => t.status === 'running') && (
                <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-zinc-800/30 border border-zinc-800/50 w-max text-xs text-zinc-400">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-indigo-500"></span>
                  </span>
                  <span>Agent executing tools in background...</span>
                </div>
              )}
              
              <div ref={messagesEndRef} />
            </div>

            {/* Input Section */}
            <div className="relative p-4 border-t border-zinc-800/60 bg-zinc-900/20">
              <textarea
                value={message}
                onChange={handleInputChange}
                onKeyDown={handleKeyDown}
                rows={2}
                disabled={isStreaming}
                className="w-full px-4 py-3 bg-zinc-800/40 border border-zinc-800/80 rounded-2xl outline-none resize-none text-sm leading-relaxed text-zinc-100 placeholder-zinc-500 focus:border-zinc-700 transition-colors"
                placeholder={isStreaming ? 'Agent is working...' : 'Ask nanobot anything, list files, execute shell commands...'}
              />

              {/* Controls Footer */}
              <div className="flex items-center justify-between mt-3 px-1">
                <div className="flex items-center gap-1.5 p-1 bg-zinc-800/40 rounded-xl border border-zinc-800/40">
                  <button className="group relative p-2 bg-transparent border-none rounded-lg cursor-pointer transition-all duration-300 text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800/60">
                    <Paperclip className="w-3.5 h-3.5" />
                    <span className="absolute -top-9 left-1/2 transform -translate-x-1/2 px-2 py-1 bg-zinc-950 text-[10px] rounded whitespace-nowrap opacity-0 transition-opacity pointer-events-none group-hover:opacity-100 border border-zinc-800">
                      Upload
                    </span>
                  </button>
                  <button className="group relative p-2 bg-transparent border-none rounded-lg cursor-pointer transition-all duration-300 text-zinc-500 hover:text-red-400 hover:bg-zinc-800/60">
                    <Link className="w-3.5 h-3.5" />
                    <span className="absolute -top-9 left-1/2 transform -translate-x-1/2 px-2 py-1 bg-zinc-950 text-[10px] rounded whitespace-nowrap opacity-0 transition-opacity pointer-events-none group-hover:opacity-100 border border-zinc-800">
                      Link
                    </span>
                  </button>
                  <button className="group relative p-2 bg-transparent border-none rounded-lg cursor-pointer transition-all duration-300 text-zinc-500 hover:text-green-400 hover:bg-zinc-800/60">
                    <Code className="w-3.5 h-3.5" />
                    <span className="absolute -top-9 left-1/2 transform -translate-x-1/2 px-2 py-1 bg-zinc-950 text-[10px] rounded whitespace-nowrap opacity-0 transition-opacity pointer-events-none group-hover:opacity-100 border border-zinc-800">
                      Code
                    </span>
                  </button>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-[10px] font-medium text-zinc-500">
                    <span>{charCount}</span>/<span>{maxChars}</span>
                  </div>

                  <button 
                    onClick={handleSend}
                    disabled={isStreaming || !message.trim()}
                    className="p-2.5 bg-indigo-600 border-none rounded-xl cursor-pointer text-white shadow-lg hover:bg-indigo-500 disabled:bg-zinc-800 disabled:text-zinc-600 disabled:cursor-not-allowed transition-all duration-200"
                  >
                    {isStreaming ? (
                      <div className="streaming-loader">
                        <div className="streaming-dot"></div>
                        <div className="streaming-dot"></div>
                        <div className="streaming-dot"></div>
                      </div>
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {/* Status Operational Bar */}
              <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-zinc-800/40 text-[10px] text-zinc-500">
                <div className="flex items-center gap-1">
                  <Info className="w-3 h-3" />
                  <span>Press <kbd className="px-1 bg-zinc-800 rounded border border-zinc-700">Enter</kbd> to Send</span>
                </div>
                <div className="flex items-center gap-1">
                  <div className="w-1.5 h-1.5 bg-green-500 rounded-full"></div>
                  <span>Operational</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      
      <style>{`
        @keyframes popIn {
          0% {
            opacity: 0;
            transform: scale(0.8) translateY(20px);
          }
          100% {
            opacity: 1;
            transform: scale(1) translateY(0);
          }
        }
        
        .floating-ai-button:hover {
          transform: scale(1.1) rotate(5deg);
          box-shadow: 0 0 30px rgba(139, 92, 246, 0.9), 0 0 50px rgba(124, 58, 237, 0.7), 0 0 70px rgba(109, 40, 217, 0.5);
        }
      `}</style>
    </div>
  );
};

export { FloatingAiAssistant };
