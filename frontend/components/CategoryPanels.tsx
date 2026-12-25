"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight } from "lucide-react";
import { Instrument_Serif } from "next/font/google";
import { cn } from "@/lib/utils";

const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", style: "italic", preload: false });
const LETTERING = `${serif.className} italic`;

const PANELS = [
  {
    href: "/listings?category=DORM",
    image: "/dorm.avif",
    name: "Dorm",
    title: "Set up the room",
    body: "Desks, lamps, fridges, and whatever will not fit in the car home.",
  },
  {
    href: "/listings?category=CLOTHES",
    image: "/clothing.jpg",
    name: "Clothes",
    title: "Closet clear-out",
    body: "Jackets, denim, and everyday wear someone is done with.",
  },
  {
    href: "/listings?category=SCHOOL",
    image: "/school%20supplies.jpg",
    name: "School",
    title: "Last term's kit",
    body: "Textbooks, lab parts, and supplies from people who passed the class.",
  },
  {
    href: "/listings?category=OTHER",
    image: "/electronics.jpg",
    name: "Tech",
    title: "Chargers to cameras",
    body: "Headphones, drones, and the rest of the small electronics.",
  },
  {
    href: "/listings?category=SERVICES",
    image: "/services-swag.jpg",
    name: "Services",
    title: "Ask someone who has done it",
    body: "Tutoring, CS interview prep, and resume help from other students.",
  },
  {
    href: "/listings?category=SUBLEASE",
    image: "/sublease.jpg",
    name: "Sublease",
    title: "A room for the summer",
    body: "Rooms and sublets near campus, student to student.",
  },
];

export function CategoryPanels() {
  const [open, setOpen] = useState(0);

  return (
    <div className="flex h-[680px] flex-col gap-2 lg:h-[540px] lg:flex-row lg:gap-4">
      {PANELS.map((panel, i) => {
        const active = i === open;
        return (
          <article
            key={panel.name}
            onMouseEnter={() => {
              // Stacked panels move under the pointer, so hover only opens them side by side.
              if (window.matchMedia("(min-width: 1024px) and (hover: hover)").matches) setOpen(i);
            }}
            className={cn(
              "group relative min-h-0 min-w-0 basis-0 overflow-hidden rounded-md bg-[#1a1a1a] text-white transition-[flex-grow] duration-500 ease-[cubic-bezier(0.2,0.75,0.25,1)] motion-reduce:transition-none",
              active ? "grow-[5]" : "grow",
            )}
          >
            {/* Fixed size, so the photo is revealed instead of rescaled while the panel grows. */}
            <div className="absolute left-0 top-1/2 h-[340px] w-full -translate-y-1/2 lg:left-1/2 lg:top-0 lg:h-full lg:w-[720px] lg:-translate-x-1/2 lg:translate-y-0">
              <Image src={panel.image} alt="" fill sizes="720px" className="object-cover" />
            </div>
            <div
              className={cn(
                "absolute inset-0 bg-black transition-opacity duration-500 motion-reduce:transition-none",
                active ? "opacity-20" : "opacity-50 group-hover:opacity-40",
              )}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/60 via-30% to-transparent to-75%" />

            <h3>
              <button
                type="button"
                aria-expanded={active}
                onClick={() => setOpen(i)}
                onFocus={() => setOpen(i)}
                className="absolute inset-0 w-full cursor-pointer text-left focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"
              >
                <span
                  className={cn(
                    "absolute left-4 top-1/2 -translate-y-1/2 text-[20px] font-medium tracking-[-0.03em] transition-opacity duration-200 lg:left-3 lg:text-[clamp(16px,1.7vw,27px)]",
                    active && "opacity-0",
                  )}
                >
                  {panel.name}
                </span>
                <span
                  aria-hidden
                  className={cn(
                    "absolute left-5 top-[34%] -translate-y-1/2 transition-[opacity,translate] ease-[cubic-bezier(0.2,0.75,0.25,1)] motion-reduce:transition-none lg:left-[9%] lg:top-[44%]",
                    active ? "translate-x-0 opacity-100 delay-150 duration-500" : "-translate-x-4 opacity-0 duration-150",
                  )}
                >
                  <span className={cn("block whitespace-nowrap text-[64px] leading-none lg:text-[clamp(72px,8vw,116px)]", LETTERING)}>
                    {panel.name}
                  </span>
                </span>
              </button>
            </h3>

            <div
              inert={!active}
              className={cn(
                "pointer-events-none absolute inset-x-4 bottom-4 border-t border-white/50 pt-3 transition-opacity lg:inset-x-5 lg:bottom-5 lg:w-[calc(100%-2.5rem)]",
                active ? "opacity-100 delay-200 duration-500" : "opacity-0 duration-100",
              )}
            >
              <div className="flex items-start justify-between gap-6">
                <div className="min-w-0">
                  <p className="text-[20px] font-medium tracking-[-0.03em] lg:text-[24px]">{panel.title}</p>
                  <p className="mt-1 text-[14px] leading-snug text-white/80">{panel.body}</p>
                </div>
                <Link
                  href={panel.href}
                  className="pointer-events-auto -my-2 inline-flex min-h-11 shrink-0 items-center gap-1.5 text-[14px] font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-white"
                >
                  Browse
                  <span className="sr-only"> {panel.name}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
