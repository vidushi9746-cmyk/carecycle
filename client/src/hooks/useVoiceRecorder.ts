import { useCallback, useEffect, useRef, useState } from "react";
const MAX_MS = 60 * 1000;
const TARGET_RATE = 16000;
function pickMime() {
  if (typeof MediaRecorder === "undefined") return "";
  for (const m of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"]) if (MediaRecorder.isTypeSupported?.(m)) return m;
  return "";
}
function toBase64(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}
/** Decode any recorded format and re-encode as 16 kHz mono 16-bit WAV (small, and accepted by every AI provider). */
async function toWav(blob: Blob): Promise<Blob> {
  const AC: typeof AudioContext = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AC();
  try {
    const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
    const length = Math.max(1, Math.ceil(decoded.duration * TARGET_RATE));
    const off = new OfflineAudioContext(1, length, TARGET_RATE);
    const src = off.createBufferSource();
    src.buffer = decoded;
    src.connect(off.destination);
    src.start();
    const pcm = (await off.startRendering()).getChannelData(0);
    const buf = new ArrayBuffer(44 + pcm.length * 2);
    const v = new DataView(buf);
    const str = (o: number, t: string) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
    str(0, "RIFF"); v.setUint32(4, 36 + pcm.length * 2, true); str(8, "WAVE"); str(12, "fmt ");
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, TARGET_RATE, true); v.setUint32(28, TARGET_RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    str(36, "data"); v.setUint32(40, pcm.length * 2, true);
    for (let i = 0; i < pcm.length; i++) {
      const x = Math.max(-1, Math.min(1, pcm[i]));
      v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
    }
    return new Blob([buf], { type: "audio/wav" });
  } finally {
    void ctx.close();
  }
}
/** Records up to 1 minute of audio and hands back base64 WAV + mime type. */
export function useVoiceRecorder(onDone: (audio: { base64: string; mimeType: string }) => void) {
  const supported = typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const rec = useRef<MediaRecorder | null>(null);
  const timer = useRef<number | null>(null);
  const cancelled = useRef(false);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const cleanup = () => {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
    rec.current?.stream.getTracks().forEach(t => t.stop());
    rec.current = null;
    setRecording(false);
    setElapsed(0);
  };
  const start = useCallback(async () => {
    if (!supported || rec.current) return;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mime = pickMime();
    const r = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    const chunks: Blob[] = [];
    cancelled.current = false;
    r.ondataavailable = e => e.data.size && chunks.push(e.data);
    r.onstop = async () => {
      const type = (r.mimeType || mime || "audio/webm").split(";")[0];
      cleanup();
      if (cancelled.current || !chunks.length) return;
      let blob = new Blob(chunks, { type });
      try {
        blob = await toWav(blob);
      } catch {
        // Fall back to the original recording if this browser can't decode it.
      }
      doneRef.current({ base64: await toBase64(blob), mimeType: blob.type || type });
    };
    rec.current = r;
    r.start(1000);
    setRecording(true);
    const t0 = Date.now();
    timer.current = window.setInterval(() => {
      const ms = Date.now() - t0;
      setElapsed(ms);
      if (ms >= MAX_MS) r.state !== "inactive" && r.stop();
    }, 250);
  }, [supported]);
  const stop = useCallback(() => {
    if (rec.current && rec.current.state !== "inactive") rec.current.stop();
  }, []);
  const cancel = useCallback(() => {
    cancelled.current = true;
    stop();
  }, [stop]);
  useEffect(() => () => {
    cancelled.current = true;
    if (rec.current && rec.current.state !== "inactive") rec.current.stop();
  }, []);
  return { supported, recording, elapsed, start, stop, cancel };
}
