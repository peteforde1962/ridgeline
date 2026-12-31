"use client";

// Admin tool to review flagged junk signups (disposable domains, test patterns,
// bot-style addresses) and bulk-delete them before they tank Resend's sender
// reputation. Lists both profile accounts and waitlist entries.

import { useEffect, useState } from "react";
import Icon from "@/lib/icons";

export default function CleanUsersForm() {
  const [data, setData]       = useState(null);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState({ profiles: new Set(), waitlist: new Set() });
  const [busy, setBusy]       = useState(false);
  const [result, setResult]   = useState(null);
  const [error, setError]     = useState("");

  async function load() {
    setLoading(true); setError("");
    try {
      const res = await fetch("/api/admin/clean-users");
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Load failed");
      setData(json);
      // Auto-select everything flagged so one click wipes it all.
      setSelected({
        profiles: new Set((json.profiles || []).map((p) => p.id)),
        waitlist: new Set((json.waitlist || []).map((w) => w.id)),
      });
    } catch (e) { setError(e.message); }
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  function toggle(bucket, id) {
    setSelected((cur) => {
      const next = { ...cur, [bucket]: new Set(cur[bucket]) };
      next[bucket].has(id) ? next[bucket].delete(id) : next[bucket].add(id);
      return next;
    });
  }

  async function del() {
    const profileIds  = Array.from(selected.profiles);
    const waitlistIds = Array.from(selected.waitlist);
    const total = profileIds.length + waitlistIds.length;
    if (total === 0) { alert("Nothing selected."); return; }
    if (!window.confirm(
      `Permanently delete ${profileIds.length} user account${profileIds.length === 1 ? "" : "s"} and ${waitlistIds.length} waitlist entr${waitlistIds.length === 1 ? "y" : "ies"}?\n\nThis cannot be undone.`
    )) return;
    setBusy(true); setResult(null); setError("");
    try {
      const res = await fetch("/api/admin/clean-users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileIds, waitlistIds }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Delete failed");
      setResult(json);
      await load();
    } catch (e) { setError(e.message); }
    setBusy(false);
  }

  const flaggedCount = (data?.profiles?.length || 0) + (data?.waitlist?.length || 0);
  const selectedCount = selected.profiles.size + selected.waitlist.size;

  return (
    <section className="card mb-6">
      <div className="flex items-baseline justify-between mb-2 gap-2 flex-wrap">
        <div>
          <h2 className="text-lg font-bold mb-0.5">Clean junk signups</h2>
          <p className="text-xs text-[var(--muted)]">
            Flags suspicious email addresses (disposable domains, test patterns, bot-style locals)
            across users + waitlist. Delete selectively to keep your Resend reputation clean.
          </p>
        </div>
        <button onClick={load} disabled={loading} className="btn-ghost text-sm inline-flex items-center gap-1.5">
          <Icon name="refresh" size={13} />
          {loading ? "Scanning…" : "Rescan"}
        </button>
      </div>

      {error && <p className="text-[var(--red,#e87262)] text-sm mb-3">⚠ {error}</p>}
      {result && (
        <p className="text-sm text-[var(--green,#5cb85c)] mb-3">
          ✓ Deleted {result.deletedUsers} user{result.deletedUsers === 1 ? "" : "s"} and {result.deletedWaitlist} waitlist row{result.deletedWaitlist === 1 ? "" : "s"}.
        </p>
      )}

      {!data ? (
        <p className="text-sm text-[var(--muted)]">Scanning…</p>
      ) : flaggedCount === 0 ? (
        <div className="text-sm text-[var(--muted)] p-3 rounded-lg"
             style={{ background: "rgba(92,184,92,.08)", border: "1px solid rgba(92,184,92,.3)" }}>
          ✓ Clean — no suspicious signups out of {data.totalProfiles} users + {data.totalWaitlist} waitlist entries.
        </div>
      ) : (
        <>
          <p className="text-sm text-[var(--muted)] mb-3">
            <strong className="text-[var(--text)]">{flaggedCount}</strong> flagged
            {" "}({data.profiles.length} user{data.profiles.length === 1 ? "" : "s"},
            {" "}{data.waitlist.length} waitlist entr{data.waitlist.length === 1 ? "" : "ies"})
            out of {data.totalProfiles + data.totalWaitlist} total.
          </p>

          {data.profiles.length > 0 && (
            <>
              <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--muted)] mb-2">
                Flagged user accounts
              </h3>
              <ul className="space-y-1 mb-4">
                {data.profiles.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 text-sm p-2 rounded"
                      style={{ background: "rgba(255,255,255,.03)", border: "1px solid var(--line)" }}>
                    <input type="checkbox" checked={selected.profiles.has(p.id)}
                           onChange={() => toggle("profiles", p.id)} />
                    <div className="flex-1 min-w-0">
                      <div className="font-mono text-[12px] truncate">{p.email || "(no email)"}</div>
                      <div className="text-[11px] text-[var(--muted)]">
                        {p.name ? <>{p.name} · </> : null}
                        {new Date(p.created_at).toLocaleDateString()}
                        {" · "}
                        {p.reasons.map((r) => (
                          <span key={r} style={{ color: "var(--red,#e87262)", marginRight: 8 }}>{r}</span>
                        ))}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}

          {data.waitlist.length > 0 && (
            <>
              <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--muted)] mb-2">
                Flagged waitlist entries
              </h3>
              <ul className="space-y-1 mb-4">
                {data.waitlist.map((w) => (
                  <li key={w.id} className="flex items-center gap-3 text-sm p-2 rounded"
                      style={{ background: "rgba(255,255,255,.03)", border: "1px solid var(--line)" }}>
                    <input type="checkbox" checked={selected.waitlist.has(w.id)}
                           onChange={() => toggle("waitlist", w.id)} />
                    <div className="flex-1 min-w-0">
                      <div className="font-mono text-[12px] truncate">{w.email}</div>
                      <div className="text-[11px] text-[var(--muted)]">
                        {w.name ? <>{w.name} · </> : null}
                        {w.source ? <>src={w.source} · </> : null}
                        {new Date(w.created_at).toLocaleDateString()}
                        {" · "}
                        {w.reasons.map((r) => (
                          <span key={r} style={{ color: "var(--red,#e87262)", marginRight: 8 }}>{r}</span>
                        ))}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}

          <div className="flex items-center gap-2 flex-wrap">
            <button onClick={del} disabled={busy || selectedCount === 0}
                    className="btn-primary text-sm inline-flex items-center gap-1.5"
                    style={{ background: "var(--red,#e87262)" }}>
              <Icon name="trash" size={13} stroke="#1a2a30" />
              {busy ? "Deleting…" : `Delete selected (${selectedCount})`}
            </button>
            <button type="button" onClick={() => setSelected({ profiles: new Set(), waitlist: new Set() })}
                    className="btn-ghost text-sm">
              Clear selection
            </button>
          </div>
        </>
      )}
    </section>
  );
}
