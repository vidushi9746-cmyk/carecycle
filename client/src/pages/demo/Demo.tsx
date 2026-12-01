import { Logo } from "@/components/brand/Logo";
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
import {
  DEMO_PRESCRIPTION_TEXT,
  demoReducer,
  getDaysOfSupply,
  getDoseMedicine,
  isRefillPreview,
  type DemoAction,
  type DemoDoseStatus,
  type DemoState,
  type DemoStep,
  createInitialDemoState,
} from "@shared/demo";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  CircleHelp,
  Clock3,
  ExternalLink,
  FileText,
  FlaskConical,
  HeartPulse,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Stethoscope,
} from "lucide-react";
import { useEffect, useReducer } from "react";
import { Link } from "wouter";
import DemoWellness from "./DemoWellness";

const STEPS: { id: DemoStep; label: string; short: string }[] = [
  { id: "extract", label: "See extraction", short: "01" },
  { id: "review", label: "Review result", short: "02" },
  { id: "schedule", label: "Schedule sample", short: "03" },
  { id: "log", label: "Log doses", short: "04" },
  { id: "caregiver", label: "Preview status", short: "05" },
  { id: "wellness", label: "Try Wellness", short: "06" },
];

function statusClass(status: DemoDoseStatus) {
  if (status === "taken") return "border-taken/40 bg-taken/8 text-taken";
  if (status === "missed") return "border-missed/40 bg-missed/8 text-missed";
  if (status === "skipped")
    return "border-skipped/40 bg-skipped/8 text-skipped";
  return "border-due/40 bg-due/8 text-due";
}

function StatusPill({ status }: { status: DemoDoseStatus }) {
  const label =
    status === "upcoming"
      ? "Upcoming"
      : status === "taken"
        ? "Taken"
        : status === "missed"
          ? "Missed"
          : "Skipped";
  return (
    <span className={`stamp rotate-0 ${statusClass(status)}`}>
      {status === "taken" ? (
        <Check className="h-3 w-3" />
      ) : status === "skipped" ? (
        <CircleHelp className="h-3 w-3" />
      ) : (
        <Clock3 className="h-3 w-3" />
      )}
      {label}
    </span>
  );
}

function BoundaryNote({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-dashed border-primary/40 bg-primary/5 p-4 text-sm leading-relaxed">
      <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
      <p>{children}</p>
    </div>
  );
}

function StepHeading({
  eyebrow,
  title,
  body,
}: {
  eyebrow: string;
  title: string;
  body: string;
}) {
  return (
    <div className="max-w-2xl">
      <div className="eyebrow">{eyebrow}</div>
      <h2 className="mt-2 font-display text-3xl font-medium sm:text-4xl">
        {title}
      </h2>
      <p className="mt-3 leading-relaxed text-ink/70">{body}</p>
    </div>
  );
}

function ExtractionStep({
  state,
  dispatch,
}: {
  state: DemoState;
  dispatch: React.Dispatch<DemoAction>;
}) {
  useEffect(() => {
    if (state.extractionStatus !== "extracting") return;
    const timer = window.setTimeout(
      () => dispatch({ type: "complete_extraction" }),
      650
    );
    return () => window.clearTimeout(timer);
  }, [state.extractionStatus, dispatch]);
  return (
    <div className="space-y-6">
      <StepHeading
        eyebrow="01 / simulated scan"
        title="Watch a prescription become a draft"
        body="This is a curated text simulation — not OCR, not a real upload, and not a live AI response. Nothing leaves this browser."
      />
      <BoundaryNote>
        <strong>Demo boundary:</strong> The sample patient and prescription are
        fictional. No camera permission, file picker, notification request,
        sign-in, or health data is needed.
      </BoundaryNote>
      <div className="grid gap-5 lg:grid-cols-[0.85fr_1.15fr]">
        <Card className="rx-label gap-0">
          <CardHeader className="border-b">
            <div className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-primary" />
              <CardTitle className="font-display text-2xl">
                Sample prescription
              </CardTitle>
            </div>
            <CardDescription>
              Fictional document prepared for the walkthrough
            </CardDescription>
          </CardHeader>
          <CardContent className="ledger-lines min-h-64 whitespace-pre-line p-6 font-mono text-sm leading-[2.4] text-ink/80">
            {DEMO_PRESCRIPTION_TEXT}
          </CardContent>
        </Card>
        <Card className="gap-0">
          <CardHeader>
            <Badge variant="secondary" className="w-fit">
              <FlaskConical className="h-3 w-3" /> Simulation
            </Badge>
            <CardTitle className="font-display text-2xl">
              No real scan required
            </CardTitle>
            <CardDescription>
              Press the button to reveal a prewritten extraction result.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-md border bg-muted/25 p-4 text-sm leading-relaxed">
              {state.extractionStatus === "idle" &&
                "Ready when you are. The next step uses only the fictional sample above."}
              {state.extractionStatus === "extracting" &&
                "Simulating extraction… no provider or server is running."}
              {state.extractionStatus === "complete" &&
                "Extraction simulation complete. You can review and edit the draft before scheduling."}
            </div>
            <Button
              size="lg"
              onClick={() => {
                dispatch({ type: "start_extraction" });
              }}
              disabled={state.extractionStatus === "extracting"}
            >
              {state.extractionStatus === "complete"
                ? "Run simulation again"
                : "Simulate extraction"}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function ReviewStep({
  state,
  dispatch,
}: {
  state: DemoState;
  dispatch: React.Dispatch<DemoAction>;
}) {
  if (state.extractionStatus !== "complete")
    return (
      <div className="space-y-6">
        <StepHeading
          eyebrow="02 / caregiver review"
          title="Check the draft before it becomes a schedule"
          body="In the real app, a caregiver reviews a result. Here, the result is deliberately fictional and editable."
        />
        <BoundaryNote>
          Complete the simulated extraction first. Use the step navigation or
          the button below to go back.
        </BoundaryNote>
        <Button
          variant="outline"
          onClick={() => dispatch({ type: "set_step", step: "extract" })}
        >
          <ArrowLeft className="h-4 w-4" /> Back to extraction
        </Button>
      </div>
    );
  return (
    <div className="space-y-6">
      <StepHeading
        eyebrow="02 / caregiver review"
        title="Check the draft before it becomes a schedule"
        body="Try changing a name, strength, time, or instruction. Edits stay in React state, reset sample logs, and require review again; they are never written to an account."
      />
      <Card className="rx-label gap-0">
        <CardHeader className="border-b">
          <CardTitle className="font-display text-2xl">
            Editable sample result
          </CardTitle>
          <CardDescription>
            Caregiver confirmation is required before the sample doses appear.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5 pt-6">
          {state.medicines.map(medicine => (
            <div
              key={medicine.id}
              className="grid gap-3 rounded-md border bg-background/50 p-4 md:grid-cols-[1fr_9rem_8rem_1fr]"
            >
              <div className="space-y-1.5">
                <Label htmlFor={`${medicine.id}-name`}>Medicine</Label>
                <Input
                  id={`${medicine.id}-name`}
                  value={medicine.name}
                  onChange={event =>
                    dispatch({
                      type: "update_medicine",
                      medicineId: medicine.id,
                      patch: { name: event.target.value },
                    })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${medicine.id}-strength`}>Strength</Label>
                <Input
                  id={`${medicine.id}-strength`}
                  value={medicine.strength}
                  onChange={event =>
                    dispatch({
                      type: "update_medicine",
                      medicineId: medicine.id,
                      patch: { strength: event.target.value },
                    })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${medicine.id}-time`}>Sample time</Label>
                <Input
                  id={`${medicine.id}-time`}
                  type="time"
                  value={medicine.time}
                  onChange={event =>
                    dispatch({
                      type: "update_medicine",
                      medicineId: medicine.id,
                      patch: { time: event.target.value },
                    })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${medicine.id}-instructions`}>
                  Instructions
                </Label>
                <Input
                  id={`${medicine.id}-instructions`}
                  value={medicine.instructions}
                  onChange={event =>
                    dispatch({
                      type: "update_medicine",
                      medicineId: medicine.id,
                      patch: { instructions: event.target.value },
                    })
                  }
                />
              </div>
            </div>
          ))}
          <Button
            size="lg"
            disabled={
              !state.medicines.every(
                m => m.name.trim() && /^([01]\d|2[0-3]):[0-5]\d$/.test(m.time)
              )
            }
            onClick={() => dispatch({ type: "review_medicines" })}
          >
            Review complete <ArrowRight className="h-4 w-4" />
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

function ScheduleStep({
  state,
  dispatch,
}: {
  state: DemoState;
  dispatch: React.Dispatch<DemoAction>;
}) {
  return (
    <div className="space-y-6">
      <StepHeading
        eyebrow="03 / sample schedule"
        title="Turn the reviewed draft into two sample doses"
        body="This creates only in-memory demo reminders for Asha's fictional day. It does not ask for notifications or touch the real medicine cabinet."
      />
      <Card className="rx-label gap-0">
        <CardHeader className="border-b">
          <CardTitle className="font-display text-2xl">
            Ready to schedule?
          </CardTitle>
          <CardDescription>
            Sample stock is shown so the later refill preview has something to
            demonstrate.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 pt-6">
          {state.medicines.map(medicine => (
            <div
              key={medicine.id}
              className="flex flex-col gap-2 rounded-md border p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <div className="font-medium">
                  {medicine.name}{" "}
                  <span className="font-normal text-muted-foreground">
                    {medicine.strength}
                  </span>
                </div>
                <div className="mt-1 text-sm text-muted-foreground">
                  {medicine.time} · {medicine.doseAmount} {medicine.doseUnit} ·{" "}
                  {medicine.instructions}
                </div>
              </div>
              <Badge variant="outline">
                {medicine.initialStock} {medicine.doseUnit}s in sample stock
              </Badge>
            </div>
          ))}
          <div className="pt-2">
            <Button
              size="lg"
              onClick={() => dispatch({ type: "schedule_medicines" })}
              disabled={!state.reviewed}
            >
              {state.scheduled
                ? "Sample scheduled"
                : "Schedule sample medicines"}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function LogStep({
  state,
  dispatch,
}: {
  state: DemoState;
  dispatch: React.Dispatch<DemoAction>;
}) {
  if (!state.scheduled)
    return (
      <div className="space-y-6">
        <StepHeading
          eyebrow="04 / dose log"
          title="See status and stock change together"
          body="Schedule the sample medicines first, then try Taken or Skipped."
        />
        <BoundaryNote>
          This keeps the walkthrough in order; no reminder or notification is
          created.
        </BoundaryNote>
        <Button
          variant="outline"
          onClick={() => dispatch({ type: "set_step", step: "schedule" })}
        >
          <ArrowLeft className="h-4 w-4" /> Go to sample schedule
        </Button>
      </div>
    );
  return (
    <div className="space-y-6">
      <StepHeading
        eyebrow="04 / dose log"
        title="See status and stock change together"
        body="Taken removes one sample tablet from stock. Skipped and simulated missed doses leave stock alone. The low-stock sample shows a refill nudge; you can undo each status."
      />
      <div className="grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
        <Card className="rx-label gap-0">
          <CardHeader className="border-b">
            <CardTitle className="font-display text-2xl">
              Asha's sample day
            </CardTitle>
            <CardDescription>
              Every control below is local browser state.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 pt-6">
            {state.doses.map(dose => {
              const medicine = getDoseMedicine(state, dose);
              return (
                <div
                  key={dose.id}
                  className="flex flex-col gap-3 rounded-md border p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-start gap-3">
                    <div className="rounded-full border border-primary/20 bg-primary/5 p-2 text-primary">
                      <Clock3 className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="font-medium">
                        {medicine?.name}{" "}
                        <span className="font-normal text-muted-foreground">
                          {medicine?.strength}
                        </span>
                      </div>
                      <div className="mt-1 font-mono text-xs text-muted-foreground">
                        {dose.time} · {medicine?.instructions}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill status={dose.status} />
                    <Button
                      type="button"
                      size="sm"
                      variant={dose.status === "taken" ? "default" : "outline"}
                      onClick={() =>
                        dispatch({
                          type: "set_dose_status",
                          doseId: dose.id,
                          status:
                            dose.status === "taken" ? "upcoming" : "taken",
                        })
                      }
                    >
                      {dose.status === "taken" ? "Undo taken" : "Taken"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={
                        dose.status === "skipped" ? "secondary" : "ghost"
                      }
                      onClick={() =>
                        dispatch({
                          type: "set_dose_status",
                          doseId: dose.id,
                          status:
                            dose.status === "skipped" ? "upcoming" : "skipped",
                        })
                      }
                    >
                      {dose.status === "skipped" ? "Undo skipped" : "Skip"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        dispatch({
                          type: "set_dose_status",
                          doseId: dose.id,
                          status:
                            dose.status === "missed" ? "upcoming" : "missed",
                        })
                      }
                    >
                      {dose.status === "missed"
                        ? "Undo missed"
                        : "Simulate missed"}
                    </Button>
                  </div>
                </div>
              );
            })}
            <div className="rounded-md border border-dashed bg-muted/20 p-3 text-sm text-muted-foreground">
              Optional curated assistant simulation: one fixed action, no
              free-form commands or live tools.
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => dispatch({ type: "run_curated_assistant_action" })}
            >
              <Sparkles className="h-4 w-4" /> Run sample assistant action
            </Button>
            {state.assistantMessage && (
              <p className="text-sm text-primary">{state.assistantMessage}</p>
            )}
          </CardContent>
        </Card>
        <div className="space-y-4">
          {state.medicines.map(medicine => {
            const days = getDaysOfSupply(state, medicine.id);
            const refill = isRefillPreview(state, medicine.id);
            return (
              <Card key={medicine.id} className="gap-0">
                <CardHeader className="pb-3">
                  <div className="eyebrow">Stock preview</div>
                  <CardTitle className="text-lg">{medicine.name}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex items-end justify-between">
                    <span className="font-mono text-3xl text-primary">
                      {medicine.stock}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {medicine.doseUnit}s left
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className={`h-full rounded-full transition-all ${refill ? "bg-due" : "bg-primary"}`}
                      style={{
                        width: `${Math.min(100, (medicine.stock / medicine.initialStock) * 100)}%`,
                      }}
                    />
                  </div>
                  <p className="text-sm text-muted-foreground">
                    About {days} day{days === 1 ? "" : "s"} of sample supply.
                  </p>
                  {refill && (
                    <Badge variant="outline" className="border-due/50 text-due">
                      Refill preview · sample stock is low
                    </Badge>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function CaregiverStep({
  state,
  dispatch,
}: {
  state: DemoState;
  dispatch: React.Dispatch<DemoAction>;
}) {
  return (
    <div className="space-y-6">
      <StepHeading
        eyebrow="05 / caregiver view"
        title="Preview what family could see"
        body="This is a non-shareable status mock. No link is created, copied, stored, or sent."
      />
      <BoundaryNote>
        <strong>Sharing is disabled in demo mode.</strong> The preview below is
        rendered from fictional browser state only; it is not a public caregiver
        URL.
      </BoundaryNote>
      <Card className="rx-label gap-0">
        <CardHeader className="border-b">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="eyebrow">CareCycle status · preview only</div>
              <CardTitle className="font-display text-2xl">
                {state.patientName}'s day
              </CardTitle>
              <CardDescription>
                Fictional patient · {state.patientAge} · local sample status
              </CardDescription>
            </div>
            <Badge variant="secondary">
              <ShieldAlert className="h-3 w-3" /> No live link
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 pt-6">
          <div className="grid gap-3 sm:grid-cols-2">
            {state.doses.map(dose => {
              const medicine = getDoseMedicine(state, dose);
              return (
                <div
                  key={dose.id}
                  className="flex items-center justify-between rounded-md border bg-background/50 p-4"
                >
                  <div>
                    <div className="font-medium">{medicine?.name}</div>
                    <div className="font-mono text-xs text-muted-foreground">
                      {dose.time}
                    </div>
                  </div>
                  <StatusPill status={dose.status} />
                </div>
              );
            })}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {state.medicines.map(medicine => (
              <div key={medicine.id} className="rounded-md border p-4">
                <div className="eyebrow">Stock</div>
                <div className="mt-1 flex items-baseline justify-between">
                  <span className="font-medium">{medicine.name}</span>
                  <span className="font-mono text-primary">
                    {medicine.stock} left
                  </span>
                </div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => dispatch({ type: "set_step", step: "log" })}
            >
              <ArrowLeft className="h-4 w-4" /> Back to doses
            </Button>
            <Button
              type="button"
              onClick={() => dispatch({ type: "set_step", step: "wellness" })}
            >
              Continue to Wellness <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default function Demo() {
  const [state, dispatch] = useReducer(
    demoReducer,
    undefined,
    createInitialDemoState
  );
  const currentIndex = STEPS.findIndex(step => step.id === state.step);
  const currentStep = STEPS[currentIndex] ?? STEPS[0];

  const goToStep = (step: DemoStep) => dispatch({ type: "set_step", step });

  return (
    <div className="min-h-screen">
      <header className="border-b bg-card/60">
        <div className="container flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <Link href="/" aria-label="Back to CareCycle landing page">
              <Logo />
            </Link>
            <Badge variant="outline" className="border-primary/40 text-primary">
              <FlaskConical className="h-3 w-3" /> Interactive demo
            </Badge>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => dispatch({ type: "reset" })}
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset demo
            </Button>
            <Button type="button" size="sm" variant="outline" asChild>
              <Link href="/app">
                Open real app <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
        </div>
      </header>
      <main className="container py-8 sm:py-12">
        <div className="mx-auto max-w-6xl space-y-10">
          <div className="grid gap-8 lg:grid-cols-[0.85fr_1.15fr] lg:items-end">
            <div>
              <div className="eyebrow mb-3">A guided CareCycle walkthrough</div>
              <h1 className="max-w-2xl font-display text-4xl font-medium leading-[1.04] sm:text-6xl">
                Try the ledger with a{" "}
                <em className="font-normal text-primary">fictional</em> patient.
              </h1>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink/70">
                See a sample prescription move from simulated extraction to
                caregiver review, dose tracking, status preview and
                source-linked Wellness ideas.
              </p>
            </div>
            <div className="rounded-lg border border-dashed border-primary/40 bg-primary/5 p-5 text-sm leading-relaxed">
              <div className="mb-2 flex items-center gap-2 font-medium text-primary">
                <ShieldAlert className="h-4 w-4" /> Browser-only simulation
              </div>
              <p>
                No sign-in, AI key, backend call, real upload, notification
                request, database write or shareable link. Refreshing or
                resetting discards every demo edit.
              </p>
            </div>
          </div>
          <nav
            aria-label="Demo steps"
            className="overflow-x-auto border-y py-3"
          >
            <ol className="flex min-w-max items-center gap-1 sm:w-full sm:justify-between">
              {STEPS.map((step, index) => {
                const active = step.id === currentStep.id;
                const enabled =
                  step.id === "extract" ||
                  (step.id === "review"
                    ? state.extractionStatus === "complete"
                    : step.id === "schedule"
                      ? state.reviewed
                      : state.scheduled);
                return (
                  <li key={step.id} className="flex items-center">
                    <Button
                      type="button"
                      size="sm"
                      variant={active ? "default" : "ghost"}
                      disabled={!enabled}
                      aria-current={active ? "step" : undefined}
                      onClick={() => goToStep(step.id)}
                    >
                      <span className="font-mono text-xs">{step.short}</span>
                      {step.label}
                    </Button>
                    {index < STEPS.length - 1 && (
                      <ChevronRight className="mx-1 h-4 w-4 text-muted-foreground" />
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>
          <section aria-live="polite">
            {state.step === "extract" && (
              <ExtractionStep state={state} dispatch={dispatch} />
            )}
            {state.step === "review" && (
              <ReviewStep state={state} dispatch={dispatch} />
            )}
            {state.step === "schedule" && (
              <ScheduleStep state={state} dispatch={dispatch} />
            )}
            {state.step === "log" && (
              <LogStep state={state} dispatch={dispatch} />
            )}
            {state.step === "caregiver" && (
              <CaregiverStep state={state} dispatch={dispatch} />
            )}
            {state.step === "wellness" && (
              <div className="space-y-6">
                <StepHeading
                  eyebrow="06 / source-linked Wellness"
                  title="Keep the useful parts in your hands"
                  body="Add, edit or delete fictional caregiver notes and check-ins, then explore Wellness cards with their source links and feedback controls."
                />
                <DemoWellness state={state} dispatch={dispatch} />
              </div>
            )}
          </section>
          <footer className="flex flex-col gap-3 border-t pt-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
            <span>Simulation only · fictional patient · refresh resets</span>
            <Link
              href="/"
              className="inline-flex items-center gap-1 text-primary hover:underline"
            >
              Back to CareCycle <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </footer>
        </div>
      </main>
    </div>
  );
}
