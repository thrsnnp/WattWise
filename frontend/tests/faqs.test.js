import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FAQ_CATEGORIES, filterFaqs, matchedInAnswer } from '../src/lib/faqs.js';
import { SUPPORTED_PROVIDERS } from '../src/lib/providers.js';

const all = FAQ_CATEGORIES.flatMap(c => c.items);
const ids = list => list.flatMap(c => c.items.map(i => i.id));

describe('FAQ content', () => {
  it('has unique ids, and every question has an answer', () => {
    assert.equal(new Set(all.map(i => i.id)).size, all.length);
    for (const i of all) {
      assert.match(i.q, /\?$/);
      assert.ok(i.a.length && i.a.flat().every(t => t.trim()), i.id);
    }
  });

  it('links only to pages that exist', () => {
    const pages = ['Forecast', 'Scan bill', 'Budget', 'Appliances', 'Smart Insights', 'How to Save Electricity'];
    for (const i of all) if (i.link) assert.ok(pages.includes(i.link[0]), i.id);
  });

  it('lists every supported provider', () => {
    const answer = all.find(i => i.id === 'supported-providers').a.flat();
    for (const name of Object.values(SUPPORTED_PROVIDERS)) assert.ok(answer.includes(name), name);
  });
});

describe('FAQ search', () => {
  it('returns everything for an empty or blank search', () => {
    assert.equal(ids(filterFaqs('')).length, all.length);
    assert.equal(ids(filterFaqs('   ')).length, all.length);
    assert.deepEqual(matchedInAnswer('', filterFaqs('')), []);
  });

  it('ignores case, word order and extra spaces, and needs every word', () => {
    assert.ok(ids(filterFaqs('  FOREST  random ')).includes('random-forest'));
    assert.deepEqual(filterFaqs('forest zzzz'), []);
  });

  it('matches answers as well as questions', () => {
    const found = filterFaqs('rmse');
    assert.deepEqual(ids(found), ['accuracy']);
    assert.deepEqual(matchedInAnswer('rmse', found), ['accuracy']);
    assert.ok(!matchedInAnswer('ridge', filterFaqs('ridge')).includes('ridge'));
  });

  it('treats straight and curly apostrophes the same, and symbols as plain text', () => {
    assert.ok(filterFaqs("provider's").length);
    assert.deepEqual(ids(filterFaqs("provider's")), ids(filterFaqs('provider’s')));
    assert.deepEqual(filterFaqs('.*['), []);
  });

  it('combines with a category', () => {
    assert.deepEqual(filterFaqs('budget', 'planning').map(c => c.id), ['planning']);
  });
});
