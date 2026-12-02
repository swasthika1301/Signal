# Signal

Signal is a live AI-news briefing built with React, TypeScript, Vite, and Express. It combines regional Google News RSS with direct feeds from OpenAI, Google AI, Google DeepMind, Hugging Face, TechCrunch, and The Verge, groups similar coverage, and refreshes the feed every five minutes.

## Run locally

Requires Node.js 20.19+ or 22.12+.

```bash
npm install
npm run dev
```

Open the Vite URL shown in the terminal (usually `http://localhost:5173`). The API runs on port `3001` and Vite proxies `/api` requests to it.

## Deploy on Render

1. Push this repository to GitHub.
2. In Render, choose **New → Blueprint** and connect the `Signal` repository. Render reads `render.yaml` and creates the web service.
3. Set `GEMINI_API_KEY` in Render when prompted, then deploy. Never commit `.env` or paste an API key into source files.
4. When the deployment finishes, open the `onrender.com` URL shown in the Render dashboard.

The Blueprint builds the Vite app and runs the Express API in one Node web service. The `/api/health` endpoint is used for deployment health checks. The free Render instance sleeps after 15 minutes without traffic, so its first request after inactivity may take around a minute. Gemini is optional for the news feed, but the story assistant needs a valid API key configured in Render.

## Features

- Current RSS headlines for the United States, United Kingdom, India, Canada, Australia, and Singapore
- Direct, curated publisher feeds alongside regional news search, with per-source availability shown in the feed
- Source-provided RSS summaries where available; feeds without article summaries are labeled and never filled with invented text
- An interactive Gemini Q&A panel on every story, with replies grounded in the headline and available publisher RSS summary
- A world-edition map that switches regions; markers identify feed editions, not the physical locations of reported events
- Similar-title grouping, publisher counts, and on-demand regional searches for related coverage
- Source labels based on publisher domains; labels are heuristic and do not verify the truth of a story
- Published timestamps, topic filters, search, manual refresh, and five-minute feed refresh
- Browser-local saved stories, preferred topics, muted publishers, and selected region
- Extractive briefs only when a publisher provides a usable text snippet
- Optional local Ollama briefs, constrained to that source snippet and shown with a link back to the source

Google News RSS does not consistently include article summaries. When a feed item has only a headline, the briefing actions stay disabled instead of inventing details.

## Gemini story assistant

Copy `.env.example` to `.env` and set `GEMINI_API_KEY` locally. The server reads the key from the environment; it is never sent to the browser. `GEMINI_MODEL` can override the default `gemini-3.5-flash-lite`. Restart the Node server after changing `.env`.

The assistant can answer from a headline even when an RSS publisher has no summary, but it explicitly identifies that limitation. Do not treat generated answers as independent fact-checking. The default model is `gemini-3.5-flash-lite`; set `GEMINI_MODEL` in `.env` only if you need another supported model. Keep `.env` private and rotate any key shared in chat or committed accidentally.

## Optional local Ollama

Signal does not require an Ollama install or API key. To enable local AI briefs:

1. Install Ollama and download a model, for example `ollama pull llama3.2`.
2. Start the local service with `ollama serve` if it is not already running.
3. Open **Personalize** in Signal and refresh the Ollama status.
4. Choose an installed model and select **Local AI brief** on a story.

Ollama is queried by the Express server at `http://localhost:11434` by default. Set `OLLAMA_BASE_URL` to use another reachable Ollama server. A generated brief is a model draft, not independent verification; the original coverage link is included.

## Tests and production

```bash
npm test
npm run lint
npm run build
npm start
```

The Express server serves the built app and live-news API together. Set `PORT` if the hosting platform provides a port. Use a Node.js host; static-only hosting cannot run the RSS API. User preferences and saved stories currently stay in the local browser and do not sync across devices.
