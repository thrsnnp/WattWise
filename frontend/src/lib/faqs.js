import { SUPPORTED_PROVIDERS } from './providers.js';
import content from './faqs.json' with { type: 'json' };

// Questions and answers for the FAQs page. To change them, edit faqs.json.
// The AI Assistant reads the same file (backend/chat_knowledge.py), so both stay in step.
//
// Each question has:
//   id    unique, used for the accordion
//   q     the question
//   a     the answer: a string is a paragraph, an array is a bulleted list
//         "PROVIDER_LIST" is replaced with the supported providers
//   link  optional [page, button text]; page is a page name used by go() in App.jsx
//
// Don't write which model a provider uses, or any error figure, in the answers. Those
// change when the models are retrained. The Rates page always shows the current ones.

export const FAQ_CATEGORIES = content.map(c => ({
  ...c,
  items: c.items.map(item => ({
    ...item,
    a: item.a.map(part => (part === 'PROVIDER_LIST' ? Object.values(SUPPORTED_PROVIDERS) : part))
  }))
}));

export const normalize = text => text
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  .toLowerCase();

export const searchWords = query => [...new Set(normalize(query).split(/\s+/).filter(Boolean))];

/**
 * Categories with only the questions that match, leaving out empty ones.
 * Every word must appear somewhere in the question or its answer.
 */
export function filterFaqs(query, categoryId = 'all', categories = FAQ_CATEGORIES) {
  const words = searchWords(query);
  return categories
    .filter(c => categoryId === 'all' || c.id === categoryId)
    .map(c => ({
      ...c,
      items: c.items.filter(item => {
        const text = normalize([item.q, ...item.a.flat()].join(' '));
        return words.every(w => text.includes(w));
      })
    }))
    .filter(c => c.items.length);
}

// Matches that can't be seen in the question itself, so the answer should be open.
export function matchedInAnswer(query, categories) {
  const words = searchWords(query);
  return categories.flatMap(c => c.items)
    .filter(item => !words.every(w => normalize(item.q).includes(w)))
    .map(item => item.id);
}
