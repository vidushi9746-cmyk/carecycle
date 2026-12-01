import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  DEMO_WELLNESS_SUGGESTIONS,
  type DemoAction,
  type DemoState,
} from "@shared/demo";
import { WELLNESS_DISCLAIMER, WELLNESS_SOURCES } from "@shared/wellness";
import {
  Check,
  ExternalLink,
  Pencil,
  Plus,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from "lucide-react";
import { useState, type Dispatch } from "react";

type Props = { state: DemoState; dispatch: Dispatch<DemoAction> };

type EditingMemory = { id: string; content: string } | null;

export default function DemoWellness({ state, dispatch }: Props) {
  const [memoryContent, setMemoryContent] = useState("");
  const [memoryCategory, setMemoryCategory] = useState<
    "food_preference" | "mobility" | "clinician_instruction" | "goal" | "other"
  >("food_preference");
  const [memorySource, setMemorySource] = useState<
    "caregiver" | "patient" | "clinician"
  >("caregiver");
  const [editingMemory, setEditingMemory] = useState<EditingMemory>(null);
  const [checkInNote, setCheckInNote] = useState("");
  const [checkInFeeling, setCheckInFeeling] = useState<
    "good" | "okay" | "difficult"
  >("okay");
  const [activityMinutes, setActivityMinutes] = useState("");

  const addMemory = () => {
    const content = memoryContent.trim();
    if (content.length < 3) return;
    dispatch({
      type: "add_memory",
      memory: {
        id: `demo-memory-${Date.now()}`,
        category: memoryCategory,
        content,
        source: memorySource,
        updatedAt: new Date().toISOString(),
      },
    });
    setMemoryContent("");
  };

  const addCheckIn = () => {
    const note = checkInNote.trim();
    if (note.length < 3) return;
    const parsedActivity = activityMinutes.trim()
      ? Number(activityMinutes)
      : null;
    dispatch({
      type: "add_check_in",
      checkIn: {
        id: `demo-check-in-${Date.now()}`,
        note,
        feeling: checkInFeeling,
        activityMinutes: Number.isFinite(parsedActivity)
          ? parsedActivity
          : null,
        createdAt: new Date().toISOString(),
      },
    });
    setCheckInNote("");
    setActivityMinutes("");
  };

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-primary/25 bg-primary/5 p-4 text-sm leading-relaxed">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div>
            <p className="font-medium text-primary">
              Wellness ideas are source-linked and deliberately general.
            </p>
            <p className="mt-1 text-ink/70">
              This demo never diagnoses, changes medicines, or sends your notes
              anywhere. Consent below is a local preview control, not a provider
              request.
            </p>
          </div>
        </div>
      </div>

      <Card className="rx-label gap-0">
        <CardHeader className="border-b">
          <div className="eyebrow">Browser memory · fictional patient</div>
          <CardTitle className="font-display text-2xl">
            What CareCycle remembers
          </CardTitle>
          <CardDescription>
            Caregiver-confirmed notes only. Edit or delete them to see how a
            private demo ledger might feel.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5 pt-6">
          <div className="grid gap-3 md:grid-cols-[1fr_1fr]">
            <div className="space-y-1.5">
              <Label htmlFor="demo-memory">A note to remember</Label>
              <Input
                id="demo-memory"
                value={memoryContent}
                onChange={event => setMemoryContent(event.target.value)}
                placeholder="e.g. Prefers vegetarian meals"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="demo-memory-category">Category</Label>
                <select
                  id="demo-memory-category"
                  value={memoryCategory}
                  onChange={event =>
                    setMemoryCategory(
                      event.target.value as typeof memoryCategory
                    )
                  }
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="food_preference">Food preference</option>
                  <option value="mobility">Mobility</option>
                  <option value="clinician_instruction">Care-team note</option>
                  <option value="goal">Goal</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="demo-memory-source">Source</Label>
                <select
                  id="demo-memory-source"
                  value={memorySource}
                  onChange={event =>
                    setMemorySource(event.target.value as typeof memorySource)
                  }
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="caregiver">Caregiver</option>
                  <option value="patient">Patient</option>
                  <option value="clinician">Clinician</option>
                </select>
              </div>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={addMemory}
            disabled={memoryContent.trim().length < 3}
          >
            <Plus className="h-4 w-4" /> Add browser note
          </Button>

          <div className="space-y-3">
            {state.memories.length === 0 && (
              <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
                No demo notes yet. Add one above; it will disappear on refresh
                or reset.
              </p>
            )}
            {state.memories.map(memory => (
              <div
                key={memory.id}
                className="rounded-md border bg-background/50 p-3"
              >
                {editingMemory?.id === memory.id ? (
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input
                      value={editingMemory.content}
                      onChange={event =>
                        setEditingMemory({
                          id: memory.id,
                          content: event.target.value,
                        })
                      }
                      aria-label="Edit demo memory"
                      autoFocus
                    />
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          if (editingMemory.content.trim().length >= 3)
                            dispatch({
                              type: "update_memory",
                              memoryId: memory.id,
                              content: editingMemory.content.trim(),
                              updatedAt: new Date().toISOString(),
                            });
                          setEditingMemory(null);
                        }}
                      >
                        <Check className="h-3.5 w-3.5" /> Save
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditingMemory(null)}
                      >
                        <X className="h-3.5 w-3.5" /> Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="mb-1 flex flex-wrap items-center gap-2">
                        <Badge variant="secondary">
                          {memory.category.replaceAll("_", " ")}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          Source: {memory.source}
                        </span>
                      </div>
                      <p className="text-sm">{memory.content}</p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        aria-label="Edit demo memory"
                        onClick={() =>
                          setEditingMemory({
                            id: memory.id,
                            content: memory.content,
                          })
                        }
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        aria-label="Delete demo memory"
                        onClick={() =>
                          dispatch({
                            type: "delete_memory",
                            memoryId: memory.id,
                          })
                        }
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card className="rx-label gap-0">
        <CardHeader className="border-b">
          <div className="eyebrow">A small daily check-in</div>
          <CardTitle className="font-display text-2xl">
            How is Asha doing?
          </CardTitle>
          <CardDescription>
            Add or remove a fictional check-in; nothing is persisted beyond this
            tab.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5 pt-6">
          <div className="grid gap-3 md:grid-cols-[1fr_10rem_8rem_auto] md:items-end">
            <div className="space-y-1.5">
              <Label htmlFor="demo-check-in">Note</Label>
              <Input
                id="demo-check-in"
                value={checkInNote}
                onChange={event => setCheckInNote(event.target.value)}
                placeholder="e.g. Felt steady after breakfast"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="demo-feeling">Feeling</Label>
              <select
                id="demo-feeling"
                value={checkInFeeling}
                onChange={event =>
                  setCheckInFeeling(event.target.value as typeof checkInFeeling)
                }
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="good">Good</option>
                <option value="okay">Okay</option>
                <option value="difficult">Difficult</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="demo-activity">Minutes</Label>
              <Input
                id="demo-activity"
                type="number"
                min={0}
                max={600}
                value={activityMinutes}
                onChange={event => setActivityMinutes(event.target.value)}
                placeholder="Optional"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={addCheckIn}
              disabled={checkInNote.trim().length < 3}
            >
              <Plus className="h-4 w-4" /> Add
            </Button>
          </div>
          <div className="space-y-2">
            {state.checkIns.length === 0 && (
              <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
                No check-ins yet.
              </p>
            )}
            {state.checkIns.map(checkIn => (
              <div
                key={checkIn.id}
                className="flex items-start justify-between gap-3 rounded-md border p-3"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{checkIn.feeling}</Badge>
                    <span className="font-mono text-xs text-muted-foreground">
                      {new Date(checkIn.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="mt-1 text-sm">
                    {checkIn.note}
                    {checkIn.activityMinutes !== null
                      ? ` · ${checkIn.activityMinutes} min`
                      : ""}
                  </p>
                </div>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Delete demo check-in"
                  onClick={() =>
                    dispatch({ type: "delete_check_in", checkInId: checkIn.id })
                  }
                >
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card className="rx-label gap-0">
        <CardHeader className="border-b">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="eyebrow">Consent preview</div>
              <CardTitle className="font-display text-2xl">
                Keep wellness context separate
              </CardTitle>
            </div>
            <Switch
              checked={state.consent}
              onCheckedChange={consent =>
                dispatch({ type: "set_consent", consent })
              }
              aria-label="Toggle demo wellness consent"
            />
          </div>
          <CardDescription>
            This toggle only changes browser memory in the demo. It never sends
            context to an AI provider.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-6">
          <div className="rounded-md border bg-muted/30 p-4 text-sm leading-relaxed">
            {state.consent
              ? "Consent preview is on. In the real product, this would be the explicit boundary before a configured provider receives wellness context."
              : "Consent preview is off. The demo still shows curated source-based cards because no sign-in, provider key, or live assistant is needed here."}
          </div>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <div>
          <div className="eyebrow">Source-linked Wellness ideas</div>
          <h3 className="mt-1 font-display text-2xl">
            A calm starting point, not medical advice
          </h3>
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          {DEMO_WELLNESS_SUGGESTIONS.map(suggestion => {
            const feedback = state.feedback[suggestion.id];
            return (
              <Card key={suggestion.id} className="gap-0">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-3">
                    <CardTitle className="text-base leading-snug">
                      {suggestion.title}
                    </CardTitle>
                    <Badge variant="outline">{suggestion.category}</Badge>
                  </div>
                  <CardDescription>{suggestion.why}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <p className="text-sm leading-relaxed">{suggestion.body}</p>
                  <p className="border-l-2 border-primary/40 pl-3 text-xs leading-relaxed text-muted-foreground">
                    <span className="font-medium text-ink">Review first:</span>{" "}
                    {suggestion.caution}
                  </p>
                  <div className="space-y-1.5">
                    <div className="eyebrow">Sources</div>
                    {suggestion.sourceIds.map(sourceId => {
                      const source = WELLNESS_SOURCES.find(
                        item => item.id === sourceId
                      );
                      return source ? (
                        <a
                          key={source.id}
                          href={source.url}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-1 text-xs text-primary underline-offset-4 hover:underline"
                        >
                          {source.title}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : null;
                    })}
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t pt-3">
                    <span className="text-xs text-muted-foreground">
                      Was this framing useful?
                    </span>
                    <div className="flex gap-1">
                      <Button
                        type="button"
                        size="icon-sm"
                        variant={feedback === "helpful" ? "default" : "ghost"}
                        aria-label="Mark suggestion helpful"
                        onClick={() =>
                          dispatch({
                            type: "set_feedback",
                            suggestionId: suggestion.id,
                            feedback: "helpful",
                          })
                        }
                      >
                        <ThumbsUp className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant={
                          feedback === "not_suitable" ? "destructive" : "ghost"
                        }
                        aria-label="Mark suggestion not suitable"
                        onClick={() =>
                          dispatch({
                            type: "set_feedback",
                            suggestionId: suggestion.id,
                            feedback: "not_suitable",
                          })
                        }
                      >
                        <ThumbsDown className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                  {feedback && (
                    <p className="text-xs text-primary">
                      Saved in this browser demo:{" "}
                      {feedback === "helpful" ? "helpful" : "not suitable"}.
                    </p>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {WELLNESS_DISCLAIMER}
        </p>
      </div>
    </div>
  );
}
