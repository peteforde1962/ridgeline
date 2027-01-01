-- RLS audit — paste into Supabase SQL Editor and run.
-- Output shows every public table with:
--   • rls_enabled      — true/false. FALSE means anyone with the anon key can read.
--   • policy_count     — number of RLS policies. 0 + rls_enabled=true means table
--                        is locked down entirely (nobody can read, including users).
--   • policy_summary   — list of policies and what they cover
--
-- Rules of thumb for RidgeLine:
--   • rls_enabled = FALSE                  → RED. Enable RLS immediately.
--   • rls_enabled = TRUE, policies = 0     → tables that are meant to be admin-only
--                                            (service role bypasses RLS). OK only if
--                                            no app code uses supabase.from() to read.
--   • rls_enabled = TRUE, policies >= 1    → GREEN. Verify policies match intent.
--
-- Scope: public schema only. Supabase's internal schemas (auth, storage) are
-- managed by them and already have their own RLS.

select
  t.tablename,
  c.relrowsecurity as rls_enabled,
  coalesce(p.policy_count, 0) as policy_count,
  coalesce(p.policy_summary, '(no policies)') as policy_summary
from pg_tables t
join pg_class c on c.relname = t.tablename
  and c.relnamespace = (select oid from pg_namespace where nspname = t.schemaname)
left join (
  select
    schemaname, tablename,
    count(*) as policy_count,
    string_agg(policyname || ' (' || cmd || ')', ', ' order by cmd, policyname) as policy_summary
  from pg_policies
  where schemaname = 'public'
  group by schemaname, tablename
) p on p.schemaname = t.schemaname and p.tablename = t.tablename
where t.schemaname = 'public'
order by
  c.relrowsecurity asc,        -- RLS-disabled tables first (highest risk)
  coalesce(p.policy_count, 0) asc,  -- then policy-less tables
  t.tablename;
