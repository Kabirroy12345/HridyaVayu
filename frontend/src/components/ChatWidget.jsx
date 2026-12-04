import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Loader2,
  MessageCircle,
  RotateCcw,
  Send,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { api } from '../api';

const SAFE_LINK_PROTOCOLS = ['http:', 'https:', 'mailto:'];

function isSafeHref(href) {
  if (!href || typeof href !== 'string') return false;
  if (href.startsWith('/') || href.startsWith('#')) return true;
  try {
    const url = new URL(href, 'https://localhost');
    return SAFE_LINK_PROTOCOLS.includes(url.protocol);
  } catch {
    return false;
  }
}

const MARKDOWN_COMPONENTS = {
  a: ({ href, children, node: _node, ...props }) => {
    if (!isSafeHref(href)) {
      return <span>{children}</span>;
    }
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" {...props}>
        {children}
      </a>
    );
  },
};

const SUGGESTED_QUESTIONS = [
  'What is asthma?',
  'What are common asthma triggers?',
  'What is PM2.5 and how does it affect asthma?',
  'Rescue vs. controller inhalers?',
];

const WELCOME_MESSAGE = {
  role: 'assistant',
  content:
    'Hello! I am the HridyaVayu Asthma Education Assistant. Ask me general questions about asthma, triggers, air quality (like PM2.5), or inhalers.',
};

const MAX_CONTEXT_MESSAGES = 10;
const MAX_INPUT_LENGTH = 1000;

export function ChatWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([WELCOME_MESSAGE]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (isOpen && messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isLoading, isOpen]);

  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isOpen]);

  const handleClear = () => {
    setMessages([WELCOME_MESSAGE]);
    setError('');
    setInput('');
  };

  const sendMessage = async (textToSend) => {
    const trimmed = (textToSend ?? input).trim();
    if (!trimmed || isLoading) return;

    if (trimmed.length > MAX_INPUT_LENGTH) {
      setError(`Please keep your message under ${MAX_INPUT_LENGTH} characters.`);
      return;
    }

    const userMsg = { role: 'user', content: trimmed };
    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInput('');
    setError('');
    setIsLoading(true);

    // Send only user/assistant turns (excluding the static welcome message if it's first)
    const apiPayload = nextMessages
      .filter((m, idx) => !(idx === 0 && m === WELCOME_MESSAGE))
      .slice(-MAX_CONTEXT_MESSAGES)
      .map(({ role, content }) => ({ role, content }));

    try {
      const res = await api.sendChatMessage(apiPayload);
      if (res && res.reply) {
        setMessages((prev) => [...prev, { role: 'assistant', content: res.reply }]);
      } else {
        setError('Received an unexpected response. Please try again.');
      }
    } catch (err) {
      setError(err?.message || 'Unable to reach the AI assistant right now. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const showSuggestions = messages.length <= 1 && !isLoading;

  return (
    <div className="hv-chat-root">
      {isOpen && (
        <section
          className="hv-chat-panel"
          role="dialog"
          aria-label="Asthma Education AI Assistant"
        >
          <header className="hv-chat-header">
            <div className="hv-chat-header-title">
              <div className="hv-chat-avatar">
                <Bot size={18} />
              </div>
              <div>
                <h3>Asthma Info Assistant</h3>
                <span>General Educational Guide</span>
              </div>
            </div>
            <div className="hv-chat-header-actions">
              <button
                type="button"
                className="hv-chat-icon-btn"
                onClick={handleClear}
                title="Clear conversation"
                aria-label="Clear conversation"
                disabled={isLoading}
              >
                <RotateCcw size={16} />
              </button>
              <button
                type="button"
                className="hv-chat-icon-btn"
                onClick={() => setIsOpen(false)}
                title="Close chat"
                aria-label="Close chat"
              >
                <X size={18} />
              </button>
            </div>
          </header>

          <div className="hv-chat-disclaimer">
            <AlertTriangle size={14} className="hv-chat-disclaimer-icon" />
            <p>
              This AI assistant provides general educational information about asthma. It does not
              provide medical diagnoses or treatment advice. Consult a qualified healthcare
              professional for personal medical guidance. Do not enter personal identifiers or
              sensitive medical information.
            </p>
          </div>

          <div className="hv-chat-messages">
            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={`hv-chat-msg ${msg.role === 'user' ? 'hv-chat-msg-user' : 'hv-chat-msg-assistant'}`}
              >
                <div className="hv-chat-msg-icon" aria-hidden="true">
                  {msg.role === 'user' ? <User size={14} /> : <Sparkles size={14} />}
                </div>
                {msg.role === 'assistant' ? (
                  <div className="hv-chat-bubble hv-chat-markdown">
                    <ReactMarkdown remarkPlugins={[remarkGfm]} components={MARKDOWN_COMPONENTS}>
                      {msg.content}
                    </ReactMarkdown>
                  </div>
                ) : (
                  <div className="hv-chat-bubble">{msg.content}</div>
                )}
              </div>
            ))}

            {isLoading && (
              <div className="hv-chat-msg hv-chat-msg-assistant">
                <div className="hv-chat-msg-icon" aria-hidden="true">
                  <Sparkles size={14} />
                </div>
                <div className="hv-chat-bubble hv-chat-loading">
                  <Loader2 size={15} className="hv-spin" />
                  <span>Thinking...</span>
                </div>
              </div>
            )}

            {error && (
              <div className="hv-chat-error" role="alert">
                {error}
              </div>
            )}

            {showSuggestions && (
              <div className="hv-chat-suggestions">
                <span className="hv-chat-suggestions-label">Suggested questions:</span>
                <div className="hv-chat-chips">
                  {SUGGESTED_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      className="hv-chat-chip"
                      onClick={() => sendMessage(q)}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          <form
            className="hv-chat-input-area"
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
          >
            <textarea
              ref={inputRef}
              className="hv-chat-textarea"
              rows={1}
              maxLength={MAX_INPUT_LENGTH}
              placeholder="Ask a general question about asthma..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isLoading}
            />
            <button
              type="submit"
              className="hv-chat-send-btn"
              disabled={!input.trim() || isLoading}
              aria-label="Send message"
            >
              <Send size={16} />
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        className="hv-chat-fab"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label={isOpen ? 'Close asthma assistant' : 'Open asthma assistant'}
        title="Asthma Info Assistant"
      >
        {isOpen ? <X size={22} /> : <MessageCircle size={22} />}
      </button>
    </div>
  );
}
