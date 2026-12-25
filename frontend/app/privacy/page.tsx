import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const metadata: Metadata = {
  title: "Privacy | Orbit",
  description:
    "How Orbit collects, uses, stores, and deletes student marketplace data.",
};

const SECTIONS = [
  {
    title: "Who this policy covers",
    body: [
      "Orbit is a marketplace and community for university students. Access is gated to .edu email addresses.",
      "This page describes the data Orbit handles on the website and the iOS app. It is the privacy policy TestFlight and beta testers can open without signing in.",
    ],
  },
  {
    title: "Data we collect",
    body: [
      "Account data comes from Clerk and from the profile you complete: email, name, username, photo, bio, university, major, and class year.",
      "Orbit also stores whether your .edu email has been verified, notification preferences, and a profanity-filter setting.",
      "Marketplace data includes listings, listing photos, prices, categories, campus meetup locations, offers, reservations, and purchase history.",
      "Chat stores messages, image attachments, and meetup proposals tied to a conversation.",
      "Payment data is processed by Stripe. Orbit stores Stripe account and payment identifiers, hold status, and the six-digit meetup code used to release a protected payment. Orbit does not store full card numbers.",
      "If you use listing suggestions, Orbit sends listing photos and text to Google Gemini to draft a title, description, price, and category, and to detect a proposed meetup in chat.",
      "Campus maps use Mapbox. Verification emails use Resend.",
    ],
  },
  {
    title: "How we use data",
    body: [
      "Orbit uses this data to sign you in, keep the marketplace limited to students, show listings, run chat, hold and release Stripe payments, and send in-app notifications.",
      "Orbit does not sell personal information.",
    ],
  },
  {
    title: "Who we share data with",
    body: [
      "Other signed-in students can see your public profile, listings, community posts, and the messages you send them.",
      "Service providers process data for Orbit: Clerk for authentication, Stripe for payments and seller payouts, Amazon S3 for uploaded images, Mapbox for campus maps, Google Gemini for listing and meetup assistance, and Resend for .edu verification email.",
      "Orbit may disclose data if required by law.",
    ],
  },
  {
    title: "How long we keep data",
    body: [
      "Account, listing, chat, offer, and transaction records stay until you delete your account or the record is no longer needed to run a sale, resolve a dispute, or meet a legal requirement.",
      "Meetup codes expire after 24 hours.",
      "When you delete your account, Orbit anonymizes the user record: the Clerk id and email are replaced, profile fields are cleared, and verification codes are deleted.",
    ],
  },
  {
    title: "Your choices",
    body: [
      "You can edit profile and notification settings in the app.",
      "You can delete your account from the signed-in web experience.",
      "Questions about this policy can be sent through the Orbit account you used to join, or through the public site at https://shopwithorbit.vercel.app.",
    ],
  },
  {
    title: "Changes",
    body: [
      "If this policy changes, Orbit will update this page and the date below.",
    ],
  },
];

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-background font-sans text-foreground dark:bg-card">
      <div className="mx-auto flex w-full max-w-3xl flex-col px-6 py-24 md:py-32">
        <Link
          href="/"
          className="flex w-fit items-center gap-2 text-[17px] font-normal text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-5 w-5" />
          Back
        </Link>

        <h1 className="mt-10 text-[40px] font-semibold leading-[1.07] tracking-tighter text-foreground md:text-[56px]">
          Privacy
        </h1>
        <p className="mt-5 max-w-2xl text-[17px] leading-relaxed text-muted-foreground md:text-[19px]">
          This policy explains what Orbit collects to run a verified student
          marketplace, and how that data is used.
        </p>
        <p className="mt-3 text-[14px] text-muted-foreground">
          Last updated December 25, 2026
        </p>

        <div className="mt-14 flex flex-col gap-12">
          {SECTIONS.map((section) => (
            <section key={section.title}>
              <h2 className="text-[22px] font-semibold tracking-tight text-foreground md:text-[26px]">
                {section.title}
              </h2>
              <div className="mt-4 flex flex-col gap-4">
                {section.body.map((paragraph) => (
                  <p
                    key={paragraph}
                    className="text-[17px] leading-[1.55] text-muted-foreground"
                  >
                    {paragraph}
                  </p>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
