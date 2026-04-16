"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft,
  Bath,
  BedDouble,
  ChevronRight,
  Clock,
  ImageIcon,
  MapPin,
  Search,
  Star,
  TrendingUp,
  Zap,
} from "lucide-react";
import { BACKEND_URL } from "../../lib/api";
import ListingImage from "../../components/ListingImage";

const SUGGESTIONS = [
  "2-bed near Luas, quiet, pet friendly, under €1,600",
  "Studio city centre under €1,200",
  "3-bed house with garden under €2,200",
  "1-bed near DART under €1,400",
];

type Persona = "professional" | "student" | "tourist";

const PERSONAS: Array<{ id: Persona; label: string }> = [
  { id: "professional", label: "Professional" },
  { id: "student", label: "Student" },
  { id: "tourist", label: "Tourist" },
];

const PERSONA_REASON: Record<Persona, string> = {
  student:
    "We prioritize student accommodation so learners quickly see campus-friendly options and student-oriented amenities.",
  tourist:
    "We prioritize hotels and top-rated stays so visitors get short-stay options that are ready for travel.",
  professional:
    "We prioritize apartments so working renters see practical long-term housing options first.",
};

interface ListingResult {
  id: string;
  title: string;
  location: string;
  price: number;
  bedrooms: number;
  bathrooms: number;
  days_on_market?: number;
  score?: number;
  explanation?: string;
  demand_signal?: string;
  features?: string[];
  image?: string;
  type?: string;
  price_unit?: string;
  stars?: number;
  review_score?: number;
  source_url?: string;
  reddit_summary?: string;
  reddit_sentiment?: string;
  reddit_concerns?: string[];
  price_verdict?: {
    verdict?: string;
    explanation?: string;
  };
}

interface SearchResponse {
  persona_reason?: string;
  results?: ListingResult[];
}

const toNumber = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

function DiscoverSearchInner() {
  const searchParams = useSearchParams();
  const initializedFromQuery = useRef(false);

  const [query, setQuery] = useState("");
  const [persona, setPersona] = useState<Persona>("professional");
  const [results, setResults] = useState<ListingResult[]>([]);
  const [personaReason, setPersonaReason] = useState<string>(PERSONA_REASON.professional);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  const resultCount = useMemo(() => results.length, [results]);

  const runSearch = useCallback(async (rawQuery: string, overridePersona?: Persona) => {
    const trimmed = rawQuery.trim();
    if (!trimmed) return;

    const personaToUse = overridePersona || persona;
    setLoading(true);
    setError(null);
    setHasSearched(true);

    try {
      const res = await fetch(
        `${BACKEND_URL}/api/v1/search?query=${encodeURIComponent(trimmed)}&persona=${encodeURIComponent(personaToUse)}`
      );
      if (!res.ok) throw new Error("Search failed");
      const data: SearchResponse = await res.json();
      setResults(data.results || []);
      setPersonaReason(data.persona_reason || PERSONA_REASON[personaToUse]);
    } catch {
      setError("Could not connect to the backend. Check that the API is running.");
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, [persona]);

  useEffect(() => {
    if (initializedFromQuery.current) return;
    initializedFromQuery.current = true;

    const qp = searchParams.get("query") || searchParams.get("q") || "";
    const personaParam = (searchParams.get("persona") || "").toLowerCase();
    const validPersona = PERSONAS.find((p) => p.id === personaParam)?.id;

    if (validPersona) {
      setPersona(validPersona);
    }

    if (qp.trim()) {
      setQuery(qp);
      void runSearch(qp, validPersona || "professional");
    }
  }, [runSearch, searchParams]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="pointer-events-none fixed inset-0 overflow-hidden -z-10">
        <div className="absolute -top-56 -left-32 h-[640px] w-[640px] rounded-full bg-emerald-400/10 blur-[120px]" />
        <div className="absolute right-0 top-1/3 h-[420px] w-[420px] rounded-full bg-green-300/10 blur-[110px]" />
      </div>

      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        {/* Breadcrumb */}
        <div className="mb-6 flex items-center gap-2">
          <Link
            href="/"
            className="group inline-flex items-center gap-2 text-sm font-medium text-emerald-300/75 transition-colors hover:text-white"
          >
            <ArrowLeft size={15} className="transition-transform group-hover:-translate-x-0.5" /> Dashboard
          </Link>
          <span className="text-emerald-600/40 text-sm">/</span>
          <span className="text-sm font-medium text-white">Search</span>
        </div>

        {/* Search panel */}
        <div className="glass rounded-3xl border border-emerald-500/22 p-5 sm:p-6 mb-6">
          <div className="mb-5">
            <h1 className="text-3xl font-bold leading-tight text-white sm:text-4xl">Find your next home</h1>
            <p className="mt-2 max-w-3xl text-sm text-emerald-200/70 sm:text-base">
              Use natural language and we rank listings by budget fit, location relevance, and live demand.
            </p>
          </div>

          {/* Persona tabs */}
          <div className="mb-4 flex flex-wrap gap-2">
            {PERSONAS.map((option) => (
              <button
                key={option.id}
                onClick={() => {
                  setPersona(option.id);
                  setPersonaReason(PERSONA_REASON[option.id]);
                }}
                className={`rounded-full border px-4 py-1.5 text-xs font-semibold transition-all duration-200 ${
                  persona === option.id
                    ? "border-emerald-400/50 bg-emerald-500/25 text-white shadow-md shadow-emerald-900/30"
                    : "border-emerald-500/20 bg-emerald-900/25 text-emerald-300 hover:border-emerald-500/35 hover:text-white"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>

          {/* Persona reason */}
          <div className="mb-4 rounded-2xl border border-emerald-500/25 bg-emerald-500/12 px-4 py-3">
            <p className="text-sm leading-relaxed">
              <span className="font-semibold text-emerald-300">Why this view:</span>{" "}
              <span className="text-emerald-100/80">{personaReason}</span>
            </p>
          </div>

          {/* Search input */}
          <div className="flex flex-col gap-3 rounded-2xl border border-emerald-500/25 bg-emerald-950/50 p-2.5 sm:flex-row sm:items-center">
            <div className="pl-3 text-emerald-400">
              <Search size={19} />
            </div>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => event.key === "Enter" && runSearch(query)}
              placeholder="e.g. 2-bed near Luas, quiet street, pet friendly, under €1,600"
              className="flex-1 bg-transparent px-1 py-2 text-sm font-medium text-white outline-none placeholder:text-emerald-400/40 sm:text-base"
            />
            <button
              onClick={() => runSearch(query)}
              disabled={loading || !query.trim()}
              className="btn-primary rounded-xl px-5 py-2.5 text-sm disabled:opacity-45"
            >
              <Zap size={15} /> {loading ? "Searching…" : "Search"}
            </button>
          </div>

          {/* Suggestions */}
          {!hasSearched && (
            <div className="mt-4 flex flex-wrap gap-2">
              {SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  onClick={() => {
                    setQuery(suggestion);
                    void runSearch(suggestion);
                  }}
                  className="rounded-full border border-emerald-500/20 bg-emerald-900/25 px-4 py-1.5 text-xs text-emerald-300 transition-all hover:border-emerald-400/40 hover:bg-emerald-500/15 hover:text-white"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Result count */}
        {hasSearched && !loading && (
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mb-5 text-sm text-emerald-200/70">
            <span className="font-bold text-white">{resultCount}</span> result{resultCount !== 1 ? "s" : ""} for{" "}
            <span className="mx-1 font-semibold text-emerald-300">&quot;{query}&quot;</span>
            <span className="capitalize text-emerald-200/50">({persona})</span>
          </motion.p>
        )}

        {/* Error */}
        {error && (
          <div className="mb-7 rounded-2xl border border-red-500/25 bg-red-500/10 px-5 py-3.5 text-sm text-red-300">{error}</div>
        )}

        {/* Skeleton */}
        {loading && (
          <div className="space-y-4">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="glass rounded-2xl overflow-hidden border border-emerald-500/20">
                <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr]">
                  <div className="skeleton h-60" />
                  <div className="space-y-4 p-6 lg:p-8">
                    <div className="skeleton h-3 w-28" />
                    <div className="skeleton h-6 w-72" />
                    <div className="skeleton h-4 w-40" />
                    <div className="mt-2 flex gap-2">
                      {[1, 2, 3].map((chip) => (
                        <div key={chip} className="skeleton h-7 w-24 rounded-full" />
                      ))}
                    </div>
                    <div className="skeleton mt-3 h-4 w-full" />
                    <div className="skeleton h-4 w-3/4" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Empty */}
        {!loading && hasSearched && results.length === 0 && !error && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="glass rounded-2xl border border-emerald-500/20 p-14 text-center">
            <Search size={42} className="mx-auto mb-3 text-emerald-500/40" />
            <p className="text-lg font-semibold text-white">No listings matched.</p>
            <p className="mt-1 text-sm text-emerald-300/70">Try fewer constraints or switch persona.</p>
          </motion.div>
        )}

        {/* Results */}
        {!loading && results.length > 0 && (
          <AnimatePresence>
            <div className="space-y-4">
              {results.map((listing, index) => (
                <ResultCard key={listing.id} listing={listing} index={index} />
              ))}
            </div>
          </AnimatePresence>
        )}
      </div>
    </div>
  );
}

export default function DiscoverSearch() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="glass rounded-2xl px-8 py-6 border border-emerald-500/20 text-emerald-300 text-sm">
          Loading search…
        </div>
      </div>
    }>
      <DiscoverSearchInner />
    </Suspense>
  );
}

function ResultCard({ listing, index }: { listing: ListingResult; index: number }) {
  const verdict = listing.price_verdict?.verdict ?? "Fair";

  const verdictMap: Record<string, { color: string; bg: string }> = {
    "Good Deal":    { color: "text-emerald-400", bg: "bg-emerald-500/20 border-emerald-500/35" },
    Overpriced:     { color: "text-red-400",     bg: "bg-red-500/20 border-red-500/35" },
    Fair:           { color: "text-blue-400",    bg: "bg-blue-500/20 border-blue-500/35" },
    "Top Rated":    { color: "text-emerald-400", bg: "bg-emerald-500/20 border-emerald-500/35" },
    "Great Stay":   { color: "text-teal-400",    bg: "bg-teal-500/20 border-teal-500/35" },
    "Solid Option": { color: "text-blue-400",    bg: "bg-blue-500/20 border-blue-500/35" },
  };
  const vc = verdictMap[verdict] ?? { color: "text-emerald-300", bg: "bg-zinc-800/60 border-zinc-700/50" };

  const demandMap: Record<string, string> = {
    "Very High": "text-red-400 bg-red-500/20 border-red-500/35",
    High:        "text-orange-400 bg-orange-500/20 border-orange-500/35",
    Medium:      "text-yellow-400 bg-yellow-500/15 border-yellow-500/30",
    Low:         "text-emerald-400 bg-emerald-500/15 border-emerald-500/30",
  };
  const dc = demandMap[listing.demand_signal ?? "Medium"] ?? "text-emerald-300 bg-zinc-800/60 border-zinc-700/50";

  const scorePct = Math.min(100, Math.round((Math.max(0, toNumber(listing.score)) / 120) * 100));
  const unitLabel = listing.price_unit === "night" ? "/night" : "/mo";

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, delay: index * 0.05, ease: [0.4, 0, 0.2, 1] }}
      className="glass-hover group overflow-hidden rounded-2xl border border-emerald-500/20"
    >
      <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr]">
        {/* Image */}
        <div className="relative min-h-[220px] overflow-hidden lg:h-full">
          <ListingImage
            src={listing.image}
            alt={listing.title || "Rental listing"}
            seed={listing.id}
            className="absolute inset-0"
            imgClassName="transition-transform duration-700 group-hover:scale-[1.04]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/55 to-transparent lg:hidden" />
          <div className="absolute bottom-4 left-4">
            <span className="rounded-xl border border-white/25 bg-black/70 px-3.5 py-1.5 text-sm font-bold text-white backdrop-blur-sm">
              €{toNumber(listing.price).toLocaleString()}
              <span className="ml-0.5 text-xs font-normal text-zinc-300">{unitLabel}</span>
            </span>
          </div>
          <div className="absolute right-4 top-4">
            <span className="rounded-lg border border-emerald-500/30 bg-emerald-950/60 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 backdrop-blur-sm">
              #{index + 1}
            </span>
          </div>
        </div>

        {/* Details */}
        <div className="flex flex-col gap-4 p-6 lg:p-7">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="mb-1.5 flex items-center gap-1.5 text-[11px] uppercase tracking-widest text-emerald-400">
                <MapPin size={11} /> {listing.location}
              </p>
              <h3 className="line-clamp-2 text-xl font-semibold leading-snug text-white">{listing.title}</h3>
              <div className="mt-2.5 flex flex-wrap items-center gap-4 text-sm text-emerald-200/70">
                <span className="flex items-center gap-1.5"><BedDouble size={14} />{toNumber(listing.bedrooms)} bed</span>
                <span className="flex items-center gap-1.5"><Bath size={14} />{toNumber(listing.bathrooms)} bath</span>
                <span className="flex items-center gap-1.5"><Clock size={14} />{toNumber(listing.days_on_market)}d ago</span>
                {listing.stars ? <span className="flex items-center gap-1 text-yellow-400"><Star size={12} />{listing.stars}-star</span> : null}
              </div>
            </div>
            <div className="hidden shrink-0 flex-col items-end gap-2 lg:flex">
              <p className="text-2xl font-bold text-white">€{toNumber(listing.price).toLocaleString()}</p>
              <p className="text-xs text-emerald-300/60">{unitLabel}</p>
              <div className="flex gap-2">
                <span className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${vc.bg} ${vc.color}`}>{verdict}</span>
                <span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${dc}`}>{listing.demand_signal || "Medium"}</span>
              </div>
            </div>
          </div>

          <div className="flex gap-2 lg:hidden">
            <span className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${vc.bg} ${vc.color}`}>{verdict}</span>
            <span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${dc}`}>{listing.demand_signal || "Medium"}</span>
          </div>

          {/* Score bar */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs text-emerald-300/70"><Star size={11} /> AI match score</span>
              <span className="text-xs font-semibold text-emerald-300">{scorePct}%</span>
            </div>
            <div className="score-bar">
              <div className="score-bar-fill" style={{ width: `${scorePct}%` }} />
            </div>
            {listing.explanation && <p className="mt-2 text-xs leading-relaxed text-emerald-200/70">{listing.explanation}</p>}
          </div>

          {listing.price_verdict?.explanation && (
            <p className="text-sm leading-relaxed text-emerald-200/70">{listing.price_verdict.explanation}</p>
          )}

          {/* Reddit */}
          {listing.reddit_summary && (
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3.5">
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                Local renter chatter · {listing.reddit_sentiment || "Mixed"}
              </p>
              <p className="text-xs leading-relaxed text-emerald-200/80">{listing.reddit_summary}</p>
              {listing.reddit_concerns?.length ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {listing.reddit_concerns.map((concern) => (
                    <span
                      key={concern}
                      className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-400"
                    >
                      {concern.replace(/_/g, " ")}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          )}

          {/* Features */}
          {listing.features?.length ? (
            <div className="flex flex-wrap gap-2">
              {listing.features.slice(0, 6).map((feature) => (
                <span key={feature} className="tag">{feature}</span>
              ))}
              {listing.features.length > 6 ? <span className="tag">+{listing.features.length - 6}</span> : null}
            </div>
          ) : null}

          {/* Actions */}
          <div className="mt-auto flex flex-wrap items-center gap-2.5 pt-1">
            <Link
              href={`/apply?listing_id=${listing.id}`}
              className="btn-primary rounded-xl px-5 py-2.5 text-sm"
            >
              Apply now <ChevronRight size={15} />
            </Link>
            <Link
              href={`/research?location=${encodeURIComponent(listing.location)}&price=${toNumber(listing.price)}&beds=${toNumber(listing.bedrooms)}`}
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-950/50 px-5 py-2.5 text-sm font-medium text-emerald-300 transition-all hover:bg-emerald-500/15 hover:border-emerald-400/40 hover:text-white"
            >
              <TrendingUp size={14} /> Market data
            </Link>
            <Link
              href={`/listing?listing_id=${listing.id}&demo=1`}
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-950/50 px-5 py-2.5 text-sm font-medium text-emerald-300 transition-all hover:bg-emerald-500/15 hover:border-emerald-400/40 hover:text-white"
            >
              <ImageIcon size={14} /> Photo check
            </Link>
            {listing.source_url ? (
              <a
                href={listing.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="sm:ml-auto text-sm text-emerald-400/70 transition-colors hover:text-emerald-300"
              >
                View source ↗
              </a>
            ) : null}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
