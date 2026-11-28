import { PageBody, PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { fileToUpload, relative } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { Camera, FileText, Loader2, PackageSearch, ScrollText, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Link, useLocation } from "wouter";

type Kind = "prescription" | "medicine";

const MODES: { kind: Kind; title: string; body: string; Icon: typeof ScrollText }[] = [
  {
    kind: "prescription",
    title: "Prescription",
    body: "Printed or handwritten. We pick out each medicine, its dose, timing and how long to take it.",
    Icon: ScrollText,
  },
  {
    kind: "medicine",
    title: "Medicine pack",
    body: "Pill strip, bottle or box. We identify it and explain what it's for and how to take it.",
    Icon: PackageSearch,
  },
];

const STEPS = ["Uploading securely", "Reading the handwriting", "Checking against allergies", "Preparing your review"];

export default function Scan({ patientId }: { patientId: number }) {
  const [kind, setKind] = useState<Kind>("prescription");
  const [step, setStep] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const scans = trpc.scans.list.useQuery({ patientId });
  const upload = trpc.scans.upload.useMutation({
    onSuccess: scan => {
      utils.scans.list.invalidate({ patientId });
      if (scan.status === "failed") toast.error(scan.error || "Couldn't read that file");
      navigate(`/p/${patientId}/scans/${scan.id}`);
    },
    onError: e => toast.error(e.message),
  });

  const onFile = async (file?: File | null) => {
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) return toast.error("That file is over 20 MB");
    setStep(0);
    const timer = setInterval(() => setStep(s => Math.min(s + 1, STEPS.length - 1)), 2600);
    try {
      const payload = await fileToUpload(file);
      await upload.mutateAsync({ patientId, kind, ...payload });
    } catch {
      /* handled in onError */
    } finally {
      clearInterval(timer);
    }
  };

  const busy = upload.isPending;

  return (
    <>
      <PageHeader eyebrow="Scan" title="Show CareCycle the paperwork" description="Photos are kept in this person's private scan archive, so you can check them again later." />
      <PageBody className="grid gap-10 xl:grid-cols-[1fr_24rem]">
        <section className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2">
            {MODES.map(m => (
              <button
                key={m.kind}
                type="button"
                disabled={busy}
                onClick={() => setKind(m.kind)}
                className={cn(
                  "rounded-lg border-2 p-4 text-left transition-colors",
                  kind === m.kind ? "border-primary bg-primary/5" : "border-border bg-card/60 hover:border-primary/40"
                )}
              >
                <m.Icon className={cn("mb-2 h-5 w-5", kind === m.kind ? "text-primary" : "text-muted-foreground")} />
                <div className="font-display text-lg font-medium">{m.title}</div>
                <p className="mt-1 text-sm text-muted-foreground">{m.body}</p>
              </button>
            ))}
          </div>

          <div
            onDragOver={e => e.preventDefault()}
            onDrop={e => {
              e.preventDefault();
              if (!busy) onFile(e.dataTransfer.files?.[0]);
            }}
            className="rx-label grid min-h-[18rem] place-items-center border-dashed p-8 text-center"
          >
            {busy ? (
              <div className="space-y-4">
                <Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" />
                <ol className="space-y-1.5 text-sm">
                  {STEPS.map((s, i) => (
                    <li key={s} className={cn("transition-colors", i < step ? "text-taken line-through decoration-taken/40" : i === step ? "font-medium text-ink" : "text-muted-foreground/60")}>
                      {s}
                    </li>
                  ))}
                </ol>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-primary/10">
                  <Upload className="h-6 w-6 text-primary" />
                </div>
                <div>
                  <div className="font-display text-xl">Drop a {kind === "prescription" ? "prescription" : "medicine"} photo here</div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    JPG, PNG, WEBP or HEIC{kind === "prescription" && ", or a PDF"} · lay it flat in good light
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button onClick={() => camRef.current?.click()}>
                    <Camera className="h-4 w-4" /> Take photo
                  </Button>
                  <Button variant="outline" onClick={() => fileRef.current?.click()}>
                    <FileText className="h-4 w-4" /> Choose file
                  </Button>
                </div>
              </div>
            )}
            <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={e => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
            <input
              ref={fileRef}
              type="file"
              accept={kind === "prescription" ? "image/*,application/pdf" : "image/*"}
              className="hidden"
              onChange={e => { onFile(e.target.files?.[0]); e.target.value = ""; }}
            />
          </div>
        </section>

        <aside>
          <h2 className="eyebrow mb-3">Scan archive</h2>
          {scans.isLoading ? (
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
          ) : !scans.data?.length ? (
            <p className="text-sm text-muted-foreground">No scans yet. Your uploads will be listed here.</p>
          ) : (
            <ul className="space-y-2">
              {scans.data.map(s => (
                <li key={s.id}>
                  <Link href={`/p/${patientId}/scans/${s.id}`} className="flex items-center gap-3 rounded-md border bg-card/70 p-2 transition-colors hover:border-primary/40">
                    {s.mimeType === "application/pdf" ? (
                      <span className="grid h-12 w-12 place-items-center rounded bg-muted"><FileText className="h-5 w-5 text-muted-foreground" /></span>
                    ) : (
                      <img src={s.fileUrl} alt="" className="h-12 w-12 rounded object-cover" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">
                        {s.kind === "prescription"
                          ? `Prescription · ${((s.result as any)?.medicines?.length ?? 0)} medicine(s)`
                          : (s.result as any)?.name || "Medicine scan"}
                      </div>
                      <div className="text-xs text-muted-foreground">{relative(s.createdAt)}</div>
                    </div>
                    {s.status === "failed" && <span className="stamp text-missed">Failed</span>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </PageBody>
    </>
  );
}
