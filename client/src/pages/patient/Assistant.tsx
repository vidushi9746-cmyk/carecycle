import { PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { useVoiceRecorder } from "@/hooks/useVoiceRecorder";
import { ArrowUp, CheckCircle2, Eraser, Loader2, Mic, Square, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Streamdown } from "streamdown";

type Msg = { id: number | string; role: "user" | "assistant"; content: string; actions?: { tool: string; summary: string }[] | null };

const SUGGESTIONS = [
  "What's left for today?",
  "She just took her morning medicines",
  "We picked up 30 more tablets of the first medicine",
  "Move the evening dose to 8:30 pm",
  "What is each medicine for, in simple words?",
  "Which refills are coming up?",
];

export default function Assistant({ patientId }: { patientId: number }) {
  const utils = trpc.useUtils();
  const patient = trpc.patients.get.useQuery({ patientId });
  const history = trpc.assistant.history.useQuery({ patientId });
  const [pending, setPending] = useState<Msg | null>(null);
  const [text, setText] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  const send = trpc.assistant.send.useMutation({
    onSuccess: res => {
      utils.assistant.history.invalidate({ patientId });
      if (res.actions.length) {
        utils.patients.overview.invalidate({ patientId });
        utils.meds.list.invalidate({ patientId });
        utils.patients.list.invalidate();
        utils.alerts.list.invalidate();
        utils.doses.due.invalidate();
      }
    },
    onError: (e, vars) => {
      toast.error(e.message);
      setText(vars.message);
    },
    onSettled: () => setPending(null),
  });
  const transcribe = trpc.assistant.transcribe.useMutation({
    onSuccess: r => submit(r.text),
    onError: e => toast.error(e.message),
  });
  const voice = useVoiceRecorder(a => transcribe.mutate({ patientId, audioBase64: a.base64, mimeType: a.mimeType }));
  const startVoice = () =>
    voice.start().catch(() => toast.error("Couldn't use the microphone. Allow mic access for this site and try again."));
  const clear = trpc.assistant.clear.useMutation({ onSuccess: () => utils.assistant.history.invalidate({ patientId }) });

  const messages: Msg[] = [...(history.data ?? []), ...(pending ? [pending] : [])];

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, send.isPending]);

  const submit = (msg: string) => {
    const m = msg.trim();
    if (!m || send.isPending) return;
    setPending({ id: "pending", role: "user", content: m });
    setText("");
    send.mutate({ patientId, message: m });
  };

  return (
    <div className="flex h-[calc(100vh-8.5rem)] flex-col lg:h-screen">
      <PageHeader
        eyebrow="Caregiver assistant"
        title={`Ask about ${patient.data?.name ?? "them"}`}
        description="It knows the profile, medicines and today's doses. It can also make changes for you: log doses, add medicines, change reminder times and record refills."
      >
        {messages.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => clear.mutate({ patientId })} disabled={clear.isPending}>
            <Eraser className="h-4 w-4" /> Clear chat
          </Button>
        )}
      </PageHeader>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8 lg:px-12">
        <div className="mx-auto max-w-3xl space-y-5">
          {history.isLoading ? (
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
          ) : messages.length === 0 ? (
            <div className="py-8">
              <p className="font-display text-xl italic text-ink/70">Try something like…</p>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {SUGGESTIONS.map(s => (
                  <button key={s} onClick={() => submit(s)} className="rounded-md border bg-card/70 px-4 py-3 text-left text-sm transition-colors hover:border-primary/50 hover:text-primary">
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map(m => (
              <div key={m.id} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                {m.role === "user" ? (
                  <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-primary-foreground">{m.content}</div>
                ) : (
                  <div className="max-w-[92%] space-y-2.5">
                    {m.actions && m.actions.length > 0 && (
                      <div className="space-y-1">
                        {m.actions.map((a, i) => (
                          <div key={i} className="flex items-center gap-2 rounded border border-taken/30 bg-taken/5 px-3 py-1.5 font-mono text-xs text-taken">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            {a.summary}
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="rx-label prose prose-sm max-w-none px-4 py-3 text-ink">
                      <Streamdown>{m.content}</Streamdown>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
          {send.isPending && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Checking the ledger…
            </div>
          )}
          <div ref={endRef} />
        </div>
      </div>

      <div className="border-t bg-background/90 px-5 py-4 backdrop-blur sm:px-8 lg:px-12">
        <form
          className="mx-auto flex max-w-3xl items-end gap-2"
          onSubmit={e => {
            e.preventDefault();
            submit(text);
          }}
        >
          {voice.supported && (
            <Button
              type="button"
              size="icon"
              variant={voice.recording ? "destructive" : "outline"}
              className="h-11 w-11 shrink-0"
              onClick={voice.recording ? voice.stop : startVoice}
              disabled={transcribe.isPending || send.isPending}
              aria-label={voice.recording ? "Stop recording and send" : "Speak to the assistant"}
              title={voice.recording ? "Stop and send" : "Speak instead of typing"}
            >
              {transcribe.isPending ? <Loader2 className="h-5 w-5 animate-spin" /> : voice.recording ? <Square className="h-4 w-4" /> : <Mic className="h-5 w-5" />}
            </Button>
          )}
          {voice.recording ? (
            <div className="flex min-h-11 flex-1 items-center gap-3 rounded-md border border-missed/40 bg-missed/5 px-3 text-sm">
              <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-missed" />
              <span className="flex-1">Listening… speak naturally, then tap stop.</span>
              <span className="font-mono text-xs text-muted-foreground">
                {Math.floor(voice.elapsed / 60000)}:{String(Math.floor((voice.elapsed % 60000) / 1000)).padStart(2, "0")} / 2:00
              </span>
              <button type="button" onClick={voice.cancel} className="text-muted-foreground hover:text-ink" aria-label="Cancel recording">
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : transcribe.isPending ? (
            <div className="flex min-h-11 flex-1 items-center rounded-md border bg-card px-3 text-sm text-muted-foreground">Turning your voice into text…</div>
          ) : (
          <Textarea
            value={text}
            onChange={e => setText(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit(text);
              }
            }}
            rows={1}
            placeholder="e.g. Mum took her 9 pm metformin"
            className="max-h-40 min-h-11 resize-none bg-card"
          />
          )}
          <Button type="submit" size="icon" className="h-11 w-11 shrink-0" disabled={!text.trim() || send.isPending} aria-label="Send">
            <ArrowUp className="h-5 w-5" />
          </Button>
        </form>
        <p className="mx-auto mt-2 max-w-3xl text-center text-[0.7rem] text-muted-foreground">Not medical advice. Ask a doctor or pharmacist before changing a dose.</p>
      </div>
    </div>
  );
}
