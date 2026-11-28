import { ENV } from "./_core/env.js";
/** Transcribe a short voice message. OpenAI uses its transcription API; Gemini reads the audio in a chat call. */
export async function transcribe(audio: Buffer, mimeType: string, language?: string) {
  if (!ENV.aiApiKey) throw new Error("Voice service is not configured");
  const type = mimeType.split(";")[0];
  let text = "";
  if (ENV.aiProvider === "openai") {
    const ext = type.includes("wav") ? "wav" : type.includes("mp4") ? "mp4" : type.includes("ogg") ? "ogg" : type.includes("mpeg") ? "mp3" : "webm";
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(audio)], { type }), `voice.${ext}`);
    form.append("model", ENV.transcribeModel);
    if (language && language !== "auto") form.append("language", language);
    const res = await fetch(`${ENV.aiBaseUrl}/audio/transcriptions`, { method: "POST", headers: { Authorization: `Bearer ${ENV.aiApiKey}` }, body: form });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      if (res.status === 400) throw new Error("Couldn't understand that recording. Please try again.");
      throw new Error(`Voice service error (${res.status}) ${body.slice(0, 120)}`);
    }
    text = ((await res.json()) as { text?: string }).text ?? "";
  } else {
    const format = type.includes("wav") ? "wav" : type.includes("mpeg") ? "mp3" : type.includes("ogg") ? "ogg" : type.includes("mp4") ? "aac" : "webm";
    const res = await fetch(`${ENV.aiBaseUrl}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: `Bearer ${ENV.aiApiKey}` },
      body: JSON.stringify({
        model: ENV.transcribeModel,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: "Transcribe this voice message exactly as spoken, in the language spoken. Reply with only the transcript. If there is no speech, reply with nothing." },
              { type: "input_audio", input_audio: { data: audio.toString("base64"), format } },
            ],
          },
        ],
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Voice service error (${res.status}) ${body.slice(0, 120)}`);
    }
    const j = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    text = j.choices?.[0]?.message?.content ?? "";
  }
  text = text.replace(/[([][^)\]]{1,40}[)\]]/g, " ").replace(/\s+/g, " ").trim();
  return { text, language: language ?? null };
}
