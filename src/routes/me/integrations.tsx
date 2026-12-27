import { SITE_NAME } from "@/lib/public-site/brand";
import { createFileRoute } from "@tanstack/react-router";

import { PageHeader, Placeholder, PlaceholderRow } from "@/components/app-shell";
import {
  formatGarminNote,
  formatReceivedStatus,
  formatSyncStatus,
  formatWorkerStatus,
} from "@/lib/health/format";
import { getGithubStatus } from "@/lib/github/github.functions";
import { accountStatus } from "@/lib/github/making";
import { getLatestGarminDay, getWorkerRun } from "@/lib/health/health.functions";
import { getNutritionReceivedAt } from "@/lib/nutrition/nutrition.functions";

export const Route = createFileRoute("/me/integrations")({
  head: () => ({
    meta: [
      { title: `Sources — ${SITE_NAME}` },
      {
        name: "description",
        content: "Manage the data sources that will feed your private workspace.",
      },
      { property: "og:title", content: `Sources — ${SITE_NAME}` },
      {
        property: "og:description",
        content: "Manage the data sources that will feed your private workspace.",
      },
    ],
  }),
  loader: async () => {
    const [garminRun, latestGarminDay, hevyRun, goodreadsRun, nutritionReceivedAt, github] =
      await Promise.all([
        getWorkerRun({ data: { source: "garmin" } }),
        getLatestGarminDay(),
        getWorkerRun({ data: { source: "hevy" } }),
        getWorkerRun({ data: { source: "goodreads" } }),
        getNutritionReceivedAt(),
        getGithubStatus(),
      ]);
    return { garminRun, latestGarminDay, hevyRun, goodreadsRun, nutritionReceivedAt, github };
  },
  component: Integrations,
});

function Integrations() {
  const { garminRun, latestGarminDay, hevyRun, goodreadsRun, nutritionReceivedAt, github } =
    Route.useLoaderData();
  const now = new Date();
  const githubAccounts = github.accounts.map((account) =>
    accountStatus(account, github.contributions, now),
  );

  return (
    <>
      <PageHeader
        eyebrow="Sources"
        title="Where the data comes from"
        subtitle="Local integrations feed your private database."
      />

      <div className="grid gap-4">
        <section className="rounded-3xl border border-border bg-card p-5">
          <h2 className="text-sm font-medium">GitHub</h2>
          <div className="mt-2">
            {githubAccounts.length === 0 ? (
              <PlaceholderRow label="No account connected" value="Not connected" />
            ) : (
              githubAccounts.map(({ account, lastSyncedAt, warnings }) => (
                <div key={account.id} className="border-b border-border last:border-0">
                  <PlaceholderRow
                    label={account.label}
                    value={lastSyncedAt ? formatSyncStatus(lastSyncedAt) : "Never synced"}
                  />
                  {warnings.map((warning) => (
                    <p key={warning} role="alert" className="pb-3 text-xs text-destructive">
                      {warning}
                    </p>
                  ))}
                </div>
              ))
            )}
          </div>
        </section>

        <section className="rounded-3xl border border-border bg-card p-5">
          <h2 className="text-sm font-medium">Planned sources</h2>
          <div className="mt-2">
            <PlaceholderRow label="Hevy workouts" value={formatWorkerStatus(hevyRun, now)} />
            <PlaceholderRow
              label="Garmin health & activities"
              value={formatWorkerStatus(garminRun, now)}
            />
            <PlaceholderRow
              label="Goodreads reading"
              value={formatWorkerStatus(goodreadsRun, now)}
            />
            <PlaceholderRow
              label="Nutrition from the phone"
              value={formatReceivedStatus(nutritionReceivedAt)}
            />
            <PlaceholderRow label="Weight" value="Manual entry" />
            <PlaceholderRow label="Computer activity" value="Not connected" />
            <PlaceholderRow label="iPhone Screen Time" value="Manual entry" />
          </div>
        </section>

        <Placeholder
          label="Garmin sync"
          note={formatGarminNote(garminRun, latestGarminDay, now)}
          height="h-20"
        />
        <Placeholder label="Manual entry forms" note="Screen time." height="h-24" />
      </div>
    </>
  );
}
