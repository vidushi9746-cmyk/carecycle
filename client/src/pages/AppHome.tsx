import { AppShell, PageBody, PageHeader } from "@/components/AppShell";
import { RatePill } from "@/components/care/Adherence";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { Loader2, Plus } from "lucide-react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { useEffect } from "react";

const EMPTY = "/manus-storage/async-images/u5mQMKG6v7INQGgqqpBAyG/image-2.webp";

function Content() {
  const { data, isLoading, error, refetch } = trpc.patients.list.useQuery();
  if (isLoading) return <PageBody><Loader2 className="h-5 w-5 animate-spin text-primary" /></PageBody>;
  if (error)
    return (
      <PageBody>
        <p className="text-missed">Couldn't load your ledger. <Button variant="link" onClick={() => refetch()}>Retry</Button></p>
      </PageBody>
    );

  if (!data?.length) {
    return (
      <PageBody className="grid min-h-[70vh] place-items-center">
        <div className="max-w-lg text-center">
          <img src={EMPTY} alt="" className="mx-auto mb-6 h-44 w-44 rounded-full object-cover mix-blend-multiply" />
          <div className="eyebrow mb-3">First page of the ledger</div>
          <h1 className="text-3xl font-medium">Who are you looking after?</h1>
          <p className="mt-3 text-muted-foreground">
            Add the person whose medicines you manage — a parent, partner, child or yourself. Their allergies and conditions help CareCycle flag anything risky when it reads a prescription.
          </p>
          <Button size="lg" className="mt-6" asChild>
            <Link href="/new">
              <Plus className="h-4 w-4" /> Add a person
            </Link>
          </Button>
        </div>
      </PageBody>
    );
  }

  return (
    <>
      <PageHeader eyebrow="Your care ledger" title="Everyone at a glance">
        <Button asChild>
          <Link href="/new">
            <Plus className="h-4 w-4" /> Add a person
          </Link>
        </Button>
      </PageHeader>
      <PageBody>
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {data.map(p => (
            <Link key={p.id} href={`/p/${p.id}`} className="rx-label block p-6 transition-transform hover:-translate-y-0.5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="eyebrow">{p.age ? `${p.age} yrs` : "Profile"} · {p.medCount} medicine{p.medCount === 1 ? "" : "s"}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <h2 className="text-2xl font-medium">{p.name}</h2>
                    {p.role === "caregiver" && <span className="stamp text-primary">Shared with you</span>}
                  </div>
                </div>
                <div className="text-right">
                  <RatePill rate={p.adherenceRate} />
                  <div className="eyebrow">7-day</div>
                </div>
              </div>
              <div className="perforation my-4" />
              <div className="grid grid-cols-3 gap-2 text-center">
                <div>
                  <div className="font-display text-xl text-taken">{p.today.taken}/{p.today.total}</div>
                  <div className="text-xs text-muted-foreground">taken today</div>
                </div>
                <div>
                  <div className={`font-display text-xl ${p.today.missed ? "text-missed" : "text-muted-foreground"}`}>{p.today.missed}</div>
                  <div className="text-xs text-muted-foreground">missed</div>
                </div>
                <div>
                  <div className={`font-display text-xl ${p.refillCount ? "text-due" : "text-muted-foreground"}`}>{p.refillCount}</div>
                  <div className="text-xs text-muted-foreground">to refill</div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </PageBody>
    </>
  );
}

export default function AppHome() {
  const { isAuthenticated } = useAuth();
  const [location, navigate] = useLocation();
  useEffect(() => {
    if (!isAuthenticated || location !== "/app") return;
    try {
      const token = localStorage.getItem("dosewise.pendingJoinToken");
      if (!token) return;
      localStorage.removeItem("dosewise.pendingJoinToken");
      navigate(`/join/${encodeURIComponent(token)}`);
    } catch {
      // Ignore storage restrictions; the user can reopen the invite link manually.
    }
  }, [isAuthenticated, location, navigate]);
  return <AppShell>{isAuthenticated && <Content />}</AppShell>;
}
