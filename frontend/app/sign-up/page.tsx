"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createClient } from "@/utils/supabase/client";
import { isEduEmail } from "@/lib/edu";

const API = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:3000";

async function readApiError(response: Response) {
  const body = await response.json().catch(() => ({}));
  const message = Array.isArray(body.message) ? body.message[0] : body.message;
  return typeof message === "string" && message ? message : "Try again.";
}

export default function SignUpPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"details" | "code">("details");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const sendCode = async () => {
    const response = await fetch(`${API}/auth/signup/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.trim() }),
    });
    if (!response.ok) {
      throw new Error(await readApiError(response));
    }
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (!isEduEmail(email)) {
      setError("Orbit is for students. Use your .edu email.");
      return;
    }
    setBusy(true);
    try {
      if (step === "details") {
        await sendCode();
        setStep("code");
        return;
      }
      if (!/^\d{6}$/.test(code)) {
        setError("Enter the 6-digit code from your university email.");
        return;
      }
      const response = await fetch(`${API}/auth/signup/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
          code,
        }),
      });
      if (!response.ok) {
        throw new Error(await readApiError(response));
      }
      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) {
        setError(signInError.message);
        return;
      }
      router.replace("/home");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Try again.");
    } finally {
      setBusy(false);
    }
  };

  const resendCode = async () => {
    setError("");
    setBusy(true);
    try {
      await sendCode();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center px-4">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-md space-y-5 rounded-2xl border border-border bg-background p-8"
      >
        <div className="space-y-2">
          <h1 className="text-3xl font-black tracking-tight">
            {step === "details" ? "Create your Orbit account" : "Enter your code"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {step === "details"
              ? "Join with a .edu email. Orbit is only for verified university students."
              : `We sent a 6-digit code to ${email.trim()}.`}
          </p>
        </div>
        {step === "details" ? (
          <>
            <label className="block space-y-1.5 text-sm font-medium">
              University email
              <Input
                type="email"
                autoComplete="email"
                placeholder="you@uni.edu"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </label>
            <label className="block space-y-1.5 text-sm font-medium">
              Password
              <Input
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={8}
                required
              />
            </label>
          </>
        ) : (
          <label className="block space-y-1.5 text-sm font-medium">
            Verification code
            <Input
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              maxLength={6}
              required
              className="text-center tracking-[0.4em]"
            />
          </label>
        )}
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <Button type="submit" disabled={busy} className="w-full">
          {busy
            ? step === "details"
              ? "Sending code…"
              : "Creating account…"
            : step === "details"
              ? "Send code"
              : "Verify and create account"}
        </Button>
        {step === "code" ? (
          <div className="flex items-center justify-between text-sm">
            <button
              type="button"
              className="font-medium text-foreground underline"
              onClick={() => {
                setStep("details");
                setCode("");
                setError("");
              }}
            >
              Edit email
            </button>
            <button
              type="button"
              className="font-medium text-foreground underline"
              onClick={resendCode}
              disabled={busy}
            >
              Resend code
            </button>
          </div>
        ) : null}
        <p className="text-center text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link href="/sign-in" className="font-medium text-foreground underline">
            Sign in
          </Link>
        </p>
      </form>
    </div>
  );
}
