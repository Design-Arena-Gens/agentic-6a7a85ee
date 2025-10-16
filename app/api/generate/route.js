import { NextResponse } from "next/server";

// Simple, dependency-free caption generator with optional OpenAI support via env var
// If OPENAI_API_KEY is set, it will try to expand the prompt; otherwise fallback.

export async function POST(req) {
  try {
    const body = await req.json();
    const { prompt, numScenes = 3 } = body || {};

    const count = Math.max(1, Math.min(30, Number(numScenes) || 3));

    const apiKey = process.env.OPENAI_API_KEY;
    if (apiKey && prompt) {
      try {
        // Use global fetch available in Next.js runtime
        const fetchFn = global.fetch || (await import("node:https")).default;
        const resp = await fetchFn("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model: "gpt-4o-mini",
            messages: [
              {
                role: "system",
                content:
                  "You write short, vivid, Hinglish social-video captions. Return a JSON array of strings only.",
              },
              {
                role: "user",
                content: `Prompt: ${prompt}\n\nCreate ${count} short scene captions (<=12 words). Output JSON array only.`,
              },
            ],
            temperature: 0.7,
            response_format: { type: "json_object" },
          }),
        });
        const json = await resp.json();
        // If response_format is json_object, assistant message content will be a JSON object string
        const content = json?.choices?.[0]?.message?.content;
        let scenes = [];
        try {
          const parsed = JSON.parse(content || "{}");
          if (Array.isArray(parsed)) scenes = parsed;
          if (Array.isArray(parsed?.scenes)) scenes = parsed.scenes;
        } catch {}
        if (!Array.isArray(scenes) || scenes.length === 0) {
          // Heuristic fallback: try to parse array-looking text
          const match = content?.match(/\[(.|\n|\r)*\]/);
          if (match) {
            try { scenes = JSON.parse(match[0]); } catch {}
          }
        }
        if (Array.isArray(scenes) && scenes.length) {
          const trimmed = scenes.map((s) => String(s).trim()).slice(0, count);
          return NextResponse.json({ scenes: trimmed });
        }
      } catch (e) {
        // ignore and fallback
      }
    }

    // Fallback deterministic captions
    const base = (prompt || "").trim();
    const tokens = base ? base.split(/[.!?]\s+|\n+/).filter(Boolean) : [];
    const out = [];
    for (let i = 0; i < count; i++) {
      const pick = tokens[i % Math.max(1, tokens.length)] || "";
      const suffixes = [
        "- cinematic vibes",
        "- smooth pan",
        "- close-up",
        "- aur kya baat",
        "- dil se",
        "- dreamy light",
        "- action cut",
      ];
      const suffix = suffixes[i % suffixes.length];
      const line = (pick || base || "Scene") + " " + suffix;
      out.push(line.trim());
    }
    return NextResponse.json({ scenes: out });
  } catch (e) {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
}
