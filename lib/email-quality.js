// Heuristic email quality scoring. Used by the admin "Clean users" tool to
// flag obviously-junk signups before we blast them emails and tank our Resend
// sender reputation.
//
// Each check returns a string reason when the email looks bad; null when it
// looks fine. scoreEmail(email) aggregates reasons — if the array is non-empty
// the email is flagged.

// Well-known disposable / throwaway inbox providers. If you spot more coming
// through your signups, add them here.
const DISPOSABLE_DOMAINS = new Set([
  "mailinator.com", "mailinator.net", "mailinator.org",
  "guerrillamail.com", "guerrillamail.info", "guerrillamail.biz",
  "guerrillamail.net", "guerrillamail.org", "guerrillamailblock.com",
  "sharklasers.com", "grr.la",
  "10minutemail.com", "10minutemail.net",
  "temp-mail.org", "tempmail.com", "tempmail.net",
  "yopmail.com", "yopmail.fr",
  "maildrop.cc", "dispostable.com", "fakeinbox.com",
  "throwawaymail.com", "trashmail.com", "trashmail.net",
  "minuteinbox.com", "mohmal.com", "mailnesia.com",
  "spambox.us", "getnada.com", "nada.email",
  "mytemp.email", "emailondeck.com", "fakemail.net",
  "burnermail.io", "33mail.com", "mailcatch.com",
  "anonbox.net", "mailinator.co.uk", "mintemail.com",
]);

function domain(email) {
  const at = email.lastIndexOf("@");
  return at > 0 ? email.slice(at + 1).toLowerCase() : "";
}
function local(email) {
  const at = email.lastIndexOf("@");
  return at > 0 ? email.slice(0, at).toLowerCase() : "";
}

export function scoreEmail(raw) {
  const reasons = [];
  if (!raw || typeof raw !== "string") {
    return ["empty"];
  }
  const email = raw.trim().toLowerCase();

  // Structure check — not a valid email shape at all
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return ["invalid format"];
  }

  const d = domain(email);
  const l = local(email);

  // Disposable / throwaway provider
  if (DISPOSABLE_DOMAINS.has(d)) reasons.push("disposable domain");

  // Fully-single-char local part ("a@a.com", "x@gmail.com")
  if (l.length <= 1) reasons.push("single-char local part");

  // Entire local is just one repeated character ("aaaa@...", "xxxxx@...")
  if (l.length >= 2 && /^(.)\1+$/.test(l)) reasons.push("repeated-char local");

  // Classic test/junk patterns
  if (/^(test|admin|user|asdf|qwerty|foo|bar|baz|example|noreply|no-reply|null|none)/.test(l)) {
    reasons.push("test/junk pattern");
  }
  if (/^(test|example|invalid|localhost)\./.test(d) || d === "test.com" || d === "example.com") {
    reasons.push("test/junk domain");
  }

  // Domain with no dot in the TLD (rare but seen in spam)
  if (!/\.[a-z]{2,}$/.test(d)) reasons.push("suspect TLD");

  // Local part is mostly digits (6+ chars, >70% numeric) — bot-style
  if (l.length >= 6) {
    const digits = (l.match(/\d/g) || []).length;
    if (digits / l.length > 0.7) reasons.push("mostly-digit local");
  }

  // Very long local part (>40 chars is almost always generated)
  if (l.length > 40) reasons.push("abnormally long local");

  // Domain is an IP literal (very rare legit case, spammy common)
  if (/^\d+\.\d+\.\d+\.\d+$/.test(d)) reasons.push("ip-literal domain");

  return reasons;
}

// True if the email is clearly junk and should be auto-flagged.
export function isJunk(email) {
  return scoreEmail(email).length > 0;
}
