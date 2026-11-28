import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("h-8 w-8 shrink-0", className)} aria-hidden>
      <circle cx="32" cy="32" r="30" fill="var(--primary)" />
      <circle cx="32" cy="32" r="25" fill="none" stroke="var(--paper)" strokeWidth="1.5" strokeDasharray="2 3" />
      <path d="M42.6 24.5A13 13 0 1 0 42.6 39.5" fill="none" stroke="var(--paper)" strokeWidth="4" strokeLinecap="round" />
      <path d="M44.6 16.8L43.4 25.4L35.2 23.4" fill="none" stroke="var(--paper)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="32" cy="32" r="3.4" fill="var(--paper)" />
    </svg>
  );
}

export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      {!compact && (
        <span className="font-display text-[1.45rem] leading-none text-ink">
          <span className="font-semibold">Care</span>
          <span className="italic font-normal text-primary">Cycle</span>
        </span>
      )}
    </span>
  );
}
