"use client";

import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  ArrowRight,
  BarChart3,
  BriefcaseBusiness,
  GraduationCap,
  MapPin,
  Plane,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { BACKEND_URL } from "../lib/api";
import ListingImage from "../components/ListingImage";

type Persona = "professional" | "student" | "tourist";
type DbStatus = "loading" | "ok" | "degraded" | "error";

interface ListingSummary {
  id: string;
  title: string;
  location: string;
  price: number;
  bedrooms: number;
  bathrooms: number;
  image?: string;
  source_url?: string;
  price_verdict?: { verdict?: string };
  demand_signal?: string;
  reddit_summary?: string;
}

interface HealthData {
  status: string;
  neon: string;
  supabase: string;
}

interface SourcesResponse {
  sources?: Array<{
    name: string;
    enabled: boolean;
    coverage?: string;
    connector?: string;
  }>;
}

interface MarketDatasetResponse {
  total_count?: number;
  real_count?: number;
  inferred_count?: number;
}

interface ListingsResponse {
  listings?: ListingSummary[];
  scrape_status?: { mode?: string };
}

interface StudentListingsResponse {
  listings?: ListingSummary[];
  source_mode?: string;
}

const PERSONA_OPTIONS: Array<{ id: Persona; label: string; subtitle: string; icon: ReactNode }> = [
  { id: "professional", label: "Professional", subtitle: "Commute & budget fit", icon: <BriefcaseBusiness size={15} /> },
  { id: "student",      label: "Student",      subtitle: "Campus & value",       icon: <GraduationCap size={15} /> },
  { id: "tourist",      label: "Tourist",      subtitle: "Short stay & hotspots", icon: <Plane size={15} /> },
];

const CITY_OPTIONS   = ["Dublin", "Cork", "Galway", "Limerick", "Kildare"];
const BUDGET_OPTIONS = ["Any budget", "Under €1,400", "€1,400–€1,800", "€1,800–€2,300", "Over €2,300"];

const FEATURE_CARDS = [
  {
    href: "/search",
    title: "Semantic Search",
    description: "Natural-language ranking with persona-aware results.",
    icon: <Search size={18} />,
    accent: "emerald",
    image: "https://images.unsplash.com/photo-1560518883-ce09059eeffa?auto=format&fit=crop&w=600&q=80",
  },
  {
    href: "/map",
    title: "Interactive Map",
    description: "Price clusters, tourist zones, and transport overlays.",
    icon: <MapPin size={18} />,
    accent: "blue",
    image: "https://images.unsplash.com/photo-1524661135-423995f22d0b?auto=format&fit=crop&w=600&q=80",
  },
  {
    href: "/student",
    title: "Student Housing",
    description: "Dedicated listings with rent predictor and filters.",
    icon: <GraduationCap size={18} />,
    accent: "purple",
    image: "https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=600&q=80",
  },
  {
    href: "/research",
    title: "Market Research",
    description: "RTB rent history, Reddit sentiment, and AI report.",
    icon: <TrendingUp size={18} />,
    accent: "orange",
    image: "https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?auto=format&fit=crop&w=600&q=80",
  },
];

const ACCENT: Record<string, { icon: string; bg: string; border: string; ring: string }> = {
  emerald: { icon: "text-emerald-400", bg: "bg-emerald-500/15", border: "border-emerald-500/30", ring: "group-hover:border-emerald-400/60" },
  blue:    { icon: "text-blue-400",    bg: "bg-blue-500/15",    border: "border-blue-500/30",    ring: "group-hover:border-blue-400/60" },
  purple:  { icon: "text-purple-400",  bg: "bg-purple-500/15",  border: "border-purple-500/30",  ring: "group-hover:border-purple-400/60" },
  orange:  { icon: "text-orange-400",  bg: "bg-orange-500/15",  border: "border-orange-500/30",  ring: "group-hover:border-orange-400/60" },
};

const toNumber = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

// ── Logo SVG ─────────────────────────────────────────────────────────────────
function LogoIcon({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="32" height="32" rx="9" fill="url(#lg)" />
      {/* House roof */}
      <path d="M6 16L16 7L26 16" stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      {/* House body */}
      <rect x="9" y="15.5" width="14" height="10" rx="1.5" stroke="white" strokeWidth="2" />
      {/* Door */}
      <rect x="13.5" y="19" width="5" height="6.5" rx="1" fill="white" opacity="0.85" />
      {/* Sparkle / AI dot */}
      <circle cx="23" cy="9" r="2.5" fill="#34d399" />
      <defs>
        <linearGradient id="lg" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop stopColor="#059669" />
          <stop offset="1" stopColor="#065f46" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export default function Dashboard() {
  const router = useRouter();

  const [persona, setPersona] = useState<Persona>("professional");
  const [searchIntent, setSearchIntent] = useState("");
  const [city, setCity] = useState("Dublin");
  const [budget, setBudget] = useState(BUDGET_OPTIONS[0]);

  const [healthStatus, setHealthStatus] = useState<DbStatus>("loading");
  const [listings, setListings] = useState<ListingSummary[]>([]);
  const [studentCount, setStudentCount] = useState(0);
  const [datasetTotal, setDatasetTotal] = useState(0);
  const [avgPrice, setAvgPrice] = useState(0);
  const [goodDeals, setGoodDeals] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetch(`${BACKEND_URL}/health`)
      .then((r) => r.json())
      .then((d: HealthData) => { if (!cancelled) setHealthStatus(d.status === "ok" ? "ok" : "degraded"); })
      .catch(() => { if (!cancelled) setHealthStatus("error"); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      const [lr, sr, dr] = await Promise.allSettled([
        fetch(`${BACKEND_URL}/api/v1/listings?limit=20`).then((r) => r.json() as Promise<ListingsResponse>),
        fetch(`${BACKEND_URL}/api/v1/student/listings?limit=40`).then((r) => r.json() as Promise<StudentListingsResponse>),
        fetch(`${BACKEND_URL}/api/v1/market_dataset?target_count=100000&page_size=1`).then((r) => r.json() as Promise<MarketDatasetResponse>),
      ]);
      if (cancelled) return;
      if (lr.status === "fulfilled") {
        const l = lr.value.listings || [];
        setListings(l);
        const total = l.reduce((s, i) => s + toNumber(i.price), 0);
        setAvgPrice(l.length ? Math.round(total / l.length) : 0);
        setGoodDeals(l.filter((i) => i.price_verdict?.verdict === "Good Deal").length);
      }
      if (sr.status === "fulfilled") setStudentCount((sr.value.listings || []).length);
      if (dr.status === "fulfilled") setDatasetTotal(toNumber(dr.value.total_count));
    };
    void run();
    return () => { cancelled = true; };
  }, []);

  const guidedSearch = () => {
    const parts = [searchIntent.trim(), city ? `in ${city}` : "", budget !== "Any budget" ? budget : "", persona].filter(Boolean);
    router.push(`/search?query=${encodeURIComponent(parts.join(", "))}&persona=${encodeURIComponent(persona)}`);
  };

  return (
    <div className="min-h-screen bg-background text-foreground">

      {/* Ambient blobs */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-60 -left-40 h-[600px] w-[600px] rounded-full bg-emerald-500/12 blur-[120px]" />
        <div className="absolute top-1/2 right-0 h-[400px] w-[400px] rounded-full bg-blue-500/8 blur-[100px]" />
        <div className="absolute bottom-0 left-1/2 h-[300px] w-[300px] rounded-full bg-emerald-600/8 blur-[100px]" />
      </div>

      {/* ── Navbar ──────────────────────────────────────────────────────── */}
      <nav className="sticky top-0 z-40 border-b border-emerald-500/15 bg-background/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-8">
            <Link href="/" className="flex items-center gap-2.5 group">
              <LogoIcon size={32} />
              <span className="text-[15px] font-bold text-white tracking-tight">
                HomeBase<span className="text-emerald-400">AI</span>
              </span>
            </Link>
            <div className="hidden md:flex items-center gap-1">
              {[
                { href: "/search",   label: "Search" },
                { href: "/map",      label: "Map" },
                { href: "/research", label: "Research" },
                { href: "/lease",    label: "Lease AI" },
                { href: "/student",  label: "Students" },
              ].map((link) => (
                <Link key={link.href} href={link.href} className="nav-link">
                  {link.label}
                </Link>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-3">
            {/* Status dot */}
            <span className={`hidden sm:flex items-center gap-1.5 text-xs font-medium ${healthStatus === "ok" ? "text-emerald-400" : healthStatus === "loading" ? "text-zinc-400" : "text-red-400"}`}>
              <span className={`h-2 w-2 rounded-full ${healthStatus === "ok" ? "bg-emerald-400 pulse-dot" : healthStatus === "loading" ? "bg-zinc-500" : "bg-red-400"}`} />
              {healthStatus === "ok" ? "Live" : healthStatus === "loading" ? "Connecting" : "Offline"}
            </span>
            <Link href="/search" className="btn-primary gap-1.5 px-4 py-2 text-xs">
              Explore <ArrowRight size={12} />
            </Link>
          </div>
        </div>
      </nav>

      {/* ── Hero ────────────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden">
        {/* City background image */}
        <div
          className="absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: "url('https://images.unsplash.com/photo-1549918864-48ac978761a4?auto=format&fit=crop&w=2000&q=80')" }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-background/85 via-background/70 to-background" />

        <div className="relative mx-auto max-w-7xl px-4 pt-20 pb-16 sm:px-6 lg:px-8">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
            <span className="mb-5 inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/12 px-4 py-1.5 text-xs font-semibold text-emerald-300">
              <Sparkles size={12} /> Ireland&apos;s rental intelligence platform
            </span>

            <h1 className="max-w-3xl text-4xl font-extrabold leading-tight text-white sm:text-6xl">
              Find your home in Ireland —{" "}
              <span className="grad-blue-purple">smarter.</span>
            </h1>
            <p className="mt-4 max-w-xl text-base text-emerald-100/70 sm:text-lg">
              Live listings, market trends, AI-powered analysis, and lease review in one place. Built for professionals, students, and tourists.
            </p>

            {/* Search bar */}
            <div className="mt-8 max-w-3xl">
              <div className="glass rounded-2xl border border-emerald-500/25 p-2 flex flex-col gap-2 sm:flex-row">
                <input
                  value={searchIntent}
                  onChange={(e) => setSearchIntent(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && guidedSearch()}
                  placeholder="e.g. 2-bed apartment near city centre, pet-friendly…"
                  className="flex-1 bg-transparent px-4 py-2.5 text-sm text-white placeholder:text-emerald-300/40 outline-none"
                />
                <div className="flex items-center gap-2 px-2">
                  <select value={city} onChange={(e) => setCity(e.target.value)} className="bg-transparent text-sm text-emerald-200 outline-none cursor-pointer">
                    {CITY_OPTIONS.map((c) => <option key={c} value={c} className="bg-emerald-950">{c}</option>)}
                  </select>
                  <button onClick={guidedSearch} className="btn-primary gap-2 px-5 py-2.5 text-sm whitespace-nowrap">
                    <Search size={14} /> Search
                  </button>
                </div>
              </div>

              {/* Persona pills */}
              <div className="mt-3 flex flex-wrap gap-2">
                {PERSONA_OPTIONS.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => setPersona(p.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all ${
                      persona === p.id
                        ? "border-emerald-400/50 bg-emerald-500/25 text-white"
                        : "border-emerald-500/20 bg-emerald-900/20 text-emerald-300/70 hover:text-white hover:border-emerald-500/35"
                    }`}
                  >
                    {p.icon} {p.label}
                  </button>
                ))}
                <select
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className="rounded-full border border-emerald-500/20 bg-emerald-900/20 px-3.5 py-1.5 text-xs text-emerald-300/70 outline-none cursor-pointer"
                >
                  {BUDGET_OPTIONS.map((b) => <option key={b} value={b} className="bg-emerald-950">{b}</option>)}
                </select>
              </div>
            </div>
          </motion.div>

          {/* Stats row */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.12 }}
            className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-4"
          >
            {[
              { label: "Listings indexed",  value: datasetTotal > 0 ? datasetTotal.toLocaleString() : "100,000+", icon: <BarChart3 size={15} /> },
              { label: "Average rent / mo", value: avgPrice > 0 ? `€${avgPrice.toLocaleString()}` : "—",          icon: <TrendingUp size={15} /> },
              { label: "Good deals found",  value: goodDeals > 0 ? goodDeals.toString() : "—",                    icon: <ShieldCheck size={15} /> },
              { label: "Student listings",  value: studentCount > 0 ? studentCount.toLocaleString() : "—",        icon: <GraduationCap size={15} /> },
            ].map((stat) => (
              <div key={stat.label} className="glass rounded-2xl border border-white/8 px-4 py-3">
                <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                  {stat.icon} {stat.label}
                </p>
                <p className="mt-1 text-2xl font-black text-white">{stat.value}</p>
              </div>
            ))}
          </motion.div>
        </div>
      </section>

      <main className="mx-auto max-w-7xl space-y-10 px-4 py-10 sm:px-6 lg:px-8">

        {/* ── Feature cards ───────────────────────────────────────────── */}
        <section>
          <h2 className="mb-5 text-xl font-bold text-white">Explore the platform</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURE_CARDS.map((card, i) => {
              const ac = ACCENT[card.accent];
              return (
                <motion.div
                  key={card.href}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.06 + i * 0.05 }}
                >
                  <Link
                    href={card.href}
                    className={`group block overflow-hidden rounded-2xl border transition-all duration-200 ${ac.border} ${ac.ring} hover:shadow-lg hover:shadow-black/30`}
                  >
                    {/* Card image */}
                    <div className="relative h-36 overflow-hidden">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={card.image}
                        alt={card.title}
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        loading="lazy"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-background/90 via-background/30 to-transparent" />
                      <span className={`absolute bottom-3 left-3 inline-flex h-8 w-8 items-center justify-center rounded-lg ${ac.bg} ${ac.icon}`}>
                        {card.icon}
                      </span>
                    </div>
                    <div className="px-4 py-3.5">
                      <p className="text-sm font-semibold text-white">{card.title}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-emerald-200/60">{card.description}</p>
                    </div>
                  </Link>
                </motion.div>
              );
            })}
          </div>
        </section>

        {/* ── Recent listings ─────────────────────────────────────────── */}
        <section>
          <div className="mb-5 flex items-center justify-between">
            <h2 className="text-xl font-bold text-white">Recent listings</h2>
            <Link href="/search" className="inline-flex items-center gap-1 link-green text-sm">
              View all <ArrowRight size={13} />
            </Link>
          </div>

          {listings.length === 0 ? (
            <div className="rounded-2xl border border-emerald-500/15 bg-emerald-900/15 py-12 text-center text-sm text-emerald-300/60">
              Connecting to data feed…
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {listings.slice(0, 8).map((listing) => (
                <ListingCard key={listing.id} listing={listing} />
              ))}
            </div>
          )}
        </section>

        {/* ── City highlights ─────────────────────────────────────────── */}
        <section>
          <h2 className="mb-5 text-xl font-bold text-white">Browse by city</h2>
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
            {[
              { city: "Dublin",   img: "https://images.unsplash.com/photo-1549918864-48ac978761a4?auto=format&fit=crop&w=600&q=80" },
              { city: "Cork",     img: "https://images.unsplash.com/photo-1574169208507-84376144848b?auto=format&fit=crop&w=600&q=80" },
              { city: "Galway",   img: "https://images.unsplash.com/photo-1590059390047-b5b4c8f9f9d0?auto=format&fit=crop&w=600&q=80" },
              { city: "Limerick", img: "https://images.unsplash.com/photo-1580618672591-eb180b1a973f?auto=format&fit=crop&w=600&q=80" },
              { city: "Kildare",  img: "https://images.unsplash.com/photo-1495103033183-9307e4f8c36d?auto=format&fit=crop&w=600&q=80" },
            ].map(({ city: c, img }) => (
              <Link
                key={c}
                href={`/search?query=${encodeURIComponent(`rentals in ${c}`)}`}
                className="group relative overflow-hidden rounded-2xl border border-white/8 hover:border-emerald-400/40 transition-all"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img} alt={c} className="h-28 w-full object-cover transition-transform duration-500 group-hover:scale-105" loading="lazy" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
                <p className="absolute bottom-2.5 left-3 text-sm font-bold text-white">{c}</p>
              </Link>
            ))}
          </div>
        </section>

      </main>

      {/* Footer */}
      <footer className="border-t border-emerald-500/10 mt-4 py-6 text-center text-xs text-emerald-400/40">
        HomeBaseAI · Hackathon build · Ireland rental intelligence
      </footer>
    </div>
  );
}

// ── Listing Card ─────────────────────────────────────────────────────────────
function ListingCard({ listing }: { listing: ListingSummary }) {
  const verdict = listing.price_verdict?.verdict || "Fair";
  const verdictCls =
    verdict === "Good Deal"  ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/30" :
    verdict === "Overpriced" ? "bg-red-500/20 text-red-400 border-red-500/30" :
                               "bg-blue-500/20 text-blue-400 border-blue-500/30";

  const openSource = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (listing.source_url) window.open(listing.source_url, "_blank", "noopener,noreferrer");
  };

  return (
    <Link
      href="/search"
      className="group block overflow-hidden rounded-2xl border border-emerald-500/15 bg-emerald-950/40 transition-all duration-200 hover:border-emerald-400/40 hover:shadow-lg hover:shadow-emerald-900/25"
    >
      <div className="relative h-44">
        <ListingImage
          src={listing.image}
          alt={listing.title || "Rental listing"}
          seed={listing.id}
          className="h-full w-full"
          imgClassName="transition-transform duration-500 group-hover:scale-[1.04]"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent" />
        <p className="absolute bottom-2 left-2.5 rounded-lg bg-black/65 px-2.5 py-1 text-sm font-bold text-white backdrop-blur-sm">
          €{toNumber(listing.price).toLocaleString()}<span className="text-xs font-normal opacity-70">/mo</span>
        </p>
        <span className={`absolute top-2 right-2 rounded-full border px-2 py-0.5 text-[10px] font-bold ${verdictCls}`}>
          {verdict}
        </span>
      </div>

      <div className="p-3.5 space-y-1">
        <p className="line-clamp-1 text-sm font-semibold text-white">{listing.title}</p>
        <p className="text-xs text-emerald-300/60">{listing.location}</p>
        <div className="flex items-center justify-between pt-0.5">
          <p className="text-xs text-emerald-400/60">
            {listing.bedrooms ? `${listing.bedrooms} bed` : ""}
            {listing.bedrooms && listing.bathrooms ? " · " : ""}
            {listing.bathrooms ? `${listing.bathrooms} bath` : ""}
          </p>
          {listing.source_url && (
            <button
              type="button"
              onClick={openSource}
              className="text-[11px] text-emerald-400/50 hover:text-emerald-300 transition-colors"
            >
              Source ↗
            </button>
          )}
        </div>
      </div>
    </Link>
  );
}
