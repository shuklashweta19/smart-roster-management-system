import { PrismaClient } from "@prisma/client";

function getPrismaDatabaseUrl(): string | undefined {
  // In local single-process development, prefer DIRECT_URL when available to avoid
  // PgBouncer's per-query BEGIN / DEALLOCATE ALL / COMMIT WAN overhead (~850ms/call).
  // Production ALWAYS uses the pooled DATABASE_URL (never DIRECT_URL).
  if (
    process.env.NODE_ENV === "development" &&
    process.env.USE_POOLED_IN_DEV !== "true" &&
    process.env.DIRECT_URL
  ) {
    return process.env.DIRECT_URL;
  }

  const raw = process.env.DATABASE_URL;
  if (!raw) return undefined;

  // Supabase's Transaction Pooler (port 6543) requires ?pgbouncer=true so Prisma
  // disables prepared statements and avoids "prepared statement already exists" (42P05).
  const looksLikePooler =
    raw.includes("pooler.supabase.com") ||
    raw.includes(":6543/") ||
    raw.includes(":51214/");
  if (looksLikePooler && !raw.includes("pgbouncer=true")) {
    const separator = raw.includes("?") ? "&" : "?";
    return `${raw}${separator}pgbouncer=true`;
  }
  return raw;
}

// Reuse a single PrismaClient instance in development to avoid
// opening too many connections during Next.js hot reloads.
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const resolvedUrl = getPrismaDatabaseUrl();

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    ...(resolvedUrl ? { datasources: { db: { url: resolvedUrl } } } : {}),
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
