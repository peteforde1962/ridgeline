"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import LogoMark from "@/components/LogoMark";
import TurnstileWidget from "@/components/TurnstileWidget";

function rand6() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

export default function SignupPage() {
  const router = useRouter();
  const supabase = createClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("student");
  const [company, setCompany] = useState("");   // honeypot
  const [captchaToken, setCaptchaToken] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [info, setInfo] = useState("");

  // CAPTCHA is required only when NEXT_PUBLIC_TURNSTILE_SITE_KEY is set.
  // Lets us deploy the widget without forcing every signup to have a token
  // while the key is being configured.
  const captchaRequired = typeof window !== "undefined"
    && !!process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

  async function handleSignup(e) {
    e.preventDefault();
    setError(""); setInfo(""); setLoading(true);

    // Honeypot — a bot that auto-fills every field will populate this; real
    // users never see or type into it. Fake a success without actually calling
    // signUp so the bot moves on without knowing it failed.
    if (company.trim().length > 0) {
      setTimeout(() => {
        setLoading(false);
        setInfo("Check your email to confirm your account, then sign in.");
      }, 500);
      return;
    }

    // Pass emailRedirectTo explicitly so Supabase confirmation links point to
    // the current host (production, preview, or localhost) — not the project's
    // Site URL default. Requires the URL to be in the Redirect URLs allowlist
    // under Supabase → Authentication → URL Configuration.
    const redirectTo = typeof window !== "undefined"
      ? `${window.location.origin}/dashboard`
      : undefined;

    if (captchaRequired && !captchaToken) {
      setLoading(false);
      setError("Please complete the CAPTCHA below before signing up.");
      return;
    }

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: redirectTo,
        // Supabase verifies this token server-side against the secret you
        // paste into its CAPTCHA config. No-op if CAPTCHA isn't enabled.
        ...(captchaToken ? { captchaToken } : {}),
      },
    });
    if (error) { setLoading(false); setError(error.message); return; }

    // Fire a notification to admins so you know immediately when someone
    // signs up, instead of only discovering it later via /admin. Non-blocking
    // — swallow errors so a notification hiccup doesn't break the signup UX.
    fetch("/api/signups/notify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email, role,
        source: typeof window !== "undefined"
          ? new URLSearchParams(window.location.search).get("src") || null
          : null,
      }),
    }).catch(() => {});

    // If we got a session immediately, update the role on the auto-created profile.
    if (data.user && data.session) {
      const patch = { role };
      if (role === "coach") patch.coach_code = rand6();
      await supabase.from("profiles").update(patch).eq("id", data.user.id);
      setLoading(false);
      router.push(role === "coach" ? "/coaching" : "/dashboard");
      return;
    }

    setLoading(false);
    setInfo("Check your email to confirm your account, then sign in. Set your role from your Profile page after sign-in.");
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <form onSubmit={handleSignup} className="card max-w-md w-full">
        {/* Honeypot — invisible to real users, bots fill it. */}
        <div style={{
          position: "absolute", left: "-9999px", top: "-9999px",
          width: 1, height: 1, overflow: "hidden",
        }} aria-hidden="true">
          <label htmlFor="company_url">Company (leave blank)</label>
          <input
            id="company_url" name="company_url"
            type="text" tabIndex={-1} autoComplete="off"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
          />
        </div>

        <div className="flex items-center gap-3 mb-4">
          <LogoMark size={32} />
          <div className="font-extrabold text-xl">RidgeLine</div>
        </div>
        <h1 className="text-2xl font-extrabold mb-1">Create your account</h1>
        <p className="text-[var(--muted)] text-sm mb-4">Train smarter, ride further.</p>

        <label className="field-label">Email</label>
        <input
          type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
          className="input mb-3" placeholder="you@trail.com"
        />

        <label className="field-label">Password</label>
        <input
          type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)}
          className="input mb-4" placeholder="6+ characters"
        />

        <label className="field-label">I'm signing up as</label>
        <div className="flex gap-2 mb-4">
          <button type="button" onClick={() => setRole("student")}
            className={role === "student" ? "btn-primary text-sm" : "btn-ghost text-sm"}
            style={{ padding: "10px 16px", flex: 1 }}>
            Student
          </button>
          <button type="button" onClick={() => setRole("coach")}
            className={role === "coach" ? "btn-primary text-sm" : "btn-ghost text-sm"}
            style={{ padding: "10px 16px", flex: 1 }}>
            Coach
          </button>
        </div>

        <TurnstileWidget
          onToken={(t) => setCaptchaToken(t)}
          onError={() => setError("CAPTCHA failed to load. Refresh and try again.")}
        />

        {error && <p className="text-[var(--red2,#e87262)] text-sm mb-3">⚠ {error}</p>}
        {info && <p className="text-[var(--green2,#6cc28a)] text-sm mb-3">{info}</p>}

        <button type="submit" disabled={loading || (captchaRequired && !captchaToken)}
                className="btn-primary w-full justify-center">
          {loading ? "Creating account…" : "Create account"}
        </button>

        <p className="text-center text-sm text-[var(--muted)] mt-4">
          Already have one? <a href="/login" className="text-[var(--accent)] font-semibold">Sign in</a>
        </p>
      </form>
    </main>
  );
}
