/** What `bun run goodreads:import` was asked to do, or null when the arguments make no sense. */
export function parseImportArgs(args: string[]): { file: string; live: boolean } | null {
  const rest = args.filter((arg) => arg !== "--live");
  const [file] = rest;
  if (rest.length !== 1 || !file || file.startsWith("-")) return null;
  return { file, live: rest.length !== args.length };
}

/** The `docker` arguments that import `file`, an absolute path, into one database. */
export function importCommand(file: string, live: boolean): string[] {
  const target = live
    ? ["--env-file", ".env.production", "-f", "docker-compose.goodreads.yml"].concat([
        "-f",
        "docker-compose.goodreads.live.yml",
      ])
    : ["--env-file", ".env.local", "-f", "docker-compose.goodreads.yml"];
  // Built each time, so the container never runs older code than this checkout. Cached.
  const run = ["run", "--rm", "--build", "-v", `${file}:/import/export.csv:ro`];
  return ["compose", ...target, ...run, "goodreads-sync", "import", "/import/export.csv"];
}

/**
 * `env` without any Supabase settings. Bun loads .env.local by itself, and Docker Compose
 * prefers a variable it inherits to its --env-file, so a live import would go to the local
 * database.
 */
export function importEnvironment(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(env).filter(([name]) => !/^(VITE_)?SUPABASE_/i.test(name)),
  );
}
