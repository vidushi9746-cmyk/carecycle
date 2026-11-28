import { Button } from "@/components/ui/button";
import { relative } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import type { inferRouterOutputs } from "@trpc/server";
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import type { AppRouter } from "../../../../server/routers";

type SafetyReport = NonNullable<
  inferRouterOutputs<AppRouter>["safety"]["get"]["report"]
>;
export type SafetyFinding = SafetyReport["findings"][number];

type FindingsProps = {
  findings: SafetyFinding[];
  summary?: string | null;
};

const severityMeta = {
  high: {
    label: "High",
    tone: "text-missed border-missed/35 bg-[color-mix(in_oklab,var(--missed)_6%,var(--card))]",
  },
  moderate: {
    label: "Moderate",
    tone: "text-due border-due/35 bg-[color-mix(in_oklab,var(--due)_7%,var(--card))]",
  },
  low: {
    label: "Low",
    tone: "text-muted-foreground border-border bg-muted/30",
  },
} as const;

export function SafetyFindings({ findings, summary }: FindingsProps) {
  if (!findings.length) {
    return (
      <div className="space-y-3">
        {summary && <p className="text-sm text-muted-foreground">{summary}</p>}
        <span className="stamp text-taken">
          <CheckCircle2 className="h-3.5 w-3.5" /> No concerns found
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {summary && <p className="text-sm text-muted-foreground">{summary}</p>}
      {(["high", "moderate", "low"] as const).map(severity => {
        const group = findings.filter(f => f.severity === severity);
        if (!group.length) return null;
        const meta = severityMeta[severity];
        return (
          <div key={severity} className="space-y-2">
            <div className="eyebrow">{meta.label} findings</div>
            {group.map((finding, index) => (
              <article
                key={`${finding.title}-${index}`}
                className={cn("rounded-md border p-3", meta.tone)}
              >
                <div className="eyebrow">{finding.kind}</div>
                <div className="mt-1 flex items-start gap-2">
                  {severity === "high" && (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <h3 className="font-semibold text-ink">{finding.title}</h3>
                    <p className="mt-0.5 text-sm text-ink/80">
                      {finding.detail}
                    </p>
                    {finding.medicines.length > 0 && (
                      <p className="mt-2 text-xs font-medium">
                        Medicines involved: {finding.medicines.join(", ")}
                      </p>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        );
      })}
    </div>
  );
}

export function SafetyPanel({ patientId }: { patientId: number }) {
  const utils = trpc.useUtils();
  const q = trpc.safety.get.useQuery({ patientId });
  const check = trpc.safety.check.useMutation({
    onSuccess: () => {
      utils.safety.get.invalidate({ patientId });
      toast.success("Safety review updated");
    },
    onError: e => toast.error(e.message),
  });
  const report = q.data?.report;

  return (
    <section className="rx-label space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="eyebrow">Medicine safety</div>
          <h2 className="mt-1 text-xl font-medium">A second set of eyes</h2>
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={check.isPending}
          onClick={() => check.mutate({ patientId })}
        >
          {check.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4" />
          )}{" "}
          Re-check now
        </Button>
      </div>
      {q.isLoading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Checking current
          medicines…
        </div>
      ) : q.error ? (
        <p className="text-sm text-missed">
          Safety review unavailable. Try again shortly.
        </p>
      ) : report ? (
        <>
          <SafetyFindings findings={report.findings} summary={report.summary} />
          {q.data?.checkedAt && (
            <p className="text-xs text-muted-foreground">
              Checked {relative(q.data.checkedAt)}
            </p>
          )}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          No safety review yet. Re-check after adding medicines.
        </p>
      )}
      <p className="border-t border-border/70 pt-3 text-xs text-muted-foreground">
        Informational only — not medical advice. Always confirm with a doctor or
        pharmacist before changing any medicine.
      </p>
    </section>
  );
}
