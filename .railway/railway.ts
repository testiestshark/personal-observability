// Railway settings for the Garmin and Goodreads workers and the checker, kept in the repo so they cannot drift.
//
// Railway does not read this file when it deploys. A change here takes effect only when someone
// runs `railway config plan` and then `railway config apply`; see "Settings kept in the repo" in
// docs/integrations/RAILWAY.md.
import { defineRailway, github, project, service, volume } from "railway/iac";

// A named partial manages only what it declares. github-sync and hevy-sync are not declared, so
// applying this file cannot change or delete them.
export const partial = "sync-workers";

export default defineRailway(() => {
  const garminData = volume("garmin-sync-volume", {
    alerts: { usage: { "100": {}, "80": {}, "95": {} } },
    allowOnlineResize: true,
    region: "iad",
    sizeMB: 500,
  });

  const garminSync = service("garmin-sync", {
    source: github("testiestshark/personal-observability", { branch: "main", checkSuites: false }),
    build: {
      buildEnvironment: "V3",
      builder: "DOCKERFILE",
      dockerfilePath: "/scripts/garmin/Dockerfile",
      // Without this, every merge to main rebuilds the worker.
      watchPatterns: ["/scripts/garmin/**"],
    },
    start: "",
    replicas: { iad: 1 },
    deploy: { cronSchedule: "5 * * * *", restartPolicyType: "NEVER" },
    volumeMounts: { "/data": garminData },
  });

  const goodreadsData = volume("goodreads-sync-volume", {
    alerts: { usage: { "100": {}, "80": {}, "95": {} } },
    allowOnlineResize: true,
    region: "iad",
    sizeMB: 500,
  });

  const goodreadsSync = service("goodreads-sync", {
    source: github("testiestshark/personal-observability", { branch: "main", checkSuites: false }),
    build: {
      buildEnvironment: "V3",
      builder: "DOCKERFILE",
      dockerfilePath: "/scripts/goodreads/Dockerfile",
      watchPatterns: ["/scripts/goodreads/**"],
    },
    start: "",
    replicas: { iad: 1 },
    deploy: { cronSchedule: "35 * * * *", restartPolicyType: "NEVER" },
    volumeMounts: { "/data": goodreadsData },
  });

  // Holds the backups, and what the checker has already sent. It refuses to run without it.
  const checkerData = volume("checker-volume", {
    alerts: { usage: { "100": {}, "80": {}, "95": {} } },
    allowOnlineResize: true,
    region: "iad",
    sizeMB: 500,
  });

  const checker = service("checker", {
    source: github("testiestshark/personal-observability", { branch: "main", checkSuites: false }),
    build: {
      buildEnvironment: "V3",
      builder: "DOCKERFILE",
      dockerfilePath: "/scripts/checker/Dockerfile",
      watchPatterns: ["/scripts/checker/**"],
    },
    start: "",
    replicas: { iad: 1 },
    // Hourly in UTC. The checker itself works out when it is 08:00 in London.
    deploy: { cronSchedule: "2 * * * *", restartPolicyType: "NEVER" },
    volumeMounts: { "/data": checkerData },
  });

  return project("personal-observability", {
    // Credentials stay in Railway: this file never reads or writes variables.
    variables: { managed: false },
    resources: [garminSync, garminData, goodreadsSync, goodreadsData, checker, checkerData],
  });
});
