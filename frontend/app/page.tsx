import Link from "next/link";
import Image from "next/image";
import { ArrowRight, BadgeCheck, Plus, Search } from "lucide-react";
import { AsciiMeetup } from "@/components/AsciiMeetup";
import { CategoryPanels } from "@/components/CategoryPanels";
import { HeroBeams } from "@/components/HeroBeams";
import OrbitIntro from "@/components/OrbitIntro";
import { TradeCards } from "@/components/TradeCards";

const FILTERS = [
  { id: "DORM", label: "Dorm" },
  { id: "SUBLEASE", label: "Sublease" },
  { id: "CLOTHES", label: "Clothes" },
  { id: "SCHOOL", label: "School" },
  { id: "LEISURE", label: "Leisure" },
  { id: "ACCESSORIES", label: "Accessories" },
  { id: "SERVICES", label: "Services" },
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
      "24 hours.",
  },
];

const FOOTER = [
  {
    title: "Marketplace",
    links: [
      ["All listings", "/listings"],
      ["Dorm", "/listings?category=DORM"],
      ["Clothes", "/listings?category=CLOTHES"],
      ["Services", "/listings?category=SERVICES"],
      ["Subleases", "/listings?category=SUBLEASE"],
    ],
  },
  {
    title: "Orbit",
    links: [
      ["About", "/about"],
      ["Community", "/community"],
      ["FAQs", "/faqs"],
      ["Privacy", "/privacy"],
    ],
  },
];

const GRAPH_TOTAL = "1,101";
// One string per week, Sunday to Saturday. Each digit is that day's level, 0 to 4.
const GRAPH_WEEKS =
  "0000000 1000001 1101110 1011000 0000000 0000000 0000012 0000000 0000000 0000000 0000000 0000000 0011110 0000000 0000000 0000000 0000011 1111110 1101110 2000000 0001111 1111111 1111111 1101110 0101011 0011111 0111011 1011100 1100110 0101111 0000000 0100001 0110100 0000000 0000000 0011111 0101100 0001111 1000011 1111110 1000001 1001101 1002233 1101111 1000110 1110110 0001010 0110110 1111010 0111000 0001100 0101112 1114100".split(
    " ",
  );
const GRAPH_MONTHS: [string, number][] = [
  ["Jan", 2], ["Feb", 6], ["Mar", 10], ["Apr", 15], ["May", 19], ["Jun", 24],
  ["Jul", 28], ["Aug", 32], ["Sep", 37], ["Oct", 41], ["Nov", 45], ["Dec", 50],
];
const GRAPH_DAYS: [string, number][] = [["Mon", 1], ["Wed", 3], ["Fri", 5]];
const GRAPH_LEVELS = [
  "bg-[#ebedf0] dark:bg-[#1f2428]",
  "bg-[#9be9a8] dark:bg-[#16391a]",
  "bg-[#40c463] dark:bg-[#346a35]",
  "bg-[#30a14e] dark:bg-[#529e4e]",
  "bg-[#216e39] dark:bg-[#79d071]",
];

function ContributionGraph() {
  return (
    <div className="px-3 py-5 sm:px-4">
      <p className="text-[14px]">
        <span className="tabular-nums">{GRAPH_TOTAL}</span> contributions in the last year
      </p>
      <div
        className="mt-4 grid gap-px text-[9px] leading-none text-muted-foreground sm:gap-[2px] sm:text-[10px]"
        style={{ gridTemplateColumns: `auto repeat(${GRAPH_WEEKS.length}, minmax(0, 1fr))` }}
      >
        {GRAPH_MONTHS.map(([label, week]) => (
          <span key={`${label}-${week}`} className="w-0 whitespace-nowrap pb-1" style={{ gridRow: 1, gridColumn: week + 2 }}>
            {label}
          </span>
        ))}
        {GRAPH_DAYS.map(([label, day]) => (
          <span key={label} className="flex h-0 items-center self-center pr-1" style={{ gridRow: day + 2, gridColumn: 1 }}>
            {label}
          </span>
        ))}
        {GRAPH_WEEKS.map((week, w) =>
          [...week].map((level, d) => (
            <span
              key={`${w}-${d}`}
              className={`aspect-square rounded-[1.5px] ${GRAPH_LEVELS[Number(level)]}`}
              style={{ gridRow: d + 2, gridColumn: w + 2 }}
            />
          )),
        )}
      </div>
      <div className="mt-3 flex items-center justify-end gap-[3px] text-[10px] text-muted-foreground">
        <span className="mr-1">Less</span>
        {GRAPH_LEVELS.map((color) => (
          <span key={color} className={`h-2 w-2 rounded-[1.5px] ${color}`} />
        ))}
        <span className="ml-1">More</span>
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
      <div className="ml-auto w-full overflow-hidden rounded-xl border border-border bg-card shadow-[0_24px_60px_-24px_rgba(0,0,0,0.25)] dark:shadow-[0_24px_60px_-20px_rgba(0,0,0,0.9)]">
        <div className="border-b border-border">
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

      <div className="relative z-10 -mt-12 w-[72%] rounded-xl border border-border bg-card p-3 shadow-[0_20px_50px_-16px_rgba(0,0,0,0.3)] dark:border-[#3a3a3a] dark:bg-[#161616] dark:shadow-[0_24px_60px_-16px_rgba(0,0,0,0.95)]">
        <div className="flex items-center justify-between px-1 pb-3">
          <span className="text-[12px] text-muted-foreground">Chat</span>
          <span className="h-1.5 w-10 rounded-full bg-muted" />
        </div>
        <div className="flex flex-col gap-2">
          <p className="ml-auto w-fit max-w-[85%] rounded-lg bg-primary px-3 py-2 text-[13px] leading-snug text-primary-foreground">
            yo i got an interview tmr, i need a lc mock or sth
          </p>
          <p className="w-fit max-w-[85%] rounded-lg bg-muted px-3 py-2 text-[13px] leading-snug">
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

const H2 = "text-balance text-[30px] font-medium leading-[1.1] tracking-[-0.04em] md:text-[36px]";
const WRAP = "mx-auto w-full max-w-[1440px] px-4 sm:px-8 lg:px-10";

export default function Home() {
  return (
    <div className="min-h-screen bg-background text-foreground selection:bg-foreground selection:text-background">
      <OrbitIntro />

      <section className="relative overflow-hidden">
        <HeroBeams />
        <div className={`${WRAP} relative grid items-start gap-14 pb-80 pt-14 md:pt-20 lg:min-h-[calc(100svh+4rem)] lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] lg:gap-16`}>
        <div className="min-w-0">
          <h1 className="max-w-3xl text-balance text-[42px] font-medium leading-[1.02] tracking-[-0.05em] md:text-[64px]">
            Sell second hand in your uni community
          </h1>
          <p className="mt-5 max-w-xl text-[20px] leading-snug tracking-[-0.02em] text-muted-foreground md:text-[22px]">
            Pass on what you pre love
          </p>

          <form action="/listings" className="mt-10 flex max-w-2xl flex-col gap-2 sm:flex-row">
            <label className="relative min-w-0 flex-1">
              <span className="sr-only">Search campus listings</span>
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                name="q"
                placeholder="Search campus listings"
                className="h-12 w-full rounded-lg border border-border bg-card pl-10 pr-4 text-[16px] text-foreground caret-foreground outline-none transition-colors placeholder:text-muted-foreground hover:border-foreground/30 focus-visible:border-foreground"
              />
            </label>
            <button
              type="submit"
              className="h-12 shrink-0 rounded-lg bg-primary px-6 text-[15px] font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            >
              Search
            </button>
          </form>

          <div className="mt-4 flex flex-wrap gap-2">
            {FILTERS.map((filter) => (
              <Link
                key={filter.id}
                href={`/listings?category=${filter.id}`}
                className="inline-flex h-9 shrink-0 items-center rounded-full border border-border bg-background px-3.5 pointer-coarse:h-11 pointer-coarse:px-4 text-[14px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
              >
                {filter.label}
              </Link>
            ))}
          </div>
        </div>

        <ProductPreview />
        </div>
      </section>

      <section className="bg-[#14120b] pb-16 pt-6 text-[#f7f7f4] dark:bg-background md:pb-20">
        <div className={WRAP}>
          <div className="mb-10 flex flex-wrap items-center justify-between gap-x-8 gap-y-2">
            <h2 className={H2}>Every move-out is someone’s move-in</h2>
            <Link
              href="/listings"
              className="inline-flex min-h-11 items-center gap-2.5 text-[14px] font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-white"
            >
              See all listings
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <CategoryPanels />
        </div>
      </section>

      <section className={`${WRAP} pt-20 md:pt-28`}>
        <h2 className={`${H2} max-w-md`}>Paid when the item changes hands.</h2>
        <AsciiMeetup>
          <ol className="max-w-xl divide-y divide-border border-y border-border">
            {STEPS.map((step) => (
              <li key={step.title} className="py-5">
                <p className="text-[15px] font-medium">{step.title}</p>
                <p className="mt-1 text-[14px] leading-relaxed text-muted-foreground">
                  {step.body}
                </p>
              </li>
            ))}
          </ol>
        </AsciiMeetup>
      </section>

      <section className={`${WRAP} pt-24 md:pt-32`}>
        <TradeCards />
      </section>

      <section className={`${WRAP} grid gap-10 pt-24 md:pt-32 lg:grid-cols-[minmax(0,20rem)_1fr] lg:gap-20`}>
        <div>
          <h2 className={H2}>Questions</h2>
          <Link
            href="/faqs"
            className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-[14px] text-muted-foreground transition-colors hover:text-foreground"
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

      <section className={`${WRAP} flex flex-col items-center py-28 text-center md:py-40`}>
        <h2 className={`${H2} max-w-xl`}>See what students on your campus are selling.</h2>
        <Link
          href="/listings"
          className="mt-8 inline-flex h-12 items-center gap-2 rounded-lg bg-primary px-6 text-[15px] font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
        >
          Open the marketplace
          <ArrowRight className="h-4 w-4" />
        </Link>
      </section>

      <footer className="bg-[#14120b] text-[#f7f7f4] dark:bg-[#0d0d0d]">
        <div className={`${WRAP} pb-8 pt-16`}>
          <div className="grid grid-cols-2 gap-10 md:grid-cols-[1fr_12rem_12rem]">
            <div className="col-span-2 md:col-span-1">
              <span className="-ml-2 flex items-center text-[24px] font-semibold tracking-[-0.04em]">
                <Image src="/Orbit_logo_transparent.png" alt="" width={48} height={48} />
                Orbit
              </span>
              <p className="mt-2 text-[14px] text-white/65">Second hand, student to student.</p>
            </div>
            {FOOTER.map((column) => (
              <div key={column.title}>
                <h3 className="text-[15px] font-medium">{column.title}</h3>
                <ul className="mt-3">
                  {column.links.map(([label, href]) => (
                    <li key={href}>
                      <Link href={href} className="inline-flex min-h-8 min-w-11 items-center text-[14px] text-white/65 pointer-coarse:min-h-11 pointer-coarse:text-[15px] transition-colors hover:text-white">
                        {label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p className="mt-16 text-[13px] text-white/65">© {new Date().getFullYear()} Orbit</p>
        </div>
      </footer>
    </div>
  );
}
