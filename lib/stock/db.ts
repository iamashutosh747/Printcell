import postgres from "postgres";

declare global {
  var __sql: ReturnType<typeof postgres> | undefined;
}

function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return postgres(url, {
    // Supabase's transaction pooler does not support prepared statements.
    prepare: false,
    max: 5,
    // numeric columns come back as strings; queries cast to float8 where numbers are needed.
  });
}

/** Shared connection pool, reused across hot reloads and requests. */
export function db() {
  if (!globalThis.__sql) globalThis.__sql = connect();
  return globalThis.__sql;
}
