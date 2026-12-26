-- Published GitHub contributions (#183): one row per GitHub day and detail level. See
-- 20261225150000 for how the published schema works, and why the view runs with its
-- owner's rights.
--
-- Adding a column here publishes it. An account is identified by its detail level alone:
-- its label and login are private, because the counts-only account's could name an
-- organisation. Commit headlines are never published.
--
-- day is GitHub's UTC date. An unpublished day hides the GitHub day with the same date.
create view published.daily_github
with (security_barrier = true, security_invoker = false)
as
select
  counts.local_day as day,
  accounts.detail,
  coalesce(sum(counts.count) filter (where counts.kind = 'commit'), 0)::integer as commits,
  coalesce(sum(counts.count) filter (where counts.kind = 'pull_request'), 0)::integer as pull_requests,
  coalesce(sum(counts.count) filter (where counts.kind = 'review'), 0)::integer as reviews,
  coalesce(sum(counts.count) filter (where counts.kind = 'issue'), 0)::integer as issues,
  coalesce(sum(counts.count) filter (where counts.kind = 'unsplit'), 0)::integer as unsplit,
  -- Names come only from a full-detail account and only for public repositories. The
  -- worker re-checks every stored repository before it stamps last_synced_at, so an old
  -- stamp means a repository may have been made private since: then none is named. The
  -- three hours match the Stale threshold in src/lib/sync/freshness.ts.
  array(
    select distinct commits.repo_name_with_owner
    from public.github_commits as commits
    join public.github_accounts as source on source.id = commits.account_id
    where accounts.detail = 'full'
      and source.detail = 'full'
      and source.last_synced_at > now() - interval '3 hours'
      and commits.user_id = owner.user_id
      and commits.local_day = counts.local_day
      and not commits.repo_is_private
    order by commits.repo_name_with_owner
  ) as repositories
from public.github_daily_contributions as counts
join public.github_accounts as accounts on accounts.id = counts.account_id
join publishing.published_owner as owner
  on owner.user_id = counts.user_id and owner.user_id = accounts.user_id
where not exists (
  select 1 from publishing.owner_unpublished_days as hidden
  where hidden.day = counts.local_day
)
group by owner.user_id, counts.local_day, accounts.detail;

comment on view published.daily_github is
  'Public: the published owner''s GitHub contributions per GitHub (UTC) day and detail level, with the names of public repositories. Readable by anyone.';

revoke all on published.daily_github from public, anon, authenticated;
grant select on published.daily_github to anon;
