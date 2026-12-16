import { prisma } from "../src/lib/prisma";
import { resetAndSeedDemoData } from "../src/lib/demoSeed";

async function main() {
  console.log("Clearing roster, leave, assignment, and history data, and reseeding demo story...");
  const summary = await resetAndSeedDemoData();
  console.log("Demo reset complete:", summary);
}

main()
  .catch((err) => {
    console.error("Demo reset failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
