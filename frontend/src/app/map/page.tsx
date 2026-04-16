"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  MapPin, Train, TrendingUp, ChevronLeft, RefreshCw,
  BedDouble, Bath, Search, Loader2, BarChart3,
} from "lucide-react";
import { BACKEND_URL } from "../../lib/api";
import ListingImage from "../../components/ListingImage";

const PropertyMap = dynamic(() => import("../../components/PropertyMap"), { ssr: false });

const CITY_CENTERS: Record<string, [number, number]> = {
  Dublin: [53.3498, -6.2603],
  Cork:   [51.8985, -8.4756],
  Galway: [53.2707, -9.0568],
};

const PRICE_RANGES = [
  { label: "All prices",        min: 0,    max: Infinity },
  { label: "Under €1,400",      min: 0,    max: 1400     },
  { label: "€1,400 – €1,800",   min: 1400, max: 1800     },
  { label: "€1,800 – €2,200",   min: 1800, max: 2200     },
  { label: "Over €2,200",       min: 2200, max: Infinity  },
];

export default function MapPage() {
  const [listings, setListings]   = useState<any[]>([]);
  const [luasStops, setLuasStops] = useState<any[]>([]);
  const [loading, setLoading]     = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [city, setCity]           = useState("Dublin");
  const [priceFilter, setPriceFilter] = useState(0);
  const [bedsFilter, setBedsFilter]   = useState(0);
  const [showLuas, setShowLuas]   = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [scrapeMode, setScrapeMode] = useState("unknown");

  useEffect(() => {
    Promise.all([
      fetch(`${BACKEND_URL}/api/v1/listings?limit=40`).then(r => r.json()).catch(() => ({ listings: [] })),
      fetch(`${BACKEND_URL}/api/v1/luas_stops`).then(r => r.json()).catch(() => ({ stops: [] })),
    ]).then(([listData, luasData]) => {
      setListings(listData.listings || []);
      setScrapeMode(listData.scrape_status?.mode || "unknown");
      setLuasStops(luasData.stops || []);
      setLoading(false);
    });
  }, []);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await fetch(`${BACKEND_URL}/api/v1/scrape?limit=40`, { method: "POST" });
      setTimeout(async () => {
        const data = await fetch(`${BACKEND_URL}/api/v1/listings?limit=40`).then(r => r.json()).catch(() => ({ listings: [] }));
        setListings(data.listings || []);
        setScrapeMode(data.scrape_status?.mode || "unknown");
        setRefreshing(false);
      }, 5000);
    } catch { setRefreshing(false); }
  };

  const range = PRICE_RANGES[priceFilter];
  const filtered = listings.filter(l => {
    const inCity  = l.location.toLowerCase().includes(city.toLowerCase());
    const inPrice = l.price >= range.min && l.price <= range.max;
    const inBeds  = bedsFilter === 0 || l.bedrooms === bedsFilter;
    return inCity && inPrice && inBeds;
  });

  const center   = CITY_CENTERS[city] || CITY_CENTERS.Dublin;
  const stops    = showLuas ? luasStops : [];
  const avgPrice = filtered.length ? Math.round(filtered.reduce((s, l) => s + l.price, 0) / filtered.length) : 0;
  const goodDeals  = filtered.filter(l => l.price_verdict?.verdict === "Good Deal").length;
  const peakListing = filtered.length
    ? filtered.reduce((max, current) => (current.price > max.price ? current : max), filtered[0])
    : null;

  return (
    <div className="h-screen flex flex-col bg-background text-foreground overflow-hidden">

      {/* Top bar */}
      <header className="shrink-0 border-b border-emerald-900/10 bg-background/80 backdrop-blur-xl z-20">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-2.5">
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <Link href="/" className="inline-flex items-center gap-2 text-sm text-emerald-200 hover:text-white transition-colors group">
              <ChevronLeft size={15} className="group-hover:-translate-x-0.5 transition-transform" /> Dashboard
            </Link>
            <div className="w-px h-4 bg-emerald-900/15" />
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <MapPin size={15} className="text-emerald-600" /> Property Map
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3 justify-end">
            {/* City toggle */}
            <div className="flex items-center gap-1 bg-emerald-900/20 border border-emerald-900/15 rounded-xl p-1">
              {Object.keys(CITY_CENTERS).map(c => (
                <button key={c} onClick={() => setCity(c)}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${city === c ? "bg-emerald-600 text-white" : "text-emerald-100/70 hover:text-white"}`}>
                  {c}
                </button>
              ))}
            </div>

            {/* Luas toggle */}
            <button onClick={() => setShowLuas(v => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${showLuas ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-700" : "border-emerald-900/20 text-emerald-100/70 hover:text-white"}`}>
              <Train size={12} /> Luas
            </button>

            <button onClick={handleRefresh} disabled={refreshing}
              className="inline-flex items-center gap-2 text-sm text-emerald-100/70 hover:text-white border border-emerald-900/15 hover:border-emerald-900/30 px-4 py-1.5 rounded-xl transition-all bg-emerald-900/20">
              {refreshing ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
              Refresh
            </button>
            <span className={`text-[11px] px-2 py-1 rounded-lg border ${
              scrapeMode.startsWith("live")
                ? "text-emerald-700 border-emerald-500/35 bg-emerald-500/15"
                : scrapeMode === "fallback"
                  ? "text-orange-700 border-orange-500/30 bg-orange-500/15"
                  : "text-emerald-100/70 border-emerald-900/15 bg-emerald-900/20"
            }`}>
              {scrapeMode.startsWith("live") ? "Live scrape" : scrapeMode === "fallback" ? "Fallback data" : "Scrape unknown"}
            </span>
          </div>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden flex-col lg:flex-row">

        {/* Sidebar */}
        <aside className="w-full lg:w-80 lg:shrink-0 border-b lg:border-b-0 lg:border-r border-emerald-900/10 flex flex-col overflow-hidden bg-background/70 backdrop-blur-xl h-[46vh] lg:h-auto">

          {/* Filters */}
          <div className="p-5 border-b border-white/6 space-y-5">
            {/* Price */}
            <div>
              <label className="text-[11px] uppercase tracking-widest text-emerald-100/70 block mb-2.5">Price range</label>
              <div className="space-y-1.5">
                {PRICE_RANGES.map((r, i) => (
                  <button key={i} onClick={() => setPriceFilter(i)}
                    className={`w-full text-left px-3 py-2 rounded-xl text-sm transition-colors ${priceFilter === i ? "bg-emerald-500/18 border border-emerald-500/35 text-emerald-800" : "text-emerald-100/70 hover:text-white hover:bg-emerald-500/8"}`}>
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Beds */}
            <div>
              <label className="text-[11px] uppercase tracking-widest text-emerald-100/70 block mb-2.5">Bedrooms</label>
              <div className="flex gap-2">
                {[0, 1, 2, 3].map(b => (
                  <button key={b} onClick={() => setBedsFilter(b)}
                    className={`flex-1 py-2 rounded-xl text-sm font-medium border transition-colors ${bedsFilter === b ? "bg-emerald-500/18 border-emerald-500/35 text-emerald-800" : "border-emerald-900/15 text-emerald-100/70 hover:text-white"}`}>
                    {b === 0 ? "Any" : `${b}+`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Stats */}
          <div className="p-5 border-b border-emerald-900/10 grid grid-cols-2 gap-3">
            <MiniStat icon={<BarChart3 size={13} />} label="Avg price" value={`€${avgPrice.toLocaleString()}`} color="text-white" />
            <MiniStat icon={<Search size={13} />} label="Listed" value={String(filtered.length)} color="text-white" />
            <MiniStat icon={<TrendingUp size={13} />} label="Good deals" value={String(goodDeals)} color="text-emerald-400" />
            <MiniStat icon={<MapPin size={13} />} label="Peak zone" value={peakListing ? peakListing.location : "N/A"} color="text-orange-400" />
          </div>

          {/* Listing cards */}
          <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
            {loading ? (
              <div className="space-y-3 mt-2">
                {[1,2,3,4].map(i => (
                  <div key={i} className="rounded-xl overflow-hidden border border-white/5">
                    <div className="skeleton h-28 w-full" />
                    <div className="p-4 space-y-2">
                      <div className="skeleton h-3 w-3/4" />
                      <div className="skeleton h-3 w-1/2" />
                    </div>
                  </div>
                ))}
              </div>
            ) : filtered.length === 0 ? (
              <p className="text-emerald-200 text-sm text-center py-10">No listings match these filters.</p>
            ) : filtered.map(l => {
              const v = l.price_verdict?.verdict || "Fair";
              const vc = v === "Good Deal" ? "text-emerald-400" : v === "Overpriced" ? "text-red-400" : "text-blue-400";
              const isSelected = selectedId === l.id;
              return (
                <div
                  key={l.id}
                  onClick={() => setSelectedId(isSelected ? null : l.id)}
                  className={`glass rounded-xl overflow-hidden border transition-all cursor-pointer group ${isSelected ? "border-emerald-500/50 bg-emerald-500/8" : "border-emerald-900/10 hover:border-emerald-500/35"}`}
                >
                  <ListingImage
                    src={l.image}
                    alt={l.title || "Rental listing"}
                    seed={l.id}
                    className="h-32 w-full"
                    imgClassName="transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                  <div className="p-3.5">
                    <p className="text-xs text-emerald-300 mb-1 truncate">{l.location}</p>
                    <p className="text-sm font-medium text-white leading-snug mb-2 line-clamp-2">{l.title}</p>
                    {l.reddit_summary && (
                      <p className="text-[11px] text-emerald-300/90 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-2 py-1 mb-2 line-clamp-2">
                        {l.reddit_summary}
                      </p>
                    )}
                    <div className="flex items-center justify-between">
                      <span className="text-base font-bold text-white">€{l.price.toLocaleString()}</span>
                      <span className={`text-xs font-semibold ${vc}`}>{v}</span>
                    </div>
                    <div className="flex items-center gap-3 mt-2">
                      <span className="text-[11px] text-emerald-200 flex items-center gap-1"><BedDouble size={10} />{l.bedrooms}</span>
                      <span className="text-[11px] text-emerald-200 flex items-center gap-1"><Bath size={10} />{l.bathrooms}</span>
                      <div className="ml-auto flex gap-2">
                        <button onClick={e => { e.stopPropagation(); window.location.href = `/apply?listing_id=${l.id}`; }}
                          className="text-[11px] text-emerald-700 hover:text-emerald-900 transition-colors">Apply →</button>
                        {l.source_url && (
                          <button onClick={e => { e.stopPropagation(); window.open(l.source_url, "_blank"); }}
                            className="text-[11px] text-emerald-100/70 hover:text-white transition-colors">Daft ↗</button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* Map */}
        <main className="flex-1 relative min-h-[54vh] lg:min-h-0">
          {loading ? (
            <div className="h-full flex items-center justify-center">
              <div className="text-center space-y-3">
                <Loader2 size={36} className="mx-auto text-blue-400 animate-spin" />
                <p className="text-emerald-300 text-sm">Loading map data…</p>
              </div>
            </div>
          ) : (
            <PropertyMap
              listings={filtered}
              luasStops={stops}
              center={center}
              zoom={city === "Dublin" ? 12 : 13}
              city={city}
            />
          )}
        </main>
      </div>
    </div>
  );
}

function MiniStat({ icon, label, value, color }: { icon: React.ReactNode; label: string; value: string; color: string }) {
  return (
    <div className="glass rounded-xl p-3.5 border border-emerald-900/10">
      <div className="flex items-center gap-1.5 text-emerald-100/70 mb-1.5 text-[11px]">{icon}{label}</div>
      <p className={`text-sm font-bold leading-tight break-words line-clamp-2 ${color}`}>{value}</p>
    </div>
  );
}
