import { useAuth } from "@/_core/hooks/useAuth";
import { AppShell, PageBody } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import NotFound from "@/pages/NotFound";
import { Loader2 } from "lucide-react";
import { lazy, Suspense } from "react";
import { useParams } from "wouter";

const Today = lazy(() => import("./patient/Today"));
const Cabinet = lazy(() => import("./patient/Cabinet"));
const Scan = lazy(() => import("./patient/Scan"));
const ScanDetail = lazy(() => import("./patient/ScanDetail"));
const Assistant = lazy(() => import("./patient/Assistant"));
const Adherence = lazy(() => import("./patient/Adherence"));
const Share = lazy(() => import("./patient/Share"));
const Profile = lazy(() => import("./patient/Profile"));
const Report = lazy(() => import("./patient/Report"));
const Wellness = lazy(() => import("./patient/Wellness"));

const sections: Record<string, React.ComponentType<{ patientId: number; sub?: string }>> = {
  "": Today,
  cabinet: Cabinet,
  scan: Scan,
  scans: ScanDetail,
  assistant: Assistant,
  adherence: Adherence,
  wellness: Wellness,
  share: Share,
  profile: Profile,
  report: Report,
};

const Spinner = () => (
  <PageBody>
    <Loader2 className="h-5 w-5 animate-spin text-primary" />
  </PageBody>
);

function Inner({ patientId, section, sub }: { patientId: number; section: string; sub?: string }) {
  const q = trpc.patients.get.useQuery({ patientId }, { retry: false });
  if (q.isLoading) return <Spinner />;
  if (q.error) {
    if (q.error.data?.code === "NOT_FOUND") return <NotFound />;
    return (
      <PageBody>
        <p className="text-missed">
          Couldn't load this profile.{" "}
          <Button variant="link" onClick={() => q.refetch()}>
            Retry
          </Button>
        </p>
      </PageBody>
    );
  }
  const C = sections[section];
  if (!C || (section === "scans" && !sub)) return <NotFound />;
  return (
    <Suspense fallback={<Spinner />}>
      <C patientId={patientId} sub={sub} />
    </Suspense>
  );
}

export default function PatientPages() {
  const params = useParams<{ id: string; section?: string; sub?: string }>();
  const { isAuthenticated } = useAuth();
  const patientId = Number(params.id);
  if (!Number.isInteger(patientId) || patientId <= 0) return <NotFound />;
  return (
    <AppShell patientId={patientId}>
      {isAuthenticated && <Inner patientId={patientId} section={params.section ?? ""} sub={params.sub} />}
    </AppShell>
  );
}
