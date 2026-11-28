import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { startLogin } from "@/const";
import { trpc } from "@/lib/trpc";
import NotFound from "@/pages/NotFound";
import { Loader2, LogIn, UsersRound } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/_core/hooks/useAuth";
import { useParams, useLocation } from "wouter";

const PENDING_JOIN_KEY = "dosewise.pendingJoinToken";

export default function Join() {
  const { token } = useParams<{ token: string }>();
  const inviteToken = token ?? "";
  const { isAuthenticated, loading: authLoading } = useAuth();
  const [, navigate] = useLocation();
  const preview = trpc.members.invitePreview.useQuery({ token: inviteToken }, { enabled: Boolean(inviteToken), retry: false });
  const join = trpc.members.join.useMutation({
    onSuccess: result => {
      toast.success("You joined the care ledger");
      navigate(`/p/${result.patientId}`);
    },
    onError: error => toast.error(error.message),
  });

  if (!inviteToken || preview.error?.data?.code === "NOT_FOUND") return <NotFound />;
  if (authLoading || preview.isLoading) {
    return <div className="grid min-h-screen place-items-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  }
  if (preview.error || !preview.data) {
    return (
      <div className="grid min-h-screen place-items-center px-5">
        <div className="rx-label max-w-md space-y-4 p-8 text-center">
          <Logo className="justify-center" />
          <h1 className="text-2xl font-medium">This invite could not be loaded</h1>
          <p className="text-muted-foreground">Please ask the person caring for this profile to send a new link.</p>
          <Button variant="outline" onClick={() => preview.refetch()}>Try again</Button>
        </div>
      </div>
    );
  }

  const accept = () => join.mutate({ token: inviteToken });
  const signIn = () => {
    try {
      localStorage.setItem(PENDING_JOIN_KEY, inviteToken);
    } catch {
      // The invite remains in the browser URL if storage is unavailable.
    }
    startLogin();
  };

  return (
    <div className="grid min-h-screen place-items-center px-5 py-10">
      <main className="rx-label w-full max-w-lg space-y-7 p-8 text-center sm:p-10">
        <Logo className="justify-center" />
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-primary/10 text-primary"><UsersRound className="h-7 w-7" /></div>
        <div>
          <div className="eyebrow">Caregiver invitation</div>
          <h1 className="mt-2 text-3xl font-medium">{preview.data.invitedBy ?? "Someone"} invited you to help care for {preview.data.patientName}</h1>
          <p className="mt-3 text-muted-foreground">Join the private CareCycle care ledger to keep medicines and doses in step.</p>
        </div>
        {isAuthenticated ? (
          <Button size="lg" className="w-full" disabled={join.isPending} onClick={accept}>
            {join.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Accept invitation
          </Button>
        ) : (
          <Button size="lg" className="w-full" onClick={signIn}>
            <LogIn className="h-4 w-4" /> Sign in to accept
          </Button>
        )}
        <p className="text-xs text-muted-foreground">Only people you trust should receive a caregiver invitation link.</p>
      </main>
    </div>
  );
}
