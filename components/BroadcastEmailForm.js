"use client";

// Admin broadcast email tool. Writes a subject + HTML body, previews via dry
// run (sends only to admins), then sends to everyone on confirmation. Lives
// on the /admin page.

import { useState } from "react";
import Icon from "@/lib/icons";

// Default template — the beta thank-you message pre-filled. Admin can edit
// the subject + body before sending, so this doubles as a starting point
// for any future announcement by swapping the HTML.
// ---------------------------------------------------------------------------
// Templates. Each has a { label, subject, html } shape. The HTML all shares
// the same RidgeLine frame (dark card, peach accent, orange CTA) so every
// broadcast looks on-brand. Add more by pushing onto TEMPLATES.
// ---------------------------------------------------------------------------

const BETA_THANKYOU_SUBJECT = "Pete here — a thank you + 2 free years for early RidgeLine riders";
const BETA_THANKYOU_HTML = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;padding:0;background:#1a2a30;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#e8ebec;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#1a2a30;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#262a2b;border-radius:16px;border:1px solid #2d5c6c;overflow:hidden;">
        <tr><td style="padding:36px 40px 8px;">
          <div style="font-size:20px;font-weight:800;letter-spacing:0.5px;color:#f8b6a6;">🏔️ RidgeLine</div>
        </td></tr>

        <tr><td style="padding:16px 40px 8px;">
          <h1 style="margin:0 0 12px;font-size:24px;font-weight:800;color:#e8ebec;line-height:1.3;">
            Thanks for joining the beta.
          </h1>
          <p style="margin:0 0 12px;font-size:15px;line-height:1.55;color:#a7bcc4;">
            You're one of the first riders inside RidgeLine. I built it because every training app I tried
            was really a road-cycling app with MTB glued on — and I wanted something that actually understood
            how mountain bikers get better. You're here early, which means your feedback shapes what this becomes.
          </p>
          <p style="margin:0 0 16px;font-size:14px;line-height:1.55;color:#a7bcc4;font-style:italic;">
            If it's been a while since you signed up — apologies for the radio silence.
            I've been heads-down building. You're about to see a lot more from me.
          </p>
        </td></tr>

        <tr><td style="padding:0 40px;">
          <div style="background:rgba(248,182,166,0.10);border:1px solid rgba(248,182,166,0.35);border-radius:12px;padding:18px 20px;margin:4px 0 20px;">
            <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:0.5px;color:#f8b6a6;margin-bottom:6px;">
              🎁 Early-access perk
            </div>
            <div style="font-size:16px;font-weight:700;color:#e8ebec;line-height:1.4;">
              You get free access for the next 2 years.
            </div>
            <div style="font-size:13px;color:#a7bcc4;margin-top:6px;line-height:1.5;">
              My way of saying thanks for being here while this thing is still being shaped.
              No surprise charges, no "beta ends, pay us now."
            </div>
          </div>
        </td></tr>

        <tr><td style="padding:0 40px 20px;">
          <h2 style="margin:16px 0 8px;font-size:17px;font-weight:700;color:#e8ebec;">What to do next</h2>
          <p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#a7bcc4;">
            If you haven't yet: connect Strava or Suunto on your Profile, then set up your plan.
            Takes 2 minutes. The dashboard starts filling in immediately with your real rides.
          </p>
        </td></tr>

        <tr><td align="center" style="padding:0 40px 24px;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" style="background:#f26838;border-radius:10px;">
            <a href="https://ridgeline-mtb.ca/plan/setup" style="display:inline-block;padding:14px 32px;font-size:15px;font-weight:700;color:#1a2a30;text-decoration:none;border-radius:10px;">
              Set up my plan →
            </a>
          </td></tr></table>
        </td></tr>

        <tr><td style="padding:0 40px 20px;">
          <h2 style="margin:16px 0 8px;font-size:17px;font-weight:700;color:#e8ebec;">What I'd love from you</h2>
          <p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#a7bcc4;">
            Reply to this email with anything that comes to mind as you use RidgeLine:
          </p>
          <ul style="margin:0 0 16px;padding-left:20px;color:#a7bcc4;font-size:14px;line-height:1.7;">
            <li>What's confusing or broken</li>
            <li>What's missing that you expected</li>
            <li>What you love (so I know not to break it)</li>
            <li>What would make you recommend this to a riding friend</li>
          </ul>
          <p style="margin:0;font-size:14px;line-height:1.55;color:#a7bcc4;">
            Short notes, long rants, screenshots — all welcome. Every reply goes straight to me.
          </p>
        </td></tr>

        <tr><td style="padding:24px 40px 32px;border-top:1px solid #2d5c6c;">
          <p style="margin:0;font-size:13px;line-height:1.5;color:#7a8a91;">
            Thanks for being here.<br>
            — Pete, RidgeLine
          </p>
        </td></tr>
      </table>
      <p style="margin:24px 0 32px;font-size:11px;color:#5a6a71;text-align:center;">
        You're receiving this because you signed up at ridgeline-mtb.ca.
      </p>
    </td></tr>
  </table>
</body>
</html>`;

const SECURITY_UPDATE_SUBJECT = "RidgeLine just got a security upgrade";
const SECURITY_UPDATE_HTML = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;padding:0;background:#1a2a30;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#e8ebec;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#1a2a30;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#262a2b;border-radius:16px;border:1px solid #2d5c6c;overflow:hidden;">
        <tr><td style="padding:36px 40px 8px;">
          <div style="font-size:20px;font-weight:800;letter-spacing:0.5px;color:#f8b6a6;">🏔️ RidgeLine</div>
        </td></tr>

        <tr><td style="padding:16px 40px 8px;">
          <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:0.8px;color:#f8b6a6;margin-bottom:8px;">
            🔒 Security update
          </div>
          <h1 style="margin:0 0 12px;font-size:24px;font-weight:800;color:#e8ebec;line-height:1.3;">
            Your account just got tougher.
          </h1>
          <p style="margin:0 0 16px;font-size:15px;line-height:1.55;color:#a7bcc4;">
            Quick note from Pete. Ahead of opening RidgeLine up more widely, I've rolled out a
            handful of security upgrades so your account and your training data stay locked down.
          </p>
        </td></tr>

        <tr><td style="padding:0 40px 8px;">
          <div style="background:rgba(248,182,166,0.08);border:1px solid rgba(248,182,166,0.28);border-radius:12px;padding:18px 20px;margin:4px 0 20px;">
            <div style="font-size:13px;font-weight:700;color:#e8ebec;margin-bottom:8px;">What's new under the hood</div>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:13px;line-height:1.55;color:#a7bcc4;">
              <tr><td style="padding:6px 0;"><span style="color:#f8b6a6;font-weight:700;">·</span> <strong style="color:#e8ebec;">Bot protection on signup</strong> — Cloudflare's CAPTCHA blocks automated accounts before they touch the database.</td></tr>
              <tr><td style="padding:6px 0;"><span style="color:#f8b6a6;font-weight:700;">·</span> <strong style="color:#e8ebec;">Rate limiting</strong> — signup and waitlist endpoints throttle abusive traffic per IP.</td></tr>
              <tr><td style="padding:6px 0;"><span style="color:#f8b6a6;font-weight:700;">·</span> <strong style="color:#e8ebec;">Hardened email delivery</strong> — moved to a dedicated transactional provider with proper bounce handling, so password resets and confirmations land reliably.</td></tr>
              <tr><td style="padding:6px 0;"><span style="color:#f8b6a6;font-weight:700;">·</span> <strong style="color:#e8ebec;">Junk signup detection</strong> — disposable-domain and bot-pattern filtering, plus an admin sweep for unverified accounts.</td></tr>
              <tr><td style="padding:6px 0;"><span style="color:#f8b6a6;font-weight:700;">·</span> <strong style="color:#e8ebec;">Database access review</strong> — row-level security audited across every table so your rides, check-ins and chats are only ever visible to you (and your coach, if you have one).</td></tr>
            </table>
          </div>
        </td></tr>

        <tr><td style="padding:0 40px 20px;">
          <h2 style="margin:8px 0 8px;font-size:17px;font-weight:700;color:#e8ebec;">What you need to do</h2>
          <p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#a7bcc4;">
            Nothing. All of the above is already live and runs in the background.
            No password resets, no re-logins, no action needed.
          </p>
          <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#a7bcc4;">
            If you spot anything that feels off — an email you didn't expect, a login
            you don't recognise — just hit reply and let me know directly.
          </p>
        </td></tr>

        <tr><td align="center" style="padding:0 40px 24px;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" style="background:#f26838;border-radius:10px;">
            <a href="https://ridgeline-mtb.ca/dashboard" style="display:inline-block;padding:14px 32px;font-size:15px;font-weight:700;color:#1a2a30;text-decoration:none;border-radius:10px;">
              Open RidgeLine →
            </a>
          </td></tr></table>
        </td></tr>

        <tr><td style="padding:24px 40px 32px;border-top:1px solid #2d5c6c;">
          <p style="margin:0;font-size:13px;line-height:1.5;color:#7a8a91;">
            Thanks for trusting me with your training data.<br>
            — Pete, RidgeLine
          </p>
        </td></tr>
      </table>
      <p style="margin:24px 0 32px;font-size:11px;color:#5a6a71;text-align:center;">
        You're receiving this because you have a RidgeLine account at ridgeline-mtb.ca.
      </p>
    </td></tr>
  </table>
</body>
</html>`;

const TEMPLATES = [
  { id: "beta-thankyou",   label: "Beta thank-you + 2 years free", subject: BETA_THANKYOU_SUBJECT,   html: BETA_THANKYOU_HTML },
  { id: "security-update", label: "Security upgrade announcement", subject: SECURITY_UPDATE_SUBJECT, html: SECURITY_UPDATE_HTML },
];

export default function BroadcastEmailForm() {
  const [templateId, setTemplateId] = useState(TEMPLATES[0].id);
  const [subject, setSubject] = useState(TEMPLATES[0].subject);
  const [html, setHtml]       = useState(TEMPLATES[0].html);
  const [busy, setBusy]       = useState(false);
  const [result, setResult]   = useState(null);
  const [error, setError]     = useState("");

  async function send(dryRun) {
    setError(""); setResult(null);
    const confirmMsg = dryRun
      ? "Send preview email to admins only?"
      : "Send this email to ALL users? This cannot be undone.";
    if (!window.confirm(confirmMsg)) return;
    setBusy(true);
    try {
      const res = await fetch("/api/admin/announce", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject, html, audience: "all", dryRun }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Send failed");
      setResult(data);
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  }

  return (
    <section className="card mb-6">
      <h2 className="text-lg font-bold mb-1">Broadcast email</h2>
      <p className="text-sm text-[var(--muted)] mb-4">
        Send an on-brand HTML email to every user. Always do a preview first (sends only to admins)
        to verify it renders correctly in your inbox before blasting.
      </p>

      <label className="field-label">Template</label>
      <select
        className="input mb-3"
        value={templateId}
        onChange={(e) => {
          const t = TEMPLATES.find((x) => x.id === e.target.value);
          if (!t) return;
          // Swap in the template's subject + html. Any in-flight edits are
          // discarded — that's the point of picking a new template.
          setTemplateId(t.id);
          setSubject(t.subject);
          setHtml(t.html);
        }}
      >
        {TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
      </select>

      <label className="field-label">Subject</label>
      <input className="input mb-3" value={subject} onChange={(e) => setSubject(e.target.value)} />

      <label className="field-label">HTML body</label>
      <textarea
        rows={12} value={html} onChange={(e) => setHtml(e.target.value)}
        className="input font-mono"
        style={{ fontSize: 12, whiteSpace: "pre", overflowX: "auto" }}
      />
      <p className="text-[11px] text-[var(--muted)] mt-1 mb-4">
        Full HTML allowed. Use inline styles only — most email clients strip &lt;style&gt; blocks.
      </p>

      {error && <p className="text-[var(--red,#e87262)] text-sm mb-3">⚠ {error}</p>}
      {result && (
        <div className="p-3 rounded-lg mb-3" style={{
          background: "rgba(92,184,92,.10)", border: "1px solid rgba(92,184,92,.4)",
        }}>
          <p className="text-sm text-[var(--green,#5cb85c)]">
            ✓ {result.dryRun ? "Preview" : "Broadcast"} sent — {result.sent} delivered, {result.failed} failed
            {result.recipients && ` (out of ${result.recipients} recipients)`}.
          </p>
          {result.errors?.length > 0 && (
            <ul className="text-xs text-[var(--muted)] mt-2 space-y-0.5">
              {result.errors.map((e, i) => <li key={i}>• {e}</li>)}
            </ul>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button onClick={() => send(true)} disabled={busy} className="btn-ghost text-sm inline-flex items-center gap-1.5">
          <Icon name="send" size={13} />
          {busy ? "Sending…" : "Send preview (admins only)"}
        </button>
        <button onClick={() => send(false)} disabled={busy} className="btn-primary text-sm inline-flex items-center gap-1.5">
          <Icon name="send" size={13} stroke="#1a2a30" />
          {busy ? "Sending…" : "Send to all users"}
        </button>
      </div>
    </section>
  );
}
