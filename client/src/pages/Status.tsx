import { Logo } from "@/components/brand/Logo";
import { AdherenceBars, RatePill } from "@/components/care/Adherence";
import { DoseTimeline, type TimelineDose } from "@/components/care/DoseTimeline";
import { HistoryLedger } from "@/components/care/HistoryLedger";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { t } from "@/lib/i18n";
import { LANGUAGES, type LanguageCode } from "@shared/languages";
import { DateTime } from "luxon";
import { AlertTriangle, Check, Loader2, PackageOpen, RefreshCw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useParams } from "wouter";
import NotFound from "@/pages/NotFound";

const languageKey = (token: string) => `dosewise:status-language:${token}`;
const nameKey = (token: string) => `dosewise:status-name:${token}`;

function isLanguageCode(value: string | null): value is LanguageCode {
  return !!value && LANGUAGES.some(language => language.code === value);
}

function dateLabel(value: string, locale: LanguageCode, format: string) {
  const date = DateTime.fromISO(value).setLocale(locale);
  return date.isValid ? date.toFormat(format) : value;
}

type AcknowledgeDose = Pick<TimelineDose, "medicationId" | "scheduledFor" | "medicationName">;

export default function Status() {
  const { token } = useParams<{ token: string }>();
  const q = trpc.share.status.useQuery({ token }, { retry: false, refetchInterval: 60_000 });
  const [lang, setLang] = useState<LanguageCode>("en");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedDose, setSelectedDose] = useState<AcknowledgeDose | null>(null);
  const [ackName, setAckName] = useState("");
  const [ackNote, setAckNote] = useState("");

  useEffect(() => {
    if (!q.data || !token) return;
    const saved = localStorage.getItem(languageKey(token));
    setLang(isLanguageCode(saved) ? saved : isLanguageCode(q.data.patient.language) ? q.data.patient.language : "en");
    setAckName(localStorage.getItem(nameKey(token)) ?? "");
  }, [q.data?.patient.language, token]);

  useEffect(() => {
    document.documentElement.lang = lang;
    if (q.data) document.title = `${q.data.patient.name} · ${t(lang, "medicineStatus")} · CareCycle`;
  }, [lang, q.data]);

  const acknowledge = trpc.share.acknowledge.useMutation({
    onSuccess: async () => {
      setDialogOpen(false);
      setSelectedDose(null);
      setAckNote("");
      toast.success(t(lang, "thanks"));
      await q.refetch();
    },
    onError: error => toast.error(error.message),
  });

  const openAcknowledgement = (dose: AcknowledgeDose) => {
    setSelectedDose(dose);
    setAckNote("");
    setDialogOpen(true);
  };

  const submitAcknowledgement = () => {
    if (!token || !selectedDose || !ackName.trim()) return;
    localStorage.setItem(nameKey(token), ackName.trim());
    acknowledge.mutate({
      token,
      medicationId: selectedDose.medicationId,
      scheduledFor: selectedDose.scheduledFor,
      name: ackName.trim(),
      note: ackNote.trim() || undefined,
    });
  };

  const chooseLanguage = (value: string) => {
    if (!token || !isLanguageCode(value)) return;
    setLang(value);
    localStorage.setItem(languageKey(token), value);
  };

  if (q.isLoading)
    return (
      <div className="grid min-h-screen place-items-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  if (q.error?.data?.code === "NOT_FOUND" || q.error?.data?.code === "BAD_REQUEST") return <NotFound />;
  if (q.error || !q.data)
    return (
      <div className="grid min-h-screen place-items-center">
        <Button variant="outline" onClick={() => q.refetch()}>
          <RefreshCw className="h-4 w-4" /> {t(lang, "couldNotLoadRetry")}
        </Button>
      </div>
    );

  const d = q.data;
  const scheduledToday = d.todayDoses.filter(dose => !dose.prn);
  const taken = scheduledToday.filter(dose => dose.status === "taken").length;
  const missed = scheduledToday.filter(dose => dose.status === "missed").length;
  const localNow = DateTime.fromISO(d.localNow ?? new Date().toISOString()).setLocale(lang);
  const todaySummary = scheduledToday.length
    ? `${t(lang, "summaryTaken", { taken, total: scheduledToday.length })}${missed ? ` · ${t(lang, "summaryMissed", { count: missed })}` : ""}`
    : t(lang, "noDosesToday");

  const localizedByDay = useMemo(
    () => d.adherence.byDay.map(day => ({ ...day, label: dateLabel(day.date, lang, "ccc") })),
    [d.adherence.byDay, lang]
  );

  const timelineLabels = {
    status: {
      taken: t(lang, "statusTaken"),
      missed: t(lang, "statusMissed"),
      due: t(lang, "statusDue"),
      upcoming: t(lang, "statusUpcoming"),
      skipped: t(lang, "statusSkipped"),
    },
    asNeeded: t(lang, "asNeeded"),
    loggedBy: (name: string) => t(lang, "loggedBy", { name }),
    handledBy: (name: string, note: string | null, time: string) =>
      t(lang, "handledBy", {
        name,
        note: note ? ` · ${note}` : "",
        time: time ? ` · ${time}` : "",
      }),
    acknowledge: t(lang, "handling"),
    snooze: t(lang, "snooze"),
    snoozedUntil: (time: string) => t(lang, "snoozedUntil", { time }),
  };

  const historyLabels = {
    noDosesScheduled: t(lang, "noDosesScheduled"),
    acknowledge: t(lang, "handling"),
    handledBy: (name: string, note: string | null, time: string) =>
      t(lang, "handledBy", {
        name,
        note: note ? ` · ${note}` : "",
        time: time ? ` · ${time}` : "",
      }),
    status: timelineLabels.status,
  };

  const legend = [
    ["bg-taken", t(lang, "statusTaken")],
    ["bg-missed", t(lang, "statusMissed")],
    ["bg-skipped/70", t(lang, "statusSkipped")],
    ["bg-border", t(lang, "pending")],
  ] as const;

  return (
    <div className="min-h-screen">
      <header className="border-b bg-card/60">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-4">
          <Logo />
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="sr-only">{t(lang, "language")}</span>
              <span>{t(lang, "language")}</span>
              <select
                aria-label={t(lang, "language")}
                value={lang}
                onChange={event => chooseLanguage(event.target.value)}
                className="h-8 rounded-md border border-input bg-card px-2 font-mono text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {LANGUAGES.map(language => (
                  <option key={language.code} value={language.code}>
                    {language.native}
                  </option>
                ))}
              </select>
            </label>
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="h-2 w-2 animate-pulse rounded-full bg-taken" />
              {t(lang, "liveUpdated", { time: DateTime.fromMillis(q.dataUpdatedAt).setLocale(lang).toLocaleString(DateTime.TIME_SIMPLE) })}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-8 px-5 py-8">
        <div>
          <div className="eyebrow">
            {t(lang, "medicineStatus")} · {dateLabel(d.today, lang, "cccc d LLLL")} · {localNow.toLocaleString(DateTime.TIME_SIMPLE)} {t(lang, "theirTime")}
          </div>
          <h1 className="mt-1 text-4xl font-medium">{d.patient.name}</h1>
          <p className="mt-2 text-lg text-ink/75">{todaySummary}.</p>
        </div>

        {d.refillNudges.length > 0 && (
          <section aria-label={t(lang, "refillNudges")} className="grid gap-2.5 sm:grid-cols-2">
            {d.refillNudges.map(s => (
              <div
                key={s.medicationId}
                className={`flex items-start gap-3 rounded-md border px-4 py-3 ${
                  s.empty ? "border-missed/40 bg-[color-mix(in_oklab,var(--missed)_7%,var(--card))]" : "border-due/40 bg-[color-mix(in_oklab,var(--due)_8%,var(--card))]"
                }`}
              >
                {s.empty ? <PackageOpen className="mt-0.5 h-4 w-4 shrink-0 text-missed" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-due" />}
                <div className="min-w-0 text-sm">
                  <div className="font-semibold text-ink">
                    {s.name} · {s.empty ? t(lang, "outOfStock") : t(lang, "refillSoon")}
                  </div>
                  <div className="text-muted-foreground">
                    {s.empty
                      ? t(lang, "outOfStock")
                      : `${t(lang, "stockAmount", { stock: s.stock, unit: s.unit })} · ${t(lang, "runsOut", { date: s.runOutDate ? dateLabel(s.runOutDate, lang, "d LLL") : "soon" })}${s.refillBy ? ` · ${t(lang, "refillBy", { date: dateLabel(s.refillBy, lang, "d LLL") })}` : ""}`}
                  </div>
                </div>
              </div>
            ))}
          </section>
        )}

        <div className="grid gap-8 lg:grid-cols-[1fr_20rem]">
          <section className="rx-label ledger-lines p-4 sm:p-6">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-medium">{t(lang, "today")}</h2>
              <span className="eyebrow">{t(lang, "graceNote", { minutes: d.patient.graceMinutes })}</span>
            </div>
            {d.todayDoses.length ? (
              <DoseTimeline
                doses={d.todayDoses}
                readOnly
                onAcknowledge={openAcknowledgement}
                labels={timelineLabels}
                locale={lang}
              />
            ) : (
              <p className="py-6 text-muted-foreground">{t(lang, "nothingScheduled")}</p>
            )}
          </section>
          <aside className="space-y-6">
            <div className="rx-label space-y-4 p-5">
              <div>
                <div className="eyebrow">{t(lang, "adherence7Day")}</div>
                <RatePill rate={d.adherence.overall.rate} />
              </div>
              <AdherenceBars byDay={localizedByDay} />
              <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
                {legend.map(([color, label]) => (
                  <span key={label} className="inline-flex items-center gap-1.5">
                    <span className={`h-2.5 w-2.5 rounded-sm ${color}`} />
                    {label}
                  </span>
                ))}
              </div>
            </div>
            {d.stock.length > 0 && (
              <div className="rx-label space-y-4 p-5">
                <div className="eyebrow">{t(lang, "supplyOnHand")}</div>
                {d.stock.map(s => {
                  const horizon = Math.max(s.thresholdDays * 3, 14);
                  const percent = s.daysLeft === null ? 0 : Math.min(100, (s.daysLeft / horizon) * 100);
                  const color = s.empty ? "bg-missed" : s.low ? "bg-due" : "bg-taken";
                  return (
                    <div key={s.medicationId} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="truncate font-medium">{s.name}</span>
                        <span className="shrink-0 font-mono text-xs text-muted-foreground">
                          {s.stock} {s.unit}
                          {s.daysLeft !== null && <> · {s.daysLeft}d</>}
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                        <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.max(percent, s.stock > 0 ? 4 : 0)}%` }} />
                      </div>
                      {s.asNeeded && <div className="text-xs text-muted-foreground">{t(lang, "asNeeded")}</div>}
                    </div>
                  );
                })}
              </div>
            )}
          </aside>
        </div>

        <section className="rx-label p-5 sm:p-6">
          <h2 className="mb-1 text-xl font-medium">{t(lang, "last7Days")}</h2>
          <HistoryLedger
            history={d.history}
            days={d.adherence.days}
            locale={lang}
            labels={historyLabels}
            onAcknowledge={openAcknowledgement}
          />
        </section>

        <p className="pb-6 text-center text-xs text-muted-foreground">{t(lang, "readOnlyFooter", { name: d.patient.name })}</p>
      </main>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="bg-card">
          <DialogHeader>
            <DialogTitle>{t(lang, "ackTitle")}</DialogTitle>
            <DialogDescription>
              {selectedDose ? `${selectedDose.medicationName} · ${t(lang, "ackDescription")}` : t(lang, "ackDescription")}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="ack-name" className="eyebrow">
                {t(lang, "yourName")}
              </label>
              <Input id="ack-name" value={ackName} onChange={event => setAckName(event.target.value)} autoFocus />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ack-note" className="eyebrow">
                {t(lang, "noteOptional")}
              </label>
              <Textarea id="ack-note" value={ackNote} onChange={event => setAckNote(event.target.value)} placeholder={t(lang, "ackPlaceholder")} maxLength={280} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
              {t(lang, "cancel")}
            </Button>
            <Button type="button" disabled={!ackName.trim() || acknowledge.isPending} onClick={submitAcknowledgement}>
              {acknowledge.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              {t(lang, "submit")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
