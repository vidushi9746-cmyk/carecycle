import { useAuth } from "@/_core/hooks/useAuth";
import { AppShell, PageBody, PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useNotificationPermission } from "@/hooks/useReminders";
import { relative } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { BellRing, Loader2, Send } from "lucide-react";
import { toast } from "sonner";

function Content() {
  const utils = trpc.useUtils();
  const { perm, request } = useNotificationPermission();
  const push = trpc.alerts.pushStatus.useQuery();
  const setPush = trpc.alerts.setPush.useMutation({
    onSuccess: r => {
      utils.alerts.pushStatus.invalidate();
      toast.success(r.enabled ? "Caregiver alerts scheduled" : "Caregiver alerts turned off");
    },
    onError: e => toast.error(e.message),
  });

  const test = () => {
    if (perm !== "granted") return request();
    new Notification("Dosewise reminder test", { body: "This is how dose reminders will look.", icon: "/favicon.svg" });
  };

  return (
    <>
      <PageHeader eyebrow="Settings" title="Reminders & alerts" />
      <PageBody className="max-w-3xl space-y-6">
        <section className="rx-label space-y-4 p-6">
          <div className="flex items-start gap-3">
            <BellRing className="mt-1 h-5 w-5 text-primary" />
            <div className="flex-1">
              <h2 className="text-xl font-medium">Dose reminders on this device</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                While Dosewise is open in a tab, you'll get a reminder as each dose comes due, for everyone in your care. Keep a tab pinned on the device you use most.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 pl-8">
            <span className="text-sm">
              Status:{" "}
              <strong>
                {perm === "granted" ? "On" : perm === "denied" ? "Blocked in browser settings" : perm === "unsupported" ? "Not supported in this browser" : "Not enabled yet"}
              </strong>
            </span>
            {perm === "default" && <Button size="sm" onClick={request}>Enable reminders</Button>}
            {perm === "granted" && <Button size="sm" variant="outline" onClick={test}>Send a test</Button>}
          </div>
        </section>

        <section className="rx-label space-y-4 p-6">
          <div className="flex items-start gap-3">
            <Send className="mt-1 h-5 w-5 text-primary" />
            <div className="flex-1">
              <h2 className="text-xl font-medium">Caregiver alerts</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Every 10 minutes Dosewise checks for doses that were missed and medicines that are running low. It then sends a short summary to the account owner's Manus notifications, so you hear about problems without opening the status link. Every alert is also kept on the Alerts page.
              </p>
            </div>
          </div>
          {push.isLoading ? (
            <Loader2 className="ml-8 h-4 w-4 animate-spin" />
          ) : !push.data?.isAdmin ? (
            <p className="pl-8 text-sm text-muted-foreground">Only the account owner can turn on push alerts. You'll still see every alert on the Alerts page.</p>
          ) : (
            <div className="space-y-2 pl-8">
              <div className="flex items-center justify-between rounded-md border bg-muted/40 px-4 py-3">
                <div>
                  <div className="text-sm font-medium">Send alerts automatically</div>
                  <div className="text-xs text-muted-foreground">
                    {push.data.enabled
                      ? push.data.lastRunAt
                        ? `Last check ${relative(push.data.lastRunAt)}`
                        : "Scheduled — the first check runs once the published site is live"
                      : "Off"}
                  </div>
                </div>
                <Switch checked={push.data.enabled} disabled={setPush.isPending} onCheckedChange={v => setPush.mutate({ enabled: v })} />
              </div>
              <p className="text-xs text-muted-foreground">Scheduled checks only run on the published version of Dosewise.</p>
            </div>
          )}
        </section>
      </PageBody>
    </>
  );
}

export default function SettingsPage() {
  const { isAuthenticated } = useAuth();
  return <AppShell>{isAuthenticated && <Content />}</AppShell>;
}
