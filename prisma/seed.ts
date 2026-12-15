import {
  PrismaClient,
  CalendarType,
  AssignmentType,
  WeeklyOffMode,
  SkillProficiency,
  LeaveType,
  LeaveStatus,
  CompOffStatus,
  BrandPriority,
  BrandWorkStatus,
} from "@prisma/client";

const prisma = new PrismaClient();

function utcDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

async function main() {
  const existingEmployees = await prisma.employee.count();
  if (existingEmployees > 0 && process.env.SEED_RESET !== "true") {
    console.log(
      `Database already contains ${existingEmployees} employees. Skipping seed to prevent duplicates or overwriting live changes. Run with SEED_RESET=true to wipe and re-seed.`
    );
    return;
  }

  console.log("Clearing existing data...");
  // Delete in dependency-safe order
  await prisma.changeHistory.deleteMany();
  await prisma.rosterConflict.deleteMany();
  await prisma.rosterBrandAssignment.deleteMany();
  await prisma.rosterDayStatus.deleteMany();
  await prisma.rosterMonth.deleteMany();
  await prisma.compOff.deleteMany();
  await prisma.leaveRequest.deleteMany();
  await prisma.publicHoliday.deleteMany();
  await prisma.brandProcessAssignment.deleteMany();
  await prisma.brandProcessOverride.deleteMany();
  await prisma.brandProcess.deleteMany();
  await prisma.brand.deleteMany();
  await prisma.employeeProcessSkill.deleteMany();
  await prisma.pod.updateMany({ data: { leadId: null } });
  await prisma.employee.deleteMany();
  await prisma.pod.deleteMany();
  await prisma.process.deleteMany();

  console.log("Seeding 4 processes...");
  const processDefs = [
    {
      code: "CS",
      name: "Customer Support",
      description: "Inbound tickets, chat, calls, and order issue resolution.",
      defaultWorkloadWeight: 1,
    },
    {
      code: "ACC",
      name: "Abandoned Cart Conversion",
      description: "Proactive WhatsApp, SMS, and call outreach for abandoned checkouts.",
      defaultWorkloadWeight: 1,
    },
    {
      code: "RETENTION",
      name: "Retention",
      description: "Repeat purchase campaigns, subscription saves, and VIP care.",
      defaultWorkloadWeight: 1,
    },
    {
      code: "NDR",
      name: "NDR",
      description: "Non-delivery report follow-ups and courier re-attempt coordination.",
      defaultWorkloadWeight: 1,
    },
  ];

  const processes = await Promise.all(
    processDefs.map((p) => prisma.process.create({ data: p }))
  );
  const processByCode = Object.fromEntries(processes.map((p) => [p.code, p]));

  console.log("Seeding 4 pods...");
  const podDefs = [
    { name: "Pod Alpha", description: "Skincare, Beauty & Personal Care D2C brands" },
    { name: "Pod Beta", description: "Nutrition, Wellness & Supplements D2C brands" },
    { name: "Pod Gamma", description: "Apparel, Footwear & Lifestyle D2C brands" },
    { name: "Pod Delta", description: "Home, Electronics & Pet Care D2C brands" },
  ];

  const pods = await Promise.all(
    podDefs.map((pod) => prisma.pod.create({ data: pod }))
  );

  console.log("Seeding 32 employees (8 per pod, 1 Pod Lead each)...");
  const employeeSeedData: Array<{
    name: string;
    podIndex: number;
    isLead: boolean;
    weeklyOffMode: WeeklyOffMode;
    weeklyOffCount: number;
    preferredOffDays: number[];
    dailyWorkloadLimit: number;
    skillCodes: string[];
  }> = [
    // Pod Alpha (0..7)
    { name: "Aarav Sharma", podIndex: 0, isLead: true, weeklyOffMode: "PREFERRED", weeklyOffCount: 1, preferredOffDays: [0], dailyWorkloadLimit: 6, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Ananya Iyer", podIndex: 0, isLead: false, weeklyOffMode: "PREFERRED", weeklyOffCount: 1, preferredOffDays: [0], dailyWorkloadLimit: 5, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Rohan Verma", podIndex: 0, isLead: false, weeklyOffMode: "FIXED", weeklyOffCount: 1, preferredOffDays: [6], dailyWorkloadLimit: 5, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Priya Nair", podIndex: 0, isLead: false, weeklyOffMode: "ROTATIONAL", weeklyOffCount: 1, preferredOffDays: [], dailyWorkloadLimit: 4, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Kabir Mehta", podIndex: 0, isLead: false, weeklyOffMode: "PREFERRED", weeklyOffCount: 1, preferredOffDays: [0], dailyWorkloadLimit: 5, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Sneha Kulkarni", podIndex: 0, isLead: false, weeklyOffMode: "PREFERRED", weeklyOffCount: 2, preferredOffDays: [0, 6], dailyWorkloadLimit: 5, skillCodes: ["CS", "ACC"] },
    { name: "Vikram Joshi", podIndex: 0, isLead: false, weeklyOffMode: "FIXED", weeklyOffCount: 1, preferredOffDays: [3], dailyWorkloadLimit: 5, skillCodes: ["RETENTION", "NDR", "CS"] },
    { name: "Meera Reddy", podIndex: 0, isLead: false, weeklyOffMode: "ROTATIONAL", weeklyOffCount: 1, preferredOffDays: [], dailyWorkloadLimit: 6, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },

    // Pod Beta (8..15)
    { name: "Siddharth Rao", podIndex: 1, isLead: true, weeklyOffMode: "PREFERRED", weeklyOffCount: 1, preferredOffDays: [0], dailyWorkloadLimit: 6, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Kavya Menon", podIndex: 1, isLead: false, weeklyOffMode: "PREFERRED", weeklyOffCount: 1, preferredOffDays: [0], dailyWorkloadLimit: 5, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Arjun Malhotra", podIndex: 1, isLead: false, weeklyOffMode: "FIXED", weeklyOffCount: 1, preferredOffDays: [1], dailyWorkloadLimit: 5, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Divya Kapoor", podIndex: 1, isLead: false, weeklyOffMode: "PREFERRED", weeklyOffCount: 1, preferredOffDays: [0], dailyWorkloadLimit: 4, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Nikhil Bansal", podIndex: 1, isLead: false, weeklyOffMode: "ROTATIONAL", weeklyOffCount: 1, preferredOffDays: [], dailyWorkloadLimit: 5, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Ishita Sengupta", podIndex: 1, isLead: false, weeklyOffMode: "PREFERRED", weeklyOffCount: 1, preferredOffDays: [6], dailyWorkloadLimit: 5, skillCodes: ["CS", "ACC"] },
    { name: "Aditya Deshmukh", podIndex: 1, isLead: false, weeklyOffMode: "FIXED", weeklyOffCount: 1, preferredOffDays: [2], dailyWorkloadLimit: 5, skillCodes: ["RETENTION", "NDR"] },
    { name: "Pooja Chawla", podIndex: 1, isLead: false, weeklyOffMode: "PREFERRED", weeklyOffCount: 1, preferredOffDays: [0], dailyWorkloadLimit: 6, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },

    // Pod Gamma (16..23)
    { name: "Karan Bhatia", podIndex: 2, isLead: true, weeklyOffMode: "PREFERRED", weeklyOffCount: 1, preferredOffDays: [0], dailyWorkloadLimit: 6, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Riya Chatterjee", podIndex: 2, isLead: false, weeklyOffMode: "PREFERRED", weeklyOffCount: 1, preferredOffDays: [0], dailyWorkloadLimit: 5, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Manish Tiwari", podIndex: 2, isLead: false, weeklyOffMode: "ROTATIONAL", weeklyOffCount: 1, preferredOffDays: [], dailyWorkloadLimit: 5, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Neha Saxena", podIndex: 2, isLead: false, weeklyOffMode: "FIXED", weeklyOffCount: 1, preferredOffDays: [4], dailyWorkloadLimit: 5, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Varun Krishnan", podIndex: 2, isLead: false, weeklyOffMode: "PREFERRED", weeklyOffCount: 1, preferredOffDays: [0], dailyWorkloadLimit: 5, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Tanvi Patil", podIndex: 2, isLead: false, weeklyOffMode: "PREFERRED", weeklyOffCount: 2, preferredOffDays: [0, 6], dailyWorkloadLimit: 5, skillCodes: ["CS", "RETENTION"] },
    { name: "Harsh Agarwal", podIndex: 2, isLead: false, weeklyOffMode: "ROTATIONAL", weeklyOffCount: 1, preferredOffDays: [], dailyWorkloadLimit: 5, skillCodes: ["ACC", "NDR", "CS"] },
    { name: "Shreya Bose", podIndex: 2, isLead: false, weeklyOffMode: "PREFERRED", weeklyOffCount: 1, preferredOffDays: [0], dailyWorkloadLimit: 6, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },

    // Pod Delta (24..31)
    { name: "Devansh Kulkarni", podIndex: 3, isLead: true, weeklyOffMode: "PREFERRED", weeklyOffCount: 1, preferredOffDays: [0], dailyWorkloadLimit: 6, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Aishwarya Pillai", podIndex: 3, isLead: false, weeklyOffMode: "PREFERRED", weeklyOffCount: 1, preferredOffDays: [0], dailyWorkloadLimit: 5, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Yashvardhan Singh", podIndex: 3, isLead: false, weeklyOffMode: "FIXED", weeklyOffCount: 1, preferredOffDays: [5], dailyWorkloadLimit: 5, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Simran Kaur", podIndex: 3, isLead: false, weeklyOffMode: "ROTATIONAL", weeklyOffCount: 1, preferredOffDays: [], dailyWorkloadLimit: 5, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Pranav Hegde", podIndex: 3, isLead: false, weeklyOffMode: "PREFERRED", weeklyOffCount: 1, preferredOffDays: [0], dailyWorkloadLimit: 5, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Nandini Das", podIndex: 3, isLead: false, weeklyOffMode: "PREFERRED", weeklyOffCount: 1, preferredOffDays: [6], dailyWorkloadLimit: 5, skillCodes: ["CS", "ACC"] },
    { name: "Saurabh Mishra", podIndex: 3, isLead: false, weeklyOffMode: "ROTATIONAL", weeklyOffCount: 1, preferredOffDays: [], dailyWorkloadLimit: 5, skillCodes: ["RETENTION", "NDR", "CS"] },
    { name: "Zoya Khan", podIndex: 3, isLead: false, weeklyOffMode: "PREFERRED", weeklyOffCount: 1, preferredOffDays: [0], dailyWorkloadLimit: 6, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
  ];

  const employees = [];
  for (let i = 0; i < employeeSeedData.length; i++) {
    const e = employeeSeedData[i];
    const emailSlug = e.name.toLowerCase().replace(/\s+/g, ".");
    const emp = await prisma.employee.create({
      data: {
        employeeCode: `EMP-${String(i + 1).padStart(3, "0")}`,
        name: e.name,
        email: `${emailSlug}@datastraw-ops.example.com`,
        phone: `+91-98${String(10000000 + i * 13711).slice(0, 8)}`,
        roleTitle: e.isLead ? "Pod Lead" : "Operations Specialist",
        joiningDate: utcDate(`2025-${String((i % 12) + 1).padStart(2, "0")}-${String(((i * 3) % 25) + 1).padStart(2, "0")}`),
        podId: pods[e.podIndex].id,
        isActive: true,
        weeklyOffMode: e.weeklyOffMode,
        weeklyOffCount: e.weeklyOffCount,
        preferredOffDays: e.preferredOffDays,
        dailyWorkloadLimit: e.dailyWorkloadLimit,
        availabilityNotes: e.isLead
          ? "Acts as escalation & backup cover across pod brands."
          : "Standard shift (10:00 AM - 7:00 PM IST).",
        skills: {
          create: e.skillCodes.map((code) => ({
            processId: processByCode[code].id,
            proficiency: e.isLead
              ? SkillProficiency.LEAD
              : e.skillCodes.length === 4
                ? SkillProficiency.EXPERT
                : SkillProficiency.TRAINED,
          })),
        },
      },
    });
    employees.push(emp);

    if (e.isLead) {
      await prisma.pod.update({
        where: { id: pods[e.podIndex].id },
        data: { leadId: emp.id },
      });
    }
  }

  console.log("Seeding 20 brands (16 single-person + 4 multi-person)...");
  // Helper to configure each brand cleanly
  interface BrandSeed {
    name: string;
    podIndex: number;
    mode: "SINGLE" | "MULTI";
    calendars: Record<"CS" | "ACC" | "RETENTION" | "NDR", CalendarType>;
    // For SINGLE: singleEmployeeIndex + optional backups
    primaryIndex?: number;
    backupIndices?: number[]; // empty = deliberate single-point-of-failure risk!
    // For MULTI: per-process primary indices and backup indices
    processConfig?: Record<
      "CS" | "ACC" | "RETENTION" | "NDR",
      { primaries: number[]; backups: number[]; minStaff?: number }
    >;
    contactName: string;
    contactChannel: string;
    handoverTasks: string;
    pendingItems: string;
  }

  const brandSeeds: BrandSeed[] = [
    // --- POD ALPHA (5 brands: 4 single-person, 1 multi-person) ---
    {
      name: "GlowSkin Botanics",
      podIndex: 0,
      mode: "SINGLE",
      calendars: {
        CS: CalendarType.DAYS_365,
        ACC: CalendarType.DAYS_365,
        RETENTION: CalendarType.OFF_SUNDAYS_AND_HOLIDAYS,
        NDR: CalendarType.DAILY_EXCEPT_HOLIDAYS,
      },
      primaryIndex: 1, // Ananya
      backupIndices: [], // Deliberate NO BACKUP risk + Ananya has approved leave Dec 14-16!
      contactName: "Rhea Kapoor (Brand Founder)",
      contactChannel: "Slack #ops-glowskin | rhea@glowskin.example",
      handoverTasks: "Check Gorgias VIP queue at 10 AM & 4 PM; send WhatsApp ACC flow by noon.",
      pendingItems: "2 refund escalations (#GS-4412, #GS-4419) awaiting courier pickup scan.",
    },
    {
      name: "VelvetDew Haircare",
      podIndex: 0,
      mode: "SINGLE",
      calendars: {
        CS: CalendarType.DAILY_EXCEPT_HOLIDAYS,
        ACC: CalendarType.DAYS_365,
        RETENTION: CalendarType.OFF_SUNDAYS_AND_HOLIDAYS,
        NDR: CalendarType.OFF_SUNDAYS_AND_HOLIDAYS,
      },
      primaryIndex: 2, // Rohan
      backupIndices: [7, 0], // Meera, Aarav
      contactName: "Devika Sen",
      contactChannel: "Slack #velvetdew-ops | +91-98200-11223",
      handoverTasks: "Run Shiprocket NDR sheet before 2 PM; tag subscription cancellations.",
      pendingItems: "December holiday bundle promo code HOLIDAY20 active in ACC templates.",
    },
    {
      name: "PurePetal Ayurveda",
      podIndex: 0,
      mode: "SINGLE",
      calendars: {
        CS: CalendarType.OFF_SUNDAYS_AND_HOLIDAYS,
        ACC: CalendarType.DAILY_EXCEPT_HOLIDAYS,
        RETENTION: CalendarType.OFF_SUNDAYS_AND_HOLIDAYS,
        NDR: CalendarType.OFF_SUNDAYS_AND_HOLIDAYS,
      },
      primaryIndex: 3, // Priya (limit 4)
      backupIndices: [4], // Kabir
      contactName: "Anand Tiwari",
      contactChannel: "WhatsApp Group: PurePetal CX | anand@purepetal.example",
      handoverTasks: "Daily Freshdesk triage + call-backs for COD orders above Rs 2000.",
      pendingItems: "Batch #PP-88 restock delayed by 48h — inform pre-order customers.",
    },
    {
      name: "LuminaSPF",
      podIndex: 0,
      mode: "SINGLE",
      calendars: {
        CS: CalendarType.DAYS_365,
        ACC: CalendarType.DAILY_EXCEPT_HOLIDAYS,
        RETENTION: CalendarType.DAILY_EXCEPT_HOLIDAYS,
        NDR: CalendarType.DAILY_EXCEPT_HOLIDAYS,
      },
      primaryIndex: 4, // Kabir
      backupIndices: [7], // Meera
      contactName: "Sanya Arora",
      contactChannel: "Slack #luminaspf-support",
      handoverTasks: "Respond to Instagram DMs + Gorgias tickets within 2h SLA.",
      pendingItems: "None — inbox at zero as of yesterday.",
    },
    {
      name: "AuraCleanse Studio", // MULTI-PERSON (3 employees, shared CS minStaff=2)
      podIndex: 0,
      mode: "MULTI",
      calendars: {
        CS: CalendarType.DAYS_365,
        ACC: CalendarType.DAYS_365,
        RETENTION: CalendarType.OFF_SUNDAYS_AND_HOLIDAYS,
        NDR: CalendarType.DAILY_EXCEPT_HOLIDAYS,
      },
      processConfig: {
        CS: { primaries: [5, 7], backups: [0], minStaff: 2 },
        ACC: { primaries: [5], backups: [1] },
        RETENTION: { primaries: [6], backups: [0] },
        NDR: { primaries: [6], backups: [7] },
      },
      contactName: "Tanya Mehta (Ops Lead)",
      contactChannel: "Slack #auracleanse-warroom | ops@auracleanse.example",
      handoverTasks: "Shared CS shift morning/evening handoff doc; ACC WhatsApp broadcast at 6 PM.",
      pendingItems: "Mega Winter Sale starts Dec 19 — extra CS coverage override configured.",
    },

    // --- POD BETA (5 brands: 4 single-person, 1 multi-person) ---
    {
      name: "VitalFuel Nutrition",
      podIndex: 1,
      mode: "SINGLE",
      calendars: {
        CS: CalendarType.DAYS_365,
        ACC: CalendarType.DAYS_365,
        RETENTION: CalendarType.DAILY_EXCEPT_HOLIDAYS,
        NDR: CalendarType.DAILY_EXCEPT_HOLIDAYS,
      },
      primaryIndex: 9, // Kavya
      backupIndices: [15, 8], // Pooja, Siddharth
      contactName: "Raghav Sethi",
      contactChannel: "Slack #vitalfuel-cx",
      handoverTasks: "Subscription pause/skip tickets in Recharge; NDR call-backs for tier-2 cities.",
      pendingItems: "Whey Chocolate 1kg back in stock — notify waitlist.",
    },
    {
      name: "ZenRoot Greens",
      podIndex: 1,
      mode: "SINGLE",
      calendars: {
        CS: CalendarType.DAILY_EXCEPT_HOLIDAYS,
        ACC: CalendarType.DAILY_EXCEPT_HOLIDAYS,
        RETENTION: CalendarType.OFF_SUNDAYS_AND_HOLIDAYS,
        NDR: CalendarType.OFF_SUNDAYS_AND_HOLIDAYS,
      },
      primaryIndex: 10, // Arjun
      backupIndices: [], // Deliberate NO BACKUP risk
      contactName: "Nisha Kulkarni",
      contactChannel: "Email support@zenroot.example",
      handoverTasks: "Answer dosage/ingredient FAQs via approved medical script PDF.",
      pendingItems: "Pending courier claim for lost shipment #ZR-902.",
    },
    {
      name: "PeakHydrate",
      podIndex: 1,
      mode: "SINGLE",
      calendars: {
        CS: CalendarType.OFF_SUNDAYS_AND_HOLIDAYS,
        ACC: CalendarType.OFF_SUNDAYS_AND_HOLIDAYS,
        RETENTION: CalendarType.OFF_SUNDAYS_AND_HOLIDAYS,
        NDR: CalendarType.OFF_SUNDAYS_AND_HOLIDAYS,
      },
      primaryIndex: 11, // Divya (limit 4)
      backupIndices: [12], // Nikhil
      contactName: "Varun Gill",
      contactChannel: "Slack #peakhydrate-ops",
      handoverTasks: "Morning Zendesk sweep and evening abandoned cart coupon reminders.",
      pendingItems: "No pending escalations.",
    },
    {
      name: "BioSleep Labs",
      podIndex: 1,
      mode: "SINGLE",
      calendars: {
        CS: CalendarType.DAYS_365,
        ACC: CalendarType.DAYS_365,
        RETENTION: CalendarType.OFF_SUNDAYS_AND_HOLIDAYS,
        NDR: CalendarType.DAILY_EXCEPT_HOLIDAYS,
      },
      primaryIndex: 12, // Nikhil
      backupIndices: [15], // Pooja
      contactName: "Dr. Mehul Shah",
      contactChannel: "WhatsApp BioSleep Ops | mehul@biosleep.example",
      handoverTasks: "Prioritize damaged-bottle replacement tickets; log batch numbers.",
      pendingItems: "Review 5 retention win-back emails before Friday.",
    },
    {
      name: "NutriCore Pro", // MULTI-PERSON (3 employees)
      podIndex: 1,
      mode: "MULTI",
      calendars: {
        CS: CalendarType.DAYS_365,
        ACC: CalendarType.DAYS_365,
        RETENTION: CalendarType.DAILY_EXCEPT_HOLIDAYS,
        NDR: CalendarType.DAILY_EXCEPT_HOLIDAYS,
      },
      processConfig: {
        CS: { primaries: [13, 15], backups: [8], minStaff: 2 },
        ACC: { primaries: [13], backups: [9] },
        RETENTION: { primaries: [14], backups: [8] },
        NDR: { primaries: [14], backups: [15] },
      },
      contactName: "Sameer Khanna",
      contactChannel: "Slack #nutricore-support",
      handoverTasks: "CS shift split by queue A-M / N-Z; NDR sync at 5 PM IST.",
      pendingItems: "Delhivery surface delays in North zone — keep proactive delay macro ready.",
    },

    // --- POD GAMMA (5 brands: 4 single-person, 1 multi-person) ---
    {
      name: "ThreadCraft Denim",
      podIndex: 2,
      mode: "SINGLE",
      calendars: {
        CS: CalendarType.DAILY_EXCEPT_HOLIDAYS,
        ACC: CalendarType.DAYS_365,
        RETENTION: CalendarType.OFF_SUNDAYS_AND_HOLIDAYS,
        NDR: CalendarType.DAILY_EXCEPT_HOLIDAYS,
      },
      primaryIndex: 17, // Riya
      backupIndices: [23, 16], // Shreya, Karan
      contactName: "Ishaan Bedi",
      contactChannel: "Slack #threadcraft-cx",
      handoverTasks: "Handle size exchange requests in ReturnPrime; call high-value ACC carts.",
      pendingItems: "3 bespoke alteration tickets flagged for tailor update.",
    },
    {
      name: "StrideKicks India",
      podIndex: 2,
      mode: "SINGLE",
      calendars: {
        CS: CalendarType.DAYS_365,
        ACC: CalendarType.DAYS_365,
        RETENTION: CalendarType.DAILY_EXCEPT_HOLIDAYS,
        NDR: CalendarType.DAYS_365,
      },
      primaryIndex: 18, // Manish
      backupIndices: [], // Deliberate NO BACKUP risk
      contactName: "Kunal Oberoi",
      contactChannel: "Slack #stridekicks-ops | kunal@stridekicks.example",
      handoverTasks: "Check sneaker drop queue; verify COD addresses before dispatch cutoff at 3 PM.",
      pendingItems: "Limited Drop #SK-12 launch Dec 20 — expect higher CS volume.",
    },
    {
      name: "LoomLinen Co",
      podIndex: 2,
      mode: "SINGLE",
      calendars: {
        CS: CalendarType.OFF_SUNDAYS_AND_HOLIDAYS,
        ACC: CalendarType.OFF_SUNDAYS_AND_HOLIDAYS,
        RETENTION: CalendarType.OFF_SUNDAYS_AND_HOLIDAYS,
        NDR: CalendarType.OFF_SUNDAYS_AND_HOLIDAYS,
      },
      primaryIndex: 19, // Neha
      backupIndices: [20], // Varun
      contactName: "Mira Bajaj",
      contactChannel: "Email hello@loomlinen.example",
      handoverTasks: "Gift-note verification and gentle post-purchase care follow-ups.",
      pendingItems: "Pending custom monogram order #LL-304 confirmation.",
    },
    {
      name: "CloudKnit Lounge",
      podIndex: 2,
      mode: "SINGLE",
      calendars: {
        CS: CalendarType.DAILY_EXCEPT_HOLIDAYS,
        ACC: CalendarType.DAILY_EXCEPT_HOLIDAYS,
        RETENTION: CalendarType.OFF_SUNDAYS_AND_HOLIDAYS,
        NDR: CalendarType.DAILY_EXCEPT_HOLIDAYS,
      },
      primaryIndex: 20, // Varun
      backupIndices: [23], // Shreya
      contactName: "Payal Modi",
      contactChannel: "Slack #cloudknit-care",
      handoverTasks: "Exchange approvals + abandoned cart voice notes.",
      pendingItems: "None.",
    },
    {
      name: "UrbanTrail Gear", // MULTI-PERSON (2 employees)
      podIndex: 2,
      mode: "MULTI",
      calendars: {
        CS: CalendarType.DAYS_365,
        ACC: CalendarType.DAILY_EXCEPT_HOLIDAYS,
        RETENTION: CalendarType.OFF_SUNDAYS_AND_HOLIDAYS,
        NDR: CalendarType.DAILY_EXCEPT_HOLIDAYS,
      },
      processConfig: {
        CS: { primaries: [21], backups: [23] },
        ACC: { primaries: [22], backups: [17] },
        RETENTION: { primaries: [21], backups: [16] },
        NDR: { primaries: [22], backups: [23] },
      },
      contactName: "Gaurav Rana",
      contactChannel: "Slack #urbantrail-ops",
      handoverTasks: "Warranty registration verification in CS; NDR follow-up for remote pin codes.",
      pendingItems: "Trekking backpack zipper replacement batch arriving Dec 18.",
    },

    // --- POD DELTA (5 brands: 4 single-person, 1 multi-person) ---
    {
      name: "NestAura Home",
      podIndex: 3,
      mode: "SINGLE",
      calendars: {
        CS: CalendarType.DAILY_EXCEPT_HOLIDAYS,
        ACC: CalendarType.DAILY_EXCEPT_HOLIDAYS,
        RETENTION: CalendarType.OFF_SUNDAYS_AND_HOLIDAYS,
        NDR: CalendarType.OFF_SUNDAYS_AND_HOLIDAYS,
      },
      primaryIndex: 25, // Aishwarya
      backupIndices: [31, 24], // Zoya, Devansh
      contactName: "Alok Jain",
      contactChannel: "Slack #nestaura-cx",
      handoverTasks: "Fragile-item damage claims require unboxing photo before instant replacement.",
      pendingItems: "2 ceramic lamp claims awaiting warehouse dispatch.",
    },
    {
      name: "VoltEdge Audio",
      podIndex: 3,
      mode: "SINGLE",
      calendars: {
        CS: CalendarType.DAYS_365,
        ACC: CalendarType.DAYS_365,
        RETENTION: CalendarType.DAILY_EXCEPT_HOLIDAYS,
        NDR: CalendarType.DAYS_365,
      },
      primaryIndex: 26, // Yashvardhan
      backupIndices: [], // Deliberate NO BACKUP risk
      contactName: "Tarun Sinha",
      contactChannel: "Slack #voltedge-support | tarun@voltedge.example",
      handoverTasks: "Troubleshooting firmware pairing tickets; warranty RMA approvals.",
      pendingItems: "Firmware v2.4 FAQ pinned in Notion handover page.",
    },
    {
      name: "PawPantry Treats",
      podIndex: 3,
      mode: "SINGLE",
      calendars: {
        CS: CalendarType.DAYS_365,
        ACC: CalendarType.DAILY_EXCEPT_HOLIDAYS,
        RETENTION: CalendarType.OFF_SUNDAYS_AND_HOLIDAYS,
        NDR: CalendarType.DAILY_EXCEPT_HOLIDAYS,
      },
      primaryIndex: 27, // Simran
      backupIndices: [28], // Pranav
      contactName: "Maya D'Souza",
      contactChannel: "WhatsApp PawPantry Support",
      handoverTasks: "Auto-ship pet food schedule edits + holiday treat box ACC reminders.",
      pendingItems: "Check cold-chain courier alerts every morning.",
    },
    {
      name: "BrewCraft Kettles",
      podIndex: 3,
      mode: "SINGLE",
      calendars: {
        CS: CalendarType.OFF_SUNDAYS_AND_HOLIDAYS,
        ACC: CalendarType.DAILY_EXCEPT_HOLIDAYS,
        RETENTION: CalendarType.OFF_SUNDAYS_AND_HOLIDAYS,
        NDR: CalendarType.OFF_SUNDAYS_AND_HOLIDAYS,
      },
      primaryIndex: 28, // Pranav
      backupIndices: [31], // Zoya
      contactName: "Nikhil Vaid",
      contactChannel: "Email care@brewcraft.example",
      handoverTasks: "Descaling guide replies + B2B cafe sample inquiries.",
      pendingItems: "None.",
    },
    {
      name: "SparkClean Tech", // MULTI-PERSON (2 employees)
      podIndex: 3,
      mode: "MULTI",
      calendars: {
        CS: CalendarType.DAYS_365,
        ACC: CalendarType.DAYS_365,
        RETENTION: CalendarType.DAILY_EXCEPT_HOLIDAYS,
        NDR: CalendarType.DAILY_EXCEPT_HOLIDAYS,
      },
      processConfig: {
        CS: { primaries: [29, 31], backups: [24], minStaff: 1 },
        ACC: { primaries: [29], backups: [25] },
        RETENTION: { primaries: [30], backups: [24] },
        NDR: { primaries: [30], backups: [31] },
      },
      contactName: "Pallavi Rao",
      contactChannel: "Slack #sparkclean-ops",
      handoverTasks: "Robot vacuum setup video links + spare filter retention reminders.",
      pendingItems: "14-day trial return pickups scheduled via BlueDart.",
    },
  ];

  const createdBrandProcesses: Record<string, Record<string, string>> = {};

  let brandIdx = 0;
  const brandPriorities = [
    BrandPriority.URGENT,
    BrandPriority.HIGH,
    BrandPriority.MEDIUM,
    BrandPriority.LOW,
  ];
  const brandStatuses = [
    BrandWorkStatus.ONGOING,
    BrandWorkStatus.ONGOING,
    BrandWorkStatus.NOT_STARTED,
    BrandWorkStatus.ON_HOLD,
  ];
  for (const b of brandSeeds) {
    const slug = b.name.toLowerCase().replace(/[^a-z0-9]+/g, "");
    const assignedPriority =
      b.name === "StrideKicks India" || b.name === "GlowSkin Botanics"
        ? BrandPriority.URGENT
        : brandPriorities[brandIdx % brandPriorities.length];
    const assignedStatus =
      b.mode === "MULTI"
        ? BrandWorkStatus.ONGOING
        : brandStatuses[brandIdx % brandStatuses.length];
    brandIdx++;
    const brand = await prisma.brand.create({
      data: {
        name: b.name,
        websiteUrl: `https://www.${slug}.example.com`,
        description: `${b.mode === "SINGLE" ? "Single-operator" : "Multi-operator"} D2C brand managed by ${pods[b.podIndex].name}.`,
        podId: pods[b.podIndex].id,
        isActive: true,
        priority: assignedPriority,
        manualStatus: assignedStatus,
        contactName: b.contactName,
        contactChannel: b.contactChannel,
        handoverTasks: b.handoverTasks,
        pendingItems: b.pendingItems,
        notes: `${b.mode === "SINGLE" ? "Single-operator" : "Multi-operator"} brand in ${pods[b.podIndex].name}.`,
      },
    });

    createdBrandProcesses[b.name] = {};

    const codes: Array<"CS" | "ACC" | "RETENTION" | "NDR"> = [
      "CS",
      "ACC",
      "RETENTION",
      "NDR",
    ];

    for (const code of codes) {
      const cfg =
        b.mode === "MULTI" && b.processConfig
          ? b.processConfig[code]
          : {
              primaries: b.primaryIndex !== undefined ? [b.primaryIndex] : [],
              backups: b.backupIndices ?? [],
              minStaff: 1,
            };

      const bp = await prisma.brandProcess.create({
        data: {
          brandId: brand.id,
          processId: processByCode[code].id,
          calendarType: b.calendars[code],
          minStaff: cfg.minStaff ?? 1,
          workloadWeight: 1,
          isActive: true,
        },
      });

      createdBrandProcesses[b.name][code] = bp.id;

      for (let pIdx = 0; pIdx < cfg.primaries.length; pIdx++) {
        const empIdx = cfg.primaries[pIdx];
        await prisma.brandProcessAssignment.create({
          data: {
            brandProcessId: bp.id,
            employeeId: employees[empIdx].id,
            assignmentType: AssignmentType.PRIMARY,
            priority: pIdx + 1,
          },
        });
      }

      for (let bIdx = 0; bIdx < cfg.backups.length; bIdx++) {
        const empIdx = cfg.backups[bIdx];
        if (cfg.primaries.includes(empIdx)) continue;
        await prisma.brandProcessAssignment.create({
          data: {
            brandProcessId: bp.id,
            employeeId: employees[empIdx].id,
            assignmentType: AssignmentType.BACKUP,
            priority: bIdx + 1,
          },
        });
      }
    }
  }

  console.log("Seeding specific-day overrides & public holidays...");
  // Sale weekend override on AuraCleanse Studio CS (needs 3 staff on Dec 19-20)
  await prisma.brandProcessOverride.createMany({
    data: [
      {
        brandProcessId: createdBrandProcesses["AuraCleanse Studio"]["CS"],
        date: utcDate("2026-12-19"),
        isOpen: true,
        minStaffOverride: 3,
        reason: "Mega Winter Sale Day 1 — extra CS coverage required",
      },
      {
        brandProcessId: createdBrandProcesses["AuraCleanse Studio"]["CS"],
        date: utcDate("2026-12-20"),
        isOpen: true,
        minStaffOverride: 3,
        reason: "Mega Winter Sale Day 2 — extra CS coverage required",
      },
      {
        brandProcessId: createdBrandProcesses["LoomLinen Co"]["ACC"],
        date: utcDate("2026-12-28"),
        isOpen: false,
        minStaffOverride: 0,
        reason: "Year-end inventory freeze — ACC paused",
      },
    ],
  });

  await prisma.publicHoliday.createMany({
    data: [
      { date: utcDate("2026-12-25"), name: "Christmas Day", isOptional: false },
      { date: utcDate("2027-01-01"), name: "New Year's Day", isOptional: false },
      { date: utcDate("2027-01-26"), name: "Republic Day", isOptional: false },
    ],
  });

  console.log("Seeding leave requests (with deliberate conflict scenarios) & comp-offs...");
  // 1. Deliberate conflict: Ananya (GlowSkin single-person, NO backup, 365_DAYS) approved leave Dec 14-16
  await prisma.leaveRequest.create({
    data: {
      employeeId: employees[1].id, // Ananya Iyer
      startDate: utcDate("2026-12-14"),
      endDate: utcDate("2026-12-16"),
      leaveType: LeaveType.PLANNED,
      status: LeaveStatus.APPROVED,
      reason: "Family wedding in Chennai (deliberate gap: GlowSkin has no backup)",
    },
  });

  // 1b. Pending leave for GlowSkin Botanics owner on a working day in 2026-12 for Preview impact
  await prisma.leaveRequest.create({
    data: {
      employeeId: employees[1].id, // Ananya Iyer
      startDate: utcDate("2026-12-19"),
      endDate: utcDate("2026-12-19"),
      leaveType: LeaveType.PLANNED,
      status: LeaveStatus.PENDING,
      reason: "Personal appointment (GlowSkin Botanics working day — preview impact)",
    },
  });

  // 2. Approved leave where backup IS available: Rohan (VelvetDew, backups Meera & Aarav)
  await prisma.leaveRequest.create({
    data: {
      employeeId: employees[2].id, // Rohan Verma
      startDate: utcDate("2026-12-15"),
      endDate: utcDate("2026-12-17"),
      leaveType: LeaveType.PLANNED,
      status: LeaveStatus.APPROVED,
      reason: "Planned annual time off",
    },
  });

  // 3. Pending leaves for Dashboard + What-If Simulator testing
  await prisma.leaveRequest.create({
    data: {
      employeeId: employees[18].id, // Manish (StrideKicks, NO backup)
      startDate: utcDate("2026-12-20"),
      endDate: utcDate("2026-12-21"),
      leaveType: LeaveType.PLANNED,
      status: LeaveStatus.PENDING,
      reason: "Personal travel (overlaps StrideKicks drop!)",
    },
  });

  await prisma.leaveRequest.create({
    data: {
      employeeId: employees[9].id, // Kavya (VitalFuel, backups Pooja & Siddharth)
      startDate: utcDate("2026-12-22"),
      endDate: utcDate("2026-12-24"),
      leaveType: LeaveType.PLANNED,
      status: LeaveStatus.PENDING,
      reason: "Pre-Christmas travel",
    },
  });

  await prisma.leaveRequest.create({
    data: {
      employeeId: employees[26].id, // Yashvardhan (VoltEdge, NO backup)
      startDate: utcDate("2026-12-26"),
      endDate: utcDate("2026-12-27"),
      leaveType: LeaveType.SICK,
      status: LeaveStatus.PENDING,
      reason: "Fever / medical rest",
    },
  });

  // 4. Redeemed Comp-Off leave + CompOff records (AVAILABLE, USED, EXPIRED)
  const compOffLeave = await prisma.leaveRequest.create({
    data: {
      employeeId: employees[7].id, // Meera Reddy
      startDate: utcDate("2026-12-18"),
      endDate: utcDate("2026-12-18"),
      leaveType: LeaveType.COMP_OFF,
      status: LeaveStatus.APPROVED,
      reason: "Redeeming earned comp-off from Sunday Nov 29 coverage",
    },
  });

  await prisma.compOff.createMany({
    data: [
      {
        employeeId: employees[7].id, // Meera
        earnedDate: utcDate("2026-11-29"),
        expiresAt: utcDate("2027-02-27"),
        reason: "Covered Sunday weekly off during Black Friday sale",
        status: CompOffStatus.USED,
        usedDate: utcDate("2026-12-18"),
        usedLeaveRequestId: compOffLeave.id,
      },
      {
        employeeId: employees[0].id, // Aarav
        earnedDate: utcDate("2026-11-22"),
        expiresAt: utcDate("2027-02-20"),
        reason: "Escalation coverage on Sunday off",
        status: CompOffStatus.AVAILABLE,
      },
      {
        employeeId: employees[15].id, // Pooja
        earnedDate: utcDate("2026-12-06"),
        expiresAt: utcDate("2027-03-06"),
        reason: "Covered NutriCore Pro Sunday CS surge",
        status: CompOffStatus.AVAILABLE,
      },
      {
        employeeId: employees[23].id, // Shreya
        earnedDate: utcDate("2026-08-15"),
        expiresAt: utcDate("2026-11-13"),
        reason: "Worked Independence Day holiday",
        status: CompOffStatus.EXPIRED,
      },
    ],
  });

  console.log(
    "Seed completed: 4 pods, 32 employees, 4 processes, 20 brands, overrides, holidays, leaves, and comp-offs."
  );
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
