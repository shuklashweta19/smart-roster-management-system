import { confirmDatabaseWipe, configureDirectDatabaseUrl } from "./cli-utils";

async function main() {
  const target = configureDirectDatabaseUrl();
  const [{ prisma }, { resetAndSeedDemoData }] = await Promise.all([
    import("../src/lib/prisma"),
    import("../src/lib/demoSeed"),
  ]);

  try {
    const existingEmployees = await prisma.employee.count();
    if (existingEmployees > 0 && process.env.SEED_RESET !== "true") {
      console.log(
        `Database already contains ${existingEmployees} employees. Skipping seed to prevent duplicates or overwriting live changes. Run with SEED_RESET=true or "npm run demo:reset" to wipe and re-seed.`
      );
      return;
    }

    const confirmed = await confirmDatabaseWipe(
      "clear existing roster/seed tables (if any) and seed demo data",
      target
    );
    if (!confirmed) {
      console.log("Seed cancelled. No database changes were made.");
      return;
    }

    console.log("Resetting and seeding demo database...");
    const summary = await resetAndSeedDemoData();
    console.log("Demo seed completed:", summary);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
