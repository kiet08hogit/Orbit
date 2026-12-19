"use client";

import { ClerkProvider } from "@clerk/nextjs";
import { usePathname } from "next/navigation";

export function ClerkThemeProvider({ children }: { children: React.ReactNode }) {
  const landing = usePathname() === "/";
  const dark = landing ? "dark " : "";

  return (
    <ClerkProvider
      appearance={{
        layout: {
          socialButtonsPlacement: "bottom",
          socialButtonsVariant: "blockButton",
          logoImageUrl:
            'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="100" height="30"><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-family="sans-serif" font-size="26" font-weight="900" fill="white">Orbit</text></svg>',
        },
        variables: landing
          ? {
              colorBackground: "#000000",
              colorForeground: "#f7f7f4",
              colorMutedForeground: "#c8c4ba",
              colorInput: "#1a1a1a",
              colorInputForeground: "#f7f7f4",
              colorPrimary: "#f7f7f4",
              colorPrimaryForeground: "#14120b",
              colorNeutral: "#ffffff",
              colorMuted: "#111111",
            }
          : undefined,
        elements: {
          rootBox: landing ? "dark" : undefined,
          cardBox: landing ? "dark" : undefined,
          modalContent: landing ? "dark" : undefined,
          logoImage: "dark:invert-0 invert",
          formButtonPrimary:
            "bg-primary hover:opacity-90 text-primary-foreground transition-all",
          card: `${dark}bg-background text-foreground`,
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
