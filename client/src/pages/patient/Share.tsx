import { PageBody, PageHeader } from "@/components/AppShell";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trpc } from "@/lib/trpc";
import { Copy, ExternalLink, Link2Off, Loader2, MessageCircle, RefreshCw, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Link } from "wouter";

export default function Share({ patientId }: { patientId: number }) {
  const utils = trpc.useUtils();
  const q = trpc.patients.get.useQuery({ patientId });
  const share = trpc.patients.share.useMutation({
    onSuccess: (_p, v) => {
      utils.patients.get.invalidate({ patientId });
      toast.success(v.mode === "disable" ? "Status link turned off" : v.mode === "regenerate" ? "New link created — the old one no longer works" : "Status link turned on");
    },
    onError: e => toast.error(e.message),
  });
  if (q.isLoading || !q.data) return <PageBody><Loader2 className="h-5 w-5 animate-spin text-primary" /></PageBody>;
  const p = q.data;
  const url = p.shareToken ? `${window.location.origin}/status/${p.shareToken}` : "";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't copy — select the link and copy it manually");
    }
  };
  const nativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: `${p.name}'s medicine status`, url });
      } catch {}
    } else copy();
  };
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(`${p.name}'s medicine status (live): ${url}`)}`;

  return (
    <>
      <PageHeader
        eyebrow="Caregiver status link"
        title="Keep the family in the loop"
        description="Anyone with this link can see today's doses as taken or missed, the last 7 days and how much stock is left. They don't need an account. Allergies, conditions and notes are not shown."
      />
      <PageBody className="grid gap-8 lg:grid-cols-[1fr_20rem]">
        <div className="rx-label space-y-5 p-6 sm:p-8">
          {p.shareToken ? (
            <>
              <div className="flex items-center gap-2">
                <span className="stamp text-taken">Live</span>
                <span className="text-sm text-muted-foreground">The link updates as doses are logged.</span>
              </div>
              <div className="flex gap-2">
                <Input readOnly value={url} onFocus={e => e.target.select()} className="font-mono text-sm" />
                <Button variant="outline" onClick={copy} aria-label="Copy link">
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button onClick={nativeShare}>
                  <Share2 className="h-4 w-4" /> Share
                </Button>
                <Button variant="outline" asChild>
                  <a href={whatsapp} target="_blank" rel="noreferrer">
                    <MessageCircle className="h-4 w-4" /> WhatsApp
                  </a>
                </Button>
                <Button variant="outline" asChild>
                  <a href={url} target="_blank" rel="noreferrer">
                    <ExternalLink className="h-4 w-4" /> Preview
                  </a>
                </Button>
              </div>
              <div className="perforation" />
              <div className="flex flex-wrap gap-2">
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="ghost" disabled={share.isPending}>
                      <RefreshCw className="h-4 w-4" /> Make a new link
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent className="bg-card">
                    <AlertDialogHeader>
                      <AlertDialogTitle>Replace the link?</AlertDialogTitle>
                      <AlertDialogDescription>The current link will stop working. Send the new one only to people who should still have access.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction onClick={() => share.mutate({ patientId, mode: "regenerate" })}>Replace link</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
                <Button variant="ghost" className="text-missed hover:text-missed" disabled={share.isPending} onClick={() => share.mutate({ patientId, mode: "disable" })}>
                  <Link2Off className="h-4 w-4" /> Turn off sharing
                </Button>
              </div>
            </>
          ) : (
            <div className="space-y-4 py-4 text-center">
              <Link2Off className="mx-auto h-8 w-8 text-muted-foreground" />
              <h2 className="text-xl font-medium">Sharing is off</h2>
              <p className="text-muted-foreground">Turn it on to create a new private link.</p>
              <Button disabled={share.isPending} onClick={() => share.mutate({ patientId, mode: "enable" })}>
                {share.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Create status link
              </Button>
            </div>
          )}
        </div>
        <aside className="space-y-3 text-sm">
          <h3 className="eyebrow">Want alerts too?</h3>
          <p className="text-muted-foreground">
            The account owner can get automatic messages when a dose is missed or stock runs low, without opening the link.
          </p>
          <Link href="/settings" className="text-primary hover:underline">Set up caregiver alerts →</Link>
        </aside>
      </PageBody>
    </>
  );
}
