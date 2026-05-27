import React, { useState, useEffect } from 'react';
import { X, Sun, Moon, Brain, ScrollText, Trash2 } from 'lucide-react';

export interface AppSettings {
  theme: 'dark' | 'light';
  memories: string[];
  customRules: string;
  modelTemperature: number;
  streamResponses: boolean;
  showToolCalls: boolean;
}

const defaultSettings: AppSettings = {
  theme: 'dark',
  memories: [],
  customRules: '',
  modelTemperature: 0.7,
  streamResponses: true,
  showToolCalls: true,
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem('nanobot-settings');
    if (raw) return { ...defaultSettings, ...JSON.parse(raw) };
  } catch { /* ignore */ }
  return { ...defaultSettings };
}

export function saveSettings(s: AppSettings) {
  localStorage.setItem('nanobot-settings', JSON.stringify(s));
}

type SettingsTab = 'general' | 'memories' | 'rules';

interface SettingsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  onSettingsChange: (s: AppSettings) => void;
}

const SettingsPanel: React.FC<SettingsPanelProps> = ({ isOpen, onClose, settings, onSettingsChange }) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('general');
  const [newMemory, setNewMemory] = useState('');
  const [rulesText, setRulesText] = useState(settings.customRules);

  useEffect(() => {
    setRulesText(settings.customRules);
  }, [settings.customRules]);

  if (!isOpen) return null;

  const update = (patch: Partial<AppSettings>) => {
    const updated = { ...settings, ...patch };
    onSettingsChange(updated);
    saveSettings(updated);
  };

  const addMemory = () => {
    if (!newMemory.trim()) return;
    update({ memories: [...settings.memories, newMemory.trim()] });
    setNewMemory('');
  };

  const removeMemory = (idx: number) => {
    update({ memories: settings.memories.filter((_, i) => i !== idx) });
  };

  const saveRules = () => {
    update({ customRules: rulesText });
  };

  const tabs: { key: SettingsTab; label: string; icon: React.ReactNode }[] = [
    { key: 'general', label: 'General', icon: <Sun style={{ width: 16, height: 16 }} /> },
    { key: 'memories', label: 'Memory', icon: <Brain style={{ width: 16, height: 16 }} /> },
    { key: 'rules', label: 'Custom rules', icon: <ScrollText style={{ width: 16, height: 16 }} /> },
  ];

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 100,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)',
      animation: 'fadeIn 0.15s ease-out',
    }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{
        width: '560px', maxWidth: '92vw', maxHeight: '80vh',
        background: 'var(--bg-elevated)',
        border: '1px solid var(--border-primary)',
        borderRadius: '16px',
        display: 'flex', flexDirection: 'column',
        overflow: 'hidden',
        animation: 'slideUp 0.2s ease-out',
      }}>
        {/* Header */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '16px 20px',
          borderBottom: '1px solid var(--border-primary)',
        }}>
          <h2 style={{ fontSize: '0.9375rem', fontWeight: 600, color: 'var(--text-primary)' }}>Settings</h2>
          <button onClick={onClose} style={{
            background: 'none', border: 'none', cursor: 'pointer',
            color: 'var(--text-muted)', padding: '4px',
            borderRadius: '6px', display: 'flex',
            transition: 'color 0.12s',
          }}
          onMouseEnter={(e) => e.currentTarget.style.color = 'var(--text-primary)'}
          onMouseLeave={(e) => e.currentTarget.style.color = 'var(--text-muted)'}
          >
            <X style={{ width: 18, height: 18 }} />
          </button>
        </div>

        <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
          {/* Tab sidebar */}
          <div style={{
            width: '170px', borderRight: '1px solid var(--border-primary)',
            padding: '8px', display: 'flex', flexDirection: 'column', gap: '2px',
            flexShrink: 0,
          }}>
            {tabs.map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                style={{
                  display: 'flex', alignItems: 'center', gap: '8px',
                  padding: '8px 10px', borderRadius: '8px',
                  background: activeTab === tab.key ? 'var(--bg-hover)' : 'transparent',
                  border: 'none', cursor: 'pointer',
                  color: activeTab === tab.key ? 'var(--text-primary)' : 'var(--text-muted)',
                  fontSize: '0.8125rem', fontWeight: activeTab === tab.key ? 500 : 400,
                  fontFamily: 'var(--font-sans)',
                  transition: 'all 0.12s', textAlign: 'left', width: '100%',
                }}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>

          {/* Tab content */}
          <div style={{ flex: 1, padding: '20px', overflowY: 'auto' }}>
            {activeTab === 'general' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                {/* Theme */}
                <div>
                  <label style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-primary)', display: 'block', marginBottom: '8px' }}>
                    Theme
                  </label>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    {(['dark', 'light'] as const).map(t => (
                      <button
                        key={t}
                        onClick={() => update({ theme: t })}
                        style={{
                          flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                          padding: '10px', borderRadius: '8px',
                          border: `1px solid ${settings.theme === t ? 'var(--accent-blue)' : 'var(--border-primary)'}`,
                          background: settings.theme === t ? 'var(--accent-subtle)' : 'transparent',
                          color: settings.theme === t ? 'var(--accent-blue)' : 'var(--text-muted)',
                          cursor: 'pointer', fontSize: '0.8125rem', fontWeight: 500,
                          fontFamily: 'var(--font-sans)', transition: 'all 0.12s',
                        }}
                      >
                        {t === 'dark' ? <Moon style={{ width: 14, height: 14 }} /> : <Sun style={{ width: 14, height: 14 }} />}
                        {t.charAt(0).toUpperCase() + t.slice(1)}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Show tool calls */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div>
                    <div style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-primary)' }}>Show tool executions</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>Display agent tool calls in conversation</div>
                  </div>
                  <button
                    onClick={() => update({ showToolCalls: !settings.showToolCalls })}
                    style={{
                      width: '40px', height: '22px', borderRadius: '11px',
                      border: 'none', cursor: 'pointer', padding: '2px',
                      background: settings.showToolCalls ? 'var(--accent-blue)' : 'var(--border-primary)',
                      transition: 'background 0.15s', position: 'relative',
                    }}
                  >
                    <div style={{
                      width: '18px', height: '18px', borderRadius: '50%',
                      background: 'white',
                      transition: 'transform 0.15s',
                      transform: settings.showToolCalls ? 'translateX(18px)' : 'translateX(0)',
                    }} />
                  </button>
                </div>

                {/* Stream responses */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div>
                    <div style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-primary)' }}>Stream responses</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>Show tokens as they arrive</div>
                  </div>
                  <button
                    onClick={() => update({ streamResponses: !settings.streamResponses })}
                    style={{
                      width: '40px', height: '22px', borderRadius: '11px',
                      border: 'none', cursor: 'pointer', padding: '2px',
                      background: settings.streamResponses ? 'var(--accent-blue)' : 'var(--border-primary)',
                      transition: 'background 0.15s', position: 'relative',
                    }}
                  >
                    <div style={{
                      width: '18px', height: '18px', borderRadius: '50%',
                      background: 'white',
                      transition: 'transform 0.15s',
                      transform: settings.streamResponses ? 'translateX(18px)' : 'translateX(0)',
                    }} />
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'memories' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div>
                  <div style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-primary)', marginBottom: '4px' }}>Memory</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '12px' }}>
                    Facts nanobot remembers about you across sessions. These are sent as context with every message.
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '8px' }}>
                  <input
                    value={newMemory}
                    onChange={(e) => setNewMemory(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') addMemory(); }}
                    placeholder="e.g., I prefer Python over JavaScript"
                    style={{
                      flex: 1, padding: '8px 12px', borderRadius: '8px',
                      border: '1px solid var(--border-primary)',
                      background: 'var(--bg-input, var(--bg-surface))',
                      color: 'var(--text-primary)', fontSize: '0.8125rem',
                      fontFamily: 'var(--font-sans)', outline: 'none',
                    }}
                  />
                  <button
                    onClick={addMemory}
                    style={{
                      padding: '8px 14px', borderRadius: '8px',
                      background: 'var(--accent-blue)', color: 'white',
                      border: 'none', cursor: 'pointer',
                      fontSize: '0.8125rem', fontWeight: 500,
                      fontFamily: 'var(--font-sans)',
                    }}
                  >
                    Add
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {settings.memories.length === 0 && (
                    <div style={{ fontSize: '0.8125rem', color: 'var(--text-faint)', padding: '20px 0', textAlign: 'center' }}>
                      No memories saved yet.
                    </div>
                  )}
                  {settings.memories.map((mem, idx) => (
                    <div key={idx} style={{
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                      padding: '8px 12px', borderRadius: '8px',
                      background: 'var(--bg-surface)',
                      border: '1px solid var(--border-subtle)',
                    }}>
                      <span style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', flex: 1 }}>{mem}</span>
                      <button
                        onClick={() => removeMemory(idx)}
                        style={{
                          background: 'none', border: 'none', cursor: 'pointer',
                          color: 'var(--text-faint)', padding: '2px', display: 'flex',
                          transition: 'color 0.12s',
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.color = '#ef4444'}
                        onMouseLeave={(e) => e.currentTarget.style.color = 'var(--text-faint)'}
                      >
                        <Trash2 style={{ width: 14, height: 14 }} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'rules' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div>
                  <div style={{ fontSize: '0.8125rem', fontWeight: 500, color: 'var(--text-primary)', marginBottom: '4px' }}>Custom instructions</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '12px' }}>
                    Set rules the agent should always follow. These override default behavior and apply to every conversation.
                  </div>
                </div>

                <textarea
                  value={rulesText}
                  onChange={(e) => setRulesText(e.target.value)}
                  rows={8}
                  placeholder={"e.g.,\n- Always respond in concise bullet points\n- Use TypeScript for all code examples\n- Prefer functional programming patterns"}
                  style={{
                    width: '100%', padding: '12px', borderRadius: '8px',
                    border: '1px solid var(--border-primary)',
                    background: 'var(--bg-input, var(--bg-surface))',
                    color: 'var(--text-primary)', fontSize: '0.8125rem',
                    fontFamily: 'var(--font-sans)', outline: 'none',
                    resize: 'vertical', lineHeight: '1.5',
                  }}
                />

                <button
                  onClick={saveRules}
                  style={{
                    alignSelf: 'flex-end', padding: '8px 16px', borderRadius: '8px',
                    background: 'var(--accent-blue)', color: 'white',
                    border: 'none', cursor: 'pointer',
                    fontSize: '0.8125rem', fontWeight: 500,
                    fontFamily: 'var(--font-sans)',
                  }}
                >
                  Save rules
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export { SettingsPanel };
