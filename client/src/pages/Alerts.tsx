import { useAuth } from "@/_core/hooks/useAuth";
import { AppShell, PageBody, PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { relative } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { CheckCheck, Loader2, PackageOpen, TriangleAlert } from "lucide-react";
import { Link } from "wouter";

function Content() {
  const utils = trpc.useUtils();
  const q = trpc.alerts.list.useQuery();
  const read = trpc.alerts.markRead.useMutation({ onSuccess: () => utils.alerts.list.invalidate() });
  const unread = q.data?.filter(a => !a.readAt).length ?? 0;
  return (
    <>
      <PageHeader eyebrow="Caregiver alerts" title="What needs attention" description="Missed doses from the last 24 hours and medicines running low, for everyone in your care.">
        {unread > 0 && (
          <Button variant="outline" onClick={() => read.mutate()} disabled={read.isPending}>
            <CheckCheck className="h-4 w-4" /> Mark all read
          </Button>
        )}
      </PageHeader>
      <PageBody>
        {q.isLoading ? (
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
        ) : !q.data?.length ? (
          <div className="rx-label max-w-xl p-8 text-center">
            <span className="stamp text-taken">All clear</span>
            <p className="mt-3 text-muted-foreground">No missed doses or low stock right now.</p>
          </div>
        ) : (
          <ul className="max-w-3xl space-y-2.5">
            {q.data.map(a => (
              <li key={a.id}>
                <Link
                  href={a.kind === "low_stock" ? `/p/${a.patientId}/cabinet` : `/p/${a.patientId}`}
                  className={cn("flex gap-3 rounded-md border bg-card/80 p-4 transition-colors hover:border-primary/40", !a.readAt && "border-l-4 border-l-missed")}
                >
                  {a.kind === "missed_dose" ? <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-missed" /> : <PackageOpen className="mt-0.5 h-5 w-5 shrink-0 text-due" />}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-medium">{a.title}</span>
                      <span className="font-mono text-xs text-muted-foreground">{relative(a.createdAt)}</span>
                    </div>
                    <p className="mt-0.5 text-sm text-muted-foreground">{a.message}</p>
                    <div className="eyebrow mt-1.5">{a.patientName}{a.notified && " · sent as notification"}</div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </PageBody>
    </>
  );
}

export default function Alerts() {
  const { isAuthenticated } = useAuth();
  return <AppShell>{isAuthenticated && <Content />}</AppShell>;
}
