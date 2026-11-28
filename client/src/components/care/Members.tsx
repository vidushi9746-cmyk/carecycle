import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { trpc } from "@/lib/trpc";
import { Copy, Link2, Loader2, RefreshCw, UserMinus } from "lucide-react";
import { toast } from "sonner";
import { useLocation } from "wouter";

function joinedLabel(value: Date | string | null | undefined) {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export default function Members({ patientId }: { patientId: number }) {
  const { user } = useAuth();
  const utils = trpc.useUtils();
  const [, navigate] = useLocation();
  const q = trpc.members.list.useQuery({ patientId });
  const invite = trpc.members.invite.useMutation({
    onSuccess: () => {
      utils.members.list.invalidate({ patientId });
      toast.success("Invite link updated");
    },
    onError: error => toast.error(error.message),
  });
  const remove = trpc.members.remove.useMutation({
    onSuccess: result => {
      utils.members.list.invalidate({ patientId });
      if (result.left) {
        toast.success("You left this care ledger");
        navigate("/app");
      } else {
        toast.success("Caregiver removed");
      }
    },
    onError: error => toast.error(error.message),
  });

  if (q.isLoading) return <div className="max-w-2xl"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>;
  if (q.error || !q.data) return <div className="max-w-2xl text-sm text-missed">Couldn't load caregivers.</div>;

  const { role, inviteToken, members } = q.data;
  const inviteUrl = inviteToken && typeof window !== "undefined" ? `${window.location.origin}/join/${inviteToken}` : "";
  const isOwner = role === "owner";

  const copyInvite = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      toast.success("Invite link copied");
    } catch {
      toast.error("Couldn't copy the link");
    }
  };

  return (
    <section className="rx-label max-w-2xl space-y-5 p-6 sm:p-8">
      <div>
        <div className="eyebrow">Care circle</div>
        <h2 className="mt-1 text-2xl font-medium">People helping with this profile</h2>
        <p className="mt-1 text-sm text-muted-foreground">Everyone here can view medicines, doses and the care notes for this person.</p>
      </div>

      <div className="divide-y divide-border rounded-md border bg-background/30">
        {members.map(member => {
          const displayName = member.name || member.email || "Unknown caregiver";
          const isSelf = member.userId === user?.id;
          return (
            <div key={member.userId} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate font-medium">{displayName}</span>
                  <span className={`stamp ${member.role === "owner" ? "text-primary" : "text-muted-foreground"}`}>{member.role}</span>
                  {isSelf && <span className="text-xs text-muted-foreground">you</span>}
                </div>
                {member.name && member.email && <div className="truncate text-sm text-muted-foreground">{member.email}</div>}
                <div className="mt-1 font-mono text-xs text-muted-foreground">Joined {joinedLabel(member.joinedAt)}</div>
              </div>
              {isOwner && member.role === "caregiver" && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="self-start text-missed hover:text-missed sm:self-auto"
                  disabled={remove.isPending}
                  onClick={() => {
                    if (window.confirm(`Remove ${displayName} from this care circle?`)) remove.mutate({ patientId, userId: member.userId });
                  }}
                >
                  <UserMinus className="h-4 w-4" /> Remove
                </Button>
              )}
              {!isOwner && isSelf && (
                <Button
                  variant="outline"
                  size="sm"
                  className="self-start sm:self-auto"
                  disabled={remove.isPending}
                  onClick={() => {
                    if (window.confirm("Leave this care ledger?")) remove.mutate({ patientId, userId: member.userId });
                  }}
                >
                  <UserMinus className="h-4 w-4" /> Leave
                </Button>
              )}
            </div>
          );
        })}
      </div>

      {isOwner && (
        <div className="space-y-4 border-t border-border pt-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="font-medium">Invite another caregiver</h3>
              <p className="text-sm text-muted-foreground">Anyone with this private link can join after signing in.</p>
            </div>
            <Switch
              checked={Boolean(inviteToken)}
              disabled={invite.isPending}
              onCheckedChange={enabled => invite.mutate({ patientId, mode: enabled ? "enable" : "disable" })}
              aria-label="Enable caregiver invite link"
            />
          </div>
          {inviteToken ? (
            <>
              <div className="flex items-center gap-2 rounded-md border bg-background/50 p-2">
                <Link2 className="ml-1 h-4 w-4 shrink-0 text-primary" />
                <input readOnly value={inviteUrl} className="min-w-0 flex-1 bg-transparent px-1 text-sm outline-none" aria-label="Caregiver invite link" />
                <Button type="button" variant="outline" size="sm" onClick={copyInvite}>
                  <Copy className="h-4 w-4" /> Copy
                </Button>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" disabled={invite.isPending} onClick={() => invite.mutate({ patientId, mode: "regenerate" })}>
                  <RefreshCw className="h-4 w-4" /> New link
                </Button>
                <Button type="button" variant="ghost" size="sm" className="text-missed hover:text-missed" disabled={invite.isPending} onClick={() => invite.mutate({ patientId, mode: "disable" })}>
                  Turn off
                </Button>
              </div>
            </>
          ) : (
            <Button type="button" variant="outline" disabled={invite.isPending} onClick={() => invite.mutate({ patientId, mode: "enable" })}>
              Enable invite link
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
