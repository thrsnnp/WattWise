import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { askAssistant, historyFor, parseInline, parseMarkdown } from '../src/lib/chat.js';

const flat = parts => parts.map(p => (p.children ? flat(p.children) : p.text)).join('');

describe('assistant Markdown', () => {
  it('reads paragraphs, lists, bold, italic and code', () => {
    const blocks = parseMarkdown('Hi **there**\n\n- one\n- *two*\n  more\n\n1. a\n\n2. b\n\nEnd `x`');
    assert.deepEqual(blocks.map(b => b.type), ['paragraph', 'list', 'list', 'paragraph']);
    assert.deepEqual(blocks[1].items.map(i => i.text), ['one', '*two*\nmore']);
    assert.equal(blocks[2].items.length, 2);
    assert.equal(parseInline('Hi **there**')[1].type, 'strong');
  });

  it('keeps multiplication signs and snake_case as they are', () => {
    for (const text of ['900 * 8 * 30', '2*3*4', 'CEBECO_II and BOHECO_I', '5 ** 2', '₱15.69 × 10']) {
      assert.deepEqual(parseInline(text), [{ type: 'text', text }]);
    }
  });

  it('never produces links or HTML, only text', () => {
    assert.deepEqual(parseInline('[click](javascript:alert(1))')[0], { type: 'text', text: 'click' });
    assert.equal(flat(parseInline('![x](https://evil.example/a.png)')), 'x');
    const html = '<img src=x onerror=alert(1)><script>alert(1)</script>';
    assert.deepEqual(parseMarkdown(html), [{ type: 'paragraph', text: html }]);
    assert.deepEqual(parseInline(html), [{ type: 'text', text: html }]);
  });

  it('copes with unfinished or hostile text quickly', () => {
    assert.equal(parseMarkdown('```\ncode').at(-1).text, 'code');
    const start = performance.now();
    for (const t of ['*', '_', '`', '[', '**a', '__', '# ', '- ']) { const s = t.repeat(3000); parseMarkdown(s).forEach(b => b.text && parseInline(b.text)); }
    assert.ok(performance.now() - start < 1500);
  });
});

describe('asking the assistant', () => {
  const u = content => ({ role: 'user', content }), a = content => ({ role: 'assistant', content });

  it('sends only recent, answered questions as context', () => {
    assert.deepEqual(historyFor([]), []);
    assert.deepEqual(historyFor([u('failed')]), []);
    assert.deepEqual(historyFor([u('1'), a('2')]), [u('1'), a('2')]);
    const long = Array.from({ length: 10 }, (_, i) => [u(`q${i}`), a(`a${i}`)]).flat();
    assert.deepEqual(historyFor(long).map(m => m.content), ['q7', 'a7', 'q8', 'a8', 'q9', 'a9']);
  });

  it('shows the message from the backend, or a plain one', async t => {
    const reply = (status, body) => t.mock.method(globalThis, 'fetch', async () => new Response(body, { status }));
    const ask = () => askAssistant('Hi', [], new AbortController().signal);
    reply(200, '{"reply":"Hello","truncated":false}');
    assert.equal((await ask()).reply, 'Hello');
    reply(429, '{"detail":{"code":"too_fast","message":"Please wait."}}');
    await assert.rejects(ask, /Please wait/);
    reply(502, '<html>Bad gateway</html>');
    await assert.rejects(ask, /could not be reached/);
    reply(422, '{"detail":[{"msg":"x"}]}');
    await assert.rejects(ask, /could not be reached/);
  });
});
