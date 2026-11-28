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
export function useDoseReminders(enabled: boolean) {
  const [, navigate] = useLocation();
  const seen = useRef<Record<string, number>>(loadSeen());
  const { data } = trpc.doses.due.useQuery(undefined, {
    enabled,
    refetchInterval: 60_000,
    refetchIntervalInBackground: true,
  });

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
      toast(title, { description: body, action: { label: "Open", onClick: () => navigate(`/p/${d.patientId}`) } });
      if (notificationPermission() === "granted") {
        try {
          const n = new Notification(title, { body, icon: "/favicon.svg", tag: key });
          n.onclick = () => {
            window.focus();
            navigate(`/p/${d.patientId}`);
          };
        } catch {
          /* some browsers require service-worker notifications */
        }
      }
    }
    if (changed) localStorage.setItem(SEEN_KEY, JSON.stringify(seen.current));
  }, [data, navigate]);
}
