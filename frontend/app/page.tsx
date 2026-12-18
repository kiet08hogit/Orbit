import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight,
  BadgeCheck,
  Heart,
  Layers,
  MapPin,
  MessageCircle,
  Plus,
  Search,
  Tag,
  Users,
} from "lucide-react";
import { AsciiMeetup } from "@/components/AsciiMeetup";
import OrbitIntro from "@/components/OrbitIntro";

const FILTERS = [
  { id: "DORM", label: "Dorm" },
  { id: "SUBLEASE", label: "Sublease" },
  { id: "CLOTHES", label: "Clothes" },
  { id: "SCHOOL", label: "School" },
  { id: "LEISURE", label: "Leisure" },
  { id: "ACCESSORIES", label: "Accessories" },
  { id: "SERVICES", label: "Services" },
];

const OFFERINGS = [
  {
    href: "/listings",
    image: "/Goods.jpg",
    title: "Goods",
    body: "Dorm gear, clothes, school supplies, and more.",
  },
  {
    href: "/listings?category=SERVICES",
    image: "/services-swag.jpg",
    title: "Services",
    body: "Tutoring, CS interview prep, and resume help from other students.",
  },
  {
    href: "/listings?category=SUBLEASE",
    image: "/dorm.avif",
    title: "Subleases",
    body: "Need a room or a sublet near campus? Someone has a spot.",
  },
];

const CARDS = [
  {
    href: "/listings?category=DORM",
    image: "/dorm.jpg",
    title: "Dorm",
    body: "Fridges, lamps, and move-out furniture.",
  },
  {
    href: "/listings?category=SCHOOL",
    image: "/school%20supplies.jpg",
    title: "School",
    body: "Textbooks and supplies from last term.",
  },
  {
    href: "/listings?category=SUBLEASE",
    image: "/sublease.jpg",
    title: "Sublease",
    body: "Rooms near campus, student to student.",
  },
  {
    href: "/listings?category=CLOTHES",
    image: "/clothing.jpg",
    title: "Clothes",
    body: "Jackets and everyday wear.",
  },
  {
    href: "/listings?category=OTHER",
    image: "/electronics.jpg",
    title: "Electronics",
    body: "Headphones, chargers, and small gear.",
  },
  {
    href: "/listings?category=ACCESSORIES",
    image: "/accessories.jpg",
    title: "Accessories",
    body: "Bags and the rest of the closet.",
  },
];

const STEPS = [
  {
    title: "Sign in with your .edu email",
    body: "Only verified students can list, message, or buy.",
  },
  {
    title: "Pay and pick a spot on campus",
    body: "Stripe holds the payment while you set the meetup in chat.",
  },
  {
    title: "Trade the code in person",
    body: "The buyer gets six digits in the app. The seller enters them at the meetup, and the funds release.",
  },
];

const FEATURES = [
  {
    icon: MessageCircle,
    title: "Real-time chat",
    body: "Message the seller about the item without trading numbers.",
  },
  {
    icon: Tag,
    title: "Offers",
    body: "Name your price. The seller accepts or declines.",
  },
  {
    icon: Layers,
    title: "Swipe discovery",
    body: "Go through new listings one at a time.",
  },
  {
    icon: Heart,
    title: "Wishlist",
    body: "Save listings and come back to them later.",
  },
  {
    icon: MapPin,
    title: "Campus map",
    body: "Pick the meetup spot on a map of campus.",
  },
  {
    icon: Users,
    title: "Community feed",
    body: "Post and talk with other students on your campus.",
  },
];

const FAQS = [
  {
    question: "Who can join Orbit?",
    answer:
      "Any student with a .edu email. You verify it when you sign up, and only verified students can list, message, or buy.",
  },
  {
    question: "When does the seller get paid?",
    answer:
      "When you pay, Stripe holds the payment instead of charging it straight through. The seller is paid only after entering your six-digit code at the meetup.",
  },
  {
    question: "What if the meetup falls through?",
    answer:
      "Either of you can cancel the meetup, and the other person is notified. The payment is only captured when the seller enters the code, so a missed meetup does not pay out. You can set a new time in chat.",
  },
  {
    question: "How long does a meetup code last?",
    answer:
      "24 hours. If it expires, the seller can request a new code from the chat.",
  },
];

const GRAPH_SOLVED = 904;
const GRAPH_START = Date.UTC(2025, 11, 19);
const GRAPH_END = Date.UTC(2026, 11, 18);
const DAY_MS = 86_400_000;
const GRAPH_GREENS = ["#363636", "#0e4429", "#006d32", "#26a641", "#7ee08a"];
// Share of active days per month, Dec through Dec: quiet winter, steady from spring on.
const GRAPH_DENSITY = [0.06, 0.08, 0.1, 0.12, 0.45, 0.55, 0.5, 0.55, 0.45, 0.5, 0.65, 0.55, 0.6];

const noise = (n: number) => {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};

const GRAPH_LEVELS = Array.from({ length: (GRAPH_END - GRAPH_START) / DAY_MS + 1 }, (_, i) => {
  const date = new Date(GRAPH_START + i * DAY_MS);
  const month = (date.getUTCFullYear() - 2025) * 12 + date.getUTCMonth() - 11;
  if (noise(i) >= GRAPH_DENSITY[month]) return 0;
  if (noise(i + 900) > 0.94) return 4;
  return 1 + Math.floor(noise(i + 500) * 2.4);
});

const GRAPH_ACTIVE_DAYS = GRAPH_LEVELS.filter(Boolean).length;
const GRAPH_MAX_STREAK = GRAPH_LEVELS.reduce(
  (acc, level) => {
    const run = level ? acc.run + 1 : 0;
    return { run, max: Math.max(acc.max, run) };
  },
  { run: 0, max: 0 },
).max;

// One block per month, like LeetCode: week columns, weekday rows, a gap between months.
const GRAPH_MONTHS = Array.from({ length: 13 }, (_, k) => {
  const first = Date.UTC(2025, 11 + k, 1);
  const from = Math.max(first, GRAPH_START);
  const to = Math.min(Date.UTC(2025, 12 + k, 0), GRAPH_END);
  const lead = new Date(first).getUTCDay();
  const days = Array.from({ length: (to - from) / DAY_MS + 1 }, (_, j) => {
    const t = from + j * DAY_MS;
    const date = new Date(t);
    return {
      level: GRAPH_LEVELS[(t - GRAPH_START) / DAY_MS],
      row: date.getUTCDay(),
      col: Math.floor((date.getUTCDate() - 1 + lead) / 7),
    };
  });
  const minCol = days[0].col;
  return {
    label: new Date(first).toLocaleString("en-US", { month: "short", timeZone: "UTC" }),
    cols: days[days.length - 1].col - minCol + 1,
    days: days.map((day) => ({ ...day, col: day.col - minCol })),
  };
});

const GRAPH_BASES = GRAPH_MONTHS.map((_, k) =>
  GRAPH_MONTHS.slice(0, k).reduce((sum, { cols }) => sum + cols + 1, 1),
);

const GRAPH_COLUMNS = GRAPH_MONTHS.map(({ cols }) => `repeat(${cols}, minmax(0, 1fr))`).join(" 3px ");

function ContributionGraph() {
  return (
    <div className="flex flex-col gap-4 px-3 py-5 sm:px-4">
      <div>
        <p className="text-[12px] text-muted-foreground">
          <span className="text-[17px] font-medium tabular-nums text-foreground">{GRAPH_SOLVED}</span>{" "}
          problems solved in the past year
        </p>
        <p className="mt-1.5 flex gap-4 text-[11px] text-muted-foreground">
          <span>
            Total active days: <span className="font-medium text-foreground">{GRAPH_ACTIVE_DAYS}</span>
          </span>
          <span>
            Max streak: <span className="font-medium text-foreground">{GRAPH_MAX_STREAK}</span>
          </span>
        </p>
      </div>

      <div
        className="grid gap-px text-[9px] leading-none text-muted-foreground sm:text-[10px]"
        style={{ gridTemplateColumns: GRAPH_COLUMNS }}
      >
        {GRAPH_MONTHS.map(({ label, cols, days }, k) => {
          const base = GRAPH_BASES[k];
          return [
            ...days.map(({ level, row, col }) => (
              <span
                key={`${k}-${row}-${col}`}
                className="aspect-square rounded-[1.5px]"
                style={{
                  gridRow: row + 1,
                  gridColumn: base + col,
                  backgroundColor: GRAPH_GREENS[level],
                }}
              />
            )),
            <span
              key={`label-${k}`}
              className="whitespace-nowrap pt-1.5 text-center"
              style={{ gridRow: 8, gridColumn: `${base} / span ${cols}` }}
            >
              {cols > 2 ? label : ""}
            </span>,
          ];
        })}
      </div>
    </div>
  );
}

function ProductPreview() {
  return (
    <div
      className="relative mx-auto w-full max-w-[30rem] lg:mx-0"
      role="img"
      aria-label="Sample Orbit listing for a LeetCode mock interview, with a chat where the buyer later lands a software engineering offer"
    >
      <div className="ml-auto w-full overflow-hidden rounded-xl border border-border bg-card shadow-[0_24px_60px_-20px_rgba(0,0,0,0.9)]">
        <div className="bg-[#1a1a1a]">
          <ContributionGraph />
        </div>
        <div className="flex items-start justify-between gap-4 px-4 pb-14 pt-4">
          <div className="min-w-0">
            <p className="truncate text-[15px] font-medium">LeetCode mock interview</p>
            <p className="mt-1 inline-flex items-center gap-1.5 text-[12px] text-muted-foreground">
              <BadgeCheck className="h-3.5 w-3.5" />
              Verified .edu seller
            </p>
          </div>
          <div className="text-right">
            <p className="font-mono text-[15px] font-medium tabular-nums">$25</p>
            <p className="mt-1 text-[12px] text-muted-foreground">Sample</p>
          </div>
        </div>
      </div>

      <div className="relative z-10 -mt-12 w-[72%] rounded-xl border border-[#3a3a3a] bg-[#161616] p-3 shadow-[0_24px_60px_-16px_rgba(0,0,0,0.95)]">
        <div className="flex items-center justify-between px-1 pb-3">
          <span className="text-[12px] text-muted-foreground">Chat</span>
          <span className="h-1.5 w-10 rounded-full bg-muted" />
        </div>
        <div className="flex flex-col gap-2">
          <p className="ml-auto w-fit max-w-[85%] rounded-lg bg-primary px-3 py-2 text-[13px] leading-snug text-primary-foreground">
            yo i got an interview tmr, i need a lc mock or sth
          </p>
          <p className="w-fit max-w-[85%] rounded-lg bg-secondary px-3 py-2 text-[13px] leading-snug">
            i gotchu
          </p>
          <p className="py-1 text-center text-[11px] text-muted-foreground">5 days later</p>
          <p className="ml-auto w-fit max-w-[85%] rounded-lg bg-primary px-3 py-2 text-[13px] leading-snug text-primary-foreground">
            yo i got a swe offer, orbit is goatedd
          </p>
        </div>
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <div className="dark min-h-screen bg-background text-foreground selection:bg-foreground selection:text-background">
      <OrbitIntro />
      <main className="mx-auto w-full max-w-7xl px-4 pb-24 pt-14 sm:px-6 md:pt-20 lg:px-8">
        <div className="grid items-center gap-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] lg:gap-16">
        <div className="min-w-0">
        <h1 className="max-w-3xl text-balance text-[36px] font-semibold leading-[1.08] tracking-[-0.03em] md:text-[52px]">
          Buy, sell, and swap with verified students on your campus.
        </h1>
        <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-muted-foreground">
          Every account is a .edu email. Payment stays held until you meet and
          trade a six-digit code.
        </p>

        <form
          action="/listings"
          className="mt-10 flex max-w-2xl flex-col gap-2 sm:flex-row"
        >
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Search campus listings</span>
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              name="q"
              placeholder="Search campus listings"
              className="h-11 w-full rounded-lg border border-border bg-card pl-10 pr-4 text-[15px] text-foreground caret-foreground outline-none transition-colors placeholder:text-muted-foreground hover:border-[#3a3a3a] focus-visible:border-foreground"
            />
          </label>
          <button
            type="submit"
            className="h-11 shrink-0 rounded-lg bg-primary px-5 text-[15px] font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          >
            Search
          </button>
        </form>

        <div className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0">
          {FILTERS.map((filter) => (
            <Link
              key={filter.id}
              href={`/listings?category=${filter.id}`}
              className="inline-flex h-9 shrink-0 items-center rounded-full border border-border px-3.5 text-[14px] text-muted-foreground transition-colors hover:border-[#3a3a3a] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            >
              {filter.label}
            </Link>
          ))}
        </div>
        </div>

        <ProductPreview />
        </div>

        <section className="mt-16 md:mt-24">
          <div className="flex items-baseline justify-between gap-4 border-b border-border pb-4">
            <h2 className="text-[20px] font-semibold tracking-[-0.02em]">
              Browse by category
            </h2>
            <Link
              href="/listings"
              className="inline-flex items-center gap-1.5 text-[14px] text-muted-foreground transition-colors hover:text-foreground"
            >
              All listings
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3 lg:gap-4 xl:grid-cols-6">
            {CARDS.map((card) => (
              <Link
                key={card.title}
                href={card.href}
                className="group flex flex-col gap-3 rounded-xl border border-border bg-card p-3 transition-colors hover:border-[#3a3a3a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
              >
                <div className="relative aspect-square overflow-hidden rounded-lg bg-secondary">
                  <Image
                    src={card.image}
                    alt=""
                    fill
                    sizes="(max-width: 768px) 50vw, (max-width: 1280px) 33vw, 16vw"
                    className="object-cover transition-transform duration-500 ease-out motion-safe:group-hover:scale-[1.03]"
                  />
                </div>
                <div className="flex flex-1 flex-col gap-1 px-1">
                  <h3 className="text-[15px] font-medium">{card.title}</h3>
                  <p className="text-[13px] leading-snug text-muted-foreground">
                    {card.body}
                  </p>
                  <span className="mt-auto inline-flex items-center gap-1.5 pt-3 text-[12px] text-muted-foreground">
                    <BadgeCheck className="h-3.5 w-3.5" />
                    Verified .edu sellers
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>

        <section className="mt-20 md:mt-24">
          <h2 className="max-w-xl text-balance text-[30px] font-semibold leading-[1.15] tracking-[-0.03em] md:text-[36px]">
            Goods, services, and a place to live.
          </h2>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {OFFERINGS.map((offering) => (
              <Link
                key={offering.title}
                href={offering.href}
                className="group flex flex-col overflow-hidden rounded-xl border border-border bg-card transition-colors hover:border-[#3a3a3a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
              >
                <div className="relative aspect-[4/3] overflow-hidden bg-secondary">
                  <Image
                    src={offering.image}
                    alt=""
                    fill
                    sizes="(max-width: 768px) 100vw, 33vw"
                    className="object-cover transition-transform duration-500 ease-out motion-safe:group-hover:scale-[1.03]"
                  />
                </div>
                <div className="flex items-end justify-between gap-4 p-5">
                  <div>
                    <h3 className="text-[18px] font-semibold tracking-[-0.02em]">
                      {offering.title}
                    </h3>
                    <p className="mt-1 text-[14px] leading-relaxed text-muted-foreground">
                      {offering.body}
                    </p>
                  </div>
                  <ArrowRight className="mb-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-300 ease-out group-hover:translate-x-0.5 group-hover:text-foreground" />
                </div>
              </Link>
            ))}
          </div>
        </section>

        <section className="mt-20 md:mt-28">
          <h2 className="max-w-xl text-balance text-[30px] font-semibold leading-[1.15] tracking-[-0.03em] md:text-[36px]">
            Everything happens inside Orbit.
          </h2>
          <ul className="mt-8 grid border-t border-border sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, body }) => (
              <li
                key={title}
                className="flex gap-4 border-b border-border py-6 sm:pr-8"
              >
                <Icon className="mt-0.5 h-[18px] w-[18px] shrink-0 text-foreground" strokeWidth={1.75} />
                <div>
                  <p className="text-[15px] font-medium">{title}</p>
                  <p className="mt-1 text-[14px] leading-relaxed text-muted-foreground">
                    {body}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-20 grid gap-10 md:mt-28 md:gap-12 border-t border-border pt-14 lg:grid-cols-[1fr_minmax(0,28rem)] lg:gap-20">
          <div>
            <h2 className="max-w-md text-balance text-[30px] font-semibold leading-[1.15] tracking-[-0.03em] md:text-[36px]">
              Paid when the item changes hands.
            </h2>
            <ol className="mt-10 max-w-xl divide-y divide-border border-y border-border">
              {STEPS.map((step) => (
                <li key={step.title} className="py-5">
                  <p className="text-[15px] font-medium">{step.title}</p>
                  <p className="mt-1 text-[14px] leading-relaxed text-muted-foreground">
                    {step.body}
                  </p>
                </li>
              ))}
            </ol>
          </div>

          <AsciiMeetup />
        </section>

        <section className="mt-20 grid gap-10 md:mt-28 lg:grid-cols-[minmax(0,20rem)_1fr] lg:gap-20">
          <div>
            <h2 className="text-balance text-[30px] font-semibold leading-[1.15] tracking-[-0.03em] md:text-[36px]">
              Questions
            </h2>
            <Link
              href="/faqs"
              className="mt-4 inline-flex items-center gap-1.5 text-[14px] text-muted-foreground transition-colors hover:text-foreground"
            >
              All FAQs
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="divide-y divide-border border-y border-border">
            {FAQS.map((faq) => (
              <details key={faq.question} className="group">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-[16px] font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground [&::-webkit-details-marker]:hidden">
                  {faq.question}
                  <Plus className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-300 ease-out group-open:rotate-45" />
                </summary>
                <p className="max-w-2xl pb-6 pr-10 text-[15px] leading-relaxed text-muted-foreground">
                  {faq.answer}
                </p>
              </details>
            ))}
          </div>
        </section>

        <section className="mt-20 flex flex-col md:mt-28 items-start justify-between gap-6 rounded-xl border border-border bg-card px-6 py-10 sm:flex-row sm:items-center sm:px-10">
          <h2 className="max-w-lg text-balance text-[24px] font-semibold leading-tight tracking-[-0.02em] md:text-[28px]">
            See what students on your campus are selling.
          </h2>
          <Link
            href="/listings"
            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-lg bg-primary px-5 text-[15px] font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          >
            Open the marketplace
            <ArrowRight className="h-4 w-4" />
          </Link>
        </section>
      </main>

      <footer className="border-t border-border px-4 py-10 sm:px-6 lg:px-8">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-[16px] font-semibold tracking-tight">Orbit</span>
          <div className="flex gap-5 text-[14px]">
            <Link href="/about" className="text-muted-foreground hover:text-foreground">
              About
            </Link>
            <Link href="/listings" className="text-muted-foreground hover:text-foreground">
              Marketplace
            </Link>
            <Link href="/faqs" className="text-muted-foreground hover:text-foreground">
              FAQs
            </Link>
          </div>
          <p className="text-[14px] text-muted-foreground">© {new Date().getFullYear()} Orbit</p>
        </div>
      </footer>
    </div>
  );
}
