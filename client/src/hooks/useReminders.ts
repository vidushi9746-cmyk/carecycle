import { trpc } from "@/lib/trpc";
import { fmtTime } from "@/lib/format";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useLocation } from "wouter";

const SEEN_KEY = "dosewise.notified";

function loadSeen(): Record<string, number> {
  try {
    const raw = JSON.parse(localStorage.getItem(SEEN_KEY) || "{}") as Record<string, number>;
    const cutoff = Date.now() - 2 * 86400000;
    return Object.fromEntries(Object.entries(raw).filter(([, t]) => t > cutoff));
  } catch {
    return {};
  }
}

export function notificationPermission(): NotificationPermission | "unsupported" {
  return typeof Notification === "undefined" ? "unsupported" : Notification.permission;
}

export function useNotificationPermission() {
  const [perm, setPerm] = useState(notificationPermission());
  const request = async () => {
    if (typeof Notification === "undefined") return;
    const p = await Notification.requestPermission();
    setPerm(p);
  };
  return { perm, request };
}

/** Polls for due doses and fires a browser notification + toast once per dose. */
/** Polls for due doses and fires a toast (with Taken / Snooze) + browser notification once per dose. */
export function useDoseReminders(enabled: boolean) {
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const seen = useRef<Record<string, number>>(loadSeen());
  const { data } = trpc.doses.due.useQuery(undefined, {
    enabled,
    refetchInterval: 60_000,
    refetchIntervalInBackground: true,
  });
  const refresh = (patientId: number) => {
    utils.doses.due.invalidate();
    utils.patients.overview.invalidate({ patientId });
    utils.meds.list.invalidate({ patientId });
    utils.patients.list.invalidate();
  };
  const logM = trpc.doses.log.useMutation({ onError: e => toast.error(e.message) });
  const snoozeM = trpc.doses.snooze.useMutation({ onError: e => toast.error(e.message) });
  useEffect(() => {
    if (!data?.length) return;
    let changed = false;
    for (const d of data) {
      const key = `${d.medicationId}@${d.scheduledFor}`;
      if (seen.current[key]) continue;
      seen.current[key] = Date.now();
      changed = true;
      const title = `Time for ${d.medicationName}`;
      const body = `${d.patientName}: ${d.dose}${d.instructions ? ` · ${d.instructions}` : ""} (${fmtTime(d.time)})`;
      const toastId = `dose-${d.medicationId}-${d.scheduledFor}`;
      toast(title, {
        id: toastId,
        description: body,
        duration: 60_000,
        action: {
          label: "Taken",
          onClick: () =>
            logM.mutate(
              { patientId: d.patientId, medicationId: d.medicationId, scheduledFor: d.scheduledFor, status: "taken" },
              { onSuccess: () => { toast.success(`${d.medicationName} marked as taken`); refresh(d.patientId); } }
            ),
        },
        cancel: {
          label: "Snooze 15 min",
          onClick: () =>
            snoozeM.mutate(
              { patientId: d.patientId, medicationId: d.medicationId, scheduledFor: d.scheduledFor, minutes: 15 },
              {
                onSuccess: () => {
                  // Allow the reminder to fire again after the snooze ends.
                  delete seen.current[key];
                  localStorage.setItem(SEEN_KEY, JSON.stringify(seen.current));
                  toast(`Snoozed ${d.medicationName} for 15 minutes`);
                  refresh(d.patientId);
                },
              }
            ),
        },
      });
      // Skip the in-page system notification when this device already gets push (same tag would duplicate).
      if (notificationPermission() === "granted" && document.visibilityState !== "visible") {
        navigator.serviceWorker?.getRegistration().then(async reg => {
          const sub = await reg?.pushManager?.getSubscription().catch(() => null);
          if (sub) return;
          try {
            const n = new Notification(title, { body, icon: "/icon-192.png", tag: toastId });
            n.onclick = () => {
              window.focus();
              navigate(`/p/${d.patientId}`);
            };
          } catch {
            /* some browsers only allow service-worker notifications */
          }
        });
      }
    }
    if (changed) localStorage.setItem(SEEN_KEY, JSON.stringify(seen.current));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, navigate]);
}
