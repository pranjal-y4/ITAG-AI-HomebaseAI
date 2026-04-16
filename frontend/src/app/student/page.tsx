"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  GraduationCap, ChevronLeft, MapPin, RefreshCw, TrendingUp,
  Phone, ExternalLink, Calendar, Sparkles, Loader2,
} from "lucide-react";
import { BACKEND_URL } from "../../lib/api";
import ListingImage from "../../components/ListingImage";

const CITIES = ["All", "Dublin", "Cork", "Galway", "Limerick", "Kildare"];
const PRICE_RANGES = [
  { label: "All prices", min: 0, max: Infinity },
  { label: "Under €600", min: 0, max: 600 },
  { label: "€600–€800", min: 600, max: 800 },
  { label: "€800–€1,000", min: 800, max: 1000 },
  { label: "Over €1,000", min: 1000, max: Infinity },
];
const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

export default function StudentPage() {
  const [listings, setListings] = useState<any[]>([]);
  const [universities, setUniversities] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [scraping, setScraping] = useState(false);
  const [sourceMode, setSourceMode] = useState("unknown");

  // Filters
  const [city, setCity] = useState("All");
  const [priceRange, setPriceRange] = useState(0);
  const [uniFilter, setUniFilter] = useState("All");

  // Price prediction
  const [predArea, setPredArea] = useState("Dublin 2");
  const [predMonth, setPredMonth] = useState(new Date().getMonth() + 1);
  const [predYear, setPredYear] = useState(new Date().getFullYear());
  const [predLoading, setPredLoading] = useState(false);
  const [prediction, setPrediction] = useState<any>(null);

  useEffect(() => {
    Promise.all([
      fetch(`${BACKEND_URL}/api/v1/student/listings?limit=40`).then(r => r.json()).catch(() => ({ listings: [] })),
      fetch(`${BACKEND_URL}/api/v1/student/universities`).then(r => r.json()).catch(() => ({ universities: [] })),
    ]).then(([listData, uniData]) => {
      setListings(listData.listings || []);
      setSourceMode(listData.source_mode || "unknown");
      setUniversities(uniData.universities || []);
      setLoading(false);
    });
  }, []);

  const handleScrape = async () => {
    setScraping(true);
    await fetch(`${BACKEND_URL}/api/v1/student/scrape?limit=40`, { method: "POST" });
    setTimeout(async () => {
      const data = await fetch(`${BACKEND_URL}/api/v1/student/listings?limit=40`).then(r => r.json()).catch(() => ({ listings: [] }));
      setListings(data.listings || []);
      setSourceMode(data.source_mode || "unknown");
      setScraping(false);
    }, 5000);
  };

  const handlePredict = async () => {
    setPredLoading(true);
    setPrediction(null);
    try {
      const res = await fetch(`${BACKEND_URL}/api/v1/student/predict`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ area: predArea, beds: 1, month: predMonth, year: predYear, is_student: true }),
      });
      setPrediction(await res.json());
    } catch { /* silent */ }
    setPredLoading(false);
  };

  // Filtered listings
  const range = PRICE_RANGES[priceRange];
  const uniList = ["All", ...universities.map((u: any) => u.name)];
  const filtered = listings.filter(l => {
    const inCity = city === "All" || l.location.toLowerCase().includes(city.toLowerCase());
    const inPrice = l.price >= range.min && l.price <= range.max;
    const inUni = uniFilter === "All" || (l.nearby_universities || []).some((u: string) => u === uniFilter);
    return inCity && inPrice && inUni;
  });

  const avgPrice = filtered.length
    ? Math.round(filtered.reduce((s: number, l: any) => s + l.price, 0) / filtered.length)
    : 0;

  const scrapedAt = listings[0] ? "Auto-refreshed every 24 hours" : "Loading...";

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-40 -right-40 w-[500px] h-[500px] bg-purple-600/8 rounded-full blur-[100px]" />
        <div className="absolute bottom-0 left-1/4 w-[400px] h-[400px] bg-blue-600/6 rounded-full blur-[100px]" />
      </div>

      <div className="relative max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:gap-5 lg:flex-row lg:items-start lg:justify-between fade-up">
          <div className="space-y-2">
            <div className="flex items-center gap-2 mb-2">
              <Link href="/" className="inline-flex items-center gap-2 text-sm text-emerald-300/80 hover:text-white transition-colors group">
                <ChevronLeft size={15} className="group-hover:-translate-x-0.5 transition-transform" /> Dashboard
              </Link>
              <span className="text-emerald-600/40 text-sm">/</span>
              <span className="text-sm font-medium text-white">Student Housing</span>
            </div>
            <h1 className="text-3xl font-bold text-white flex items-center gap-2">
              <GraduationCap className="text-purple-400" size={26} /> Student Accommodation
            </h1>
            <p className="text-sm text-emerald-300 leading-relaxed">{scrapedAt} · Source: daft.ie/student-accommodation</p>
          </div>
          <button
            onClick={handleScrape}
            disabled={scraping}
            className="inline-flex items-center justify-center gap-2 text-sm bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-white px-4 py-2.5 rounded-xl transition-all shadow-lg shadow-purple-900/30 shrink-0 w-full sm:w-auto"
          >
            {scraping ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
            {scraping ? "Scraping…" : "Refresh"}
          </button>
          <span className={`inline-flex items-center justify-center px-3 py-2 rounded-xl text-xs border ${
            sourceMode === "live"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
              : sourceMode === "fallback"
                ? "bg-orange-500/10 border-orange-500/30 text-orange-300"
                : "border-white/12 text-emerald-300"
          }`}>
            {sourceMode === "live" ? "Live student data" : sourceMode === "fallback" ? "Fallback student data" : "Student data status"}
          </span>
        </div>

        {/* Stats row */}
        {!loading && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5 fade-up fade-up-delay-1">
            <StatCard label="Listings found" value={String(filtered.length)} color="text-white" />
            <StatCard label="Avg price / mo" value={`€${avgPrice}`} color="text-purple-400" />
            <StatCard label="Bills included" value={String(filtered.filter(l => l.features?.includes("bills included")).length)} color="text-emerald-400" />
            <StatCard label="Near university" value={String(filtered.filter(l => (l.nearby_universities || []).length > 0).length)} color="text-blue-400" />
          </div>
        )}

        {/* Filters */}
        <div className="glass rounded-2xl p-4 sm:p-5 border border-white/7 grid gap-4 sm:grid-cols-3 items-end fade-up fade-up-delay-2">
          <div className="sm:col-span-2">
            <label className="text-[11px] uppercase tracking-wider text-emerald-300 block mb-1.5">City</label>
            <div className="flex gap-1.5 flex-wrap">
              {CITIES.map(c => (
                <button key={c} onClick={() => setCity(c)}
                  className={`px-3 py-1.5 rounded-full text-xs border transition-colors font-medium ${city === c ? "bg-purple-600 border-purple-500 text-white" : "border-white/10 text-zinc-400 hover:border-white/25 hover:text-zinc-300"}`}>
                  {c}
                </button>
              ))}
            </div>
          </div>
          <div className="min-w-0">
            <label className="text-[11px] uppercase tracking-wider text-emerald-300 block mb-1.5">Price</label>
            <select value={priceRange} onChange={e => setPriceRange(Number(e.target.value))}
              className="input-dark py-1.5 text-xs">
              {PRICE_RANGES.map((r, i) => <option key={i} value={i} className="bg-zinc-900">{r.label}</option>)}
            </select>
          </div>
          <div className="min-w-0">
            <label className="text-[11px] uppercase tracking-wider text-emerald-300 block mb-1.5">University</label>
            <select value={uniFilter} onChange={e => setUniFilter(e.target.value)}
              className="input-dark py-1.5 text-xs w-full">
              {uniList.map(u => <option key={u} value={u} className="bg-zinc-900">{u === "All" ? "All universities" : u}</option>)}
            </select>
          </div>
        </div>

        <div className="grid lg:grid-cols-[1fr_360px] gap-7">
          {/* Listings grid */}
          <div>
            <h2 className="text-sm font-semibold mb-4 text-emerald-300/80">{filtered.length} student listings</h2>
            {loading ? (
              <div className="glass rounded-2xl p-16 text-center text-emerald-300/70 text-sm animate-pulse">Loading listings from Daft.ie…</div>
            ) : filtered.length === 0 ? (
              <div className="glass rounded-2xl p-16 text-center text-emerald-300/70 text-sm">No listings match your filters.</div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {filtered.map(l => (
                  <motion.div key={l.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                    className="glass-hover rounded-2xl overflow-hidden border border-emerald-500/18 group h-full">
                    <div className="relative h-44">
                      <ListingImage
                        src={l.image}
                        alt={l.title || "Student listing"}
                        seed={l.id}
                        className="h-full w-full"
                        imgClassName="transition-transform duration-500 group-hover:scale-[1.03]"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/15 to-transparent" />
                      <div className="absolute bottom-2 left-3">
                        <span className="text-white font-bold text-xl">€{l.price}</span>
                        <span className="text-zinc-300 text-xs ml-1">/mo</span>
                      </div>
                      <div className="absolute top-2 right-2">
                        <span className="text-[10px] bg-purple-600/90 text-white px-2 py-0.5 rounded-full">{l.type}</span>
                      </div>
                    </div>
                    <div className="p-4 sm:p-5 space-y-3">
                      <div>
                        <h3 className="font-semibold text-white text-[15px] leading-snug">{l.title}</h3>
                        <p className="text-xs text-emerald-300/70 flex items-center gap-1 mt-1">
                          <MapPin size={10} /> {l.location}
                        </p>
                      </div>
                      <p className="text-xs text-emerald-200/70 leading-relaxed line-clamp-3">{l.description}</p>

                      {l.reddit_summary && (
                        <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/8 px-3 py-2.5">
                          <p className="text-[10px] uppercase tracking-wider text-emerald-300 font-semibold mb-1">
                            Reddit renter signal · {l.reddit_sentiment || "Mixed"}
                          </p>
                          <p className="text-[11px] text-zinc-300 leading-relaxed line-clamp-3">{l.reddit_summary}</p>
                        </div>
                      )}

                      {/* Nearby universities */}
                      {l.nearby_universities?.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {l.nearby_universities.map((u: string) => (
                            <span key={u} className="text-[10px] bg-purple-500/10 text-purple-300 border border-purple-500/20 px-2 py-0.5 rounded-full leading-relaxed">
                              <GraduationCap size={8} className="inline mr-0.5" />{u.split("(")[1]?.replace(")", "") || u.split(" ")[0]}
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Features */}
                      <div className="flex flex-wrap gap-1.5">
                        {(l.features || []).slice(0, 4).map((f: string) => (
                          <span key={f} className="text-[10px] bg-white/5 text-zinc-400 px-2 py-0.5 rounded-full border border-white/10">{f}</span>
                        ))}
                      </div>

                      {/* Duration + contact */}
                      <div className="flex items-center justify-between pt-2 border-t border-emerald-500/12">
                        <span className="text-xs text-emerald-300 flex items-center gap-1">
                          <Calendar size={10} /> {l.duration}
                        </span>
                        <div className="flex items-center gap-2">
                          {l.contact?.phone !== "Not confirmed" ? (
                            <span className="text-[10px] text-emerald-400 flex items-center gap-0.5">
                              <Phone size={9} /> {l.contact.phone}
                            </span>
                          ) : (
                            <span className="text-[10px] text-emerald-400 flex items-center gap-0.5">
                              <Phone size={9} /> Not confirmed
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex gap-2 pt-1.5">
                        <Link href={`/apply?listing_id=${l.id}`}
                          className="flex-1 text-center text-xs bg-purple-600 hover:bg-purple-500 text-white py-2 rounded-xl transition-colors font-medium">
                          Apply
                        </Link>
                        <a href={l.source_url} target="_blank" rel="noopener noreferrer"
                          className="flex items-center gap-1 text-xs bg-emerald-900/30 hover:bg-emerald-500/15 text-emerald-300 px-3 py-2 rounded-xl transition-colors border border-emerald-500/20">
                          <ExternalLink size={11} /> Daft.ie
                        </a>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </div>

          {/* Sidebar: price prediction + universities */}
          <div className="space-y-5">
            {/* Price prediction panel */}
            <div className="glass rounded-2xl p-5 border border-emerald-500/20">
              <h3 className="font-semibold flex items-center gap-2 mb-4">
                <TrendingUp size={16} className="text-blue-400" /> Price Prediction
              </h3>
              <div className="space-y-3">
                <div>
                  <label className="text-xs text-emerald-300 block mb-1">Area</label>
                  <input value={predArea} onChange={e => setPredArea(e.target.value)}
                    placeholder="e.g. Dublin 2, Cork City"
                    className="w-full bg-emerald-950/60 border border-emerald-500/25 rounded-xl px-3 py-2 text-sm text-white outline-none focus:border-purple-400 transition-colors" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs text-emerald-300 block mb-1">Month</label>
                    <select value={predMonth} onChange={e => setPredMonth(Number(e.target.value))}
                      className="w-full bg-emerald-950/60 border border-emerald-500/25 rounded-xl px-3 py-2 text-sm text-white">
                      {MONTHS.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-emerald-300 block mb-1">Year</label>
                    <select value={predYear} onChange={e => setPredYear(Number(e.target.value))}
                      className="w-full bg-emerald-950/60 border border-emerald-500/25 rounded-xl px-3 py-2 text-sm text-white">
                      {[2026, 2027, 2028].map(y => <option key={y} value={y}>{y}</option>)}
                    </select>
                  </div>
                </div>
                <button onClick={handlePredict} disabled={predLoading}
                  className="w-full inline-flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-medium py-2.5 rounded-xl transition-colors">
                  {predLoading ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                  Predict price
                </button>
              </div>

              <AnimatePresence>
                {prediction && (
                  <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                    className="mt-4 space-y-3 border-t border-emerald-500/15 pt-4">
                    <div className="flex items-end justify-between">
                      <div>
                        <p className="text-xs text-emerald-300">Predicted rent</p>
                        <p className="text-3xl font-bold text-white">
                          €{prediction.predicted?.toLocaleString() ?? "N/A"}
                        </p>
                        <p className="text-xs text-emerald-300">per month · {MONTHS[(predMonth || 1) - 1]} {predYear}</p>
                      </div>
                      <span className={`text-xs px-2 py-1 rounded-full border font-medium ${
                        prediction.confidence === "high" ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/20"
                        : prediction.confidence === "medium" ? "bg-orange-500/10 text-orange-300 border-orange-500/20"
                        : "bg-zinc-800 text-zinc-400 border-zinc-700"}`}>
                        {prediction.confidence} confidence
                      </span>
                    </div>

                    {/* Mini bar chart */}
                    {prediction.annual_history && Object.keys(prediction.annual_history).length > 0 && (
                      <div>
                        <p className="text-xs text-emerald-300 mb-2">Historical trend</p>
                        <div className="flex items-end gap-1 h-16">
                          {Object.entries(prediction.annual_history as Record<string, number>).slice(-6).map(([yr, pr]) => {
                            const max = Math.max(...Object.values(prediction.annual_history as Record<string, number>));
                            const h = Math.round((Number(pr) / max) * 100);
                            return (
                              <div key={yr} className="flex-1 flex flex-col items-center gap-0.5">
                                <div className="w-full bg-blue-500/60 rounded-sm" style={{ height: `${h}%` }} />
                                <span className="text-[9px] text-emerald-200">{yr}</span>
                              </div>
                            );
                          })}
                          <div className="flex-1 flex flex-col items-center gap-0.5">
                            <div className="w-full bg-purple-500/80 rounded-sm border border-purple-400 border-dashed"
                              style={{ height: `${Math.round((prediction.predicted / Math.max(...Object.values(prediction.annual_history as Record<string, number>), prediction.predicted)) * 100)}%` }} />
                            <span className="text-[9px] text-purple-400">{predYear}</span>
                          </div>
                        </div>
                      </div>
                    )}

                    {prediction.seasonal_factor && (
                      <div className="text-xs text-emerald-200/75 bg-emerald-900/30 rounded-xl p-3 border border-emerald-500/15">
                        <p>Seasonal adjustment: <span className="text-white font-medium">{((prediction.seasonal_factor - 1) * 100).toFixed(0)}%</span></p>
                        {prediction.events?.length > 0 && (
                          <p className="mt-1 text-orange-300">⚡ Uplift events: {prediction.events.join(", ")}</p>
                        )}
                        {prediction.student_market_avg && (
                          <p className="mt-1">Student market avg (live): <span className="text-purple-300 font-medium">€{prediction.student_market_avg}/mo</span></p>
                        )}
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Universities list */}
            <div className="glass rounded-2xl p-5 border border-emerald-500/20">
              <h3 className="text-sm font-semibold flex items-center gap-2 mb-3 text-white">
                <GraduationCap size={15} className="text-purple-400" /> Irish Universities
              </h3>
              <div className="space-y-1.5 max-h-64 overflow-y-auto">
                {universities.map((u: any) => (
                  <button key={u.name} onClick={() => setUniFilter(uniFilter === u.name ? "All" : u.name)}
                    className={`w-full text-left text-xs p-2.5 rounded-xl border transition-colors ${uniFilter === u.name ? "bg-purple-500/10 border-purple-500/30 text-purple-200" : "border-white/5 text-emerald-300 hover:border-white/15 hover:text-zinc-300"}`}>
                    <p className="font-medium">{u.name}</p>
                    <p className="text-emerald-200 mt-0.5">{u.city}</p>
                  </button>
                ))}
              </div>
            </div>

            {/* Scrape status */}
            <div className="glass rounded-2xl p-4 border border-emerald-500/20 text-xs text-emerald-300/80 space-y-1">
              <p className="font-medium text-emerald-400 text-[11px] uppercase tracking-wider">Auto-scrape schedule</p>
              <p>Daft.ie rental — every 24 hours</p>
              <p>Student accommodation — every 24 hours</p>
              <p className="text-emerald-400 mt-1.5">Next run: ~{Math.round((24 - new Date().getHours()) % 24)}h from now</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="glass rounded-2xl p-4 border border-white/7">
      <p className="text-[10px] uppercase tracking-widest text-emerald-200">{label}</p>
      <p className={`text-2xl font-bold mt-1 ${color}`}>{value}</p>
    </div>
  );
}
