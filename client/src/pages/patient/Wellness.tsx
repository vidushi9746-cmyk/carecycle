import { PageBody, PageHeader } from "@/components/AppShell";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import {
  MEMORY_CATEGORIES,
  MEMORY_SOURCES,
  WELLNESS_DISCLAIMER,
  type WellnessSuggestion,
} from "@shared/wellness";
import {
  ExternalLink,
  Leaf,
  Loader2,
  Pencil,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Link } from "wouter";

type MemoryCategory = (typeof MEMORY_CATEGORIES)[number];
type MemorySource = (typeof MEMORY_SOURCES)[number];
type Feeling = "good" | "okay" | "difficult";

type MemoryDraft = {
  category: MemoryCategory;
  content: string;
  source: MemorySource;
};

const CATEGORY_LABELS: Record<MemoryCategory, string> = {
  food_preference: "Food preference",
  mobility: "Mobility",
  clinician_instruction: "Clinician instruction",
  goal: "Wellness goal",
  other: "Other",
};

const SOURCE_LABELS: Record<MemorySource, string> = {
  caregiver: "Caregiver",
  patient: "Patient",
  clinician: "Clinician advice (reported by caregiver)",
};

const FEELING_LABELS: Record<Feeling, string> = {
  good: "Good",
  okay: "Okay",
  difficult: "Difficult",
};

const emptyMemory: MemoryDraft = {
  category: "food_preference",
  content: "",
  source: "caregiver",
};

function formatTimestamp(value: Date | string) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function formatCategory(category: string) {
  return category in CATEGORY_LABELS
    ? CATEGORY_LABELS[category as MemoryCategory]
    : category.replaceAll("_", " ");
}

function sourceLabel(source: string) {
  return source in SOURCE_LABELS
    ? SOURCE_LABELS[source as MemorySource]
    : source;
}

function isFeeling(value: string): value is Feeling {
  return value === "good" || value === "okay" || value === "difficult";
}

function SuggestionCard({
  suggestion,
  planId,
  sources,
  feedback,
  onRate,
  reason,
  onReasonChange,
  ratingPending,
}: {
  suggestion: WellnessSuggestion;
  planId: number;
  sources: ReadonlyArray<{ id: string; title: string; url: string }>;
  feedback:
    | { rating: "helpful" | "not_suitable"; reason: string | null }
    | undefined;
  onRate: (rating: "helpful" | "not_suitable") => void;
  reason: string;
  onReasonChange: (value: string) => void;
  ratingPending: boolean;
}) {
  const sourceLinks = suggestion.sourceIds
    .map(id => sources.find(source => source.id === id))
    .filter((source): source is NonNullable<typeof source> => Boolean(source));

  return (
    <Card className="overflow-hidden border-border/80 shadow-none">
      <CardHeader className="border-b border-border/60 bg-card/60 pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="eyebrow mb-2">{suggestion.category}</div>
            <CardTitle className="font-display text-xl font-medium">
              {suggestion.title}
            </CardTitle>
          </div>
          {suggestion.requiresReview && (
            <span className="stamp text-due">Review with care team</span>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4 pt-5">
        <p className="leading-relaxed">{suggestion.body}</p>
        <div className="rounded-md border border-primary/20 bg-primary/5 p-4">
          <div className="eyebrow mb-1 text-primary">Why for this patient</div>
          <p className="text-sm leading-relaxed">{suggestion.why}</p>
        </div>
        <div className="rounded-md border border-due/30 bg-due/5 p-4 text-sm">
          <div className="eyebrow mb-1 text-due">Review note</div>
          <p className="leading-relaxed">{suggestion.caution}</p>
        </div>
        {sourceLinks.length > 0 && (
          <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-border/60 pt-3 text-sm">
            {sourceLinks.map(source => (
              <a
                key={source.id}
                href={source.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-primary hover:underline"
              >
                {source.title} <ExternalLink className="h-3.5 w-3.5" />
              </a>
            ))}
          </div>
        )}
        <div className="flex flex-col gap-3 border-t border-border/60 pt-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="eyebrow mb-1">Your feedback</div>
            <p className="text-xs text-muted-foreground">
              Helps shape later suggestions for this patient.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={feedback?.rating === "helpful" ? "secondary" : "outline"}
              onClick={() => onRate("helpful")}
              disabled={ratingPending}
            >
              <ThumbsUp className="h-3.5 w-3.5" /> Helpful
            </Button>
            <Button
              type="button"
              size="sm"
              variant={
                feedback?.rating === "not_suitable" ? "secondary" : "outline"
              }
              onClick={() => onRate("not_suitable")}
              disabled={ratingPending}
            >
              <ThumbsDown className="h-3.5 w-3.5" /> Not suitable
            </Button>
          </div>
        </div>
        {feedback?.rating === "not_suitable" && (
          <div className="space-y-2 rounded-md bg-muted/50 p-3">
            <label
              className="text-sm font-medium"
              htmlFor={`feedback-${planId}-${suggestion.id}`}
            >
              Optional reason
            </label>
            <div className="flex gap-2">
              <Input
                id={`feedback-${planId}-${suggestion.id}`}
                value={reason}
                onChange={event => onReasonChange(event.target.value)}
                placeholder="What should we know?"
              />
              <Button
                type="button"
                size="sm"
                onClick={() => onRate("not_suitable")}
                disabled={ratingPending}
              >
                Save
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function Wellness({ patientId }: { patientId: number }) {
  const { user } = useAuth();
  const utils = trpc.useUtils();
  const q = trpc.wellness.get.useQuery({ patientId }, { retry: false });
  const [memoryDraft, setMemoryDraft] = useState<MemoryDraft>(emptyMemory);
  const [editingMemoryId, setEditingMemoryId] = useState<number | null>(null);
  const [feedbackReasons, setFeedbackReasons] = useState<
    Record<string, string>
  >({});
  const [checkInNote, setCheckInNote] = useState("");
  const [checkInFeeling, setCheckInFeeling] = useState<Feeling>("okay");
  const [activityMinutes, setActivityMinutes] = useState("");

  const invalidate = () => utils.wellness.get.invalidate({ patientId });
  const handleError = (error: { message: string }) =>
    toast.error(error.message);
  const setConsent = trpc.wellness.setConsent.useMutation({
    onSuccess: invalidate,
    onError: handleError,
  });
  const saveMemory = trpc.wellness.saveMemory.useMutation({
    onSuccess: () => {
      setMemoryDraft(emptyMemory);
      setEditingMemoryId(null);
      invalidate();
      toast.success("Wellness context saved");
    },
    onError: handleError,
  });
  const deleteMemory = trpc.wellness.deleteMemory.useMutation({
    onSuccess: (_result, variables) => {
      invalidate();
      if (editingMemoryId === variables.id) {
        setMemoryDraft(emptyMemory);
        setEditingMemoryId(null);
      }
      toast.success("Memory removed and old recommendations cleared");
    },
    onError: handleError,
  });
  const addCheckIn = trpc.wellness.addCheckIn.useMutation({
    onSuccess: () => {
      setCheckInNote("");
      setCheckInFeeling("okay");
      setActivityMinutes("");
      invalidate();
      toast.success("Check-in saved");
    },
    onError: handleError,
  });
  const deleteCheckIn = trpc.wellness.deleteCheckIn.useMutation({
    onSuccess: () => {
      invalidate();
      toast.success("Check-in removed and old recommendations cleared");
    },
    onError: handleError,
  });
  const generate = trpc.wellness.generate.useMutation({
    onSuccess: () => {
      invalidate();
      toast.success("Recommendations refreshed");
    },
    onError: handleError,
  });
  const rate = trpc.wellness.rate.useMutation({
    onSuccess: invalidate,
    onError: handleError,
  });
  const clear = trpc.wellness.clear.useMutation({
    onSuccess: () => {
      invalidate();
      setMemoryDraft(emptyMemory);
      setEditingMemoryId(null);
      setFeedbackReasons({});
      setCheckInNote("");
      setCheckInFeeling("okay");
      setActivityMinutes("");
      toast.success("Wellness history cleared");
    },
    onError: handleError,
  });

  if (q.isLoading) {
    return (
      <PageBody>
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
      </PageBody>
    );
  }
  if (q.error || !q.data) {
    return (
      <PageBody>
        <div className="rx-label max-w-xl space-y-3 p-6">
          <h2 className="font-display text-xl">
            Wellness is temporarily unavailable
          </h2>
          <p className="text-sm text-muted-foreground">
            We couldn't load this patient's private wellness context.
          </p>
          <Button variant="outline" onClick={() => q.refetch()}>
            Try again
          </Button>
        </div>
      </PageBody>
    );
  }

  const data = q.data;
  const currentPlan = data.currentPlan;
  const visiblePlan = currentPlan && !data.stale ? currentPlan : null;
  const feedbackFor = (suggestion: WellnessSuggestion) =>
    data.feedback.find(
      item =>
        item.planId === currentPlan?.id &&
        item.suggestionId === suggestion.id &&
        item.userId === user?.id
    );

  const startEditingMemory = (memory: (typeof data.memories)[number]) => {
    setEditingMemoryId(memory.id);
    setMemoryDraft({
      category: memory.category,
      content: memory.content,
      source: memory.source,
    });
  };

  const saveMemoryDraft = () => {
    if (memoryDraft.content.trim().length < 3) {
      toast.error("Add at least three characters of context");
      return;
    }
    saveMemory.mutate({
      patientId,
      id: editingMemoryId ?? undefined,
      data: memoryDraft,
    });
  };

  const submitCheckIn = () => {
    const note = checkInNote.trim();
    if (note.length < 3) {
      toast.error("Add a little more detail to the check-in");
      return;
    }
    const minutes =
      activityMinutes.trim() === "" ? null : Number(activityMinutes);
    if (
      minutes !== null &&
      (!Number.isInteger(minutes) || minutes < 0 || minutes > 600)
    ) {
      toast.error("Activity minutes must be a whole number from 0 to 600");
      return;
    }
    addCheckIn.mutate({
      patientId,
      data: { note, feeling: checkInFeeling, activityMinutes: minutes },
    });
  };

  const rateSuggestion = (
    suggestion: WellnessSuggestion,
    rating: "helpful" | "not_suitable"
  ) => {
    if (!currentPlan) return;
    rate.mutate({
      patientId,
      planId: currentPlan.id,
      suggestionId: suggestion.id,
      rating,
      reason:
        rating === "not_suitable"
          ? feedbackReasons[suggestion.id]?.trim() || undefined
          : undefined,
    });
  };

  return (
    <>
      <PageHeader
        eyebrow="Patient wellness"
        title="Wellness & recommendations"
        description="A private place for practical, source-linked ideas around food, movement and routine. It does not replace the care team."
      >
        <Button variant="outline" asChild>
          <Link href={`/p/${patientId}/profile`}>
            <Pencil className="h-4 w-4" /> Profile
          </Link>
        </Button>
        <Button variant="outline" asChild>
          <Link href={`/p/${patientId}/cabinet`}>
            <Leaf className="h-4 w-4" /> Cabinet
          </Link>
        </Button>
      </PageHeader>

      <PageBody className="space-y-8">
        <section
          className="rx-label space-y-4 p-5 sm:p-6"
          aria-labelledby="wellness-boundary"
        >
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
            <div className="space-y-2">
              <h2 id="wellness-boundary" className="font-display text-xl">
                Start with a clear boundary
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {data.disclaimer || WELLNESS_DISCLAIMER}
              </p>
            </div>
          </div>
          <label className="flex items-start gap-3 rounded-md border border-primary/20 bg-primary/5 p-4">
            <Checkbox
              checked={data.consent}
              onCheckedChange={checked =>
                setConsent.mutate({ patientId, enabled: checked === true })
              }
              disabled={setConsent.isPending}
              aria-label="Use this patient's saved wellness context with configured AI provider"
            />
            <span className="space-y-1 text-sm">
              <span className="block font-medium">
                Use this patient's saved wellness context with configured AI
                provider
              </span>
              <span className="block text-muted-foreground">
                Only enable this with permission to use this person's health
                information. Personalization uses their profile, medicines, saved
                memories, recent check-ins and feedback. If an AI key is configured,
                this context is sent to {data.provider} for ranking and assistant
                replies. Turning this off stops new use of saved wellness memory;
                it does not erase data already sent. Remove stored history below.
              </span>
            </span>
          </label>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            {data.aiAvailable ? (
              <span className="stamp text-taken">
                <Sparkles className="h-3 w-3" /> AI provider available
              </span>
            ) : (
              <span className="stamp text-due">Source-based fallback</span>
            )}
            <span className="text-muted-foreground">
              Provider: {data.provider}
            </span>
            <Button
              onClick={() => generate.mutate({ patientId })}
              disabled={!data.consent || generate.isPending}
            >
              {generate.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              Generate recommendations
            </Button>
          </div>
          {!data.aiAvailable && (
            <p className="text-sm text-due">
              Source-based suggestions; add an AI key in Vercel for AI ranking.
            </p>
          )}
        </section>

        {data.stale && (
          <div
            className="flex flex-col gap-3 rounded-md border border-due/40 bg-due/10 p-4 sm:flex-row sm:items-center sm:justify-between"
            role="status"
          >
            <div>
              <div className="font-medium text-due">
                These recommendations need a refresh
              </div>
              <p className="text-sm text-muted-foreground">
                The patient profile, medicines or saved context changed, so older advice is hidden
                until it is generated again.
              </p>
            </div>
            <Button
              variant="outline"
              onClick={() => generate.mutate({ patientId })}
              disabled={!data.consent || generate.isPending}
            >
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
          </div>
        )}

        <section
          aria-labelledby="recommendations-heading"
          className="space-y-4"
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="eyebrow">The current page</div>
              <h2
                id="recommendations-heading"
                className="font-display text-2xl"
              >
                Recommendations
              </h2>
            </div>
            {visiblePlan && (
              <div className="text-left text-xs text-muted-foreground sm:text-right">
                <div>
                  {visiblePlan.mode === "ai"
                    ? "AI-ranked from approved sources"
                    : "Source-based guided mode"}
                </div>
                <div>Generated {formatTimestamp(visiblePlan.createdAt)}</div>
              </div>
            )}
          </div>
          {visiblePlan ? (
            <div className="space-y-5">
              <div className="rounded-md border border-primary/20 bg-primary/5 p-4 text-sm leading-relaxed">
                {visiblePlan.plan.summary}
              </div>
              <div className="grid gap-5 xl:grid-cols-3">
                {visiblePlan.plan.suggestions.map(suggestion => {
                  const feedback = feedbackFor(suggestion);
                  return (
                    <SuggestionCard
                      key={suggestion.id}
                      suggestion={suggestion}
                      planId={visiblePlan.id}
                      sources={data.sources}
                      feedback={
                        feedback
                          ? { rating: feedback.rating, reason: feedback.reason }
                          : undefined
                      }
                      onRate={rating => rateSuggestion(suggestion, rating)}
                      reason={
                        feedbackReasons[suggestion.id] ?? feedback?.reason ?? ""
                      }
                      onReasonChange={reason =>
                        setFeedbackReasons(current => ({
                          ...current,
                          [suggestion.id]: reason,
                        }))
                      }
                      ratingPending={rate.isPending}
                    />
                  );
                })}
              </div>
              {visiblePlan.plan.questions.length > 0 && (
                <div className="rounded-md border border-border/80 p-4">
                  <div className="eyebrow mb-2">
                    Questions for the care team
                  </div>
                  <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                    {visiblePlan.plan.questions.map(question => (
                      <li key={question}>{question}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-md border border-dashed border-border p-7 text-center">
              <Leaf className="mx-auto h-7 w-7 text-muted-foreground" />
              <h3 className="mt-3 font-display text-xl">
                No current advice to review
              </h3>
              <p className="mx-auto mt-1 max-w-lg text-sm text-muted-foreground">
                Consent first, then generate a source-based or AI-ranked set of
                suggestions. If context changed, refresh to avoid showing old
                advice.
              </p>
            </div>
          )}
        </section>

        <section aria-labelledby="memories-heading" className="space-y-4">
          <div>
            <div className="eyebrow">Private context</div>
            <h2 id="memories-heading" className="font-display text-2xl">
              What CareCycle remembers
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              Only add facts you want to keep for wellness suggestions.
              Clinician advice here is reported by a caregiver, not
              independently verified.
            </p>
          </div>
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(18rem,0.7fr)]">
            <div className="space-y-3">
              {data.memories.length === 0 ? (
                <div className="rounded-md border border-dashed border-border p-6 text-sm text-muted-foreground">
                  Nothing saved yet. Add a preference, goal, mobility note or
                  care-team instruction.
                </div>
              ) : (
                data.memories.map(memory => (
                  <div
                    key={memory.id}
                    className="flex flex-col gap-3 rounded-md border border-border/80 bg-card/60 p-4 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="stamp text-primary">
                          {formatCategory(memory.category)}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {sourceLabel(memory.source)}
                        </span>
                      </div>
                      <p className="text-sm leading-relaxed">
                        {memory.content}
                      </p>
                      <p className="font-mono text-[0.68rem] text-muted-foreground">
                        Saved {formatTimestamp(memory.updatedAt)} · added{" "}
                        {formatTimestamp(memory.createdAt)}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => startEditingMemory(memory)}
                        aria-label={`Edit ${formatCategory(memory.category)} memory`}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className="text-missed hover:text-missed"
                            disabled={deleteMemory.isPending}
                            aria-label="Delete wellness memory"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent className="bg-card">
                          <AlertDialogHeader>
                            <AlertDialogTitle>
                              Delete this saved context?
                            </AlertDialogTitle>
                            <AlertDialogDescription>
                              This fact will be removed from future wellness
                              context. Saved recommendation plans and their
                              feedback will also be removed so they cannot retain
                              this fact. Generate new suggestions afterward.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction
                              className="bg-missed hover:bg-missed/90"
                              disabled={deleteMemory.isPending}
                              onClick={() =>
                                deleteMemory.mutate({
                                  patientId,
                                  id: memory.id,
                                })
                              }
                            >
                              Delete
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </div>
                ))
              )}
            </div>
            <Card className="h-fit border-border/80 shadow-none">
              <CardHeader className="pb-3">
                <CardTitle className="font-display text-xl">
                  {editingMemoryId === null ? "Add context" : "Edit context"}
                </CardTitle>
                <CardDescription>
                  Keep entries specific and easy for another caregiver to
                  understand.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <label
                    className="text-sm font-medium"
                    htmlFor="memory-category"
                  >
                    Category
                  </label>
                  <Select
                    value={memoryDraft.category}
                    onValueChange={value =>
                      setMemoryDraft(current => ({
                        ...current,
                        category: value as MemoryCategory,
                      }))
                    }
                  >
                    <SelectTrigger id="memory-category" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {MEMORY_CATEGORIES.map(category => (
                        <SelectItem key={category} value={category}>
                          {CATEGORY_LABELS[category]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <label
                    className="text-sm font-medium"
                    htmlFor="memory-source"
                  >
                    Source
                  </label>
                  <Select
                    value={memoryDraft.source}
                    onValueChange={value =>
                      setMemoryDraft(current => ({
                        ...current,
                        source: value as MemorySource,
                      }))
                    }
                  >
                    <SelectTrigger id="memory-source" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {MEMORY_SOURCES.map(source => (
                        <SelectItem key={source} value={source}>
                          {SOURCE_LABELS[source]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <label
                    className="text-sm font-medium"
                    htmlFor="memory-content"
                  >
                    What should be remembered?
                  </label>
                  <Textarea
                    id="memory-content"
                    value={memoryDraft.content}
                    onChange={event =>
                      setMemoryDraft(current => ({
                        ...current,
                        content: event.target.value,
                      }))
                    }
                    maxLength={600}
                    rows={4}
                    placeholder="e.g. Prefers soft foods at breakfast"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    onClick={saveMemoryDraft}
                    disabled={saveMemory.isPending}
                  >
                    {saveMemory.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    {editingMemoryId === null
                      ? "Save context"
                      : "Update context"}
                  </Button>
                  {editingMemoryId !== null && (
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setEditingMemoryId(null);
                        setMemoryDraft(emptyMemory);
                      }}
                    >
                      <X className="h-4 w-4" /> Cancel
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </section>

        <section aria-labelledby="check-ins-heading" className="space-y-4">
          <div>
            <div className="eyebrow">A small daily note</div>
            <h2 id="check-ins-heading" className="font-display text-2xl">
              Recent check-ins
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Record how the day felt without turning it into a clinical score.
            </p>
          </div>
          <div className="grid gap-5 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
            <Card className="h-fit border-border/80 shadow-none">
              <CardHeader className="pb-3">
                <CardTitle className="font-display text-xl">
                  Add a check-in
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <label
                    className="text-sm font-medium"
                    htmlFor="check-in-note"
                  >
                    Note
                  </label>
                  <Textarea
                    id="check-in-note"
                    value={checkInNote}
                    onChange={event => setCheckInNote(event.target.value)}
                    maxLength={1000}
                    rows={4}
                    placeholder="How did today go?"
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-2">
                    <label
                      className="text-sm font-medium"
                      htmlFor="check-in-feeling"
                    >
                      Feeling
                    </label>
                    <Select
                      value={checkInFeeling}
                      onValueChange={value => {
                        if (isFeeling(value)) setCheckInFeeling(value);
                      }}
                    >
                      <SelectTrigger id="check-in-feeling" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(["good", "okay", "difficult"] as const).map(
                          feeling => (
                            <SelectItem key={feeling} value={feeling}>
                              {FEELING_LABELS[feeling]}
                            </SelectItem>
                          )
                        )}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <label
                      className="text-sm font-medium"
                      htmlFor="activity-minutes"
                    >
                      Activity minutes{" "}
                      <span className="font-normal text-muted-foreground">
                        (optional)
                      </span>
                    </label>
                    <Input
                      id="activity-minutes"
                      type="number"
                      min={0}
                      max={600}
                      step={1}
                      value={activityMinutes}
                      onChange={event => setActivityMinutes(event.target.value)}
                      placeholder="0"
                    />
                  </div>
                </div>
                <Button onClick={submitCheckIn} disabled={addCheckIn.isPending}>
                  {addCheckIn.isPending && (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  )}{" "}
                  Save check-in
                </Button>
              </CardContent>
            </Card>
            <div className="space-y-3">
              {data.checkIns.length === 0 ? (
                <div className="rounded-md border border-dashed border-border p-6 text-sm text-muted-foreground">
                  No check-ins yet. A short note can help keep recommendations
                  grounded in the person's lived routine.
                </div>
              ) : (
                data.checkIns.map(checkIn => (
                  <div
                    key={checkIn.id}
                    className="flex flex-col gap-3 rounded-md border border-border/80 bg-card/60 p-4 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="stamp text-primary">
                          {FEELING_LABELS[checkIn.feeling]}
                        </span>
                        <span className="font-mono text-[0.68rem] text-muted-foreground">
                          {formatTimestamp(checkIn.createdAt)}
                        </span>
                      </div>
                      <p className="text-sm leading-relaxed">{checkIn.note}</p>
                      {checkIn.activityMinutes !== null && (
                        <p className="text-xs text-muted-foreground">
                          Activity: {checkIn.activityMinutes} minutes
                        </p>
                      )}
                    </div>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="self-start text-missed hover:text-missed"
                          disabled={deleteCheckIn.isPending}
                          aria-label="Delete check-in"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent className="bg-card">
                        <AlertDialogHeader>
                          <AlertDialogTitle>
                            Delete this check-in?
                          </AlertDialogTitle>
                          <AlertDialogDescription>
                            This note will be removed from wellness history.
                            Saved recommendation plans and their feedback will
                            also be removed. Generate new suggestions afterward.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            className="bg-missed hover:bg-missed/90"
                            disabled={deleteCheckIn.isPending}
                            onClick={() =>
                              deleteCheckIn.mutate({
                                patientId,
                                id: checkIn.id,
                              })
                            }
                          >
                            Delete
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>

        <section className="border-t border-border/70 pt-6">
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                variant="outline"
                className="border-missed/40 text-missed hover:text-missed"
                disabled={clear.isPending}
              >
                <Trash2 className="h-4 w-4" /> Clear wellness history
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent className="bg-card">
              <AlertDialogHeader>
                <AlertDialogTitle>Clear all wellness history?</AlertDialogTitle>
                <AlertDialogDescription>
                  This removes saved wellness context, check-ins, recommendation
                  plans and feedback for this patient. Medicines, dose history,
                  Cabinet and Assistant chat are not affected.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Keep history</AlertDialogCancel>
                <AlertDialogAction
                  className="bg-missed hover:bg-missed/90"
                  disabled={clear.isPending}
                  onClick={() => clear.mutate({ patientId })}
                >
                  Clear wellness history
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          <p className="mt-2 text-xs text-muted-foreground">
            Use this when the saved context should no longer be kept. Medicines
            and chat remain unchanged.
          </p>
        </section>
      </PageBody>
    </>
  );
}
