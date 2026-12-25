import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

const DIFFERENCES = [
  {
    question: "Who you meet",
    open: "Anyone who made an account.",
    orbit: "A student with a verified .edu email.",
  },
  {
    question: "Where they are",
    open: "Often miles away.",
    orbit: "At a spot you both pick on the campus map.",
  },
  {
    question: "When money moves",
    open: "Cash in hand, or a transfer you hope is real.",
    orbit: "When the seller enters your six-digit code.",
  },
];

const PAYMENT = [
  {
    title: "You pay",
    body: "Stripe holds the money instead of sending it to the seller.",
    status: "Held",
  },
  {
    title: "You meet",
    body: "Set the time and place in chat, then check the item in person.",
    status: "Held",
  },
  {
    title: "You share the code",
    body: "Six digits show up in your app. The seller types them in.",
    status: "Held",
  },
  {
    title: "The seller is paid",
    body: "The right code releases the payment. No code, no payout.",
    status: "Released",
  },
];

const USES = [
  { label: "A fridge for the dorm", href: "/listings?category=DORM" },
  { label: "Last term's textbooks", href: "/listings?category=SCHOOL" },
  { label: "A sublease for the summer", href: "/listings?category=SUBLEASE" },
  { label: "A mock interview before the real one", href: "/listings?category=SERVICES" },
  { label: "A jacket for the walk to class", href: "/listings?category=CLOTHES" },
];

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto w-full max-w-7xl px-4 pb-24 pt-14 sm:px-6 md:pt-20 lg:px-8">
        <section className="grid items-end gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,34rem)] lg:gap-16">
          <div>
            <h1 className="max-w-2xl text-balance text-[40px] font-semibold leading-[1.05] tracking-[-0.035em] md:text-[64px]">
              A marketplace only students can join.
            </h1>
            <p className="mt-6 max-w-lg text-[17px] leading-relaxed text-muted-foreground md:text-[19px]">
              Orbit is where you buy, sell, and swap with other verified
              students, and where nobody gets paid until you have met.
            </p>
          </div>
          <div className="relative aspect-[3/2] overflow-hidden rounded-xl bg-secondary">
            <Image
              src="/dj.jpg"
              alt="Two students at a laptop beside a rack of second-hand clothes on a campus lawn"
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 34rem"
              className="object-cover"
            />
          </div>
        </section>

        <section className="mt-24 md:mt-36">
          <h2 className="max-w-2xl text-balance text-[30px] font-semibold leading-[1.15] tracking-[-0.03em] md:text-[40px]">
            Selling a desk should not feel like a risk.
          </h2>
          <p className="mt-5 max-w-2xl text-[17px] leading-relaxed text-muted-foreground">
            Open marketplaces ask you to trust a stranger, drive across town,
            and hope the payment is real. We built Orbit around the three
            questions that make people nervous.
          </p>

          <table className="mt-12 block w-full border-t border-border text-left md:table">
            <thead className="hidden md:table-header-group">
              <tr className="text-[14px] text-muted-foreground">
                <td className="w-1/4 py-4" />
                <th scope="col" className="w-[35%] py-4 pr-8 font-normal">
                  Open marketplaces
                </th>
                <th scope="col" className="py-4 font-medium text-foreground">
                  Orbit
                </th>
              </tr>
            </thead>
            <tbody className="block md:table-row-group">
              {DIFFERENCES.map((row) => (
                <tr
                  key={row.question}
                  className="block border-b border-border py-6 md:table-row md:border-b-0 md:border-t md:py-0"
                >
                  <th
                    scope="row"
                    className="block text-[15px] font-medium md:table-cell md:py-7 md:pr-8 md:align-top"
                  >
                    {row.question}
                  </th>
                  <td className="mt-3 block text-[15px] leading-snug text-muted-foreground md:table-cell md:py-7 md:pr-8 md:align-top md:text-[17px]">
                    <span className="md:hidden">Elsewhere: </span>
                    {row.open}
                  </td>
                  <td className="mt-2 block text-[19px] font-medium leading-snug tracking-[-0.01em] md:table-cell md:py-7 md:align-top md:text-[22px]">
                    {row.orbit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="mt-24 rounded-xl border border-border bg-card px-5 py-10 sm:px-8 md:mt-36 md:px-12 md:py-14">
          <h2 className="max-w-xl text-balance text-[30px] font-semibold leading-[1.15] tracking-[-0.03em] md:text-[40px]">
            Follow the money.
          </h2>
          <ol className="mt-10 grid md:mt-14 md:grid-cols-4">
            {PAYMENT.map((step, i) => {
              const released = step.status === "Released";
              return (
                <li
                  key={step.title}
                  className="relative border-l border-foreground/25 pb-9 pl-6 last:border-transparent last:pb-0 md:border-l-0 md:pb-0 md:pl-0 md:pr-8"
                >
                  {i < PAYMENT.length - 1 && (
                    <span
                      aria-hidden
                      className="absolute left-0 top-[6px] hidden h-px w-full bg-foreground/25 md:block"
                    />
                  )}
                  <span
                    aria-hidden
                    className={`absolute -left-[6.5px] top-1 h-[13px] w-[13px] rounded-full border-2 border-foreground md:left-0 md:top-0 ${
                      released ? "bg-foreground" : "bg-card"
                    }`}
                  />
                  <p className="text-[18px] font-medium tracking-[-0.01em] md:pt-9">{step.title}</p>
                  <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{step.body}</p>
                  <p
                    className={`mt-4 text-[14px] ${
                      released ? "font-medium text-foreground" : "text-muted-foreground"
                    }`}
                  >
                    Payment: {step.status.toLowerCase()}
                  </p>
                </li>
              );
            })}
          </ol>
        </section>

        <section className="mt-24 grid gap-10 md:mt-36 lg:grid-cols-[minmax(0,24rem)_1fr] lg:gap-20">
          <div>
            <h2 className="text-balance text-[30px] font-semibold leading-[1.15] tracking-[-0.03em] md:text-[40px]">
              More than old textbooks.
            </h2>
            <p className="mt-5 text-[17px] leading-relaxed text-muted-foreground">
              Students sell things, rent out rooms, and help each other. All of
              it happens in the same place, along with a community feed for
              your campus.
            </p>
          </div>
          <ul className="border-t border-border">
            {USES.map((use) => (
              <li key={use.href} className="border-b border-border">
                <Link
                  href={use.href}
                  className="group flex items-center justify-between gap-6 py-5 text-[20px] font-medium leading-snug tracking-[-0.02em] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground md:text-[26px]"
                >
                  {use.label}
                  <ArrowRight className="h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-300 ease-out group-hover:translate-x-1 group-hover:text-foreground" />
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-24 grid gap-8 border-t border-border pt-14 md:mt-36 lg:grid-cols-[minmax(0,24rem)_1fr] lg:gap-20">
          <h2 className="text-balance text-[30px] font-semibold leading-[1.15] tracking-[-0.03em] md:text-[40px]">
            The hard part was trust.
          </h2>
          <div className="max-w-2xl space-y-5 text-[17px] leading-relaxed text-muted-foreground md:text-[19px]">
            <p>
              A listing page is easy to build. Getting two students who have
              never met to hand over a laptop and a payment is not.
            </p>
            <p>
              Sellers need to know the money is there. Buyers need to know it
              will not leave before they have seen the item. Holding the
              payment until the code is entered answers both, and it takes a
              few seconds at the meetup.
            </p>
          </div>
        </section>

        <section className="mt-24 flex flex-col items-start justify-between gap-6 border-t border-border pt-14 sm:flex-row sm:items-center md:mt-36">
          <h2 className="max-w-lg text-balance text-[26px] font-semibold leading-tight tracking-[-0.025em] md:text-[32px]">
            See what your campus is passing on.
          </h2>
          <div className="flex flex-wrap items-center gap-5">
            <Link
              href="/listings"
              className="inline-flex h-11 shrink-0 items-center rounded-lg bg-primary px-5 text-[15px] font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            >
              Open the marketplace
            </Link>
            <Link href="/faqs" className="inline-flex min-h-11 items-center text-[15px] text-muted-foreground hover:text-foreground">
              Read the FAQs
            </Link>
            <Link href="/privacy" className="inline-flex min-h-11 items-center text-[15px] text-muted-foreground hover:text-foreground">
              Privacy
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
