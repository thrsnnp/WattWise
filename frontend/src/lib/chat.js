// Talking to the WattWise AI Assistant, and reading the Markdown it answers with.
// No API key here: the backend holds it.

export const MAX_QUESTION = 600;
const HISTORY = 6; // earlier messages sent with a question; the backend enforces its own limit
const TIMEOUT = 60000; // the backend can take a while to wake up on Render

const FALLBACK = 'The assistant could not be reached. Check your connection and try again.';

// Only finished exchanges are sent as context: a failed question has no answer to go with it.
export function historyFor(messages) {
  const done = [];
  for (let i = 0; i < messages.length - 1; i++) {
    if (messages[i].role === 'user' && messages[i + 1].role === 'assistant') done.push(messages[i], messages[i + 1]);
  }
  return done.slice(-HISTORY).map(({ role, content }) => ({ role, content: content.slice(0, 6000) }));
}

export async function askAssistant(message, history, signal) {
  const timeout = AbortSignal.timeout(TIMEOUT);
  let response;
  try {
    response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, history }),
      signal: AbortSignal.any([signal, timeout])
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new Error(timeout.aborted ? 'The answer took too long. Please try again.' : FALLBACK, { cause: error });
  }
  const data = await response.json().catch(() => null);
  if (response.ok && typeof data?.reply === 'string') return data;
  throw new Error(typeof data?.detail?.message === 'string' ? data.detail.message : FALLBACK);
}

// ---- Markdown -----------------------------------------------------------------
// A small reader for what the assistant writes: paragraphs, lists, bold, italic and code.
// It returns plain data that React renders as text, so HTML in an answer is only ever
// shown as characters. Links are shown as their text and can't be followed.

export function parseInline(text) {
  const parts = [];
  const pattern = /`([^`]+)`|\*\*(?=\S)([\s\S]*?\S)\*\*|__(?=\S)([\s\S]*?\S)__|(?<![\w*])\*(?=[^\s*])([^*]*[^\s*])\*(?![\w*])|(?<!\w)_(?=[^\s_])([^_]*[^\s_])_(?!\w)|!?\[([^\]]*)\]\([^)\s]*\)/g;
  let last = 0;
  for (const m of text.matchAll(pattern)) {
    if (m.index > last) parts.push({ type: 'text', text: text.slice(last, m.index) });
    if (m[1] !== undefined) parts.push({ type: 'code', text: m[1] });
    else if (m[2] ?? m[3]) parts.push({ type: 'strong', children: parseInline(m[2] ?? m[3]) });
    else if (m[4] ?? m[5]) parts.push({ type: 'em', children: parseInline(m[4] ?? m[5]) });
    else if (m[6]) parts.push({ type: 'text', text: m[6] });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ type: 'text', text: text.slice(last) });
  return parts;
}

export function parseMarkdown(text) {
  const blocks = [];
  let open = null;
  const add = (type, extra) => { open = { type, ...extra }; blocks.push(open); return open; };

  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (open?.type === 'pre') {
      if (/^\s*```/.test(line)) open = null;
      else open.text += (open.text && '\n') + line;
      continue;
    }
    if (/^\s*```/.test(line)) { add('pre', { text: '' }); continue; }
    if (!line.trim()) { if (open?.type !== 'list') open = null; else open.gap = true; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { open = null; continue; }

    const heading = line.match(/^\s{0,3}#{1,6}\s+(.+?)\s*#*$/);
    if (heading) { add('heading', { text: heading[1] }); open = null; continue; }

    const item = line.match(/^(\s*)(?:[-*+•]|(\d{1,3})[.)])\s+(.*)$/);
    if (item) {
      const ordered = item[2] !== undefined;
      const nested = item[1].length >= 2;
      if (open?.type !== 'list' || (!nested && open.ordered !== ordered)) {
        add('list', { ordered, start: ordered ? Number(item[2]) : undefined, items: [] });
      }
      open.gap = false;
      open.items.push({ text: item[3], nested: nested && open.items.length > 0 });
      continue;
    }
    if (open?.type === 'list' && (!open.gap || /^\s{2,}/.test(line))) {
      open.items.at(-1).text += '\n' + line.trim();
      open.gap = false;
    } else if (open?.type === 'paragraph') {
      open.text += '\n' + line.trim();
    } else {
      add('paragraph', { text: line.trim() });
    }
  }
  return blocks;
}
