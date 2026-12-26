"use client";

import { useState, useEffect, type ReactNode } from "react";
import { useAuth } from "@/lib/auth";
import { Check, Filter, Loader2, Tag, BadgeCheck } from "lucide-react";
import axios from "axios";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";

interface Seller {
  id: string;
  name?: string;
  username?: string;
  avatarUrl?: string;
  email?: string;
  university?: string;
  isEduVerified?: boolean;
  reviewsReceived?: any[];
}

interface Listing {
  id: string;
  title: string;
  description: string;
  price: number;
  category: string;
  status: string;
  seller: Seller;
  createdAt: string;
  images?: { url: string }[];
}

const getImageUrl = (url?: string) => {
  if (!url) return "";
  if (url.startsWith("http")) return url;
  return `http://127.0.0.1:3000${url}`;
};

const PRICE_FILTERS = [
  { id: "all", label: "All" },
  { id: "0-50", label: "$0 to $50" },
  { id: "50-100", label: "$50 to $100" },
  { id: "100-300", label: "$100 to $300" },
  { id: "300+", label: "$300+" },
] as const;

type PriceFilter = (typeof PRICE_FILTERS)[number]["id"];
type CampusFilter = "all" | "campus";

function matchesPrice(price: number, filter: PriceFilter) {
  if (filter === "0-50") return price <= 50;
  if (filter === "50-100") return price >= 50 && price <= 100;
  if (filter === "100-300") return price >= 100 && price <= 300;
  if (filter === "300+") return price >= 300;
  return true;
}

const CATEGORIES = [
  { id: "ALL", label: "ALL PRODUCTS" },
  { id: "DORM", label: "DORM" },
  { id: "SUBLEASE", label: "SUBLEASE" },
  { id: "CLOTHES", label: "CLOTHES" },
  { id: "SCHOOL", label: "SCHOOL" },
  { id: "LEISURE", label: "LEISURE" },
  { id: "ACCESSORIES", label: "ACCESSORIES" },
  { id: "SERVICES", label: "SERVICES" },
  { id: "OTHER", label: "OTHER" },
];

const CATEGORY_COPY: Record<string, { title: string; description: string }> = {
  DORM: {
    title: "Dorm essentials",
    description: "Move in and settle with all the essentials.",
  },
  SUBLEASE: {
    title: "Subleases",
    description: "Find a spot or sublet yours.",
  },
  CLOTHES: {
    title: "Clothing and apparel",
    description: "Refresh your wardrobe with great finds on campus.",
  },
  SCHOOL: {
    title: "School supplies",
    description: "Everything you need for your classes, for less.",
  },
  LEISURE: {
    title: "Leisure and hobbies",
    description: "Find gear and tickets for your weekend adventures.",
  },
  ACCESSORIES: {
    title: "Accessories",
    description: "Complete your look with the perfect accessories.",
  },
  SERVICES: {
    title: "Services",
    description: "Find tutoring, moving help, and more.",
  },
  OTHER: {
    title: "Other",
    description: "Everything else students are passing along.",
  },
  ALL: {
    title: "All products",
    description: "Sell your items quickly and safely to other students on campus.",
  },
};

export default function ListingsGridPage() {
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const searchParams = useSearchParams();
  const activeCategory = searchParams.get("category") || "ALL";
  const searchQuery = searchParams.get("q") || "";
  const [listings, setListings] = useState<Listing[]>([]);
  const [userProfile, setUserProfile] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [priceFilter, setPriceFilter] = useState<PriceFilter>("all");
  const [campusFilter, setCampusFilter] = useState<CampusFilter>("all");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const campusName = userProfile?.university as string | undefined;

  useEffect(() => {
    setCurrentPage(1);
  }, [activeCategory, searchQuery, priceFilter, campusFilter]);

  useEffect(() => {
    const fetchListings = async () => {
      if (!isLoaded) return;
      setIsLoading(true);
      try {
        let headers: any = {};
        if (isSignedIn) {
          const token = await getToken();
          headers = { Authorization: `Bearer ${token}` };

          // Fetch user profile to get university
          try {
            const userRes = await axios.get("http://127.0.0.1:3000/users/me", {
              headers,
            });
            setUserProfile(userRes.data);
          } catch (e: any) {
            if (e.response?.status === 409) {
              const message = e.response?.data?.message;
              toast.error(typeof message === "string" ? message : "This email is already associated with an existing Orbit account.");
            }
          }
        }

        const params = new URLSearchParams();
        if (activeCategory !== "ALL") {
          params.append("category", activeCategory);
        }
        if (searchQuery) {
          params.append("q", searchQuery);
        }
        let baseUrl = "http://127.0.0.1:3000/listings/all";
        if (searchQuery) {
          baseUrl = "http://127.0.0.1:3000/listings/recommendations";
        }

        const url = `${baseUrl}${params.toString() ? `?${params.toString()}` : ""}`;
        const res = await axios.get(url, { headers });

        setListings(res.data);
      } catch (err) {
        console.error("Failed to fetch listings", err);
      } finally {
        setIsLoading(false);
      }
    };

    fetchListings();
  }, [isLoaded, isSignedIn, getToken, activeCategory, searchQuery]);

  if (!isLoaded) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-card">
        <Loader2 className="h-10 w-10 animate-spin text-foreground" />
      </div>
    );
  }

  const filteredListings = listings.filter((listing) => {
    if (!matchesPrice(listing.price, priceFilter)) return false;
    if (campusFilter === "campus") {
      return Boolean(campusName) && listing.seller?.university === campusName;
    }
    return true;
  });
  const itemsPerPage = 9;
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const displayedListings = filteredListings.slice(startIndex, endIndex);
  const totalPages = Math.ceil(filteredListings.length / itemsPerPage);
  const filtersActive = priceFilter !== "all" || campusFilter === "campus";

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-background dark:bg-card flex flex-col font-sans">
      <main className="flex-1 w-full max-w-[1400px] mx-auto px-4 md:px-8 py-8 md:py-10 flex flex-col md:flex-row gap-8">
        <aside className="w-full md:w-64 shrink-0">
          <button
            type="button"
            className="mb-4 flex w-full items-center justify-between rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground md:hidden"
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen((open) => !open)}
          >
            <span className="flex items-center gap-2">
              <Filter className="size-4" />
              Filters
            </span>
            <span className="text-muted-foreground">
              {filtersOpen ? "Hide" : filtersActive ? "On" : "Show"}
            </span>
          </button>
          <div
            className={`${filtersOpen ? "block" : "hidden"} space-y-8 md:block`}
          >
            <FilterGroup legend="Campus">
              <FilterOption
                name="campus"
                label="All"
                checked={campusFilter === "all"}
                onSelect={() => setCampusFilter("all")}
              />
              <FilterOption
                name="campus"
                label={
                  campusName ? `@ ${campusName}` : "Sign in to filter by campus"
                }
                checked={campusFilter === "campus"}
                disabled={!campusName}
                onSelect={() => setCampusFilter("campus")}
              />
            </FilterGroup>

            <FilterGroup legend="Prices">
              {PRICE_FILTERS.map((price) => (
                <FilterOption
                  key={price.id}
                  name="price"
                  label={price.label}
                  checked={priceFilter === price.id}
                  onSelect={() => setPriceFilter(price.id)}
                />
              ))}
            </FilterGroup>
          </div>
        </aside>

        {/* Listings Grid */}
        <div className="flex-1 min-w-0">
          <div className="mb-8">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-3xl font-semibold tracking-tight text-foreground">
                  {searchQuery
                    ? "Search results"
                    : (CATEGORY_COPY[activeCategory] ?? CATEGORY_COPY.ALL).title}
                </h2>
                <p className="mt-1 max-w-md text-sm text-muted-foreground">
                  {searchQuery
                    ? `${filteredListings.length} ${filteredListings.length === 1 ? "listing" : "listings"} matching “${searchQuery}”`
                    : (CATEGORY_COPY[activeCategory] ?? CATEGORY_COPY.ALL).description}
                </p>
                {!searchQuery && (
                  <p className="mt-3 text-sm text-muted-foreground">
                    {filteredListings.length}{" "}
                    {filteredListings.length === 1 ? "listing" : "listings"}
                  </p>
                )}
              </div>
              {searchQuery ? (
                <Button
                  variant="outline"
                  nativeButton={false}
                  render={<Link href="/listings" />}
                >
                  Clear search
                </Button>
              ) : (
                <Button nativeButton={false} render={<Link href="/add-product" />}>
                  Sell now
                </Button>
              )}
            </div>
          </div>

          {isLoading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="h-8 w-8 animate-spin text-foreground" />
            </div>
          ) : filteredListings.length > 0 ? (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
                {displayedListings.map((listing) => (
                  <ListingCard key={listing.id} listing={listing} />
                ))}
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="mt-12 mb-4">
                  <Pagination>
                    <PaginationContent>
                      <PaginationItem>
                        <PaginationPrevious
                          href="#"
                          onClick={(e) => {
                            e.preventDefault();
                            if (currentPage > 1) setCurrentPage((p) => p - 1);
                          }}
                          className={
                            currentPage === 1
                              ? "pointer-events-none opacity-50"
                              : ""
                          }
                        />
                      </PaginationItem>

                      {[...Array(totalPages)].map((_, i) => {
                        const pageNum = i + 1;
                        if (
                          pageNum === 1 ||
                          pageNum === totalPages ||
                          (pageNum >= currentPage - 1 &&
                            pageNum <= currentPage + 1)
                        ) {
                          return (
                            <PaginationItem key={pageNum}>
                              <PaginationLink
                                href="#"
                                isActive={pageNum === currentPage}
                                onClick={(e) => {
                                  e.preventDefault();
                                  setCurrentPage(pageNum);
                                }}
                              >
                                {pageNum}
                              </PaginationLink>
                            </PaginationItem>
                          );
                        }

                        if (
                          pageNum === currentPage - 2 ||
                          pageNum === currentPage + 2
                        ) {
                          return (
                            <PaginationItem key={pageNum}>
                              <PaginationEllipsis />
                            </PaginationItem>
                          );
                        }

                        return null;
                      })}

                      <PaginationItem>
                        <PaginationNext
                          href="#"
                          onClick={(e) => {
                            e.preventDefault();
                            if (currentPage < totalPages)
                              setCurrentPage((p) => p + 1);
                          }}
                          className={
                            currentPage === totalPages
                              ? "pointer-events-none opacity-50"
                              : ""
                          }
                        />
                      </PaginationItem>
                    </PaginationContent>
                  </Pagination>
                </div>
              )}
            </>
          ) : (
            <div className="flex flex-col items-center justify-center py-32 text-center">
              <div className="h-20 w-20 bg-secondary border border-border rounded-full flex items-center justify-center mb-6 shadow-sm">
                <Filter className="h-8 w-8 text-zinc-300" />
              </div>
              <h3 className="text-xl font-bold text-foreground mb-2">
                No listings found
              </h3>
              <p className="text-muted-foreground font-medium max-w-sm">
                {filtersActive
                  ? "Nothing matches these filters. Clear one to see more listings."
                  : "There are currently no items available in this category."}
              </p>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

function FilterGroup({
  legend,
  children,
}: {
  legend: string;
  children: ReactNode;
}) {
  return (
    <fieldset>
      <legend className="mb-4 text-sm font-bold uppercase tracking-wider text-foreground">
        {legend}
      </legend>
      <div className="space-y-3">{children}</div>
    </fieldset>
  );
}

function FilterOption({
  name,
  label,
  checked,
  disabled,
  onSelect,
}: {
  name: string;
  label: string;
  checked: boolean;
  disabled?: boolean;
  onSelect: () => void;
}) {
  return (
    <label
      className={`flex items-center gap-3 ${disabled ? "cursor-not-allowed" : "cursor-pointer"}`}
    >
      <input
        type="radio"
        name={name}
        checked={checked}
        disabled={disabled}
        onChange={onSelect}
        className="peer sr-only"
      />
      <span className="flex size-5 items-center justify-center rounded border border-border peer-checked:bg-foreground peer-checked:text-background peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50 peer-disabled:opacity-40">
        {checked && <Check className="size-3" />}
      </span>
      <span
        className={`text-sm font-medium ${checked ? "text-foreground" : "text-muted-foreground"} ${disabled ? "opacity-40" : ""}`}
      >
        {label}
      </span>
    </label>
  );
}

function formatCategory(category: string) {
  const label = CATEGORIES.find((item) => item.id === category)?.label;
  if (!label || label === "ALL PRODUCTS") return category;
  return label.charAt(0) + label.slice(1).toLowerCase();
}

function ListingCard({ listing }: { listing: Listing }) {
  const href = `/listings/${listing.id}`;

  return (
    <Card className="h-full rounded-lg py-4 shadow-none transition-shadow duration-300 hover:shadow-md">
      <CardContent className="flex flex-1 flex-col gap-4 px-4">
        <Link
          href={href}
          aria-label={listing.title}
          className="aspect-square overflow-hidden rounded-md bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {listing.images && listing.images.length > 0 ? (
            <img
              src={getImageUrl(listing.images[0].url)}
              alt={listing.title}
              className="size-full rounded-md object-cover"
              loading="lazy"
              width={400}
              height={400}
            />
          ) : (
            <span className="flex size-full items-center justify-center">
              <Tag className="size-8 text-muted-foreground" />
            </span>
          )}
        </Link>

        <div className="flex flex-1 flex-col">
          <h2 className="mb-1 line-clamp-2 font-medium text-balance">
            <Link
              href={href}
              className="focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {listing.title}
            </Link>
          </h2>
          <p className="text-sm text-muted-foreground">
            {formatCategory(listing.category)}
          </p>
          {(listing.seller?.university || listing.seller?.isEduVerified) && (
            <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
              {listing.seller?.university && (
                <span className="truncate">{listing.seller.university}</span>
              )}
              {listing.seller?.isEduVerified && (
                <BadgeCheck
                  className="size-3.5 shrink-0 text-foreground"
                  aria-label="Verified .edu email"
                />
              )}
            </p>
          )}
          <div className="mt-auto flex items-baseline gap-2 pt-2">
            <p className="font-semibold">${listing.price.toFixed(2)}</p>
          </div>
        </div>
      </CardContent>

      <CardFooter className="border-0 bg-transparent px-4 pt-0">
        <Button
          nativeButton={false}
          size="sm"
          className="h-8 w-full"
          render={<Link href={href} />}
        >
          View listing
        </Button>
      </CardFooter>
    </Card>
  );
}
