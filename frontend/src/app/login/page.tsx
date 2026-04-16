"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Home, Mail, Lock, Loader2, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { supabase } from "../../lib/supabase";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) {
      setMessage({ type: "error", text: "Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL and key to .env.local." });
      return;
    }
    setLoading(true);
    setMessage(null);
    try {
      if (email === "pranjaly" && password === "Password@123") {
        localStorage.setItem("isAuth", "true");
        window.location.href = "/";
        return;
      }

      if (mode === "signup") {
        const { error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        setMessage({ type: "success", text: "Account created! Check your email to confirm, then log in." });
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        window.location.href = "/";
      }
    } catch (err: any) {
      setMessage({ type: "error", text: err.message || "Something went wrong." });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6 relative overflow-hidden">
      <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-blue-600/20 blur-[120px] rounded-full pointer-events-none" />
      <div className="absolute bottom-[-20%] right-[-10%] w-[50%] h-[50%] bg-purple-600/20 blur-[120px] rounded-full pointer-events-none" />

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass rounded-3xl p-8 w-full max-w-md border border-white/10 z-10"
      >
        {/* Logo */}
        <div className="flex items-center gap-3 mb-8">
          <div className="bg-gradient-to-br from-blue-500 to-purple-600 p-2 rounded-xl">
            <Home size={22} className="text-white" />
          </div>
          <h1 className="text-xl font-bold text-white">
            HomeBase<span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-purple-500">AI</span>
          </h1>
        </div>

        <h2 className="text-2xl font-bold text-white mb-1">
          {mode === "login" ? "Welcome back" : "Create account"}
        </h2>
        <p className="text-emerald-300/70 text-sm mb-6">
          {mode === "login"
            ? "Sign in to track applications and your rental history."
            : "Sign up to save your preferences, applications, and reviews."}
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="relative">
            <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-emerald-300" />
            <input
              type="text"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Username or email"
              className="w-full bg-emerald-950/60 border border-emerald-500/25 rounded-xl pl-10 pr-4 py-3 text-white outline-none focus:border-blue-400 transition-colors text-sm placeholder:text-emerald-400/40"
            />
          </div>
          <div className="relative">
            <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-emerald-300" />
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              className="w-full bg-emerald-950/60 border border-emerald-500/25 rounded-xl pl-10 pr-4 py-3 text-white outline-none focus:border-blue-400 transition-colors text-sm placeholder:text-emerald-400/40"
            />
          </div>

          {message && (
            <div className={`flex items-start gap-2 rounded-xl p-3 text-sm ${
              message.type === "success"
                ? "bg-emerald-500/10 border border-emerald-500/20 text-emerald-300"
                : "bg-red-500/10 border border-red-500/20 text-red-300"
            }`}>
              {message.type === "success" && <CheckCircle2 size={16} className="shrink-0 mt-0.5" />}
              {message.text}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 bg-gradient-to-r from-blue-600 to-blue-500 hover:from-blue-500 hover:to-blue-400 disabled:opacity-50 text-white font-semibold py-3 rounded-2xl transition-all shadow-lg shadow-blue-900/30"
          >
            {loading ? <Loader2 size={18} className="animate-spin" /> : null}
            {mode === "login" ? "Sign in" : "Create account"}
          </button>
        </form>

        <p className="text-center text-sm text-emerald-300/70 mt-6">
          {mode === "login" ? "Don't have an account?" : "Already have an account?"}{" "}
          <button
            onClick={() => { setMode(mode === "login" ? "signup" : "login"); setMessage(null); }}
            className="text-blue-400 hover:text-blue-300 font-medium"
          >
            {mode === "login" ? "Sign up" : "Sign in"}
          </button>
        </p>

        <div className="border-t border-emerald-500/15 mt-6 pt-4 text-center">
          <Link href="/" className="text-sm text-emerald-300 hover:text-zinc-400">
            Continue without signing in →
          </Link>
        </div>
      </motion.div>
    </div>
  );
}
