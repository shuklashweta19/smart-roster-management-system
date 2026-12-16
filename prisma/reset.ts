import { confirmDatabaseWipe, configureDirectDatabaseUrl } from "./cli-utils";

async function main() {
  const target = configureDirectDatabaseUrl();
  const confirmed = await confirmDatabaseWipe(
    "wipe roster, leave, brand, employee, and history data and reseed the demo story",
    target
  );

  if (!confirmed) {
    console.log("Reset cancelled. No database changes were made.");
    return;
  }

  const [{ prisma }, { resetAndSeedDemoData }] = await Promise.all([
    import("../src/lib/prisma"),
    import("../src/lib/demoSeed"),
  ]);

  try {
    console.log(
      "Clearing roster, leave, assignment, and history data, and reseeding demo story..."
    );
    const summary = await resetAndSeedDemoData();
    console.log("Demo reset complete:", summary);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Demo reset failed:", err);
  process.exit(1);
});
