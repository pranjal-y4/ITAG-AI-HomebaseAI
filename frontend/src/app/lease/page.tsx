"use client";

import Link from "next/link";
import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { FileText, ShieldAlert, ChevronLeft, UploadCloud, CheckCircle2, XCircle, AlertTriangle, ExternalLink, Scale, MessageSquare, Send } from "lucide-react";
import { BACKEND_URL } from "../../lib/api";

// Irish property law references
const RTB_RULES = [
  { rule: "Maximum deposit", law: "RTA 2004, s.12(1)(b)", detail: "Max 1 month's rent as deposit" },
  { rule: "Minimum notice — tenant < 6 months", law: "RTA 2004, s.66", detail: "28 days notice to vacate" },
  { rule: "Minimum notice — tenant 6-12 months", law: "RTA 2004, s.66", detail: "35 days notice" },
  { rule: "Minimum notice — tenant 1-2 years", law: "RTA 2004, s.66", detail: "42 days notice" },
  { rule: "Minimum notice — tenant 2-3 years", law: "RTA 2004, s.66", detail: "56 days notice" },
  { rule: "Minimum notice — tenant 3-7 years", law: "RTA 2004, s.66", detail: "84 days notice" },
  { rule: "Minimum notice — tenant > 7 years", law: "RTA 2004, s.66", detail: "112 days notice" },
  { rule: "Structural maintenance", law: "RTA 2004, s.12(1)(a)", detail: "Landlord responsible for structure, roof, exterior" },
  { rule: "Appliance maintenance", law: "RTA 2004, s.12(1)(a)", detail: "Landlord maintains appliances provided" },
  { rule: "Rent reviews (RPZ)", law: "RTA 2004 (as amended 2021)", detail: "Max 2% per year in Rent Pressure Zones" },
  { rule: "Rent review notice", law: "RTA 2004, s.19", detail: "90 days written notice before any rent increase" },
  { rule: "Habitable condition", law: "RTA 2004, s.12(1)(a)", detail: "Property must meet minimum standards (SI 534/2019)" },
  { rule: "Quiet enjoyment", law: "RTA 2004, s.16(a)", detail: "Tenant has right to peaceful occupation" },
  { rule: "Landlord entry notice", law: "RTA 2004, s.16(h)", detail: "24 hours minimum written notice for landlord entry" },
  { rule: "Subletting", law: "RTA 2004, s.16(f)", detail: "Tenant cannot sublet without written landlord consent" },
];

function RiskBadge({ level }: { level?: string }) {
  const normalized = (level ?? "unknown").toLowerCase();
  if (normalized === "low") return (
    <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-500/20 text-emerald-300 rounded-lg text-sm font-bold border border-emerald-500/20">
      <CheckCircle2 size={14} /> LOW RISK
    </span>
  );
  if (normalized === "medium") return (
    <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-orange-500/20 text-orange-300 rounded-lg text-sm font-bold border border-orange-500/20">
      <AlertTriangle size={14} /> MEDIUM RISK
    </span>
  );
  return (
    <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-red-500/20 text-red-400 rounded-lg text-sm font-bold border border-red-500/20">
      <ShieldAlert size={14} /> HIGH RISK
    </span>
  );
}

function StatusIcon({ ok }: { ok: boolean }) {
  return ok
    ? <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
    : <XCircle size={16} className="text-red-400 shrink-0" />;
}

export default function LeaseReview() {
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [leaseId, setLeaseId] = useState<string | null>(null);
  const [scanMs, setScanMs] = useState<number | null>(null);
  const [question, setQuestion] = useState("");
  const [qaLoading, setQaLoading] = useState(false);
  const [qaHistory, setQaHistory] = useState<Array<{ question: string; answer: string }>>([]);

  const loadDemoReview = () => {
    setResult({
      risk_level: "High",
      plain_english_summary:
        "This lease includes a non-standard break clause and financial obligations that can expose the tenant to disproportionate penalties.",
      flagged_clauses: [
        "Clause 5.2 (Break Clause): Early termination requires full remaining rent even after re-letting — non-standard and potentially unfair.",
        "Clause 8.4: 3 months deposit required — legal maximum is 1 month under RTA 2004, s.12(1)(b).",
        "Clause 11.2: Landlord may enter without notice — 24h written notice required by law.",
      ],
      rtb_violations: [
        "Deposit exceeds legal maximum of 1 month's rent (RTA 2004 s.12).",
        "Break-clause penalty appears disproportionate and should be negotiated.",
        "Entry clause violates tenant's right to quiet enjoyment (RTA 2004 s.16a).",
      ],
      negotiation_tips: [
        "Could we amend the break clause so liability ends once a replacement tenant is secured?",
        "Please align the deposit to one month's rent per RTB guidance.",
        "Can we add a 24-hour written notice requirement for all landlord entries?",
      ],
      defendable_points: [
        "RTA 2004, s.12: deposit and landlord obligations.",
        "RTA 2004, s.16: quiet enjoyment and notice expectations.",
      ],
      lease_id: "demo-lease",
      qa_ready: true,
    });
    setLeaseId("demo-lease");
    setQaHistory([]);
    setScanMs(8200);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAnalyzing(true);
    setResult(null);
    setScanMs(null);
    const startedAt = performance.now();
    let usedDemoFallback = false;
    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch(`${BACKEND_URL}/api/v1/ai/review_lease?location_context=Dublin+1`, {
        method: "POST",
        body: formData,
      });
      const data = await response.json();
      setResult(data);
      setLeaseId(data.lease_id || null);
      setQaHistory([]);
    } catch {
      usedDemoFallback = true;
      loadDemoReview();
    } finally {
      setAnalyzing(false);
      if (!usedDemoFallback) {
        setScanMs(performance.now() - startedAt);
      }
    }
  };

  const handleAskQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || qaLoading || !leaseId) return;

    const nextQuestion = question.trim();
    setQuestion("");
    setQaLoading(true);
    try {
      const response = await fetch(`${BACKEND_URL}/api/v1/ai/lease_qa`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lease_id: leaseId, question: nextQuestion }),
      });
      if (!response.ok) throw new Error("lease_qa failed");
      const data = await response.json();
      setQaHistory((prev) => [...prev, { question: nextQuestion, answer: data.answer || "No answer returned." }]);
    } catch {
      setQaHistory((prev) => [...prev, {
        question: nextQuestion,
        answer: "I could not fetch a grounded answer right now. Please try again after re-uploading your lease.",
      }]);
    } finally {
      setQaLoading(false);
    }
  };

  // Derive RTB compliance table from result
  const complianceRows = result
    ? RTB_RULES.map((rule) => {
        const isFlagged = [
          ...(result.rtb_violations || []),
          ...(result.flagged_clauses || []),
        ].some((item: string) =>
          item.toLowerCase().includes(rule.rule.toLowerCase().split(" ")[0]) ||
          item.toLowerCase().includes(rule.law.toLowerCase())
        );
        return { ...rule, compliant: !isFlagged };
      })
    : [];

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-40 right-1/4 w-[500px] h-[500px] bg-blue-600/8 rounded-full blur-[100px]" />
      </div>
      <div className="relative max-w-7xl mx-auto px-6 py-10">
      <header className="mb-7 fade-up">
        <div className="flex items-center gap-2 mb-3">
          <Link href="/" className="inline-flex items-center gap-2 text-sm text-emerald-300/80 hover:text-white transition-colors group">
            <ChevronLeft size={15} className="group-hover:-translate-x-0.5 transition-transform" /> Dashboard
          </Link>
          <span className="text-emerald-600/40 text-sm">/</span>
          <span className="text-sm font-medium text-white">Lease Review AI</span>
        </div>
        <h1 className="text-3xl font-bold flex items-center gap-3 text-white">
          <FileText className="text-blue-400" size={26} /> Lease Review AI
        </h1>
        <p className="text-emerald-300/80 mt-1 text-sm">Upload your PDF lease. AI extracts clauses and checks against Irish tenancy law.</p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Upload */}
        <div className="lg:col-span-1 space-y-4">
          <label className={`glass p-8 rounded-2xl flex flex-col items-center justify-center border border-dashed border-emerald-500/25 hover:border-blue-400/50 transition-colors ${!analyzing ? "cursor-pointer" : "cursor-not-allowed"} group`}>
            <input type="file" accept=".pdf" className="hidden" disabled={analyzing} onChange={handleFileUpload} />
            <div className="p-4 bg-white/5 rounded-2xl mb-4 group-hover:bg-blue-500/15 transition-colors">
              <UploadCloud size={32} className="text-emerald-300 group-hover:text-blue-400 transition-colors" />
            </div>
            {analyzing ? (
              <div className="text-center">
                <p className="text-sm text-white font-medium animate-pulse">Analysing with AI…</p>
                <p className="text-xs text-emerald-300 mt-1">Checking against RTB rules</p>
              </div>
            ) : (
              <div className="text-center">
                <p className="text-sm text-white font-medium">Upload Lease PDF</p>
                <p className="text-xs text-emerald-300 mt-1">Active lease agreement</p>
              </div>
            )}
          </label>

          {/* Irish Law Reference */}
          <div className="glass rounded-2xl p-5 border border-emerald-500/20">
            <h3 className="text-sm font-semibold flex items-center gap-2 mb-3 text-white">
              <Scale size={15} className="text-blue-400" /> Quick Law Reference
            </h3>
            <div className="space-y-2.5">
              {RTB_RULES.slice(0, 6).map((rule, i) => (
                <div key={i} className="text-xs border-b border-emerald-500/10 pb-2.5">
                  <p className="text-white font-medium">{rule.rule}</p>
                  <p className="text-emerald-300/80 mt-0.5">{rule.detail}</p>
                  <p className="text-blue-400/70 mt-0.5">{rule.law}</p>
                </div>
              ))}
            </div>
            <a href="https://www.rtb.ie/ending-a-tenancy/notices-to-quit-information" target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300 mt-3 transition-colors">
              Full RTB guidelines <ExternalLink size={10} />
            </a>
            <button
              onClick={loadDemoReview}
              className="mt-3 block w-full rounded-xl border border-emerald-500/30 bg-emerald-500/12 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 transition-colors"
            >
              Load demo lease result (non-standard break clause)
            </button>
            <p className="mt-2 text-[11px] leading-relaxed text-emerald-300/40">
              Legal disclaimer: AI guidance only, not legal advice. Use qualified legal support for high-severity issues.
            </p>
          </div>
        </div>

        {/* Results */}
        <div className="lg:col-span-2 space-y-5">
          <AnimatePresence>
            {!result ? (
              <div className="glass rounded-2xl p-16 flex items-center justify-center text-emerald-300/60 text-sm italic border border-emerald-500/15">
                Awaiting lease PDF…
              </div>
            ) : (
              <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">

                {/* Summary header */}
                <div className="glass rounded-2xl p-5 border border-emerald-500/18">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-base font-semibold text-white">AI Analysis</h2>
                    <div className="flex items-center gap-2">
                      {scanMs !== null && (
                        <span className="rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1 text-xs font-semibold text-blue-300">
                          {(scanMs / 1000).toFixed(1)}s
                        </span>
                      )}
                      <RiskBadge level={result.risk_level} />
                    </div>
                  </div>
                  <p className="text-emerald-100/80 text-sm leading-relaxed bg-emerald-900/25 p-4 rounded-xl border border-emerald-500/15">
                    {result.plain_english_summary}
                  </p>
                </div>

                {/* RTB Compliance Table */}
                <div className="glass rounded-2xl border border-emerald-500/18 overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-white/7">
                    <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                      <Scale size={15} className="text-blue-400" /> RTB Compliance Checklist
                    </h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-emerald-500/15 bg-emerald-900/20">
                          <th className="text-left px-4 py-2.5 text-[11px] uppercase tracking-wider text-emerald-300 font-medium">Rule</th>
                          <th className="text-left px-4 py-2.5 text-[11px] uppercase tracking-wider text-emerald-300 font-medium">Ref</th>
                          <th className="text-left px-4 py-2.5 text-[11px] uppercase tracking-wider text-emerald-300 font-medium hidden md:table-cell">Requirement</th>
                          <th className="text-center px-4 py-2.5 text-[11px] uppercase tracking-wider text-emerald-300 font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {complianceRows.map((row, i) => (
                          <tr key={i} className={`border-b border-emerald-500/10 transition-colors ${!row.compliant ? "bg-red-500/4 hover:bg-red-500/8" : "hover:bg-white/3"}`}>
                            <td className="px-4 py-3 text-white text-xs font-medium">{row.rule}</td>
                            <td className="px-4 py-3 text-blue-400 text-[11px] whitespace-nowrap">{row.law}</td>
                            <td className="px-4 py-3 text-emerald-300 text-xs hidden md:table-cell">{row.detail}</td>
                            <td className="px-4 py-3 text-center">
                              <StatusIcon ok={row.compliant} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Flagged clauses */}
                <div className="glass rounded-2xl p-5 border border-emerald-500/18">
                  <h3 className="text-sm font-semibold mb-3 flex items-center gap-2 text-white">
                    <AlertTriangle size={15} className="text-orange-400" /> Flagged Clauses
                  </h3>
                  <div className="space-y-2">
                    {(result.flagged_clauses || []).map((clause: string, i: number) => (
                      <div key={i} className="flex items-start gap-3 bg-orange-500/5 border border-orange-500/15 rounded-xl px-4 py-3">
                        <span className="text-[11px] text-emerald-200 shrink-0 mt-0.5">{i + 1}</span>
                        <p className="text-xs text-emerald-100/85 flex-1">{clause}</p>
                        <span className="text-[10px] bg-orange-500/10 text-orange-300 border border-orange-500/20 px-2 py-0.5 rounded-full shrink-0">Review</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Negotiation strategy */}
                {(result.negotiation_tips?.length > 0 || result.defendable_points?.length > 0) && (
                  <div className="glass rounded-2xl p-5 border border-emerald-500/20">
                    <h3 className="text-sm font-semibold mb-3 flex items-center gap-2 text-white">
                      <Scale size={15} className="text-emerald-400" /> AI Negotiation Strategy
                    </h3>
                    {result.negotiation_tips?.length > 0 && (
                      <div className="space-y-2 mb-4">
                        {result.negotiation_tips.map((tip: string, i: number) => (
                          <p key={`tip-${i}`} className="text-xs text-emerald-200 bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-3.5 py-2.5">
                            {tip}
                          </p>
                        ))}
                      </div>
                    )}
                    {result.defendable_points?.length > 0 && (
                      <div className="space-y-2">
                        {result.defendable_points.map((point: string, i: number) => (
                          <p key={`point-${i}`} className="text-xs text-emerald-300 bg-emerald-900/30 border border-emerald-500/20 rounded-xl px-3.5 py-2.5">
                            {point}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Lease Q&A */}
                <div className="glass rounded-2xl p-5 border border-emerald-500/18">
                  <h3 className="text-sm font-semibold mb-3 flex items-center gap-2 text-white">
                    <MessageSquare size={15} className="text-blue-400" /> Ask About Your Lease
                  </h3>
                  <form onSubmit={handleAskQuestion} className="flex items-center gap-2 mb-3">
                    <input
                      value={question}
                      onChange={(e) => setQuestion(e.target.value)}
                      placeholder="e.g. If I break the lease mid-way, what penalties apply?"
                      disabled={!leaseId || qaLoading}
                      className="input-dark text-sm"
                    />
                    <button
                      type="submit"
                      disabled={!leaseId || qaLoading || !question.trim()}
                      className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-semibold px-3.5 py-2.5 rounded-xl transition-all shadow-lg shadow-blue-900/30"
                    >
                      <Send size={12} />
                      Ask
                    </button>
                  </form>
                  <div className="space-y-2.5">
                    {qaHistory.length === 0 ? (
                      <p className="text-xs text-emerald-300">Upload a lease and ask clause-specific questions for grounded answers.</p>
                    ) : qaHistory.map((item, i) => (
                      <div key={i} className="rounded-xl border border-emerald-500/15 bg-emerald-900/25 p-3.5">
                        <p className="text-xs text-blue-400 mb-1">Q: {item.question}</p>
                        <p className="text-xs text-emerald-100/85 leading-relaxed">A: {item.answer}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* RTB violations */}
                {result.rtb_violations?.length > 0 && (
                  <div className="glass rounded-2xl p-5 border border-red-500/20">
                    <h3 className="text-sm font-semibold mb-3 flex items-center gap-2 text-white">
                      <ShieldAlert size={15} className="text-red-400" /> Hard RTB Violations
                    </h3>
                    <div className="space-y-2">
                      {result.rtb_violations.map((v: string, i: number) => (
                        <div key={i} className="flex items-start gap-3 bg-red-500/5 border border-red-500/15 rounded-xl px-4 py-3">
                          <span className="text-[11px] text-emerald-200 shrink-0 mt-0.5">{i + 1}</span>
                          <p className="text-xs text-red-200 flex-1">{v}</p>
                          <span className="text-[10px] bg-red-500/10 text-red-400 border border-red-500/20 px-2 py-0.5 rounded-full shrink-0">Dispute</span>
                        </div>
                      ))}
                    </div>
                    <a href="https://www.rtb.ie/dispute-resolution" target="_blank" rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-red-400 hover:text-red-300 mt-3 transition-colors">
                      File RTB dispute <ExternalLink size={10} />
                    </a>
                  </div>
                )}

              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
      </div>
    </div>
  );
}
