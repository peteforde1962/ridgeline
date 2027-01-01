"use client";

// Cloudflare Turnstile CAPTCHA widget. Renders an invisible challenge that
// most users never see (Cloudflare decides). On success, calls onToken(token).
// The token is then passed to supabase.auth.signUp({ options: { captchaToken } })
// and Supabase verifies it server-side using the secret you configure there.
//
// Docs: https://developers.cloudflare.com/turnstile/

import { useEffect, useRef } from "react";

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onTurnstileLoad";

export default function TurnstileWidget({ onToken, onError }) {
  const containerRef = useRef(null);
  const widgetIdRef  = useRef(null);
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

  useEffect(() => {
    if (!siteKey || typeof window === "undefined") return;

    function render() {
      if (!window.turnstile || !containerRef.current) return;
      if (widgetIdRef.current) return;   // already rendered
      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        callback: (token) => onToken?.(token),
        "error-callback": (err) => onError?.(err),
        "expired-callback": () => onToken?.(null),
        theme: "dark",
      });
    }

    // Load Turnstile script once. Turnstile calls window.onTurnstileLoad when ready.
    if (!window.turnstile) {
      window.onTurnstileLoad = render;
      if (!document.querySelector(`script[src^="${SCRIPT_SRC.split("?")[0]}"]`)) {
        const s = document.createElement("script");
        s.src = SCRIPT_SRC;
        s.async = true; s.defer = true;
        document.head.appendChild(s);
      }
    } else {
      render();
    }

    return () => {
      if (widgetIdRef.current && window.turnstile) {
        try { window.turnstile.remove(widgetIdRef.current); } catch {}
        widgetIdRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteKey]);

  // If the env var isn't set, render nothing — signup works without CAPTCHA
  // until you configure it. Means you can deploy this component and flip the
  // Supabase toggle + env var on later without breaking signup in the meantime.
  if (!siteKey) return null;

  return <div ref={containerRef} className="my-3" />;
}
