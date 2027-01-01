// /api/admin/clean-users
//   GET  → returns all users + waitlist entries scored as junk, with reasons
//   POST → deletes the specified users and/or waitlist rows
//
// Admin-only. Uses the service-role client for the deletes so auth.users is
// removed cleanly (which cascades to profiles via FK).

import { createClient } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";
import { scoreEmail } from "@/lib/email-quality";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function requireAdmin() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in", status: 401 };
  const { data: me } = await supabase.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!me?.is_admin) return { error: "Admin only", status: 403 };
  return { user };
}

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return Response.json({ error: auth.error }, { status: auth.status });

  const admin = adminClient();

  // Pull everything we need to judge each user as real-or-bot. The auth.admin
  // listUsers gives us email_confirmed_at + last_sign_in_at (not on profiles).
  const [
    { data: profiles },
    { data: waitlist },
    { data: authList },
    { data: rides },
    { data: checkins },
    { data: planSessions },
  ] = await Promise.all([
    admin.from("profiles").select("id, email, name, created_at, preset, weekly_hours, started_at").order("created_at", { ascending: false }),
    admin.from("waitlist").select("id, email, name, source, created_at").order("created_at", { ascending: false }),
    admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    admin.from("rides").select("user_id"),
    admin.from("check_ins").select("user_id"),
    admin.from("plan_sessions").select("user_id"),
  ]);

  // Index auth data + activity counts by user_id for fast lookup.
  const authById = {};
  for (const u of (authList?.users || [])) authById[u.id] = u;

  const countBy = (rows) => {
    const c = {};
    for (const r of (rows || [])) c[r.user_id] = (c[r.user_id] || 0) + 1;
    return c;
  };
  const rideCount    = countBy(rides);
  const checkinCount = countBy(checkins);
  const sessionCount = countBy(planSessions);

  const NOW = Date.now();
  const DAY = 86400_000;

  function analyzeProfile(p) {
    const reasons = [...scoreEmail(p.email)];
    const authUser = authById[p.id];
    const ageDays = (NOW - new Date(p.created_at).getTime()) / DAY;

    // Strongest signal: signed up, never confirmed email, >24h old.
    // Real users confirm within minutes; bots never do because the address
    // either doesn't exist or nobody's reading it.
    if (authUser && !authUser.email_confirmed_at && ageDays > 1) {
      reasons.push(`never confirmed email (${Math.round(ageDays)}d old)`);
    }

    // Never signed in after signup (and old enough we'd expect a sign-in).
    if (authUser && !authUser.last_sign_in_at && ageDays > 2) {
      reasons.push("never signed in");
    }

    // Zero meaningful activity + >7 days old. Real users at least poke around.
    const rides     = rideCount[p.id]    || 0;
    const checkins  = checkinCount[p.id] || 0;
    const sessions  = sessionCount[p.id] || 0;
    const noActivity = rides === 0 && checkins === 0 && sessions === 0;
    if (noActivity && ageDays > 7) {
      reasons.push("zero activity after 7d");
    }

    return {
      ...p,
      reasons,
      activity: { rides, checkins, sessions },
      confirmed: !!authUser?.email_confirmed_at,
      lastSignIn: authUser?.last_sign_in_at || null,
      ageDays: Math.round(ageDays),
    };
  }

  const flaggedProfiles = (profiles || [])
    .map(analyzeProfile)
    .filter((p) => p.reasons.length > 0)
    // Sort: most-suspicious (most reasons) first, then oldest unconfirmed
    .sort((a, b) => b.reasons.length - a.reasons.length || b.ageDays - a.ageDays);

  const flaggedWaitlist = (waitlist || [])
    .map((w) => ({ ...w, reasons: scoreEmail(w.email) }))
    .filter((w) => w.reasons.length > 0);

  // Summary counts for the "Purge" one-click buttons.
  const unconfirmedOver24h = flaggedProfiles.filter(
    (p) => p.reasons.some((r) => r.startsWith("never confirmed"))
  ).map((p) => p.id);

  return Response.json({
    ok: true,
    profiles: flaggedProfiles,
    waitlist: flaggedWaitlist,
    totalProfiles: profiles?.length || 0,
    totalWaitlist: waitlist?.length || 0,
    unconfirmedOver24h,
  });
}

export async function POST(request) {
  const auth = await requireAdmin();
  if (auth.error) return Response.json({ error: auth.error }, { status: auth.status });

  const { profileIds = [], waitlistIds = [] } = await request.json();
  const admin = adminClient();

  let deletedUsers = 0, deletedWaitlist = 0;
  const errors = [];

  // Delete auth users (cascades to profiles via the profiles.id FK).
  for (const id of profileIds) {
    try {
      const { error } = await admin.auth.admin.deleteUser(id);
      if (error) errors.push(`profile ${id}: ${error.message}`);
      else deletedUsers++;
    } catch (e) {
      errors.push(`profile ${id}: ${e.message}`);
    }
  }

  // Delete waitlist rows in a single call.
  if (waitlistIds.length > 0) {
    const { error, count } = await admin.from("waitlist").delete({ count: "exact" }).in("id", waitlistIds);
    if (error) errors.push(`waitlist batch: ${error.message}`);
    else deletedWaitlist = count || waitlistIds.length;
  }

  return Response.json({
    ok: errors.length === 0,
    deletedUsers,
    deletedWaitlist,
    errors: errors.slice(0, 10),
  });
}
