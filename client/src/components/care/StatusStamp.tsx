import { cn } from "@/lib/utils";
import type { DoseStatus } from "@/lib/format";
import { BellRing, Check, Clock, Minus, X } from "lucide-react";

const styles: Record<DoseStatus, { label: string; cls: string; Icon: typeof Check }> = {
  taken: { label: "Taken", cls: "text-taken", Icon: Check },
  missed: { label: "Missed", cls: "text-missed", Icon: X },
  due: { label: "Due now", cls: "text-due", Icon: BellRing },
  skipped: { label: "Skipped", cls: "text-skipped", Icon: Minus },
  upcoming: { label: "Upcoming", cls: "text-muted-foreground border-dashed", Icon: Clock },
};

export function StatusStamp({
  status,
  animate,
  className,
  labels,
  label,
}: {
  status: DoseStatus;
  animate?: boolean;
  className?: string;
  labels?: Partial<Record<DoseStatus, string>>;
  label?: string;
}) {
  const s = styles[status];
  return (
    <span className={cn("stamp", s.cls, animate && "animate-stamp", status === "upcoming" && "rotate-0", className)}>
      <s.Icon className="h-3 w-3" strokeWidth={3} />
      {label ?? labels?.[status] ?? s.label}
    </span>
  );
}
