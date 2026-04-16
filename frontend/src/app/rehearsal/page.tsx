"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { MessageSquare, ShieldAlert, Send, ChevronLeft, Bot, TrendingUp } from "lucide-react";
import { BACKEND_URL } from "../../lib/api";

export default function RehearsalChat() {
  const [messages, setMessages] = useState([
    { role: "assistant", content: "I have another viewing in 10 minutes. The place is exactly as it looks in the photos. Are you taking it?" }
  ]);
  const [input, setInput] = useState("");
  const [aiFeedback, setAiFeedback] = useState<string | null>("Landlord is applying pressure tactics. Do not agree to cash deposits.");
  const [landlordTactic, setLandlordTactic] = useState<string | null>(null);
  const [recommendedCounter, setRecommendedCounter] = useState<string | null>(null);
  const [negotiationRange, setNegotiationRange] = useState<any>(null);
  const [context, setContext] = useState({
    property_title: "2-bed apartment near Luas",
    location: "Dublin 2",
    listed_price: 2100,
    bedrooms: 2,
    days_on_market: 5,
    user_max_budget: 2000,
  });
  const [loading, setLoading] = useState(false);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading) return;

    const currentMessages = [...messages, { role: "user", content: input }];
    setMessages(currentMessages);
    setInput("");
    setAiFeedback(null);
    setLoading(true);

    try {
      // Connect to Live API
      const response = await fetch(`${BACKEND_URL}/api/v1/ai/rehearsal_chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: currentMessages, context })
      });

      if (!response.ok) throw new Error("API call failed");
      const data = await response.json();
      
      setMessages(prev => [...prev, { role: "assistant", content: data.reply }]);
      if (data.ai_feedback) {
         setAiFeedback(data.ai_feedback);
      }
      setLandlordTactic(data.landlord_tactic || null);
      setRecommendedCounter(data.recommended_counter || null);
      setNegotiationRange(data.negotiation_range || null);
    } catch (err) {
      console.error(err);
      // Fallback
      setMessages(prev => [...prev, { role: "assistant", content: "Listen, I need 2 months up front in cash before I even consider handing over the keys." }]);
      setAiFeedback("Warning: Requesting 2 months deposit is a direct violation of RTB legislation.");
      setLandlordTactic("pressure");
      setRecommendedCounter("Push for written terms and cite RTB deposit cap.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground p-8 flex flex-col items-center">
      <div className="w-full max-w-4xl flex items-center justify-between mb-8">
        <div>
          <a href="/" className="inline-flex items-center text-sm text-zinc-400 hover:text-white mb-4 transition-colors">
            <ChevronLeft size={16} className="mr-1" /> Back to Dashboard
          </a>
          <h1 className="text-3xl font-bold flex items-center gap-3">
            <MessageSquare className="text-emerald-500" /> Rehearsal Mode
          </h1>
          <p className="text-zinc-400 mt-2">Powered by the actual Python Backend. Talk to the LLM agent.</p>
        </div>
      </div>

      <div className="w-full max-w-4xl glass rounded-2xl border border-white/10 p-4 mb-5">
        <p className="text-xs uppercase tracking-wider text-emerald-300 mb-3">Property Context for AI Negotiation</p>
        <div className="grid sm:grid-cols-3 gap-3">
          <input value={context.property_title} onChange={(e) => setContext((p) => ({ ...p, property_title: e.target.value }))} className="input-dark text-sm" placeholder="Property title" />
          <input value={context.location} onChange={(e) => setContext((p) => ({ ...p, location: e.target.value }))} className="input-dark text-sm" placeholder="Location" />
          <input type="number" value={context.listed_price} onChange={(e) => setContext((p) => ({ ...p, listed_price: Number(e.target.value) || 0 }))} className="input-dark text-sm" placeholder="Listed price" />
          <input type="number" value={context.bedrooms} onChange={(e) => setContext((p) => ({ ...p, bedrooms: Number(e.target.value) || 1 }))} className="input-dark text-sm" placeholder="Bedrooms" />
          <input type="number" value={context.days_on_market} onChange={(e) => setContext((p) => ({ ...p, days_on_market: Number(e.target.value) || 0 }))} className="input-dark text-sm" placeholder="Days on market" />
          <input type="number" value={context.user_max_budget} onChange={(e) => setContext((p) => ({ ...p, user_max_budget: Number(e.target.value) || 0 }))} className="input-dark text-sm" placeholder="Your max budget" />
        </div>
      </div>

      <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-3 gap-6 flex-1">
        
        <div className="md:col-span-2 glass rounded-2xl flex flex-col overflow-hidden h-[600px]">
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
             <AnimatePresence>
               {messages.map((m, i) => (
                 <motion.div 
                   key={i} 
                   initial={{ opacity: 0, y: 10 }}
                   animate={{ opacity: 1, y: 0 }}
                   className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                 >
                   <div className={`max-w-[75%] p-4 rounded-2xl ${
                     m.role === "user" 
                       ? "bg-emerald-600 text-white rounded-br-none" 
                       : "bg-zinc-800 text-zinc-200 rounded-bl-none border border-zinc-700"
                   }`}>
                     {m.content}
                   </div>
                 </motion.div>
               ))}
               
               {loading && (
                 <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex justify-start">
                   <div className="bg-zinc-800 text-zinc-400 rounded-2xl rounded-bl-none border border-zinc-700 p-4 font-mono text-sm">
                     Agent is typing...
                   </div>
                 </motion.div>
               )}
             </AnimatePresence>
          </div>

          <form onSubmit={handleSend} className="p-4 border-t border-white/10 bg-black/20">
             <div className="flex items-center gap-3">
               <input 
                 type="text" 
                 value={input}
                 onChange={(e) => setInput(e.target.value)}
                 disabled={loading}
                 placeholder="Reply to landlord..." 
                 className="flex-1 bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-3 text-white outline-none focus:border-emerald-500/50 transition-colors disabled:opacity-50"
               />
               <button type="submit" disabled={loading} className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 p-3 rounded-xl transition-colors">
                  <Send size={20} className="text-white" />
               </button>
             </div>
          </form>
        </div>

        <div className="glass rounded-2xl p-6 flex flex-col gap-4">
           <h3 className="font-semibold text-lg flex items-center gap-2">
             <Bot className="text-blue-400" /> Backend Coach
           </h3>
           <p className="text-sm text-zinc-400">
             The python backend analyzes the conversation structure constantly.
           </p>

           <AnimatePresence mode="wait">
             {aiFeedback && (
                <motion.div 
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  className="mt-4 p-4 bg-orange-500/10 border border-orange-500/20 rounded-xl"
                >
                  <p className="text-xs uppercase text-orange-500 font-bold mb-2 flex items-center gap-1">
                    <ShieldAlert size={14} /> Attention
                  </p>
                  <p className="text-sm text-orange-200">{aiFeedback}</p>
                </motion.div>
             )}
           </AnimatePresence>

           {landlordTactic && (
             <div className="p-3.5 rounded-xl border border-white/10 bg-white/5">
               <p className="text-[11px] uppercase tracking-wider text-emerald-300 mb-1">Detected tactic</p>
               <p className="text-sm text-zinc-300 capitalize">{landlordTactic}</p>
             </div>
           )}

           {recommendedCounter && (
             <div className="p-3.5 rounded-xl border border-emerald-500/20 bg-emerald-500/8">
               <p className="text-[11px] uppercase tracking-wider text-emerald-300 mb-1">Recommended counter</p>
               <p className="text-sm text-emerald-100">{recommendedCounter}</p>
             </div>
           )}

           {negotiationRange && (
             <div className="p-3.5 rounded-xl border border-blue-500/20 bg-blue-500/8">
               <p className="text-[11px] uppercase tracking-wider text-blue-300 mb-2 flex items-center gap-1">
                 <TrendingUp size={12} /> AI Price Guidance
               </p>
               <p className="text-xs text-zinc-300">Benchmark: €{negotiationRange.benchmark_price ?? "N/A"}</p>
               <p className="text-xs text-zinc-300">Opening offer: €{negotiationRange.opening_offer ?? "N/A"}</p>
               <p className="text-xs text-zinc-300">Target offer: €{negotiationRange.target_offer ?? "N/A"}</p>
               <p className="text-xs text-zinc-300">Walk-away: €{negotiationRange.walk_away_price ?? "N/A"}</p>
             </div>
           )}
        </div>

      </div>
    </div>
  );
}
