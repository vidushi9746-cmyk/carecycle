import { useAuth } from "@/_core/hooks/useAuth";
import { AppShell, PageBody, PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { usePush } from "@/hooks/usePush";
import { relative } from "@/lib/format";
import { canInstall, isIOS, isStandalone, onInstallChange, promptInstall } from "@/lib/pwa";
import { trpc } from "@/lib/trpc";
import { BellRing, Download, Loader2, Send, Smartphone } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

function deviceName(ua: string | null | undefined) {
  if (!ua) return "Unknown device";
  const os = /iphone|ipad/i.test(ua) ? "iPhone/iPad" : /android/i.test(ua) ? "Android" : /mac os/i.test(ua) ? "Mac" : /windows/i.test(ua) ? "Windows" : /linux/i.test(ua) ? "Linux" : "Device";
  const br = /edg\//i.test(ua) ? "Edge" : /chrome|crios/i.test(ua) ? "Chrome" : /firefox|fxios/i.test(ua) ? "Firefox" : /safari/i.test(ua) ? "Safari" : "Browser";
  return `${br} on ${os}`;
}

function InstallCard() {
  const [installable, setInstallable] = useState(canInstall());
  const [standalone] = useState(isStandalone());
  useEffect(() => onInstallChange(() => setInstallable(canInstall())), []);
  return (
    <section className="rx-label space-y-4 p-6">
      <div className="flex items-start gap-3">
        <Download className="mt-1 h-5 w-5 text-primary" />
        <div className="flex-1">
          <h2 className="text-xl font-medium">Install CareCycle</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Installing puts CareCycle on your home screen like an app. It opens in its own window, and phones deliver reminders to it more reliably.
          </p>
        </div>
      </div>
      <div className="pl-8">
        {standalone ? (
          <p className="text-sm"><strong>Installed.</strong> You're using the app version on this device.</p>
        ) : installable ? (
          <Button size="sm" onClick={() => promptInstall().then(ok => ok && toast.success("CareCycle installed"))}>
            <Download className="h-4 w-4" /> Install app
          </Button>
        ) : isIOS() ? (
          <p className="text-sm text-muted-foreground">
            On iPhone or iPad, open CareCycle in Safari, tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>. Open it from the home screen to turn on reminders (needs iOS 16.4 or later).
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            Look for the install icon in your browser's address bar, or choose <strong>Install app</strong> / <strong>Add to Home screen</strong> from the browser menu.
          </p>
        )}
      </div>
    </section>
  );
}

function DevicePushCard() {
  const p = usePush();
  const devices = trpc.push.devices.useQuery();
  const toggle = async (on: boolean) => {
    try {
      if (on) {
        await p.enable();
        toast.success("Reminders are on for this device");
      } else {
        await p.disable();
        toast.success("Reminders are off for this device");
      }
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const test = async () => {
    try {
      const r = await p.test();
      toast.success(r.sent ? `Test sent to ${r.sent} device${r.sent === 1 ? "" : "s"}` : "No devices are signed up yet");
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <section className="rx-label space-y-4 p-6">
      <div className="flex items-start gap-3">
        <BellRing className="mt-1 h-5 w-5 text-primary" />
        <div className="flex-1">
          <h2 className="text-xl font-medium">Dose reminders on this device</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Reminders reach this device even when CareCycle is closed. Each one has <strong>Taken</strong> and <strong>Snooze 15 min</strong> buttons. Missed-dose and low-stock alerts arrive here too. Every caregiver who turns this on gets them for everyone they help care for.
          </p>
        </div>
      </div>
      <div className="space-y-3 pl-8">
        {!p.supported ? (
          <p className="text-sm text-muted-foreground">
            This browser can't receive push reminders.{" "}
            {isIOS() ? "On iPhone, add CareCycle to your home screen first (see above) and open it from there." : "Try Chrome, Edge or Firefox."} In-app reminders still appear while CareCycle is open.
          </p>
        ) : (
          <>
            <div className="flex items-center justify-between rounded-md border bg-muted/40 px-4 py-3">
              <div>
                <div className="text-sm font-medium">Push reminders</div>
                <div className="text-xs text-muted-foreground">
                  {p.checking
                    ? "Checking…"
                    : p.permission === "denied"
                      ? "Blocked in browser settings. Allow notifications for this site, then try again."
                      : p.subscribed
                        ? "On for this device"
                        : "Off"}
                </div>
              </div>
              <Switch checked={p.subscribed} disabled={p.busy || p.checking} onCheckedChange={toggle} />
            </div>
            {p.subscribed && (
              <Button size="sm" variant="outline" onClick={test} disabled={p.testing}>
                {p.testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send a test
              </Button>
            )}
          </>
        )}
        {!!devices.data?.length && (
          <div className="space-y-1.5">
            <div className="eyebrow">Your signed-up devices</div>
            {devices.data.map(d => (
              <div key={d.endpoint} className="flex items-center gap-2 text-sm">
                <Smartphone className="h-4 w-4 text-muted-foreground" />
                <span>{deviceName(d.userAgent)}</span>
                <span className="text-xs text-muted-foreground">· added {relative(d.createdAt)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function Content() {
  const utils = trpc.useUtils();
  const push = trpc.alerts.pushStatus.useQuery();
  const setPush = trpc.alerts.setPush.useMutation({
    onSuccess: r => {
      utils.alerts.pushStatus.invalidate();
      toast.success(r.enabled ? "Scheduled checks turned on" : "Scheduled checks turned off");
    },
    onError: e => toast.error(e.message),
  });
  return (
    <>
      <PageHeader eyebrow="Settings" title="Reminders & alerts" />
      <PageBody className="max-w-3xl space-y-6">
        <InstallCard />
        <DevicePushCard />
        <section className="rx-label space-y-4 p-6">
          <div className="flex items-start gap-3">
            <Send className="mt-1 h-5 w-5 text-primary" />
            <div className="flex-1">
              <h2 className="text-xl font-medium">Background checks</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                CareCycle watches for doses that are due or missed and for medicines running low, and sends device reminders on its own. A scheduled check every 5 minutes acts as a backup. It also sends a short summary to the account owner's Manus notifications. Every alert stays on the Alerts page.
              </p>
            </div>
          </div>
          {push.isLoading ? (
            <Loader2 className="ml-8 h-4 w-4 animate-spin" />
          ) : !push.data?.isAdmin ? (
            <p className="pl-8 text-sm text-muted-foreground">Only the account owner can change the scheduled check. Device reminders above work for every caregiver.</p>
          ) : (
            <div className="space-y-2 pl-8">
              <div className="flex items-center justify-between rounded-md border bg-muted/40 px-4 py-3">
                <div>
                  <div className="text-sm font-medium">Run scheduled checks</div>
                  <div className="text-xs text-muted-foreground">
                    {push.data.enabled
                      ? push.data.lastRunAt
                        ? `Last check ${relative(push.data.lastRunAt)}`
                        : "Scheduled. The first check runs once the published site is live."
                      : "Off"}
                  </div>
                </div>
                <Switch checked={push.data.enabled} disabled={setPush.isPending} onCheckedChange={v => setPush.mutate({ enabled: v })} />
              </div>
              <p className="text-xs text-muted-foreground">Scheduled checks only run on the published version of CareCycle.</p>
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
