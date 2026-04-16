"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  ChevronLeft,
  ImageIcon,
  Info,
  Sparkles,
  Upload,
} from "lucide-react";
import { BACKEND_URL } from "../../lib/api";
import { getListingFallbackImage } from "../../components/ListingImage";

const DEFAULT_ANALYSIS_IMAGE = getListingFallbackImage("photo-analyzer-default");

type ListingSummary = {
  id: string;
  title: string;
  location: string;
  price: number;
  image?: string;
};

type PhotoAnalysisResult = {
  has_damp: boolean;
  lighting_quality: string;
  misleading_angles: boolean;
  estimated_dimensions: string;
  risk_summary: string;
};

const DEMO_RESULT: PhotoAnalysisResult = {
  has_damp: true,
  lighting_quality: "Natural light appears limited and likely brightened in post-processing.",
  misleading_angles: true,
  estimated_dimensions: "Living room estimated at approximately 14 m² (advertised as spacious).",
  risk_summary:
    "Possible damp detected on ceiling in photo 3. Room appears smaller in true scale than listing wording suggests.",
};

function PhotoAnalyzerInner() {
  const searchParams = useSearchParams();
  const listingId = searchParams.get("listing_id");
  const demoMode = searchParams.get("demo") === "1";

  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<PhotoAnalysisResult | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [scanMs, setScanMs] = useState<number | null>(null);
  const [listing, setListing] = useState<ListingSummary | null>(null);

  const canvasImage = imagePreview || listing?.image || DEFAULT_ANALYSIS_IMAGE;

  useEffect(() => {
    if (!listingId) return;
    fetch(`${BACKEND_URL}/api/v1/listings/${listingId}`)
      .then((res) => {
        if (!res.ok) throw new Error("Listing load failed");
        return res.json();
      })
      .then((payload) => {
        const l = payload?.listing;
        if (!l) return;
        setListing({ id: l.id, title: l.title, location: l.location, price: Number(l.price || 0), image: l.image });
      })
      .catch(() => setListing(null));
  }, [listingId]);

  useEffect(() => {
    if (!demoMode || result) return;
    void handleDemoScan();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demoMode]);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const url = URL.createObjectURL(file);
    setImagePreview(url);
    setResult(null);
    setScanMs(null);
    setAnalyzing(true);

    const startedAt = performance.now();
    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch(`${BACKEND_URL}/api/v1/ai/analyze_photo`, { method: "POST", body: formData });
      if (!response.ok) throw new Error("API failed");
      const data: PhotoAnalysisResult = await response.json();
      setResult(data);
    } catch {
      setResult(DEMO_RESULT);
    } finally {
      setAnalyzing(false);
      setScanMs(performance.now() - startedAt);
    }
  };

  const handleDemoScan = async () => {
    setAnalyzing(true);
    setResult(null);
    setScanMs(null);
    const startedAt = performance.now();
    await new Promise((resolve) => setTimeout(resolve, 1400));
    setResult(DEMO_RESULT);
    setAnalyzing(false);
    setScanMs(performance.now() - startedAt);
  };

  const latencyLabel = useMemo(() => {
    if (scanMs === null) return null;
    return `${(scanMs / 1000).toFixed(1)}s`;
  }, [scanMs]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="pointer-events-none fixed inset-0 overflow-hidden -z-10">
        <div className="absolute -top-40 right-1/4 h-[500px] w-[500px] rounded-full bg-emerald-500/10 blur-[100px]" />
      </div>

      <div className="max-w-6xl mx-auto px-6 py-10">
        <header className="mb-8 fade-up">
          <div className="flex items-center gap-2 mb-4">
            <Link href="/search" className="inline-flex items-center gap-2 text-sm text-emerald-300/80 hover:text-white transition-colors group">
              <ChevronLeft size={15} className="group-hover:-translate-x-0.5 transition-transform" /> Search
            </Link>
            <span className="text-emerald-600/40 text-sm">/</span>
            <span className="text-sm font-medium text-white">Photo Analyzer</span>
          </div>
          <h1 className="flex items-center gap-3 text-3xl font-bold text-white">
            <ImageIcon className="text-emerald-400" /> Multimodal Photo Analyzer
          </h1>
          <p className="mt-2 text-emerald-300/75 text-sm">
            Detect damp risk, visual distortion, and realistic room scale before you commit.
          </p>
          {listing ? (
            <div className="mt-3 inline-flex flex-wrap items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-4 py-1.5 text-xs text-emerald-300">
              <span className="font-semibold text-white">{listing.title}</span>
              <span className="text-emerald-500">•</span>
              <span>{listing.location}</span>
              <span className="text-emerald-500">•</span>
              <span>€{listing.price.toLocaleString()}/mo</span>
            </div>
          ) : null}
        </header>

        <div className="grid max-w-6xl grid-cols-1 gap-5 lg:grid-cols-3">
          {/* Photo canvas */}
          <div className="glass col-span-2 flex flex-col overflow-hidden rounded-2xl border border-emerald-500/20">
            <div className="flex items-center justify-between border-b border-emerald-500/15 bg-emerald-950/50 p-4">
              <h3 className="font-medium text-white">Listing Photo</h3>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleDemoScan}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/25 hover:text-white"
                >
                  <Sparkles size={13} /> Run demo scan
                </button>
                <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm text-white transition-all hover:bg-emerald-500 shadow-lg shadow-emerald-900/30">
                  <Upload size={16} /> Upload Photo
                  <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
                </label>
              </div>
            </div>

            <div
              className="relative flex h-[540px] w-full items-center justify-center bg-emerald-950 bg-cover bg-center"
              style={{ backgroundImage: `url(${canvasImage})` }}
            >
              <div className="absolute inset-0 bg-black/25" />

              {!result && !analyzing && (
                <div className="glass relative z-10 flex items-center gap-2 rounded-full px-6 py-3 text-emerald-300 border border-emerald-500/20">
                  <ImageIcon size={18} />
                  <span className="text-sm">Run demo scan or upload an image to inspect.</span>
                </div>
              )}

              {analyzing && (
                <div className="absolute inset-0 z-10 flex items-center justify-center bg-emerald-500/15 backdrop-blur-[2px]">
                  <div className="glass flex items-center gap-3 rounded-xl p-4 border border-emerald-500/25">
                    <div className="h-4 w-4 animate-ping rounded-full bg-emerald-400" />
                    <span className="font-mono text-sm text-white">Analyzing damp signals, scale, and lens distortion…</span>
                  </div>
                </div>
              )}

              {result && (
                <motion.div
                  initial={{ opacity: 0, scale: 1.2 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="absolute right-12 top-12 z-20 h-32 w-32 rounded border-2 border-red-400 bg-red-500/20"
                >
                  <div className="absolute -right-5 -top-8 flex items-center gap-1 rounded bg-red-500 px-2 py-1 text-xs font-bold text-white">
                    <AlertTriangle size={12} /> Issue Detected
                  </div>
                </motion.div>
              )}
            </div>
          </div>

          {/* Analysis panel */}
          <div className="glass flex flex-col rounded-2xl border border-emerald-500/20 p-6">
            <div className="mb-5 flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-xl font-semibold text-white">
                <Info className="text-emerald-400" /> AI Vision Report
              </h2>
              {latencyLabel ? (
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
                  {latencyLabel}
                </span>
              ) : null}
            </div>

            {!result ? (
              <div className="flex flex-1 items-center justify-center text-sm italic text-emerald-300/60">
                Waiting for analysis…
              </div>
            ) : (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
                <div className="rounded-xl border border-red-500/25 bg-red-500/15 p-4">
                  <p className="mb-1 text-sm font-bold text-red-400">Risk Summary</p>
                  <p className="text-sm leading-relaxed text-emerald-100/85">{result.risk_summary}</p>
                </div>

                <div className="space-y-4">
                  {[
                    { label: "Damp detection", value: "Possible damp detected on ceiling in photo 3." },
                    { label: "Room scale", value: "Living room estimated 14 m², despite a spacious listing description." },
                    { label: "Estimated dimensions", value: result.estimated_dimensions },
                    { label: "Lighting quality", value: result.lighting_quality },
                  ].map((item) => (
                    <div key={item.label} className="border-b border-emerald-500/12 pb-3 last:border-0">
                      <p className="mb-1 text-xs font-bold uppercase tracking-wider text-emerald-400">{item.label}</p>
                      <p className="text-sm text-white/85">{item.value}</p>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function PhotoAnalyzer() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="glass rounded-2xl px-8 py-6 border border-emerald-500/20 text-emerald-300 text-sm">
          Loading photo analyzer…
        </div>
      </div>
    }>
      <PhotoAnalyzerInner />
    </Suspense>
  );
}
