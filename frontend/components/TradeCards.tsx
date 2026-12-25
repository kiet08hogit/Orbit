"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Heart,
  MapPin,
  MessageCircle,
  Tag,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

const TRADES = [
  {
    id: "desk",
    label: "A desk setup",
    image: "/dorm.avif",
    title: "Desk and chair",
    price: 80,
    offers: [55, 60, 70],
    chat: ["is the desk still up?", "yea, i move out friday", "bet, i can come thurs", "library steps at 4?"],
    spot: "Library steps",
    time: "Thu, 4:00 PM",
    post: "anyone got a truck thursday? moving a desk like 3 blocks",
    reply: "i do, what time",
  },
  {
    id: "jacket",
    label: "A winter jacket",
    image: "/clothing.jpg",
    title: "Denim jacket, M",
    price: 35,
    offers: [20, 25, 30],
    chat: ["does it run small?", "nah true to size", "can i try it on first", "ofc, student union?"],
    spot: "Student union",
    time: "Mon, 12:30 PM",
    post: "its 20 degrees and i own one hoodie. selling jackets?",
    reply: "just listed two",
  },
  {
    id: "interview",
    label: "Interview prep",
    image: "/services-swag.jpg",
    title: "Mock interview, 1 hr",
    price: 25,
    offers: [15, 18, 20],
    chat: ["got an interview tmr, u free?", "i gotchu, graphs or dp?", "both im cooked", "engineering hall at 6"],
    spot: "Engineering hall",
    time: "Tue, 6:00 PM",
    post: "who is doing mocks this week, need reps before friday",
    reply: "me, check my listing",
  },
];
type Trade = (typeof TRADES)[number];

function Panel({ icon: Icon, title, meta, children }: { icon: LucideIcon; title: string; meta: string; children: ReactNode }) {
  return (
    <div className="absolute bottom-0 left-8 right-0 top-9 flex origin-bottom-right flex-col rounded-tl-xl border-l border-t border-border bg-card/95 text-card-foreground shadow-[0_12px_40px_-12px_rgba(0,0,0,0.25)] transition-transform duration-500 ease-[cubic-bezier(0.2,0.75,0.25,1)] motion-safe:group-hover:scale-[1.03]">
      <div className="flex items-center gap-2 border-b border-border px-4 py-3 text-[13px] font-medium">
        <Icon className="h-4 w-4" strokeWidth={1.75} />
        {title}
        <span className="ml-auto truncate text-[12px] font-normal text-muted-foreground">{meta}</span>
      </div>
      {children}
    </div>
  );
}

function Offers({ trade }: { trade: Trade }) {
  return (
    <Panel icon={Tag} title="Offers" meta={`Listed $${trade.price}`}>
      <div className="flex items-center gap-3 px-4 py-4">
        <span className="relative size-11 shrink-0 overflow-hidden rounded-md">
          <Image src={trade.image} alt="" fill sizes="44px" className="object-cover" />
        </span>
        <span className="truncate text-[13px] font-medium">{trade.title}</span>
      </div>
      <div className="mx-4 divide-y divide-border border-t border-border">
        {trade.offers.map((offer, i) => {
          const accepted = i === trade.offers.length - 1;
          return (
            <div key={offer} className="flex items-center justify-between py-3.5">
              <span className={cn("text-[15px] tabular-nums", accepted ? "font-medium" : "text-muted-foreground line-through")}>
                ${offer}
              </span>
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px]",
                  accepted ? "bg-primary font-medium text-primary-foreground" : "bg-muted text-muted-foreground",
                )}
              >
                {accepted && <Check className="h-3 w-3" />}
                {accepted ? "Accepted" : "Declined"}
              </span>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

function Chat({ trade }: { trade: Trade }) {
  return (
    <>
      <Image src={trade.image} alt="" fill sizes="340px" className="scale-125 object-cover blur-xl brightness-50" />
      <Panel icon={MessageCircle} title="Chat" meta={trade.title}>
        <div className="flex flex-col gap-2 p-4">
          {trade.chat.map((line, i) => (
            <p
              key={line}
              className={cn(
                "w-fit max-w-[85%] rounded-lg px-3 py-2 text-[13px] leading-snug",
                i % 2 ? "bg-muted" : "ml-auto bg-primary text-primary-foreground",
              )}
            >
              {line}
            </p>
          ))}
        </div>
      </Panel>
    </>
  );
}

function Spot({ trade }: { trade: Trade }) {
  return (
    <>
      <svg viewBox="0 0 330 380" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full">
        <rect width="330" height="380" className="fill-[#e9e8e2] dark:fill-[#141414]" />
        <path d="M-10 250 C80 210 90 330 190 300 S300 330 350 280 V400 H-10Z" className="fill-[#d5dfc9] dark:fill-[#1a231a]" />
        <g className="fill-none stroke-white dark:stroke-[#2c2c2c]" strokeWidth="13">
          <path d="M-10 96 H340 M84 -10 V400 M238 -10 V400 M-10 226 H340" />
          <path d="M84 96 L238 226 M238 96 L84 226" strokeWidth="6" />
        </g>
        <g className="fill-[#d3d1c8] dark:fill-[#262626]">
          <path d="M8 14h58v60H8zM104 14h52v28h-52zM170 14h48v62h-48zM258 20h60v52h-60zM8 116h58v36H8zM8 166h40v42H8zM258 116h56v90h-28v-52h-28zM104 248h64v44h-64zM258 246h60v30h-60z" />
        </g>
      </svg>
      <span className="absolute left-[49%] top-[42%] flex -translate-x-1/2 -translate-y-full flex-col items-center transition-transform duration-500 ease-[cubic-bezier(0.2,0.75,0.25,1)] motion-safe:group-hover:-translate-y-[108%]">
        <span className="grid size-11 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg">
          <MapPin className="h-5 w-5" />
        </span>
        <span className="h-3 w-0.5 bg-primary" />
      </span>
      <div className="absolute inset-x-4 bottom-4 flex items-center justify-between rounded-lg border border-border bg-card px-4 py-3 text-[13px] text-card-foreground">
        <span className="font-medium">{trade.spot}</span>
        <span className="text-muted-foreground">{trade.time}</span>
      </div>
    </>
  );
}

function EduSeal() {
  return (
    <>
      <Image src="/UIUC.jpg" alt="" fill sizes="700px" className="object-cover brightness-[0.35] saturate-50" />
      <svg viewBox="0 0 200 200" className="absolute left-1/2 top-1/2 w-[64%] -translate-x-1/2 -translate-y-1/2">
        <defs>
          <path id="seal-top" d="M100 100 m-76 0 a76 76 0 0 1 152 0" />
          <path id="seal-bottom" d="M100 100 m-84.5 0 a84.5 84.5 0 0 0 169 0" />
        </defs>
        <circle cx="100" cy="100" r="80" fill="none" stroke="#fff" strokeWidth="24" />
        <g fill="#14120b" fontSize="12.5" fontWeight="600" textAnchor="middle" letterSpacing="0.3">
          <text><textPath href="#seal-top" startOffset="50%">Students buy from students</textPath></text>
          <text><textPath href="#seal-bottom" startOffset="50%">Email checked at sign-up</textPath></text>
        </g>
        <text x="100" y="108" fill="#fff" fontSize="36" fontWeight="600" textAnchor="middle" letterSpacing="-1.5">.edu</text>
        <text x="100" y="127" fill="#fff" fontSize="11.5" textAnchor="middle">Verified accounts</text>
      </svg>
    </>
  );
}

function Swipe({ trade }: { trade: Trade }) {
  const [index, setIndex] = useState(() => TRADES.findIndex((item) => item.id === trade.id));
  const [dx, setDx] = useState(0);
  const [leaving, setLeaving] = useState<"left" | "right" | null>(null);
  const [dragging, setDragging] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const origin = useRef<number | null>(null);
  const current = TRADES[index % TRADES.length];
  const next = TRADES[(index + 1) % TRADES.length];

  const decide = (dir: "left" | "right") => {
    if (leaving) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setIndex((value) => value + 1);
      setDx(0);
      return;
    }
    setLeaving(dir);
    window.setTimeout(() => {
      setIndex((value) => value + 1);
      setLeaving(null);
      setDx(0);
    }, 280);
  };

  useEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    // The feature row scrolls sideways, so a horizontal drag on this card has to stay here.
    const blockRowScroll = (event: TouchEvent) => {
      if (origin.current == null || event.touches.length !== 1) return;
      if (Math.abs(event.touches[0].clientX - origin.current) > 8) event.preventDefault();
    };
    card.addEventListener("touchmove", blockRowScroll, { passive: false });
    return () => card.removeEventListener("touchmove", blockRowScroll);
  }, []);

  const shift = leaving === "left" ? -280 : leaving === "right" ? 280 : dx;

  return (
    <div className="absolute inset-x-[17%] bottom-[23%] top-[9%]">
      <div className="absolute inset-0 -rotate-6 overflow-hidden rounded-xl bg-muted opacity-60">
        <Image src={next.image} alt="" fill sizes="240px" className="object-cover" />
      </div>
      <div
        ref={cardRef}
        className="absolute inset-0 touch-pan-y overflow-hidden rounded-xl shadow-xl"
        style={{
          transform: `translateX(${shift}px) rotate(${shift / 18}deg)`,
          transition: dragging ? "none" : "transform 280ms cubic-bezier(0.2, 0.75, 0.25, 1)",
        }}
        onPointerDown={(event) => {
          if (event.pointerType === "mouse" || leaving) return;
          origin.current = event.clientX;
          setDragging(true);
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (origin.current == null) return;
          setDx(event.clientX - origin.current);
        }}
        onPointerUp={(event) => {
          if (origin.current == null) return;
          const moved = event.clientX - origin.current;
          origin.current = null;
          setDragging(false);
          if (moved > 70) decide("right");
          else if (moved < -70) decide("left");
          else setDx(0);
        }}
        onPointerCancel={() => {
          origin.current = null;
          setDragging(false);
          setDx(0);
        }}
      >
        <Image src={current.image} alt="" fill sizes="240px" className="object-cover" />
        <div className="absolute inset-x-0 bottom-0 flex justify-between gap-3 bg-gradient-to-t from-black/85 to-transparent px-3 pb-3 pt-12 text-[13px] font-medium text-white">
          <span className="truncate">{current.title}</span>
          <span className="tabular-nums">${current.price}</span>
        </div>
      </div>
      <div className="absolute inset-x-0 -bottom-[27%] flex justify-center gap-3">
        <button
          type="button"
          aria-label={`Pass on ${current.title}`}
          onClick={() => decide("left")}
          className="grid size-11 cursor-pointer place-items-center rounded-full border border-border bg-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
        >
          <X className="h-5 w-5" />
        </button>
        <button
          type="button"
          aria-label={`Save ${current.title}`}
          onClick={() => decide("right")}
          className="grid size-11 cursor-pointer place-items-center rounded-full bg-primary text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
        >
          <Heart className="h-5 w-5 fill-current" />
        </button>
      </div>
    </div>
  );
}

function Feed({ trade }: { trade: Trade }) {
  return (
    <Panel icon={Users} title="Community" meta="Your campus">
      <div className="divide-y divide-border px-4">
        {[trade.post, trade.reply].map((text, i) => (
          <div key={text} className={cn("flex gap-3 py-4", i && "pl-6")}>
            <span className={cn("size-7 shrink-0 rounded-full", i ? "bg-foreground/70" : "bg-foreground/25")} />
            <div className="min-w-0">
              <p className="text-[12px] text-muted-foreground">{i ? "Reply" : "Student post"}</p>
              <p className="mt-0.5 text-[13px] leading-snug">{text}</p>
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

const CARDS: { title: string; body: string; Visual: (props: { trade: Trade }) => ReactNode }[] = [
  { title: "Offers", body: "Name your price. The seller accepts or declines.", Visual: Offers },
  { title: "Chat", body: "Sort out the details without trading phone numbers.", Visual: Chat },
  { title: "Campus map", body: "Pick the meetup spot and time together.", Visual: Spot },
  { title: "Students only", body: "Everyone signs up with a .edu email.", Visual: EduSeal },
  { title: "Swipe and save", body: "Go through new listings one at a time and keep the good ones.", Visual: Swipe },
  { title: "Community", body: "Post and talk with other students on your campus.", Visual: Feed },
];

export function TradeCards() {
  const [trade, setTrade] = useState(TRADES[0]);
  const rowRef = useRef<HTMLUListElement>(null);

  const scroll = (direction: number) => {
    const row = rowRef.current;
    const card = row?.firstElementChild;
    if (!row || !card) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    row.scrollBy({ left: direction * (card.clientWidth + 20), behavior: reduced ? "auto" : "smooth" });
  };

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
        <div>
          <h2 className="text-balance text-[30px] font-medium leading-[1.1] tracking-[-0.04em] md:text-[36px]">
            One trade, start to finish.
          </h2>
          <p className="mt-3 text-[16px] text-muted-foreground">
            Pick something to trade and see how it goes on Orbit. These are samples.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="relative">
            <span className="sr-only">Sample trade</span>
            <select
              value={trade.id}
              onChange={(e) => setTrade(TRADES.find((t) => t.id === e.target.value) ?? TRADES[0])}
              className="h-11 cursor-pointer appearance-none rounded-lg bg-transparent pl-3 pr-9 text-[14px] font-medium pointer-coarse:text-[16px] transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-foreground"
            >
              {TRADES.map((t) => (
                <option key={t.id} value={t.id} className="bg-card text-card-foreground">
                  {t.label}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2" />
          </label>
          {[-1, 1].map((direction) => (
            <button
              key={direction}
              type="button"
              onClick={() => scroll(direction)}
              aria-label={direction < 0 ? "Previous cards" : "Next cards"}
              className="grid size-11 cursor-pointer place-items-center rounded-full bg-muted transition-colors hover:bg-foreground/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            >
              {direction < 0 ? <ChevronLeft className="h-5 w-5" /> : <ChevronRight className="h-5 w-5" />}
            </button>
          ))}
        </div>
      </div>

      <ul
        ref={rowRef}
        tabIndex={0}
        aria-label="Orbit features"
        className="mt-10 flex snap-x snap-mandatory gap-5 overflow-x-auto [scrollbar-width:none] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground [&::-webkit-scrollbar]:hidden"
      >
        {CARDS.map(({ title, body, Visual }) => (
          <li key={title} className="group w-[82%] shrink-0 snap-start sm:w-[calc((100%-1.25rem)/2)] lg:w-[calc((100%-3.75rem)/4)]">
            <div
              aria-hidden={title === "Swipe and save" ? undefined : true}
              className="relative h-[384px] overflow-hidden rounded-lg bg-[#ecebe5] dark:bg-[#1a1a1a]"
            >
              {title === "Swipe and save" ? <Swipe key={trade.id} trade={trade} /> : <Visual trade={trade} />}
            </div>
            <h3 className="mt-5 text-[16px] font-medium tracking-[-0.02em]">{title}</h3>
            <p className="mt-1 max-w-[19rem] text-[14px] leading-snug text-muted-foreground">{body}</p>
          </li>
        ))}
      </ul>
    </>
  );
}
