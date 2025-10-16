"use client";
import { useEffect, useMemo, useRef, useState } from "react";

function useImageUrls() {
  const [files, setFiles] = useState([]);
  const [urls, setUrls] = useState([]);
  useEffect(() => {
    const next = files.map((f) => ({ file: f, url: URL.createObjectURL(f) }));
    setUrls(next);
    return () => next.forEach(({ url }) => URL.revokeObjectURL(url));
  }, [files]);
  return { files, setFiles, urls };
}

function drawRoundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export default function Home() {
  const { files, setFiles, urls } = useImageUrls();
  const [prompt, setPrompt] = useState("");
  const [durationPerImage, setDurationPerImage] = useState(2.5);
  const [fps, setFps] = useState(30);
  const [width, setWidth] = useState(1280);
  const [height, setHeight] = useState(720);
  const [captions, setCaptions] = useState([]);
  const [status, setStatus] = useState("");
  const [recording, setRecording] = useState(false);
  const [videoUrl, setVideoUrl] = useState("");

  const canvasRef = useRef(null);
  const videoRef = useRef(null);

  const totalDuration = useMemo(() => {
    return Math.max(0, urls.length * durationPerImage);
  }, [urls.length, durationPerImage]);

  async function generateCaptions() {
    setStatus("Generating captions...");
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, numScenes: Math.max(1, urls.length) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate");
      setCaptions(data.scenes || []);
      setStatus("Captions ready");
    } catch (e) {
      console.error(e);
      setStatus("Caption generation failed; using prompt only");
      const arr = Array(Math.max(1, urls.length)).fill(prompt || "");
      setCaptions(arr);
    }
  }

  async function startRecording() {
    if (!urls.length) {
      alert("Please add at least one image");
      return;
    }
    setVideoUrl("");
    setRecording(true);
    setStatus("Rendering video...");

    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    canvas.width = width;
    canvas.height = height;

    const stream = canvas.captureStream(fps);
    const chunks = [];
    const recorder = new MediaRecorder(stream, {
      mimeType: MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
        ? "video/webm;codecs=vp9"
        : "video/webm;codecs=vp8",
      videoBitsPerSecond: 6_000_000,
    });
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    const fontBase = Math.round(height * 0.045);
    const captionPadding = Math.round(height * 0.04);

    function drawFrame(img, caption, progress01) {
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, width, height);

      const targetW = width;
      const targetH = height;

      // Draw image letterboxed
      const imgAspect = img.width / img.height;
      const canvasAspect = targetW / targetH;
      let drawW, drawH;
      if (imgAspect > canvasAspect) {
        drawW = targetW;
        drawH = targetW / imgAspect;
      } else {
        drawH = targetH;
        drawW = targetH * imgAspect;
      }
      const dx = (targetW - drawW) / 2;
      const dy = (targetH - drawH) / 2;

      ctx.globalAlpha = 1;
      ctx.drawImage(img, dx, dy, drawW, drawH);

      // Gradient overlay bottom for readability
      const gradHeight = Math.max(80, Math.round(height * 0.28));
      const g = ctx.createLinearGradient(0, height - gradHeight, 0, height);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(1, "rgba(0,0,0,0.75)");
      ctx.fillStyle = g;
      ctx.fillRect(0, height - gradHeight, width, gradHeight);

      if (caption) {
        ctx.font = `600 ${fontBase}px ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto`;
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.fillStyle = "white";
        const maxWidth = width - captionPadding * 2;

        // Wrap text
        const words = caption.split(/\s+/);
        const lines = [];
        let current = "";
        for (const w of words) {
          const test = current ? current + " " + w : w;
          const metrics = ctx.measureText(test);
          if (metrics.width > maxWidth && current) {
            lines.push(current);
            current = w;
          } else {
            current = test;
          }
        }
        if (current) lines.push(current);

        const lineHeight = Math.round(fontBase * 1.35);
        const blockHeight = lines.length * lineHeight;
        const baseY = height - captionPadding;

        // Draw rounded background behind text
        const textBlockTop = baseY - blockHeight - Math.round(captionPadding * 0.6);
        const textBlockBottom = baseY + Math.round(captionPadding * 0.4);
        const rectH = textBlockBottom - textBlockTop;
        const rectW = Math.min(width - captionPadding * 2, Math.max(...lines.map(l => ctx.measureText(l).width)) + captionPadding * 2);
        const rectX = (width - rectW) / 2;
        drawRoundRect(ctx, rectX, textBlockTop, rectW, rectH, 16);
        ctx.fillStyle = "rgba(0,0,0,0.45)";
        ctx.fill();

        // Fade-in text
        const alpha = Math.min(1, Math.max(0, progress01 * 1.2));
        ctx.globalAlpha = alpha;
        ctx.fillStyle = "#fff";
        let y = baseY - (lines.length - 1) * lineHeight;
        for (const line of lines) {
          ctx.fillText(line, width / 2, y);
          y += lineHeight;
        }
        ctx.globalAlpha = 1;
      }
    }

    // Preload images
    const imageElements = await Promise.all(
      urls.map(
        (u) =>
          new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = u.url;
          })
      )
    );

    const sceneTexts = captions.length ? captions : Array(urls.length).fill(prompt || "");

    const msPerImage = Math.max(500, durationPerImage * 1000);
    const totalFramesPerImage = Math.round((fps * msPerImage) / 1000);

    let frameIndex = 0;
    recorder.start(Math.max(1000 / fps, 100));

    const drawNext = () => {
      const imgIdx = Math.floor(frameIndex / totalFramesPerImage);
      if (imgIdx >= imageElements.length) {
        recorder.stop();
        return;
      }
      const localFrame = frameIndex % totalFramesPerImage;
      const progress01 = localFrame / totalFramesPerImage;
      drawFrame(imageElements[imgIdx], sceneTexts[imgIdx] || "", progress01);
      frameIndex += 1;
      requestAnimationFrame(drawNext);
    };

    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: chunks[0]?.type || "video/webm" });
      const url = URL.createObjectURL(blob);
      setVideoUrl(url);
      setRecording(false);
      setStatus("Done");
      // attach to video
      if (videoRef.current) {
        videoRef.current.src = url;
      }
    };

    drawNext();
  }

  function resetAll() {
    setFiles([]);
    setCaptions([]);
    setVideoUrl("");
    setStatus("");
    setRecording(false);
  }

  return (
    <div>
      <h1>AI Image ➜ Video Agent</h1>
      <p className="subtitle">अपनी images और prompt दीजिए — यह tool captions generate करके एक video बना देगा (browser में). No server-side ffmpeg needed.</p>

      <div className="card">
        <div className="row">
          <div className="col">
            <label>Images</label>
            <input
              type="file"
              multiple
              accept="image/*"
              onChange={(e) => setFiles(Array.from(e.target.files || []))}
            />
            {urls.length ? (
              <div className="grid" style={{ marginTop: 12 }}>
                {urls.map((u, i) => (
                  <div className="thumb" key={i}>
                    <img src={u.url} alt={`img-${i}`} />
                  </div>
                ))}
              </div>
            ) : (
              <p className="small">No images selected yet.</p>
            )}
          </div>
          <div className="col">
            <label>Prompt</label>
            <textarea
              placeholder="e.g. Travel vlog style lines in Hinglish"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />

            <div className="row" style={{ marginTop: 12 }}>
              <div className="col">
                <label>Duration per image (sec)</label>
                <input
                  type="number"
                  min={0.5}
                  step={0.1}
                  value={durationPerImage}
                  onChange={(e) => setDurationPerImage(Number(e.target.value))}
                />
              </div>
              <div className="col">
                <label>FPS</label>
                <input
                  type="number"
                  min={10}
                  max={60}
                  value={fps}
                  onChange={(e) => setFps(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="row" style={{ marginTop: 12 }}>
              <div className="col">
                <label>Resolution</label>
                <div className="row">
                  <input
                    type="number"
                    value={width}
                    min={320}
                    max={1920}
                    onChange={(e) => setWidth(Number(e.target.value))}
                  />
                  <input
                    type="number"
                    value={height}
                    min={240}
                    max={1080}
                    onChange={(e) => setHeight(Number(e.target.value))}
                  />
                </div>
                <p className="small">Note: WebM VP8/VP9 support varies by browser.</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="row">
          <button onClick={generateCaptions} disabled={!urls.length || recording}>
            Generate Captions
          </button>
          <button className="primary" onClick={startRecording} disabled={!urls.length || recording}>
            Create Video
          </button>
          <button onClick={resetAll} disabled={recording}>Reset</button>
          <span className="badge">{status || "Idle"}</span>
        </div>
        <hr className="sep" />
        <div className="row">
          <div className="col" style={{ minWidth: 320 }}>
            <label className="small">Canvas Preview</label>
            <div className="videoWrap">
              <canvas ref={canvasRef} style={{ width: "100%", aspectRatio: `${width}/${height}` }} />
            </div>
          </div>
          <div className="col">
            <label className="small">Output Video</label>
            {videoUrl ? (
              <video ref={videoRef} src={videoUrl} controls style={{ width: "100%" }} />
            ) : (
              <div className="badge">No video yet</div>
            )}
          </div>
        </div>
      </div>

      <div className="card">
        <p className="small">
          Tips: Captions auto-wrap and fade-in per scene. You can skip AI captioning and just render with your prompt. For better quality, keep images near your chosen resolution.
        </p>
      </div>
    </div>
  );
}
