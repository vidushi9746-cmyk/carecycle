import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";
import { Loader2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link } from "wouter";

function safeNext() {
  const next = new URLSearchParams(window.location.search).get("next") || "/app";
  return next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/login") ? next : "/app";
}

export default function Login() {
  const [mode, setMode] = useState<"signin" | "signup">(() =>
    new URLSearchParams(window.location.search).get("mode") === "signup" ? "signup" : "signin"
  );
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const me = trpc.auth.me.useQuery(undefined, { retry: false });
  const go = () => window.location.replace(safeNext());
  const login = trpc.auth.login.useMutation({ onSuccess: go, onError: e => setError(e.message) });
  const signup = trpc.auth.signup.useMutation({ onSuccess: go, onError: e => setError(e.message) });
  const pending = login.isPending || signup.isPending;

  useEffect(() => {
    if (me.data) go();
  }, [me.data]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (mode === "signup") {
      if (password.length < 8) return setError("Use at least 8 characters for your password.");
      signup.mutate({ name: name.trim(), email: email.trim(), password });
    } else {
      login.mutate({ email: email.trim(), password });
    }
  };

  return (
    <div className="grid min-h-screen place-items-center px-5 py-10">
      <main className="rx-label w-full max-w-md space-y-7 p-8 sm:p-10">
        <Link href="/">
          <Logo className="justify-center" />
        </Link>
        <div className="text-center">
          <div className="eyebrow">{mode === "signup" ? "Create your account" : "Welcome back"}</div>
          <h1 className="mt-2 font-display text-3xl text-ink">
            {mode === "signup" ? "Start a care ledger" : "Sign in to CareCycle"}
          </h1>
        </div>
        <form className="space-y-4" onSubmit={submit}>
          {mode === "signup" && (
            <div className="space-y-1.5">
              <Label htmlFor="name">Your name</Label>
              <Input id="name" autoComplete="name" required value={name} onChange={e => setName(e.target.value)} />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              required
              minLength={mode === "signup" ? 8 : 1}
              value={password}
              onChange={e => setPassword(e.target.value)}
            />
            {mode === "signup" && <p className="text-xs text-muted-foreground">At least 8 characters.</p>}
          </div>
          {error && (
            <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" disabled={pending}>
            {pending && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === "signup" ? "Create account" : "Sign in"}
          </Button>
        </form>
        <p className="text-center text-sm text-muted-foreground">
          {mode === "signup" ? "Already have an account?" : "New to CareCycle?"}{" "}
          <button
            type="button"
            className="font-medium text-primary underline-offset-4 hover:underline"
            onClick={() => {
              setError(null);
              setMode(mode === "signup" ? "signin" : "signup");
            }}
          >
            {mode === "signup" ? "Sign in" : "Create an account"}
          </button>
        </p>
      </main>
    </div>
  );
}
