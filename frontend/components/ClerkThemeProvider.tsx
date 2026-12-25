"use client";

import { ClerkProvider } from "@clerk/nextjs";

export function ClerkThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <ClerkProvider
      appearance={{
        layout: {
          socialButtonsPlacement: "bottom",
          socialButtonsVariant: "blockButton",
          logoImageUrl:
            'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="100" height="30"><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-family="sans-serif" font-size="26" font-weight="900" fill="white">Orbit</text></svg>',
        },
        variables: {
          colorBackground: "var(--background)",
          colorForeground: "var(--foreground)",
          colorMutedForeground: "var(--muted-foreground)",
          colorInput: "var(--secondary)",
          colorInputForeground: "var(--foreground)",
          colorPrimary: "var(--primary)",
          colorPrimaryForeground: "var(--primary-foreground)",
          colorNeutral: "var(--foreground)",
          colorMuted: "var(--card)",
        },
        elements: {
          logoImage: "dark:invert-0 invert",
          formButtonPrimary:
            "bg-primary hover:opacity-90 text-primary-foreground transition-all",
          card: "bg-background text-foreground",
          headerTitle: "text-foreground",
          headerSubtitle: "text-muted-foreground",
          socialButtonsBlockButton:
            "border-border text-foreground hover:bg-secondary",
          socialButtonsBlockButtonText: "text-foreground font-semibold",
          dividerLine: "bg-border",
          dividerText: "text-muted-foreground",
          formFieldLabel: "text-foreground",
          formFieldInput:
            "bg-secondary border-border text-foreground focus:ring-primary",
          footerActionText: "text-muted-foreground",
          footerActionLink: "text-primary hover:text-primary",
        },
      }}
      localization={{
        formFieldInputPlaceholder__emailAddress: "you@uni.edu",
        signIn: {
          start: {
            title: "Sign in to Orbit",
            subtitle: "Welcome back! Please sign in to continue",
          },
        },
        signUp: {
          start: {
            title: "Create your Orbit account",
            subtitle: "Welcome! Please fill in the details to get started.",
          },
        },
      }}
    >
      {children}
    </ClerkProvider>
  );
}
