# AI Image-to-Video Agent (Next.js)

Upload images and a prompt, generate short captions (with optional OpenAI), and render a WebM video in-browser using Canvas + MediaRecorder. Ready for Vercel.

## Local Dev

```bash
npm install
npm run dev
```

## Build

```bash
npm run build && npm start
```

## Env (optional)

- `OPENAI_API_KEY` to enable AI caption expansion in `/api/generate`.

## Deploy (Vercel)

Production URL will be `https://agentic-6a7a85ee.vercel.app`.
