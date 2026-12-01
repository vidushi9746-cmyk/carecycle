import { useAuth } from "@/_core/hooks/useAuth";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { startLogin } from "@/const";
import { useDoseReminders } from "@/hooks/useReminders";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import {
  Bell,
  BookOpenCheck,
  CalendarCheck2,
  ChevronsUpDown,
  FileText,
  Leaf,
  Loader2,
  LogOut,
  MessageCircleHeart,
  Pill,
  Plus,
  ScanLine,
  Settings,
  Share2,
  UserRound,
} from "lucide-react";
import type { ReactNode } from "react";
import { Link, useLocation } from "wouter";

export function patientNav(id: number) {
  return [
    { href: `/p/${id}`, label: "Today", Icon: CalendarCheck2 },
    { href: `/p/${id}/cabinet`, label: "Cabinet", Icon: Pill },
    { href: `/p/${id}/scan`, label: "Scan", Icon: ScanLine },
    { href: `/p/${id}/assistant`, label: "Assistant", Icon: MessageCircleHeart },
    { href: `/p/${id}/wellness`, label: "Wellness", Icon: Leaf },
    { href: `/p/${id}/adherence`, label: "Adherence", Icon: BookOpenCheck },
    { href: `/p/${id}/share`, label: "Share", Icon: Share2 },
    { href: `/p/${id}/profile`, label: "Profile", Icon: UserRound },
    { href: `/p/${id}/report`, label: "Report", Icon: FileText },
  ];
}

function PatientSwitcher({ patientId }: { patientId?: number }) {
  const { data: patients } = trpc.patients.list.useQuery();
  const [, navigate] = useLocation();
  const current = patients?.find(p => p.id === patientId);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex w-full items-center gap-3 rounded-md border bg-card/80 px-3 py-2.5 text-left transition-colors hover:border-primary/50">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary/10 font-display text-base font-semibold text-primary">
            {current ? current.name.slice(0, 1).toUpperCase() : <UserRound className="h-4 w-4" />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="eyebrow block">Caring for</span>
            <span className="block truncate font-display text-[1.05rem] font-medium">{current?.name ?? "Choose a person"}</span>
          </span>
          <ChevronsUpDown className="h-4 w-4 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel className="eyebrow">People in your care</DropdownMenuLabel>
        {patients?.map(p => (
          <DropdownMenuItem key={p.id} onSelect={() => navigate(`/p/${p.id}`)} className="flex items-center justify-between">
            <span className="truncate">{p.name}</span>
            {p.today.missed > 0 ? (
              <span className="font-mono text-xs text-missed">{p.today.missed} missed</span>
            ) : (
              <span className="font-mono text-xs text-muted-foreground">
                {p.today.taken}/{p.today.total}
              </span>
            )}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate("/new")}>
          <Plus className="h-4 w-4" /> Add a person
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function NavLink({ href, label, Icon, active, badge }: { href: string; label: string; Icon: any; active: boolean; badge?: number }) {
  return (
    <Link
      href={href}
      className={cn(
        "group flex items-center gap-3 rounded-md px-3 py-2 text-[0.95rem] transition-colors",
        active ? "bg-primary text-primary-foreground" : "text-ink/80 hover:bg-sidebar-accent hover:text-ink"
      )}
    >
      <Icon className="h-[18px] w-[18px]" />
      <span className="flex-1">{label}</span>
      {!!badge && (
        <span className={cn("rounded-full px-1.5 font-mono text-[0.7rem]", active ? "bg-primary-foreground/20" : "bg-missed text-white")}>{badge}</span>
      )}
    </Link>
  );
}

export function AppShell({ patientId, children }: { patientId?: number; children: ReactNode }) {
  const { user, loading, isAuthenticated, logout } = useAuth();
  const [location, navigate] = useLocation();
  useDoseReminders(isAuthenticated);
  const alertsQ = trpc.alerts.list.useQuery(undefined, { enabled: isAuthenticated, refetchInterval: 120_000 });
  const unread = alertsQ.data?.filter(a => !a.readAt).length ?? 0;

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }
  if (!isAuthenticated) {
    return (
      <div className="grid min-h-screen place-items-center px-6">
        <div className="rx-label max-w-md space-y-5 p-8 text-center">
          <Logo className="justify-center" />
          <h1 className="text-2xl">Sign in to open your care ledger</h1>
          <p className="text-muted-foreground">Your patients, medicines and dose history are private to your account.</p>
          <Button size="lg" onClick={() => startLogin()}>
            Sign in
          </Button>
        </div>
      </div>
    );
  }

  const nav = patientId ? patientNav(patientId) : [];
  const isActive = (href: string) => (href.split("/").length === 3 ? location === href : location.startsWith(href));

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[17rem_1fr]">
      {/* Desktop rail */}
      <aside className="sticky top-0 hidden h-screen flex-col gap-6 border-r bg-sidebar/80 px-4 py-6 backdrop-blur lg:flex print:hidden">
        <Link href="/app" className="px-2">
          <Logo />
        </Link>
        <PatientSwitcher patientId={patientId} />
        <nav className="flex flex-col gap-1">
          {nav.map(n => (
            <NavLink key={n.href} {...n} active={isActive(n.href)} />
          ))}
        </nav>
        <div className="perforation" />
        <nav className="flex flex-col gap-1">
          <NavLink href="/alerts" label="Alerts" Icon={Bell} active={location === "/alerts"} badge={unread} />
          <NavLink href="/settings" label="Settings" Icon={Settings} active={location === "/settings"} />
        </nav>
        <div className="mt-auto flex items-center gap-3 rounded-md px-2 py-2">
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium">{user?.name || "Caregiver"}</div>
            <div className="truncate text-xs text-muted-foreground">{user?.email}</div>
          </div>
          <Button
            size="icon"
            variant="ghost"
            aria-label="Sign out"
            onClick={async () => {
              await logout();
              navigate("/");
            }}
          >
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b bg-background/90 px-4 py-3 backdrop-blur lg:hidden print:hidden">
        <Link href="/app">
          <Logo compact />
        </Link>
        <div className="min-w-0 flex-1">
          <PatientSwitcher patientId={patientId} />
        </div>
        <Link href="/alerts" className="relative rounded-md p-2 hover:bg-muted" aria-label="Alerts">
          <Bell className="h-5 w-5" />
          {unread > 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-missed" />}
        </Link>
        <Link href="/settings" className="rounded-md p-2 hover:bg-muted" aria-label="Settings">
          <Settings className="h-5 w-5" />
        </Link>
      </header>

      <main className="min-w-0 pb-24 lg:pb-10">{children}</main>

      {/* Mobile bottom nav */}
      {nav.length > 0 && (
        <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t bg-card/95 backdrop-blur lg:hidden print:hidden">
          {nav.slice(0, 6).map(n => (
            <Link
              key={n.href}
              href={n.href}
              className={cn("flex flex-col items-center gap-0.5 py-2 text-[0.65rem]", isActive(n.href) ? "text-primary" : "text-muted-foreground")}
            >
              <n.Icon className="h-5 w-5" />
              {n.label}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}

export function PageHeader({ eyebrow, title, children, description }: { eyebrow?: string; title: string; description?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 border-b border-border/70 px-5 pb-6 pt-8 sm:px-8 md:flex-row md:items-end md:justify-between lg:px-12 lg:pt-10">
      <div className="min-w-0">
        {eyebrow && <div className="eyebrow mb-2">{eyebrow}</div>}
        <h1 className="text-3xl font-medium leading-tight sm:text-[2.4rem]">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-muted-foreground">{description}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function PageBody({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("px-5 py-7 sm:px-8 lg:px-12", className)}>{children}</div>;
}
