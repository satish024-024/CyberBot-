import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { Copy, Check } from 'lucide-react';

const CopyButton = ({ text }: { text: string }) => {
  const [copied, setCopied] = React.useState(false);
  const handleCopy = () => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <button
      onClick={handleCopy}
      style={{
        position: 'absolute',
        top: '8px',
        right: '8px',
        background: 'rgba(255,255,255,0.06)',
        border: '1px solid rgba(255,255,255,0.1)',
        borderRadius: '5px',
        padding: '4px 6px',
        cursor: 'pointer',
        color: copied ? '#22c55e' : '#a1a1aa',
        display: 'flex',
        alignItems: 'center',
        gap: '4px',
        fontSize: '0.6875rem',
        transition: 'all 0.15s',
      }}
    >
      {copied ? <Check style={{ width: 12, height: 12 }} /> : <Copy style={{ width: 12, height: 12 }} />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
};

interface MarkdownRendererProps {
  content: string;
}

const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({ content }) => {
  return (
    <div className="markdown-body">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          code(props: any) {
            const { className, children, ...rest } = props;
            const match = /language-(\w+)/.exec(className || '');
            const codeString = String(children).replace(/\n$/, '');
            
            if (match) {
              return (
                <div style={{ position: 'relative', margin: '10px 0' }}>
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '6px 12px',
                    background: '#1a1a1a',
                    borderRadius: '8px 8px 0 0',
                    borderBottom: '1px solid #262626',
                    fontSize: '0.6875rem',
                    color: '#71717a',
                    fontFamily: 'var(--font-mono)',
                  }}>
                    {match[1]}
                  </div>
                  <CopyButton text={codeString} />
                  <SyntaxHighlighter
                    style={oneDark}
                    language={match[1]}
                    PreTag="div"
                    customStyle={{
                      margin: 0,
                      padding: '14px',
                      borderRadius: '0 0 8px 8px',
                      fontSize: '0.8125rem',
                      lineHeight: '1.6',
                      background: '#111111',
                      border: 'none',
                    }}
                  >
                    {codeString}
                  </SyntaxHighlighter>
                </div>
              );
            }
            
            return (
              <code className="inline-code" {...rest}>
                {children}
              </code>
            );
          },
          p({ children }) {
            return <p style={{ marginBottom: '8px', lineHeight: '1.6' }}>{children}</p>;
          },
          ul({ children }) {
            return <ul style={{ paddingLeft: '20px', marginBottom: '8px' }}>{children}</ul>;
          },
          ol({ children }) {
            return <ol style={{ paddingLeft: '20px', marginBottom: '8px' }}>{children}</ol>;
          },
          li({ children }) {
            return <li style={{ marginBottom: '4px', lineHeight: '1.55' }}>{children}</li>;
          },
          h1({ children }) {
            return <h1 style={{ fontSize: '1.25rem', fontWeight: 600, marginBottom: '8px', marginTop: '16px' }}>{children}</h1>;
          },
          h2({ children }) {
            return <h2 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '6px', marginTop: '14px' }}>{children}</h2>;
          },
          h3({ children }) {
            return <h3 style={{ fontSize: '1rem', fontWeight: 600, marginBottom: '6px', marginTop: '12px' }}>{children}</h3>;
          },
          strong({ children }) {
            return <strong style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{children}</strong>;
          },
          blockquote({ children }) {
            return (
              <blockquote style={{
                borderLeft: '3px solid var(--accent)',
                paddingLeft: '12px',
                margin: '8px 0',
                color: 'var(--text-secondary)',
                fontStyle: 'italic',
              }}>
                {children}
              </blockquote>
            );
          },
          table({ children }) {
            return (
              <div style={{ overflowX: 'auto', margin: '8px 0' }}>
                <table style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: '0.8125rem',
                }}>
                  {children}
                </table>
              </div>
            );
          },
          th({ children }) {
            return (
              <th style={{
                textAlign: 'left',
                padding: '8px 12px',
                borderBottom: '2px solid var(--border-primary)',
                fontWeight: 600,
                fontSize: '0.75rem',
                color: 'var(--text-secondary)',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}>
                {children}
              </th>
            );
          },
          td({ children }) {
            return (
              <td style={{
                padding: '6px 12px',
                borderBottom: '1px solid var(--border-subtle)',
              }}>
                {children}
              </td>
            );
          },
          hr() {
            return <hr style={{ border: 'none', borderTop: '1px solid var(--border-primary)', margin: '14px 0' }} />;
          },
          a({ href, children }) {
            return (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: 'var(--accent)', textDecoration: 'none' }}
                onMouseEnter={(e) => e.currentTarget.style.textDecoration = 'underline'}
                onMouseLeave={(e) => e.currentTarget.style.textDecoration = 'none'}
              >
                {children}
              </a>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
};

export { MarkdownRenderer };
