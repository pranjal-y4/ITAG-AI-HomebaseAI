"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  FileText,
  ImageIcon,
  MessageSquare,
  Search,
  Sparkles,
} from "lucide-react";

const DEMO_QUERY = "2-bed near city centre, under €1,600, not ground floor, quiet street, pet friendly";

const TIMELINE = [
  {
    label: "0:00-0:45",
    title: "Problem Setup",
    detail: "Show a high-demand listing (€2,000, 40+ enquiries) and read a generic copy-paste message.",
    actionLabel: "Open Demo Listing",
    href: "/apply?listing_id=daft-102",
  },
  {
    label: "0:45-1:45",
    title: "Natural Language Search",
    detail: "Run the full prompt and highlight ranking explanations, demand indicators, and price verdicts.",
    actionLabel: "Run Search Step",
    href: `/search?query=${encodeURIComponent(DEMO_QUERY)}&persona=professional`,
  },
  {
    label: "1:45-2:45",
    title: "Photo Analysis Wow",
    detail: "Open Photo Analyzer and show damp + room-size mismatch finding in seconds.",
    actionLabel: "Open Photo Analyzer",
    href: "/listing?listing_id=daft-102&demo=1",
  },
  {
    label: "2:45-3:45",
    title: "One-Click Application",
    detail: "Generate AI draft (target under 5s) and compare it side by side with the generic message.",
    actionLabel: "Open Application",
    href: "/apply?listing_id=daft-102",
  },
  {
    label: "3:45-4:30",
    title: "Acceptance Breakdown",
    detail: "Show rank signal and the apply-within-2-hours action insight.",
    actionLabel: "Acceptance Panel",
    href: "/apply?listing_id=daft-102",
  },
  {
    label: "4:30-5:30",
    title: "Lease Review Close",
    detail: "Upload sample lease and call out non-standard break clause with grounded Q&A.",
    actionLabel: "Open Lease Review",
    href: "/lease",
  },
];

const AI_CAPABILITIES = [
  "Semantic query parsing and ranking",
  "Persona-aware recommendation scoring",
  "Price verdicting against RTB benchmarks",
  "Demand signal inference from listing behavior",
  "Vision risk analysis for listing photos",
  "Personalized application generation",
  "Acceptance score + optimization guidance",
  "Lease clause extraction + legal risk review",
  "Grounded lease Q&A from uploaded document",
  "Community intelligence Q&A from Reddit signals",
];

export default function DemoPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-8 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-600">Hackathon Mode</p>
            <h1 className="text-3xl font-extrabold text-zinc-900 sm:text-4xl">6-Minute Demo Control Room</h1>
            <p className="mt-2 max-w-3xl text-sm text-zinc-700 sm:text-base">
              Run the exact judge script in sequence with one-click deep links and timing guardrails.
            </p>
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500"
          >
            Back to Dashboard <ArrowRight size={14} />
          </Link>
        </div>

        <section className="grid gap-4 lg:grid-cols-2">
          {TIMELINE.map((step, idx) => (
            <motion.div
              key={step.title}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.04 }}
              className="glass rounded-2xl border border-emerald-900/10 p-5"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-600">
                  <Clock3 size={12} /> {step.label}
                </p>
                <CheckCircle2 size={15} className="text-emerald-600" />
              </div>
              <p className="text-lg font-bold text-zinc-900">{step.title}</p>
              <p className="mt-1 text-sm leading-relaxed text-zinc-700">{step.detail}</p>
              <Link
                href={step.href}
                className="mt-4 inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-500/15"
              >
                {step.actionLabel}
                <ArrowRight size={14} />
              </Link>
            </motion.div>
          ))}
        </section>

        <section className="mt-6 grid gap-4 lg:grid-cols-3">
          <div className="glass rounded-2xl border border-emerald-900/10 p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-600">Success Metrics</p>
            <div className="mt-3 space-y-2 text-sm text-zinc-800">
              <p>Application generation: under 5s</p>
              <p>Photo analysis: under 10s</p>
              <p>Lease review scan: under 15s</p>
              <p>AI capabilities shown: 8+</p>
              <p>Judge target: “Most innovative use of AI”</p>
            </div>
          </div>

          <div className="glass rounded-2xl border border-emerald-900/10 p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-600">Post-MVP Metrics</p>
            <div className="mt-3 space-y-2 text-sm text-zinc-800">
              <p>Response-rate lift: 3x baseline</p>
              <p>Time-to-apply: under 90 seconds</p>
              <p>30-day retention</p>
              <p>Free-to-paid conversion</p>
              <p>Leases reviewed (full-funnel signal)</p>
            </div>
          </div>

          <div className="glass rounded-2xl border border-emerald-900/10 p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-600">Quick Demo Links</p>
            <div className="mt-3 space-y-2">
              <QuickLink href={`/search?query=${encodeURIComponent(DEMO_QUERY)}&persona=professional`} icon={<Search size={13} />} label="Search step" />
              <QuickLink href="/listing?listing_id=daft-102&demo=1" icon={<ImageIcon size={13} />} label="Photo analysis step" />
              <QuickLink href="/apply?listing_id=daft-102" icon={<MessageSquare size={13} />} label="Application + scoring" />
              <QuickLink href="/lease" icon={<FileText size={13} />} label="Lease close" />
            </div>
          </div>
        </section>

        <section className="mt-6 grid gap-4 lg:grid-cols-2">
          <div className="glass rounded-2xl border border-emerald-900/10 p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-600">AI Capability Coverage</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {AI_CAPABILITIES.map((capability) => (
                <p key={capability} className="rounded-xl border border-emerald-900/10 bg-white/80 px-3 py-2 text-sm text-zinc-800">
                  {capability}
                </p>
              ))}
            </div>
          </div>

          <div className="glass rounded-2xl border border-emerald-900/10 p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-600">Risks and Mitigations</p>
            <div className="mt-3 space-y-2 text-sm text-zinc-800">
              <p><strong>Data availability (High):</strong> seeded demo-ready listings with swappable connectors.</p>
              <p><strong>Legal hallucination (High):</strong> RTB-grounded outputs, confidence cues, legal disclaimer.</p>
              <p><strong>Score accuracy (Medium):</strong> framed as relative rank signal, not deterministic outcome.</p>
              <p><strong>Demo latency (Low):</strong> pre-warmed calls, cached heavy computation, rehearsed flow.</p>
            </div>
            <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-zinc-700">
              <Sparkles size={12} className="mr-1 inline" />
              This page is optimized for live demo control so the whole sequence stays under 6 minutes.
            </div>
          </div>
        </section>

        <section className="mt-6 grid gap-4 lg:grid-cols-2">
          <div className="glass rounded-2xl border border-emerald-900/10 p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-600">Roadmap</p>
            <div className="mt-3 space-y-2 text-sm text-zinc-800">
              <p><strong>Phase 1:</strong> Hackathon MVP with search, application AI, photo analysis, scoring, lease review.</p>
              <p><strong>Phase 2:</strong> Live listing aggregation, alert agent, preference learning, landlord reputation layer.</p>
              <p><strong>Phase 3:</strong> Landlord dashboard, messaging automation, co-living matching, renter badges.</p>
              <p><strong>Phase 4:</strong> Proprietary Housing Intelligence Model and external intelligence API licensing.</p>
            </div>
          </div>

          <div className="glass rounded-2xl border border-emerald-900/10 p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-600">Monetisation</p>
            <div className="mt-3 space-y-2 text-sm text-zinc-800">
              <p><strong>Free:</strong> basic semantic search, 3 AI applications/month, standard alerts, 1 lease review/month.</p>
              <p><strong>Pro (€9.99/mo):</strong> unlimited applications, full photo analysis, full scoring, unlimited lease reviews.</p>
              <p><strong>Landlord SaaS:</strong> tenant scoring, verified profiles, demand analytics, qualified-enquiry filtering.</p>
              <p><strong>Data/API:</strong> licensable intelligence for lenders, insurers, relocation services, data providers.</p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function QuickLink({ href, icon, label }: { href: string; icon: React.ReactNode; label: string }) {
  return (
    <Link
      href={href}
      className="flex items-center justify-between rounded-xl border border-emerald-900/10 bg-white/80 px-3 py-2 text-sm font-medium text-zinc-800 hover:bg-emerald-500/10"
    >
      <span className="inline-flex items-center gap-2">{icon}{label}</span>
      <ArrowRight size={13} />
    </Link>
  );
}
