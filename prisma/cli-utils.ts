import { createInterface } from "node:readline/promises";

export interface TargetDbInfo {
  hostDisplay: string;
  source: "DIRECT_URL" | "DATABASE_URL";
}

/**
 * Selects DIRECT_URL (when present) for Prisma CLI seed/reset scripts so they
 * bypass PgBouncer pooling against hosted Postgres (e.g., Supabase port 5432),
 * and extracts only hostname:port without ever exposing credentials.
 */
export function configureDirectDatabaseUrl(): TargetDbInfo {
  const directUrl = process.env.DIRECT_URL?.trim();
  const pooledUrl = process.env.DATABASE_URL?.trim();
  const targetUrl = directUrl || pooledUrl;
  const source: TargetDbInfo["source"] = directUrl ? "DIRECT_URL" : "DATABASE_URL";

  if (!targetUrl) {
    throw new Error(
      "Neither DIRECT_URL nor DATABASE_URL is set. Copy .env.example to .env and configure your Postgres connection strings."
    );
  }

  // Ensure downstream PrismaClient instantiation picks up DIRECT_URL when present
  process.env.DATABASE_URL = targetUrl;

  let hostDisplay = "(unparseable host)";
  try {
    const parsed = new URL(targetUrl);
    if (parsed.hostname) {
      hostDisplay = parsed.port ? `${parsed.hostname}:${parsed.port}` : parsed.hostname;
    }
  } catch {
    hostDisplay = "(unparseable host)";
  }

  console.log(`Target database host: ${hostDisplay} (using ${source})`);
  return { hostDisplay, source };
}

/**
 * Prompts interactively for an explicit "yes" confirmation before any destructive
 * database wipe so hosted databases are never cleared by accident.
 */
export async function confirmDatabaseWipe(
  actionDescription: string,
  target: TargetDbInfo
): Promise<boolean> {
  const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  try {
    console.log(
      `WARNING: About to ${actionDescription} on ${target.hostDisplay} (${target.source}).`
    );
    const answer = await rl.question('Type "yes" to confirm and proceed: ');
    return answer.trim() === "yes";
  } finally {
    rl.close();
  }
}
