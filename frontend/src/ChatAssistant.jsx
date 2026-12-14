import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Minus, RotateCcw, SendHorizontal, Trash2, X, Zap } from 'lucide-react';
import { MAX_QUESTION, askAssistant, historyFor, parseInline, parseMarkdown } from './lib/chat';
import './ChatAssistant.css';

const NAME = 'WattWise AI Assistant';
const WELCOME = 'Hi! I’m the WattWise AI Assistant. How can I help you understand your electricity rates, energy consumption, or electricity expenses today?';
const STARTERS = [
  'How does WattWise predict electricity rates?',
  'Why is my electricity bill increasing?',
  'How can I reduce my electricity expenses?',
  'How much electricity does my appliance consume?',
  'What is the predicted electricity rate for VECO?',
  'How does the Budget Planner work?'
];

// Kept in memory only, so opening another page and coming back keeps the conversation.
// Refreshing the page or signing out (which reloads it) clears it.
const session = { messages: [], view: 'closed' };
let nextId = 1;

function Inline({ text }) {
  const draw = parts => parts.map((p, i) => {
    if (p.type === 'strong') return <strong key={i}>{draw(p.children)}</strong>;
    if (p.type === 'em') return <em key={i}>{draw(p.children)}</em>;
    if (p.type === 'code') return <code key={i}>{p.text}</code>;
    return p.text;
  });
  return draw(parseInline(text));
}

function Markdown({ text }) {
  return parseMarkdown(text).map((b, i) => {
    if (b.type === 'pre') return <pre key={i}>{b.text}</pre>;
    if (b.type === 'heading') return <p key={i}><strong><Inline text={b.text}/></strong></p>;
    if (b.type === 'list') {
      const List = b.ordered ? 'ol' : 'ul';
      return (
        <List key={i} start={b.start}>
          {b.items.map((item, j) => <li key={j} className={item.nested ? 'nested' : undefined}><Inline text={item.text}/></li>)}
        </List>
      );
    }
    return <p key={i}><Inline text={b.text}/></p>;
  });
}

export default function ChatAssistant() {
  const [view, setView] = useState(session.view); // closed | open | minimized
  const [messages, setMessages] = useState(session.messages);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(null);
  const log = useRef(null);
  const input = useRef(null);
  const launcher = useRef(null);
  const moveFocus = useRef(false);

  useEffect(() => { session.messages = messages; session.view = view; }, [messages, view]);
  useEffect(() => () => request.current?.abort(), []);

  // Keep the newest message in view. A long answer is shown from its first line.
  useLayoutEffect(() => {
    const box = log.current;
    if (!box || view !== 'open') return;
    const last = box.lastElementChild;
    box.scrollTop = messages.length ? last.offsetTop - 12 : 0;
  }, [messages, busy, error, view]);

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    // On touch screens, focusing the box would open the keyboard over the conversation.
    if (view === 'open' && window.matchMedia('(pointer: fine)').matches) input.current?.focus();
    if (view !== 'open') launcher.current?.focus();
  }, [view]);

  // Grow the box with the text, up to the limit set in the stylesheet.
  useLayoutEffect(() => {
    const box = input.current;
    if (!box) return;
    box.style.height = 'auto';
    box.style.height = `${box.scrollHeight + 2}px`;
  }, [draft, view]);

  // Stay above the on-screen keyboard.
  const frame = useRef(null);
  useEffect(() => {
    const screen = window.visualViewport;
    if (!screen || view !== 'open') return;
    function fit() {
      const covered = screen.scale > 1.01 ? 0 : Math.max(0, window.innerHeight - screen.height - screen.offsetTop);
      frame.current?.classList.toggle('keyboard', covered > 120);
      frame.current?.style.setProperty('--covered', `${covered}px`);
    }
    fit();
    screen.addEventListener('resize', fit);
    screen.addEventListener('scroll', fit);
    return () => {
      screen.removeEventListener('resize', fit);
      screen.removeEventListener('scroll', fit);
    };
  }, [view]);

  function show(next) {
    moveFocus.current = true;
    setView(next);
  }

  // `list` ends with the question being asked.
  async function answer(list) {
    if (request.current) return; // one question at a time
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    try {
      const data = await askAssistant(list.at(-1).content, historyFor(list.slice(0, -1)), controller.signal);
      if (controller.signal.aborted) return;
      setMessages([...list, { id: nextId++, role: 'assistant', content: data.reply, truncated: data.truncated }]);
    } catch (e) {
      if (!controller.signal.aborted) setError(e.message);
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  function ask(text) {
    const content = text.trim();
    if (!content || request.current) return;
    // A question that failed is replaced by the new one.
    const kept = messages.at(-1)?.role === 'user' ? messages.slice(0, -1) : messages;
    const list = [...kept, { id: nextId++, role: 'user', content }];
    setMessages(list);
    setDraft('');
    answer(list);
  }

  function clear() {
    request.current?.abort();
    request.current = null;
    setBusy(false);
    setError('');
    setMessages([]);
    input.current?.focus();
  }

  if (view === 'closed') {
    return (
      <button ref={launcher} type="button" className="wwc-bubble" aria-label={`Chat with the ${NAME}`} onClick={() => show('open')}>
        <ChatIcon/>
        <span>Ask WattWise AI</span>
      </button>
    );
  }

  if (view === 'minimized') {
    return (
      <div className="wwc-bar">
        <button ref={launcher} type="button" className="wwc-bar-open" aria-label={`Open ${NAME}`} onClick={() => show('open')}>
          <i className="wwc-avatar"><Zap size={16} fill="currentColor" aria-hidden="true"/></i>
          <span>{NAME}</span>
        </button>
        <button type="button" aria-label="Close chat" onClick={() => show('closed')}><X size={18}/></button>
      </div>
    );
  }

  return (
    <section
      ref={frame}
      className="wwc"
      role="dialog"
      aria-label={NAME}
      onKeyDown={e => { if (e.key === 'Escape') show('minimized'); }}
    >
      <header className="wwc-head">
        <i className="wwc-avatar"><Zap size={19} fill="currentColor" aria-hidden="true"/></i>
        <div>
          <h2>{NAME}</h2>
          <p>AI answers can be wrong</p>
        </div>
        <button type="button" title="Clear conversation" aria-label="Clear conversation" disabled={!messages.length} onClick={clear}><Trash2 size={18}/></button>
        <button type="button" title="Minimize" aria-label="Minimize chat" onClick={() => show('minimized')}><Minus size={20}/></button>
        <button type="button" title="Close" aria-label="Close chat" onClick={() => show('closed')}><X size={20}/></button>
      </header>

      <div className="wwc-log" ref={log} role="log" aria-live="polite" aria-label="Conversation" tabIndex={0}>
        <div className="wwc-msg assistant"><p>{WELCOME}</p></div>
        {!messages.length && (
          <div className="wwc-starters" role="group" aria-label="Suggested questions">
            {STARTERS.map(q => <button type="button" key={q} onClick={() => ask(q)}>{q}</button>)}
          </div>
        )}
        {messages.map(m => (
          <div key={m.id} className={`wwc-msg ${m.role}`}>
            <span className="wwc-sr">{m.role === 'user' ? 'You said:' : 'Assistant said:'}</span>
            {m.role === 'user' ? <p>{m.content}</p> : <Markdown text={m.content}/>}
            {m.truncated && <p className="wwc-cut">This answer was cut short. Ask for a shorter version or a smaller part of it.</p>}
          </div>
        ))}
        {busy && (
          <div className="wwc-msg assistant wwc-typing">
            <span className="wwc-sr">The assistant is writing an answer.</span>
            <i/><i/><i/>
          </div>
        )}
        {error && (
          <div className="wwc-error" role="alert">
            <p>{error}</p>
            <button type="button" onClick={() => answer(messages)}><RotateCcw size={15} aria-hidden="true"/> Try again</button>
          </div>
        )}
      </div>

      <form className="wwc-form" onSubmit={e => { e.preventDefault(); ask(draft); }}>
        <textarea
          ref={input}
          rows={1}
          maxLength={MAX_QUESTION}
          value={draft}
          placeholder="Ask in English or Bisaya"
          aria-label="Your question"
          aria-describedby="wwc-note"
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => {
            // Enter also confirms a word in some keyboards; that must not send.
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              ask(draft);
            }
          }}
        />
        <button type="submit" aria-label="Send" disabled={busy || !draft.trim()}><SendHorizontal size={20}/></button>
        <p id="wwc-note">
          {draft.length > MAX_QUESTION - 100
            ? `${MAX_QUESTION - draft.length} characters left`
            : 'Messages go to an outside AI service. Leave out personal details.'}
        </p>
      </form>
    </section>
  );
}

// A speech bubble holding the WattWise bolt.
function ChatIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
      <path d="M14 3C7.4 3 2.5 7.6 2.5 13.4c0 3 1.3 5.700 3.500 7.600v4.200l4-2.100c1.300.4 2.600.6 4 .6 6.600 0 11.500-4.500 11.500-10.300S20.600 3 14 3Z" fill="white"/>
      <path d="M15.300 7.400 9 14.700h4.200l-.8 5 6.400-7.400h-4.300l.8-4.900Z" fill="#103bb8"/>
    </svg>
  );
}
