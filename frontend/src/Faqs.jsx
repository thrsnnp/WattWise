import { useId, useRef, useState } from 'react';
import { ArrowRight, ChevronDown, Search, SearchX, X } from 'lucide-react';
import { FAQ_CATEGORIES, filterFaqs, matchedInAnswer } from './lib/faqs';
import ChatAssistant from './ChatAssistant';
import './lib/UserUI.css';
import './Faqs.css';

const FILTERS = [{ id: 'all', short: 'All' }, ...FAQ_CATEGORIES];

function Question({ item, open, onToggle, go }) {
  const id = useId();
  return (
    <div className={`wwq-item ${open ? 'open' : ''}`}>
      <h3>
        <button
          type="button"
          id={`${id}-q`}
          aria-expanded={open}
          aria-controls={`${id}-a`}
          onClick={onToggle}
        >
          <span>{item.q}</span>
          <ChevronDown size={20} aria-hidden="true"/>
        </button>
      </h3>
      <div id={`${id}-a`} className="wwq-answer" hidden={!open}>
        {item.a.map((part, i) => (Array.isArray(part)
          ? <ul key={i}>{part.map(line => <li key={line}>{line}</li>)}</ul>
          : <p key={i}>{part}</p>))}
        {item.link && (
          <button type="button" className="wwu-link" onClick={() => go(item.link[0])}>
            {item.link[1]} <ArrowRight size={15} aria-hidden="true"/>
          </button>
        )}
      </div>
    </div>
  );
}

export default function Faqs({ go }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [openIds, setOpenIds] = useState(() => new Set());
  const inputRef = useRef(null);

  const shown = filterFaqs(query, category);
  const shownIds = shown.flatMap(c => c.items.map(i => i.id));
  const total = shownIds.length;
  const elsewhere = !total && category !== 'all' && filterFaqs(query).length > 0;

  // Search results open when the match is inside the answer, so it can be seen.
  function search(text) {
    setQuery(text);
    setOpenIds(new Set(matchedInAnswer(text, filterFaqs(text))));
  }

  function clear() {
    search('');
    inputRef.current?.focus();
  }

  function toggle(id) {
    setOpenIds(ids => {
      const next = new Set(ids);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  function setAllShown(open) {
    setOpenIds(ids => {
      const next = new Set(ids);
      shownIds.forEach(id => (open ? next.add(id) : next.delete(id)));
      return next;
    });
  }

  return (
    <>
    <div className="wwu wwq">
      <div className="wwq-tools">
        <div className="wwq-search" role="search">
          <Search size={20} aria-hidden="true"/>
          <input
            ref={inputRef}
            type="text"
            enterKeyHint="search"
            autoComplete="off"
            aria-label="Search questions and answers"
            placeholder="Search questions and answers"
            value={query}
            onChange={e => search(e.target.value)}
            onKeyDown={e => { if (e.key === 'Escape') search(''); }}
          />
          {query && (
            <button type="button" aria-label="Clear search" onClick={clear}><X size={18}/></button>
          )}
        </div>

        <div className="wwq-filters" role="group" aria-label="Filter by category">
          {FILTERS.map(c => (
            <button
              type="button"
              key={c.id}
              aria-pressed={category === c.id}
              onClick={() => setCategory(c.id)}
            >
              {c.short}
            </button>
          ))}
        </div>

        <div className="wwq-bar">
          <p role="status">
            {total} {total === 1 ? 'question' : 'questions'}{query.trim() && ' found'}
          </p>
          <div>
            <button type="button" className="wwu-btn" disabled={shownIds.every(id => openIds.has(id))} onClick={() => setAllShown(true)}>
              Expand all
            </button>
            <button type="button" className="wwu-btn" disabled={!shownIds.some(id => openIds.has(id))} onClick={() => setAllShown(false)}>
              Collapse all
            </button>
          </div>
        </div>
      </div>

      {shown.map(c => (
        <section key={c.id} className="wwq-section" aria-labelledby={`faq-${c.id}`}>
          <h2 id={`faq-${c.id}`}>{c.title}</h2>
          <div className="wwq-list">
            {c.items.map(item => (
              <Question
                key={item.id}
                item={item}
                open={openIds.has(item.id)}
                onToggle={() => toggle(item.id)}
                go={go}
              />
            ))}
          </div>
        </section>
      ))}

      {!total && (
        <section className="wwu-card wwq-empty">
          <SearchX size={34} aria-hidden="true"/>
          <h2>No questions match “{query.trim()}”</h2>
          <p>
            {elsewhere
              ? 'There are matches in other categories.'
              : 'Try fewer words or a simpler one, such as “bill”, “rate” or “budget”.'}
          </p>
          {elsewhere
            ? <button type="button" className="wwu-btn primary" onClick={() => setCategory('all')}>Search all categories</button>
            : <button type="button" className="wwu-btn primary" onClick={() => { setCategory('all'); clear(); }}>Show all questions</button>}
        </section>
      )}
    </div>
    <ChatAssistant/>
    </>
  );
}
