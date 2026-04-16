"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronLeft, TrendingUp, MessageSquare, Sparkles, ExternalLink, BarChart2, Loader2 } from "lucide-react";
import { BACKEND_URL } from "../../lib/api";

const YEARS = [2020, 2021, 2022, 2023, 2024, 2025, 2026];

type ReportBlock =
  | { type: "section"; heading: string; body?: string }
  | { type: "list"; items: string[] }
  | { type: "paragraph"; text: string };

function parseAiReport(report: string): ReportBlock[] {
  if (!report || !report.trim()) return [];

  const lines = report
    .replace(/\r/g, "")
    .split("\n")
    .filter((line) => line.trim() !== "```" && !line.trim().startsWith("```"));
  const blocks: ReportBlock[] = [];
  let paragraph: string[] = [];

  const flushParagraph = () => {
    if (!paragraph.length) return;
    blocks.push({ type: "paragraph", text: paragraph.join("\n").trim() });
    paragraph = [];
  };

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    const line = raw.trim();
    if (!line) {
      flushParagraph();
      continue;
    }

    const markdownHeading = line.match(/^#{1,6}\s+(.+)$/);
    if (markdownHeading) {
      flushParagraph();
      blocks.push({ type: "section", heading: markdownHeading[1].trim() });
      continue;
    }

    if (/^[-*•]\s+/.test(line)) {
      flushParagraph();
      const items: string[] = [];
      let j = i;
      while (j < lines.length) {
        const bullet = lines[j].trim();
        if (!/^[-*•]\s+/.test(bullet)) break;
        items.push(bullet.replace(/^[-*•]\s+/, "").trim());
        j += 1;
      }
      if (items.length) blocks.push({ type: "list", items });
      i = j - 1;
      continue;
    }

    const numberedHeading = line.match(/^\d+[\.\)]\s+([^:]+):\s*(.*)$/);
    if (numberedHeading) {
      flushParagraph();
      blocks.push({
        type: "section",
        heading: numberedHeading[1].trim(),
        body: numberedHeading[2].trim() || undefined,
      });
      continue;
    }

    const numberedOnlyHeading = line.match(/^\d+[\.\)]\s+(.+)$/);
    if (numberedOnlyHeading && numberedOnlyHeading[1].trim().length > 3) {
      flushParagraph();
      blocks.push({ type: "section", heading: numberedOnlyHeading[1].trim() });
      continue;
    }

    const emphasizedHeading = line.match(/^\*\*([^*]+)\*\*:?\s*(.*)$/);
    if (emphasizedHeading) {
      flushParagraph();
      blocks.push({
        type: "section",
        heading: emphasizedHeading[1].trim(),
        body: emphasizedHeading[2].trim() || undefined,
      });
      continue;
    }

    const upperHeading = line.match(/^([A-Z][A-Z\s&/-]{3,}):\s*(.*)$/);
    if (upperHeading) {
      flushParagraph();
      blocks.push({
        type: "section",
        heading: upperHeading[1].trim(),
        body: upperHeading[2].trim() || undefined,
      });
      continue;
    }

    paragraph.push(line);
  }

  flushParagraph();
  return blocks;
}

function ResearchPageInner() {
  const searchParams = useSearchParams();
  const initializedFromUrl = useRef(false);
  const [location, setLocation] = useState("Dublin 2");
  const [price, setPrice] = useState(1850);
  const [bedrooms, setBedrooms] = useState(2);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const runResearch = async (payload?: { location?: string; price?: number; bedrooms?: number }) => {
    const nextLocation = payload?.location ?? location;
    const nextPrice = payload?.price ?? price;
    const nextBedrooms = payload?.bedrooms ?? bedrooms;

    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch(`${BACKEND_URL}/api/v1/ai/market_research`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          location: nextLocation,
          price: nextPrice,
          bedrooms: nextBedrooms,
          query: nextLocation,
        }),
      });
      if (!res.ok) throw new Error("Research failed");
      setResult(await res.json());
    } catch {
      setError("Failed to generate report. Make sure the backend is running.");
    } finally {
      setLoading(false);
    }
  };

  const handleResearch = async () => {
    await runResearch();
  };

  useEffect(() => {
    if (initializedFromUrl.current) return;
    initializedFromUrl.current = true;

    const qpLocation = searchParams.get("location");
    const qpPrice = Number(searchParams.get("price"));
    const qpBeds = Number(searchParams.get("beds"));

    const nextLocation = qpLocation?.trim() || location;
    const nextPrice = Number.isFinite(qpPrice) && qpPrice > 0 ? qpPrice : price;
    const nextBeds = Number.isFinite(qpBeds) && qpBeds > 0 ? qpBeds : bedrooms;

    if (qpLocation) setLocation(nextLocation);
    if (Number.isFinite(qpPrice) && qpPrice > 0) setPrice(nextPrice);
    if (Number.isFinite(qpBeds) && qpBeds > 0) setBedrooms(nextBeds);

    if (qpLocation || (Number.isFinite(qpPrice) && qpPrice > 0) || (Number.isFinite(qpBeds) && qpBeds > 0)) {
      void runResearch({ location: nextLocation, price: nextPrice, bedrooms: nextBeds });
    }
  }, [searchParams]);

  const historyEntries = result
    ? YEARS.filter((y) => result.price_history?.[y]).map((y) => ({
        year: y,
        price: result.price_history[y],
      }))
    : [];

  const maxPrice = historyEntries.length ? Math.max(...historyEntries.map((e) => e.price)) : 1;
  const reportBlocks = useMemo(() => parseAiReport(result?.ai_report || ""), [result?.ai_report]);
  const yoyPair = historyEntries.length >= 2
    ? [historyEntries[historyEntries.length - 2]?.year, historyEntries[historyEntries.length - 1]?.year]
    : [2024, 2025];

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-40 left-1/3 w-[500px] h-[500px] bg-orange-600/8 rounded-full blur-[100px]" />
        <div className="absolute bottom-0 -right-40 w-[400px] h-[400px] bg-blue-600/8 rounded-full blur-[100px]" />
      </div>
      <div className="relative max-w-5xl mx-auto px-6 py-10 space-y-6">

        <div className="fade-up">
          <div className="flex items-center gap-2 mb-4">
            <Link href="/" className="inline-flex items-center gap-2 text-sm text-emerald-300/80 hover:text-white transition-colors group">
              <ChevronLeft size={15} className="group-hover:-translate-x-0.5 transition-transform" /> Dashboard
            </Link>
            <span className="text-emerald-600/40 text-sm">/</span>
            <span className="text-sm font-medium text-white">Market Research</span>
          </div>
          <h1 className="text-3xl font-bold text-white flex items-center gap-3">
            <TrendingUp className="text-orange-400" size={26} /> Market Research
          </h1>
          <p className="text-emerald-300/80 mt-1 text-sm max-w-2xl">
            Price history, Reddit sentiment from locals, and a ready-to-send email — all grounded in RTB data.
          </p>
        </div>

        {/* Input panel */}
        <div className="glass rounded-2xl p-5 border border-white/7 grid gap-4 sm:grid-cols-4 fade-up fade-up-delay-1">
          <div className="sm:col-span-2">
            <label className="text-[11px] uppercase tracking-wider text-emerald-300 block mb-1.5">Location</label>
            <input
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g. Dublin 2, Rathmines, Cork City"
              className="input-dark"
            />
          </div>
          <div>
            <label className="text-[11px] uppercase tracking-wider text-emerald-300 block mb-1.5">Listed price (€/mo)</label>
            <input
              type="number"
              value={price}
              onChange={(e) => setPrice(Number(e.target.value))}
              className="input-dark"
            />
          </div>
          <div>
            <label className="text-[11px] uppercase tracking-wider text-emerald-300 block mb-1.5">Bedrooms</label>
            <select
              value={bedrooms}
              onChange={(e) => setBedrooms(Number(e.target.value))}
              className="input-dark"
            >
              {[1, 2, 3, 4].map((b) => <option key={b} value={b} className="bg-zinc-900">{b} bed</option>)}
            </select>
          </div>
          <div className="sm:col-span-4">
            <button
              onClick={handleResearch}
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 bg-gradient-to-r from-orange-600 to-orange-500 hover:from-orange-500 hover:to-orange-400 disabled:opacity-40 text-white font-semibold py-3 rounded-xl transition-all text-sm shadow-lg shadow-orange-900/30"
            >
              {loading ? <><Loader2 size={16} className="animate-spin" /> Generating report…</> : <><Sparkles size={16} /> Generate Market Report</>}
            </button>
          </div>
        </div>

        {error && <div className="rounded-2xl border border-red-500/25 bg-red-500/10 px-5 py-4 text-sm text-red-300">{error}</div>}

        <AnimatePresence>
          {result && (
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">

              {/* Price history chart */}
              <div className="glass rounded-2xl p-5 border border-white/7">
                <h2 className="text-base font-semibold mb-1 flex items-center gap-2">
                  <BarChart2 className="text-blue-400" size={18} /> RTB Rent History — {location}
                </h2>
                {result.yoy_change_pct !== null && result.yoy_change_pct !== undefined && (
                  <p className="text-sm text-emerald-300/70 mb-4">
                    Year-on-year change ({yoyPair[0]}→{yoyPair[1]}):
                    <span className={`ml-2 font-bold ${result.yoy_change_pct > 0 ? "text-red-400" : "text-emerald-400"}`}>
                      {result.yoy_change_pct > 0 ? "+" : ""}{result.yoy_change_pct}%
                    </span>
                  </p>
                )}
                {historyEntries.length > 0 ? (
                  <div className="flex items-end gap-3 h-40">
                    {historyEntries.map((entry) => {
                      const height = Math.round((entry.price / maxPrice) * 100);
                      const isCurrent = entry.year === 2025;
                      const isListed = entry.year === 2026;
                      return (
                        <div key={entry.year} className="flex-1 flex flex-col items-center gap-1">
                          <span className="text-xs text-emerald-300/80">€{entry.price}</span>
                          <div
                            className={`w-full rounded-t-lg transition-all ${isCurrent ? "bg-blue-500" : isListed ? "bg-purple-500" : "bg-emerald-800/60"}`}
                            style={{ height: `${height}%` }}
                          />
                          <span className={`text-[10px] ${isCurrent ? "text-blue-400 font-bold" : "text-emerald-400"}`}>{entry.year}</span>
                        </div>
                      );
                    })}
                    {price > 0 && (
                      <div className="flex-1 flex flex-col items-center gap-1">
                        <span className="text-xs text-purple-300">€{price}</span>
                        <div
                          className="w-full rounded-t-lg bg-purple-500/60 border border-purple-400 border-dashed"
                          style={{ height: `${Math.round((price / maxPrice) * 100)}%` }}
                        />
                        <span className="text-[10px] text-purple-400 font-bold">Listed</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-emerald-300/80 text-sm">No historical data for this location yet.</p>
                )}
              </div>

              {/* Reddit posts */}
              {result.reddit_posts?.length > 0 && (
                <div className="glass rounded-2xl p-5 border border-white/7">
                  <h2 className="text-base font-semibold mb-4 flex items-center gap-2">
                    <MessageSquare className="text-orange-400" size={18} /> Reddit — What locals say
                  </h2>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {result.reddit_posts.map((post: any, i: number) => (
                      <a key={i} href={post.url} target="_blank" rel="noopener noreferrer"
                        className="glass-hover rounded-xl p-4 border border-white/6 group">
                        <p className="text-[11px] text-orange-400 uppercase tracking-wider mb-1">r/{post.subreddit} · {post.score} upvotes</p>
                        <p className="text-sm font-medium text-white leading-snug group-hover:text-blue-300 transition-colors">{post.title}</p>
                        {post.body && <p className="text-xs text-emerald-300 mt-1 line-clamp-2">{post.body}</p>}
                        <ExternalLink size={11} className="text-emerald-200 mt-2 group-hover:text-zinc-400 transition-colors" />
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* AI Report */}
              {result.ai_report && (
                <div className="glass rounded-2xl p-5 border border-white/7">
                  <h2 className="text-base font-semibold mb-4 flex items-center gap-2">
                    <Sparkles className="text-purple-400" size={18} /> AI Analysis & Suggested Response
                  </h2>
                  <div className="ai-report space-y-3">
                    {reportBlocks.map((block, i) => {
                      if (block.type === "section") {
                        return (
                          <div key={i} className="rounded-xl border border-emerald-900/12 bg-emerald-900/40 p-4 space-y-2">
                            <p className="text-xs uppercase tracking-[0.14em] text-emerald-700 font-semibold">{block.heading}</p>
                            {block.body && <p className="text-sm text-emerald-50 leading-relaxed">{block.body}</p>}
                          </div>
                        );
                      }
                      if (block.type === "list") {
                        return (
                          <ul key={i} className="space-y-2 pl-4">
                            {block.items.map((item, idx) => (
                              <li key={idx} className="text-sm text-emerald-50 leading-relaxed list-disc">
                                {item}
                              </li>
                            ))}
                          </ul>
                        );
                      }
                      return <p key={i} className="text-sm text-emerald-50 leading-relaxed whitespace-pre-line">{block.text}</p>;
                    })}
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export default function ResearchPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="glass rounded-2xl px-8 py-6 border border-emerald-500/20 text-emerald-300 text-sm">
          Loading market research…
        </div>
      </div>
    }>
      <ResearchPageInner />
    </Suspense>
  );
}
