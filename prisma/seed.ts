import { prisma } from "../src/lib/prisma";
import { resetAndSeedDemoData } from "../src/lib/demoSeed";

async function main() {
  const existingEmployees = await prisma.employee.count();
  if (existingEmployees > 0 && process.env.SEED_RESET !== "true") {
    console.log(
      `Database already contains ${existingEmployees} employees. Skipping seed to prevent duplicates or overwriting live changes. Run with SEED_RESET=true or "npm run demo:reset" to wipe and re-seed.`
    );
    return;
  }

  console.log("Resetting and seeding demo database...");
  const summary = await resetAndSeedDemoData();
  console.log("Demo seed completed:", summary);
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
