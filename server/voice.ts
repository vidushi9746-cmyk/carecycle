import { ENV } from "./_core/env";

const ISO3_TO_1: Record<string, string> = { eng: "en", hin: "hi", ben: "bn", tam: "ta", tel: "te", mar: "mr", spa: "es", fra: "fr" };

/** Transcribe a short voice message with scribe_v2. Returns plain spoken text. */
export async function transcribe(audio: Buffer, mimeType: string, language?: string) {
  if (!ENV.forgeApiUrl || !ENV.forgeApiKey) throw new Error("Voice service is not configured");
  const ext = mimeType.includes("mp4") ? "mp4" : mimeType.includes("ogg") ? "ogg" : mimeType.includes("wav") ? "wav" : mimeType.includes("mpeg") ? "mp3" : "webm";
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(audio)], { type: mimeType.split(";")[0] }), `voice.${ext}`);
  form.append("model", "scribe_v2");
  if (language && language !== "auto") form.append("language", language);
  const res = await fetch(`${ENV.forgeApiUrl.replace(/\/+$/, "")}/v1/audio/transcriptions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${ENV.forgeApiKey}` },
    body: form,
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    if (res.status === 400) throw new Error("Couldn't understand that recording. Please try again.");
    throw new Error(`Voice service error (${res.status}) ${body.slice(0, 120)}`);
  }
  const json = (await res.json()) as { text?: string; language?: string };
  const text = (json.text ?? "").replace(/[([][^)\]]{1,40}[)\]]/g, " ").replace(/\s+/g, " ").trim();
  return { text, language: json.language ? (ISO3_TO_1[json.language] ?? json.language) : null };
}
