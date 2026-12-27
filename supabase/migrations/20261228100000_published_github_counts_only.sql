-- Published GitHub contributions, as a count and nothing else (#245). The view from
-- 20261226170000 split each account's contributions by type and named the public
-- repositories committed to. The owner decided on 2026-12-27 that the public site says
-- only how many contributions each account made on a day.
--
-- Adding a column here publishes it. An account is identified by its detail level alone:
-- its label and login are private, because the counts-only account's could name an
-- organisation. The split by type, repository names and commit headlines are never
-- published.
--
-- day is GitHub's UTC date. An unpublished day hides the GitHub day with the same date.
drop view published.daily_github;

create view published.daily_github
with (security_barrier = true, security_invoker = false)
as
select
  counts.local_day as day,
  accounts.detail,
  coalesce(sum(counts.count), 0)::integer as contributions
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
  'Public: how many GitHub contributions the published owner made per GitHub (UTC) day and detail level. Readable by anyone.';

revoke all on published.daily_github from public, anon, authenticated;
grant select on published.daily_github to anon;
