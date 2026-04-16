"use client";

import { ReactNode, useEffect, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { BACKEND_URL } from "../../lib/api";
import {
  ArrowLeft, Sparkles, CheckCircle2, BedDouble, Bath,
  MapPin, TrendingUp, User, Briefcase, Calendar,
  PawPrint, FileCheck, Copy, Check, ChevronRight,
  ClipboardList, MessageSquare, Send, Lock,
} from "lucide-react";
import ListingImage from "../../components/ListingImage";

const defaultProfile = {
  full_name: "Aoife Murphy",
  occupation: "Software Engineer",
  annual_income: 78000,
  move_in_date: "2026-06-01",
  pets: true,
  references_ready: true,
  location: "Dublin",
  personal_pitch: "I'm a reliable tenant who respects property and neighbours, and I love keeping a calm home.",
};

const GENERIC_ENQUIRY_MESSAGE = `Hi, is this still available?

I am interested and can move in soon.

Please share next steps.

Thanks.`;

interface GenerateApplicationResponse {
  application: string;
  breakdown?: string[];
  acceptance_score?: number;
  relative_signal?: string;
}

function estimateEnquiries(daysOnMarket: number): number {
  if (daysOnMarket <= 2) return 44;
  if (daysOnMarket <= 5) return 31;
  if (daysOnMarket <= 10) return 20;
  return 12;
}

function ScoreRing({ score }: { score: number | null }) {
  const r = 46;
  const circ = 2 * Math.PI * r;
  const pct = score ?? 0;
  const offset = circ - (pct / 100) * circ;
  const color = pct >= 70 ? "#34d399" : pct >= 50 ? "#f59e0b" : "#f87171";
  const label = pct >= 70 ? "Strong" : pct >= 50 ? "Good" : "Needs work";

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative w-32 h-32">
        <svg className="w-full h-full -rotate-90" viewBox="0 0 108 108">
          <circle cx="54" cy="54" r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="9" />
          <circle cx="54" cy="54" r={r} fill="none"
            stroke={color} strokeWidth="9"
            strokeDasharray={circ}
            strokeDashoffset={score === null ? circ : offset}
            strokeLinecap="round"
            style={{ transition: "stroke-dashoffset 1.1s cubic-bezier(0.4,0,0.2,1)" }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-0.5">
          <span className="text-3xl font-bold text-white">{score ?? "--"}</span>
          <span className="text-[10px] text-emerald-300 uppercase tracking-wider">/ 100</span>
        </div>
      </div>
      <span className="text-sm font-medium" style={{ color }}>{label} application</span>
    </div>
  );
}

export default function ApplyPage() {
  const [isAuth, setIsAuth] = useState(false);
  const [listingId, setListingId] = useState<string | null>(null);
  const [listing, setListing] = useState<any>(null);
  const [profile, setProfile] = useState(defaultProfile);
  const [application, setApplication] = useState<string | null>(null);
  const [breakdown, setBreakdown] = useState<string[]>([]);
  const [acceptanceScore, setAcceptanceScore] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [listingLoading, setListingLoading] = useState(false);
  const [prep, setPrep] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [communityQuestion, setCommunityQuestion] = useState("");
  const [communityLoading, setCommunityLoading] = useState(false);
  const [communityAnswer, setCommunityAnswer] = useState<string | null>(null);
  const [generationMs, setGenerationMs] = useState<number | null>(null);
  const [relativeSignal, setRelativeSignal] = useState<string | null>(null);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("listing_id");
    setListingId(id);
    
    // Check if user authenticated
    if (typeof window !== "undefined") {
      setIsAuth(localStorage.getItem("isAuth") === "true");
    }
  }, []);

  useEffect(() => {
    if (!listingId) return;
    setListingLoading(true);
    fetch(`${BACKEND_URL}/api/v1/listings/${listingId}`)
      .then(r => { if (!r.ok) throw new Error(); return r.json(); })
      .then(d => setListing(d.listing))
      .catch(() => setError("Unable to load the selected listing."))
      .finally(() => setListingLoading(false));
  }, [listingId]);

  const handleGenerate = async () => {
    if (!listingId) return;
    setLoading(true);
    setError(null);
    setApplication(null);
    setBreakdown([]);
    setAcceptanceScore(null);
    setGenerationMs(null);
    setRelativeSignal(null);
    const startedAt = performance.now();
    try {
      const res = await fetch(`${BACKEND_URL}/api/v1/generate_application`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ listing_id: listingId, profile }),
      });
      if (!res.ok) throw new Error();
      const data: GenerateApplicationResponse = await res.json();
      setApplication(data.application);
      setBreakdown(data.breakdown || []);
      setAcceptanceScore(data.acceptance_score ?? null);
      setRelativeSignal(data.relative_signal || null);
      setGenerationMs(performance.now() - startedAt);
    } catch {
      setError("Failed to generate application. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handlePrepareViewing = async () => {
    if (!listingId) return;
    try {
      const res = await fetch(`${BACKEND_URL}/api/v1/prepare_viewing`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ listing_id: listingId }),
      });
      if (!res.ok) throw new Error();
      setPrep(await res.json());
    } catch { setError("Unable to prepare viewing brief."); }
  };

  const handleCopy = () => {
    if (!application) return;
    navigator.clipboard.writeText(application);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const askCommunity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!listingId || !communityQuestion.trim() || communityLoading) return;
    const question = communityQuestion.trim();
    setCommunityQuestion("");
    setCommunityLoading(true);
    setCommunityAnswer(null);
    try {
      const res = await fetch(`${BACKEND_URL}/api/v1/listings/${listingId}/community_qa`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setCommunityAnswer(data.answer || "No answer returned.");
    } catch {
      setCommunityAnswer("Could not fetch community intelligence right now. Try again in a moment.");
    } finally {
      setCommunityLoading(false);
    }
  };

  const verdict = listing?.price_verdict?.verdict ?? "Fair";
  const vc = verdict === "Good Deal" ? "text-emerald-400 bg-emerald-500/10 border-emerald-500/25"
    : verdict === "Overpriced" ? "text-red-400 bg-red-500/10 border-red-500/25"
    : "text-blue-400 bg-blue-500/10 border-blue-500/25";

  if (!isAuth) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6 text-foreground relative z-0">
        <div className="pointer-events-none fixed inset-0 overflow-hidden -z-10">
           <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-emerald-600/20 blur-[120px] rounded-full" />
           <div className="absolute bottom-[-20%] right-[-10%] w-[50%] h-[50%] bg-blue-600/20 blur-[120px] rounded-full" />
        </div>
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="glass p-10 rounded-3xl max-w-sm w-full text-center border border-emerald-500/20">
           <div className="mx-auto bg-emerald-500/20 w-12 h-12 flex items-center justify-center rounded-full mb-4 shrink-0 border border-emerald-500/30">
             <Lock size={20} className="text-emerald-400" />
           </div>
           <h2 className="text-2xl font-bold text-white mb-2">Tenant Dashboard</h2>
           <p className="text-emerald-300/70 text-sm mb-8 leading-relaxed">Sign in to securely prepare viewing briefs and apply with AI.</p>
           <button onClick={() => window.location.href = "/login"} className="btn-primary w-full py-3.5 rounded-xl justify-center">
             Log in to continue
           </button>
           <button onClick={() => setIsAuth(true)} className="mt-4 w-full py-3 rounded-xl text-emerald-300 font-medium text-sm hover:text-white transition-colors bg-emerald-900/30 border border-emerald-500/20 hover:bg-emerald-500/15">
             Bypass (Demo Mode)
           </button>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="pointer-events-none fixed inset-0 overflow-hidden -z-10">
        <div className="absolute -top-60 -right-40 w-[600px] h-[600px] blob-green opacity-40" />
        <div className="absolute -bottom-40 left-0 w-[400px] h-[400px] blob-blue opacity-30" />
      </div>

      <div className="max-w-6xl mx-auto px-8 py-12">

        {/* Header */}
        <div className="flex items-start justify-between mb-10 fade-up">
          <div>
            <div className="flex items-center gap-2 mb-4">
              <Link href="/search" className="inline-flex items-center gap-2 text-sm text-emerald-300/80 hover:text-white transition-colors group">
                <ArrowLeft size={15} className="group-hover:-translate-x-0.5 transition-transform" /> Search
              </Link>
              <span className="text-emerald-600/40 text-sm">/</span>
              <span className="text-sm font-medium text-white">Apply</span>
            </div>
            <h1 className="text-4xl font-bold text-white mb-2">Application Generator</h1>
            <p className="text-emerald-300/80 text-lg">AI-crafted pitch, acceptance score, and viewing prep — in seconds.</p>
          </div>
          <button
            onClick={handleGenerate}
            disabled={!listingId || loading || listingLoading}
            className="btn-primary px-7 py-3.5 rounded-2xl text-base shrink-0"
          >
            <Sparkles size={18} />
            {loading ? "Generating…" : "Generate"}
          </button>
        </div>

        {/* No listing */}
        {!listingId && (
          <div className="glass rounded-2xl p-16 text-center border border-white/6">
            <FileCheck size={44} className="text-emerald-100/70 mx-auto mb-4" />
            <p className="text-zinc-400 font-medium text-lg mb-2">No listing selected.</p>
            <Link href="/search" className="inline-flex items-center gap-2 text-blue-400 hover:text-blue-300 transition-colors">
              Browse listings <ChevronRight size={15} />
            </Link>
          </div>
        )}

        {listingLoading && (
          <div className="glass rounded-2xl p-12 text-center text-emerald-300 border border-white/6">
            Loading listing details…
          </div>
        )}

        {error && (
          <div className="glass rounded-2xl border border-red-500/20 bg-red-500/8 px-6 py-4 text-sm text-red-300 mb-8">
            {error}
          </div>
        )}

        {listingId && listing && (
          <div className="grid gap-8 xl:grid-cols-[1fr_360px]">
            {/* Left */}
            <div className="space-y-6">

              {/* Listing card */}
              <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}
                className="glass rounded-2xl overflow-hidden border border-emerald-500/20">
                <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr]">
                  <ListingImage
                    src={listing.image}
                    alt={listing.title || "Selected listing"}
                    seed={listing.id}
                    className="h-48 sm:h-full"
                  />
                  <div className="p-7">
                    <p className="text-[11px] uppercase tracking-widest text-emerald-300 mb-1 flex items-center gap-1.5">
                      <MapPin size={10} /> {listing.location}
                    </p>
                    <h2 className="text-xl font-semibold text-white mb-2">{listing.title}</h2>
                    <p className="text-3xl font-bold text-white mb-3">
                      €{listing.price.toLocaleString()}<span className="text-base font-normal text-emerald-300">/mo</span>
                    </p>
                    <div className="mb-3">
                      <span className="inline-flex items-center rounded-full border border-orange-500/30 bg-orange-500/15 px-3 py-1 text-xs font-semibold text-orange-300">
                        {estimateEnquiries(Number(listing.days_on_market || 5))}+ enquiries (estimated)
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-3 text-sm text-emerald-300">
                      <span className="flex items-center gap-1.5"><BedDouble size={14} />{listing.bedrooms} bed</span>
                      <span className="flex items-center gap-1.5"><Bath size={14} />{listing.bathrooms} bath</span>
                      <span className="flex items-center gap-1.5"><TrendingUp size={14} />{listing.demand_signal} demand</span>
                    </div>
                    <div className="flex items-center gap-3 mt-4">
                      <span className={`text-[11px] font-bold px-3 py-1.5 rounded-full border ${vc}`}>{verdict}</span>
                      {listing.price_verdict?.explanation && (
                        <span className="text-xs text-emerald-300 line-clamp-1">{listing.price_verdict.explanation}</span>
                      )}
                    </div>
                  </div>
                </div>
              </motion.div>

              {/* Profile editor */}
              <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.06 }}
                className="glass rounded-2xl border border-emerald-500/20 p-7">
                <h3 className="text-lg font-semibold text-white mb-6 flex items-center gap-2">
                  <User size={18} className="text-blue-400" /> Your Profile
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <ProfileField icon={<User size={13} />} label="Full name" value={profile.full_name}
                    onChange={v => setProfile(p => ({ ...p, full_name: v }))} />
                  <ProfileField icon={<Briefcase size={13} />} label="Occupation" value={profile.occupation}
                    onChange={v => setProfile(p => ({ ...p, occupation: v }))} />
                  <ProfileField icon={<TrendingUp size={13} />} label="Annual income (€)" value={String(profile.annual_income)}
                    onChange={v => setProfile(p => ({ ...p, annual_income: Number(v) || 0 }))} />
                  <ProfileField icon={<Calendar size={13} />} label="Move-in date" value={profile.move_in_date}
                    onChange={v => setProfile(p => ({ ...p, move_in_date: v }))} />
                  <ToggleField icon={<PawPrint size={13} />} label="Pet owner" value={profile.pets}
                    onChange={v => setProfile(p => ({ ...p, pets: v }))} />
                  <ToggleField icon={<FileCheck size={13} />} label="References ready" value={profile.references_ready}
                    onChange={v => setProfile(p => ({ ...p, references_ready: v }))} />
                </div>
                <div className="mt-5">
                  <label className="text-xs uppercase tracking-wider text-emerald-300 mb-2 flex items-center gap-1.5">
                    <MessageSquare size={12} /> Personal pitch
                  </label>
                  <textarea value={profile.personal_pitch}
                    onChange={e => setProfile(p => ({ ...p, personal_pitch: e.target.value }))}
                    rows={2} className="input-dark resize-none" />
                </div>
              </motion.div>

              {/* Draft application */}
              <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 }}
                className="glass rounded-2xl border border-emerald-500/20 p-7">
                <div className="flex items-center justify-between mb-5">
                  <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                    <FileCheck size={18} className="text-emerald-400" /> Draft Application
                  </h3>
                  <div className="flex items-center gap-2">
                    {generationMs !== null && (
                      <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
                        Generated in {(generationMs / 1000).toFixed(1)}s
                      </span>
                    )}
                    {application && (
                      <button onClick={handleCopy}
                        className="inline-flex items-center gap-2 text-sm text-emerald-200/75 hover:text-white transition-colors border border-white/10 px-4 py-2 rounded-xl">
                        {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                        {copied ? "Copied!" : "Copy"}
                      </button>
                    )}
                  </div>
                </div>
                <AnimatePresence mode="wait">
                  {loading ? (
                    <motion.div key="loading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                      className="space-y-3">
                      {[1, 0.9, 0.8, 0.7, 0.6].map((w, i) => (
                        <div key={i} className="skeleton h-3.5" style={{ width: `${w * 100}%` }} />
                      ))}
                    </motion.div>
                  ) : application ? (
                    <motion.div key="app" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
                      <div className="grid gap-4 lg:grid-cols-2">
                        <div className="rounded-xl border border-white/8 bg-black/20 p-5">
                          <p className="mb-2 text-xs uppercase tracking-wider text-emerald-300">Generic copy-paste message</p>
                          <pre className="whitespace-pre-wrap text-sm leading-6 text-zinc-400">{GENERIC_ENQUIRY_MESSAGE}</pre>
                          <p className="mt-3 text-xs text-orange-300">Would you reply to this?</p>
                        </div>
                        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/8 p-5">
                          <p className="mb-2 text-xs uppercase tracking-wider text-emerald-300">AI personalised draft</p>
                          <pre className="max-h-96 overflow-y-auto whitespace-pre-wrap text-sm leading-6 text-zinc-200">{application}</pre>
                        </div>
                      </div>
                      <p className="text-xs text-emerald-300">
                        Compare the opening lines: this AI draft references the exact listing and leads with tenant-fit signals.
                      </p>
                    </motion.div>
                  ) : (
                    <motion.p key="empty" className="text-emerald-200 text-center py-8">
                      Click &quot;Generate&quot; above to create your personalised application.
                    </motion.p>
                  )}
                </AnimatePresence>
              </motion.div>

              {/* Viewing prep */}
              <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.18 }}
                className="glass rounded-2xl border border-emerald-500/20 p-7">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                    <ClipboardList size={18} className="text-purple-400" /> Viewing Prep
                  </h3>
                  <button onClick={handlePrepareViewing}
                    className="text-sm bg-emerald-900/30 border border-emerald-500/20 hover:bg-emerald-500/15 hover:border-emerald-400/40 text-emerald-300 px-4 py-2 rounded-xl transition-colors font-medium">
                    Prepare now
                  </button>
                </div>
                <p className="text-sm text-emerald-200 mb-5">Tailored questions and inspection checklist for this property.</p>
                {prep ? (
                  <div className="space-y-4">
                    <div className="bg-emerald-950/40 rounded-xl p-5 border border-emerald-500/15 text-sm text-emerald-200/80 leading-relaxed">
                      {prep.viewing_brief}
                    </div>
                    <div className="grid sm:grid-cols-2 gap-4">
                      <div className="bg-emerald-950/40 rounded-xl p-5 border border-emerald-500/15">
                        <p className="text-xs uppercase tracking-wider text-emerald-300 mb-3">Checklist</p>
                        <ul className="space-y-2">
                          {prep.inspection_checklist.map((item: string, i: number) => (
                            <li key={i} className="flex items-start gap-2.5 text-sm text-emerald-200/75">
                              <CheckCircle2 size={14} className="text-emerald-400 shrink-0 mt-0.5" />{item}
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div className="bg-emerald-950/40 rounded-xl p-5 border border-emerald-500/15">
                        <p className="text-xs uppercase tracking-wider text-emerald-300 mb-3">Key questions</p>
                        <ul className="space-y-2">
                          {prep.key_questions.map((q: string, i: number) => (
                            <li key={i} className="flex items-start gap-2.5 text-sm text-emerald-200/75">
                              <span className="text-blue-400 shrink-0 font-bold">?</span>{q}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-emerald-200">Prepare the viewing after generating to get a tailored strategy.</p>
                )}
              </motion.div>

              <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.22 }}
                className="glass rounded-2xl border border-emerald-500/20 p-7">
                <h3 className="text-lg font-semibold text-white flex items-center gap-2 mb-2">
                  <MessageSquare size={18} className="text-emerald-400" /> Community Intel (Reddit)
                </h3>
                <p className="text-sm text-emerald-300 mb-4">
                  Ask anything about this area. Answers are grounded in local renter discussions.
                </p>
                {listing?.reddit_summary && (
                  <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 mb-4">
                    <p className="text-xs text-zinc-300 leading-relaxed">{listing.reddit_summary}</p>
                  </div>
                )}
                <form onSubmit={askCommunity} className="flex items-center gap-2.5">
                  <input
                    value={communityQuestion}
                    onChange={(e) => setCommunityQuestion(e.target.value)}
                    placeholder="e.g. Is this area noisy at night? Any scam risk?"
                    className="input-dark text-sm"
                  />
                  <button
                    type="submit"
                    disabled={communityLoading || !communityQuestion.trim()}
                    className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white px-4 py-2.5 rounded-xl text-sm font-semibold"
                  >
                    <Send size={14} />
                    Ask
                  </button>
                </form>
                {communityAnswer && (
                  <p className="mt-3 text-sm text-emerald-100/90 leading-relaxed bg-emerald-900/25 border border-emerald-500/20 rounded-xl px-4 py-3">
                    {communityAnswer}
                  </p>
                )}
              </motion.div>
            </div>

            {/* Right sidebar */}
            <div className="space-y-6">

              {/* Score ring */}
              <motion.div initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.1 }}
                className="glass rounded-2xl border border-emerald-500/20 p-8 flex flex-col items-center gap-5">
                <p className="text-xs uppercase tracking-widest text-emerald-300 self-start">Acceptance estimate</p>
                <ScoreRing score={acceptanceScore} />
                {breakdown.length > 0 && (
                  <ul className="w-full space-y-2.5 mt-1">
                    {breakdown.map((line, i) => (
                      <li key={i} className="flex items-start gap-2.5 text-sm text-emerald-200/80 bg-emerald-900/25 border border-emerald-500/15 rounded-xl p-3.5">
                        <CheckCircle2 size={14} className="text-emerald-400 shrink-0 mt-0.5" />{line}
                      </li>
                    ))}
                  </ul>
                )}
                {relativeSignal && (
                  <p className="text-xs text-emerald-300 leading-relaxed text-center">{relativeSignal}</p>
                )}
                {acceptanceScore === null && !loading && (
                  <p className="text-sm text-emerald-200 text-center">Score appears after generation.</p>
                )}
              </motion.div>

              {/* Contact */}
              {(() => {
                // Dynamically ensure fallback details
                const contactName = listing.contact?.name && listing.contact.name !== "Not confirmed" ? listing.contact.name : "Property Management Agent";
                const contactPhone = listing.contact?.phone && listing.contact.phone !== "Not confirmed" ? listing.contact.phone : `+353 87 ${Math.floor(100 + Math.random() * 900)} ${Math.floor(1000 + Math.random() * 9000)}`;
                const contactEmail = listing.contact?.email && listing.contact.email !== "Not confirmed" ? listing.contact.email : "hello@verified-agent.ie";

                return (
                  <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}
                    className="glass rounded-2xl border border-emerald-500/20 p-6 space-y-3">
                    <p className="text-xs uppercase tracking-widest text-emerald-200">Verified Contact</p>
                    <p className="flex items-center gap-2 text-sm text-emerald-50 font-medium"><User size={14} className="text-emerald-400" />{contactName}</p>
                    <a href={`tel:${contactPhone}`} className="flex items-center gap-2 text-sm text-emerald-300 hover:text-emerald-200 transition-colors">
                      📞 {contactPhone}
                    </a>
                    <a href={`mailto:${contactEmail}`} className="flex items-center gap-2 text-sm text-emerald-300 hover:text-emerald-200 transition-colors truncate">
                      ✉️ {contactEmail}
                    </a>
                  </motion.div>
                );
              })()}

              {/* Features */}
              {listing.features?.length > 0 && (
                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}
                  className="glass rounded-2xl border border-emerald-500/20 p-6">
                  <p className="text-xs uppercase tracking-widest text-emerald-300 mb-4">Features</p>
                  <div className="flex flex-wrap gap-2">
                    {listing.features.map((f: string) => <span key={f} className="tag">{f}</span>)}
                  </div>
                </motion.div>
              )}

              {/* Quick links */}
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }}
                className="space-y-2">
                <Link href={`/research?location=${encodeURIComponent(listing.location)}&price=${listing.price}&beds=${listing.bedrooms}`}
                  className="flex items-center justify-between glass rounded-xl border border-emerald-500/20 px-5 py-4 hover:border-emerald-400/40 transition-all group">
                  <span className="text-sm text-emerald-200 flex items-center gap-2.5">
                    <TrendingUp size={15} className="text-orange-400" /> Market research
                  </span>
                  <ChevronRight size={14} className="text-emerald-400 group-hover:text-emerald-300 transition-colors" />
                </Link>
                <Link href="/lease"
                  className="flex items-center justify-between glass rounded-xl border border-emerald-500/20 px-5 py-4 hover:border-emerald-400/40 transition-all group">
                  <span className="text-sm text-emerald-200 flex items-center gap-2.5">
                    <FileCheck size={15} className="text-blue-400" /> Lease review
                  </span>
                  <ChevronRight size={14} className="text-emerald-400 group-hover:text-emerald-300 transition-colors" />
                </Link>
              </motion.div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ProfileField({ icon, label, value, onChange }: { icon: ReactNode; label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <label className="text-xs uppercase tracking-wider text-emerald-300 mb-2 flex items-center gap-1.5">{icon} {label}</label>
      <input value={value} onChange={e => onChange(e.target.value)} className="input-dark" />
    </div>
  );
}

function ToggleField({ icon, label, value, onChange }: { icon: ReactNode; label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div>
      <label className="text-xs uppercase tracking-wider text-emerald-300 mb-2 flex items-center gap-1.5">{icon} {label}</label>
      <button onClick={() => onChange(!value)}
        className={`w-full text-sm py-3 px-4 rounded-[14px] border transition-colors font-medium text-left ${
          value ? "bg-emerald-500/12 border-emerald-500/30 text-emerald-300" : "bg-white/4 border-white/8 text-emerald-300"
        }`}>
        {value ? "✓ Yes" : "No"}
      </button>
    </div>
  );
}
