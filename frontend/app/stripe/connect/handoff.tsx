"use client";

import { useEffect } from "react";
import Link from "next/link";

const APP_RETURN = "orbit://stripe-connect";

export function StripeConnectHandoff({
  status,
}: {
  status: "return" | "refresh";
}) {
  const appUrl = `${APP_RETURN}?status=${status}`;

  useEffect(() => {
    const isiOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isiOS) {
      window.location.replace(appUrl);
    }
  }, [appUrl]);

  const title =
    status === "refresh"
      ? "Continue Stripe setup in Orbit"
      : "Return to Orbit";
  const body =
    status === "refresh"
      ? "Stripe needs a fresh onboarding link. Open Orbit to continue payout setup."
      : "Payout setup finished. Open Orbit so the app can confirm your Stripe account.";

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-background dark:bg-card flex items-center justify-center px-6 py-16">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 text-center">
        <p className="text-xs font-medium tracking-[0.16em] text-muted-foreground uppercase">
          Stripe Connect
        </p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-foreground">
          {title}
        </h1>
        <p className="mt-3 text-base text-muted-foreground leading-relaxed">
          {body}
        </p>
        <a
          href={appUrl}
          className="mt-8 inline-flex h-11 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground"
        >
          Open Orbit
        </a>
        <Link
          href="/"
          className="mt-4 inline-block text-sm text-muted-foreground hover:text-foreground"
        >
          Back to Orbit on the web
        </Link>
      </div>
    </div>
  );
}
