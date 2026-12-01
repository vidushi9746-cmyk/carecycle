import { useAuth } from "@/_core/hooks/useAuth";
import { Logo } from "@/components/brand/Logo";
import { StatusStamp } from "@/components/care/StatusStamp";
import { Button } from "@/components/ui/button";
import { startLogin } from "@/const";
import {
  ArrowRight,
  BellRing,
  MessageCircleHeart,
  PackageSearch,
  ScanLine,
  Share2,
} from "lucide-react";
import { Link } from "wouter";

const HERO = "/images/hero-1.webp";

const features = [
  {
    Icon: ScanLine,
    no: "01",
    title: "Read the prescription for you",
    body: "Photograph a prescription — even a doctor's shorthand like 1-0-1 or BD — and CareCycle lists each medicine, dose, timing and duration. Check it, then schedule everything in one tap.",
  },
  {
    Icon: PackageSearch,
    no: "02",
    title: "Explain any pill strip",
    body: "Point the camera at a strip, bottle or box. Get what it's for, how to take it, common side effects and anything that conflicts with this person's allergies.",
  },
  {
    Icon: BellRing,
    no: "03",
    title: "Remind every dose",
    body: "A daily dosing card with reminders as each dose comes due. One tap marks it taken. Doses not logged in time are marked missed, so nothing slips by unnoticed.",
  },
  {
    Icon: MessageCircleHeart,
    no: "04",
    title: "An assistant that does the work",
    body: "“Mum just took her evening pills.” “Move the thyroid tablet to 7 am.” “We picked up 30 more.” The assistant answers questions and makes these changes for you.",
  },
  {
    Icon: Share2,
    no: "05",
    title: "One link for the whole family",
    body: "Send siblings or a nurse a private status link that shows each dose as taken or missed, plus how much stock is left. They don't need an account, and you can turn the link off at any time.",
  },
];

export default function Landing() {
  const { isAuthenticated } = useAuth();
  const cta = isAuthenticated ? (
    <Button size="lg" asChild>
      <Link href="/app">
        Open your ledger <ArrowRight className="h-4 w-4" />
      </Link>
    </Button>
  ) : (
    <Button size="lg" onClick={() => startLogin()}>
      Start a care ledger <ArrowRight className="h-4 w-4" />
    </Button>
  );

  return (
    <div className="min-h-screen">
      <header className="container flex items-center justify-between py-6">
        <Logo />
        {isAuthenticated ? (
          <Button variant="outline" asChild>
            <Link href="/app">Open app</Link>
          </Button>
        ) : (
          <Button variant="outline" onClick={() => startLogin()}>
            Sign in
          </Button>
        )}
      </header>

      {/* Hero: asymmetric, text-left with illustration bleeding right */}
      <section className="container grid items-center gap-10 pb-16 pt-6 lg:grid-cols-[1.05fr_1fr] lg:pb-24 lg:pt-10">
        <div className="max-w-xl">
          <div className="eyebrow mb-5">For the people who keep track</div>
          <h1 className="text-[2.6rem] font-medium leading-[1.05] sm:text-6xl">
            Every dose,{" "}
            <em className="font-normal text-primary">accounted for.</em>
          </h1>
          <p className="mt-6 text-lg leading-relaxed text-ink/75">
            CareCycle keeps a medicine record for someone you look after. It
            reads their prescriptions, explains each pill in plain words,
            reminds you when doses are due, tells the family what was taken or
            missed, and warns you before the stock runs out.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            {cta}
            <Button size="lg" variant="outline" asChild>
              <Link href="/demo">
                Try the demo <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
            <span className="text-sm text-muted-foreground">
              Free to start · works on any phone
            </span>
          </div>
        </div>
        <div className="relative">
          <div className="rx-label overflow-hidden p-2">
            <img
              src={HERO}
              alt="A dosage ledger, prescription slip and amber medicine bottle on a desk"
              className="aspect-[4/3] w-full rounded object-cover"
            />
          </div>
          {/* Floating dosing card */}
          <div className="rx-label absolute -bottom-8 left-4 w-[17rem] rotate-[-1.5deg] p-4 sm:left-[-2.5rem]">
            <div className="eyebrow mb-3">Today · Asha, 76</div>
            <div className="space-y-2.5">
              {[
                ["8:00 AM", "Thyronorm 50 mcg", "taken"],
                ["2:00 PM", "Metformin 500 mg", "missed"],
                ["9:00 PM", "Atorvastatin 10 mg", "upcoming"],
              ].map(([t, n, s]) => (
                <div
                  key={n}
                  className="flex items-center justify-between gap-3 text-sm"
                >
                  <div>
                    <div className="font-mono text-[0.7rem] text-muted-foreground">
                      {t}
                    </div>
                    <div className="font-medium">{n}</div>
                  </div>
                  <StatusStamp status={s as any} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Ledger of features */}
      <section className="border-y bg-card/50">
        <div className="container grid gap-12 py-16 lg:grid-cols-[18rem_1fr] lg:py-24">
          <div>
            <div className="eyebrow mb-3">What it handles</div>
            <h2 className="text-3xl font-medium leading-tight">
              The paperwork of caring, kept for you.
            </h2>
          </div>
          <ol className="divide-y divide-border">
            {features.map(f => (
              <li
                key={f.no}
                className="grid gap-4 py-7 first:pt-0 sm:grid-cols-[3.5rem_1fr]"
              >
                <span className="font-mono text-sm text-primary">{f.no}</span>
                <div>
                  <h3 className="flex items-center gap-2.5 text-xl font-medium">
                    <f.Icon className="h-5 w-5 text-primary" />
                    {f.title}
                  </h3>
                  <p className="mt-2 max-w-2xl leading-relaxed text-ink/70">
                    {f.body}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="container grid items-center gap-8 py-16 md:grid-cols-[1fr_auto] lg:py-20">
        <div>
          <h2 className="text-3xl font-medium">
            Refills before the strip runs out.
          </h2>
          <p className="mt-2 max-w-2xl text-ink/70">
            Stock goes down each time a dose is logged. CareCycle works out how
            many days are left and nudges you, and anyone with the status link,
            before you run short.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          {cta}
          <Button variant="outline" asChild>
            <Link href="/demo">
              Try the demo <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      </section>

      <footer className="border-t">
        <div className="container flex flex-col gap-2 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <Logo compact />
          <p className="max-w-xl">
            CareCycle helps organise medicines. It does not replace advice from
            a doctor or pharmacist. In an emergency, call your local emergency
            number.
          </p>
        </div>
      </footer>
    </div>
  );
}
