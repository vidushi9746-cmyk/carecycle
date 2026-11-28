import { useCallback, useEffect, useRef, useState } from "react";
const MAX_MS = 2 * 60 * 1000;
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
/** Records up to 2 minutes of audio and hands back base64 + mime type. */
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
      const blob = new Blob(chunks, { type });
      doneRef.current({ base64: await toBase64(blob), mimeType: type });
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
