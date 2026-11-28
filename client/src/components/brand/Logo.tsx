import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("h-8 w-8 shrink-0", className)} aria-hidden>
      <circle cx="32" cy="32" r="30" fill="var(--primary)" />
      <circle cx="32" cy="32" r="25" fill="none" stroke="var(--paper)" strokeWidth="1.5" strokeDasharray="2 3" />
      <path
        d="M22 18h9c8 0 13 5.5 13 14s-5 14-13 14h-9z"
        fill="none"
        stroke="var(--paper)"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path d="M30 38l12 10" stroke="var(--paper)" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      {!compact && (
        <span className="font-display text-[1.45rem] leading-none text-ink">
          <span className="font-semibold">Dose</span>
          <span className="italic font-normal text-primary">wise</span>
        </span>
      )}
    </span>
  );
}
