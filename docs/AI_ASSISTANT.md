# WattWise AI Assistant

A generative AI chat on the FAQs page, for guests and signed-in users. The language model **explains** WattWise's
figures. It does not produce them: rates, forecasts and calculations come from the existing WattWise functions.

## How an answer is made

1. The browser sends the question and up to six earlier messages to `POST /api/chat`.
2. The backend checks the message, applies the usage limits, and removes email addresses and long numbers.
3. **Retrieval:** BM25 keyword ranking picks at most four relevant passages from `frontend/src/lib/faqs.json` (the same
   text as the FAQs page), `docs/SMART_INSIGHTS.md`, and the notes in `backend/chat_knowledge.py`. Common Bisaya words
   are matched to English. No vector database is used.
4. **Live figures:** if a provider is named, its recorded rates, forecast, method, MAE and RMSE are read from
   `forecast_engine`. Appliance and bill costs are worked out by the existing `calculate_appliance` and `estimate_bill`.
5. The instructions, passages, figures and question go to the language model, which writes the answer.

This is retrieval-augmented generation (RAG). The model is not trained on WattWise data, and it is separate from the
machine learning used for rate forecasting.

## Setup

The default is Google Gemini, `gemini-3.5-flash-lite`, which had a free tier without billing when this was written
(December 2026). Create a key at <https://aistudio.google.com/apikey>.

| Where | What to do |
| --- | --- |
| Your computer | Copy `backend/.env.example` to `backend/.env` (or add to the one you have), set `CHAT_API_KEY`, and restart the backend |
| Render | Open the backend service, then Environment, add `CHAT_API_KEY`, and redeploy |
| Vercel | Nothing. Never put this key in a `VITE_` variable: those are public |

| Variable | Default | Purpose |
| --- | --- | --- |
| `CHAT_API_KEY` | none (required) | Secret key for the AI service |
| `CHAT_MODEL` | `gemini-3.5-flash-lite` | Model name |
| `CHAT_API_URL` | Gemini's OpenAI-compatible address | Any service that accepts the OpenAI chat-completions format |
| `CHAT_REASONING_EFFORT` | `minimal` | Set it empty if a service doesn't accept this option |
| `CHAT_PER_MINUTE` | 12 | Questions per visitor address per minute |
| `CHAT_PER_DAY` | 150 | Questions per visitor address per day |
| `CHAT_TOTAL_PER_DAY` | 500 | Questions for the whole site per day |

## Safeguards

- The assistant has no tools and no database access. It never receives a visitor's identity, sign-in token, bills,
  appliances or budget, so a prompt injection has nothing private to reach.
- Answers are shown as plain text with simple formatting. HTML and links in an answer are not active.
- Conversations are kept only in the open browser tab. The backend does not store or log them.
- Questions are limited to 600 characters and answers to 900 tokens, with a 25-second limit.

## Limitations

- AI answers can be wrong, even with correct figures in front of the model.
- On Gemini's free tier, Google may use messages to improve its products. The chat tells people to leave out personal
  details.
- Usage limits are kept in memory. They reset when the backend restarts and are separate for each server instance.
- Calculations handle one appliance at a time.

## Tests

```
python -m unittest discover -s backend/tests -t .     (from the project folder)
npm test                                              (from the frontend folder)
```

The backend tests use a stand-in for the AI service, so they cost nothing and don't judge the quality of real answers.
