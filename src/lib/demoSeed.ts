import {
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
import { prisma } from "./prisma";
import {
  generateAndPersistRoster,
  validateAndPersistRoster,
} from "./scheduler/service";
import { classifyRosterConflicts } from "./workforce";

function utcDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

export async function clearDemoDatabase() {
  // Delete in dependency-safe order (existing tables only)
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
}

export async function seedDemoEntities() {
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

  const podDefs = [
    { name: "Pod Alpha", description: "Skincare, Beauty & Personal Care D2C brands" },
    { name: "Pod Beta", description: "Nutrition, Wellness & Supplements D2C brands" },
    { name: "Pod Gamma", description: "Apparel, Footwear & Lifestyle D2C brands" },
    { name: "Pod Delta", description: "Home, Electronics & Pet Care D2C brands" },
  ];

  const pods = await Promise.all(
    podDefs.map((pod) => prisma.pod.create({ data: pod }))
  );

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
    { name: "Aarav Sharma", podIndex: 0, isLead: true, weeklyOffMode: "PREFERRED", weeklyOffCount: 1, preferredOffDays: [0], dailyWorkloadLimit: 4, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Ananya Iyer", podIndex: 0, isLead: false, weeklyOffMode: "FIXED", weeklyOffCount: 1, preferredOffDays: [3], dailyWorkloadLimit: 6, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Rohan Verma", podIndex: 0, isLead: false, weeklyOffMode: "FIXED", weeklyOffCount: 1, preferredOffDays: [6], dailyWorkloadLimit: 4, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Priya Nair", podIndex: 0, isLead: false, weeklyOffMode: "PREFERRED", weeklyOffCount: 1, preferredOffDays: [0], dailyWorkloadLimit: 6, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Kabir Mehta", podIndex: 0, isLead: false, weeklyOffMode: "PREFERRED", weeklyOffCount: 1, preferredOffDays: [0], dailyWorkloadLimit: 5, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Sneha Kulkarni", podIndex: 0, isLead: false, weeklyOffMode: "ROTATIONAL", weeklyOffCount: 1, preferredOffDays: [], dailyWorkloadLimit: 4, skillCodes: ["CS", "ACC"] },
    { name: "Vikram Joshi", podIndex: 0, isLead: false, weeklyOffMode: "PREFERRED", weeklyOffCount: 1, preferredOffDays: [6], dailyWorkloadLimit: 4, skillCodes: ["RETENTION", "NDR", "CS"] },
    { name: "Meera Reddy", podIndex: 0, isLead: false, weeklyOffMode: "ROTATIONAL", weeklyOffCount: 1, preferredOffDays: [], dailyWorkloadLimit: 4, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },

    // Pod Beta (8..15)
    { name: "Siddharth Rao", podIndex: 1, isLead: true, weeklyOffMode: "PREFERRED", weeklyOffCount: 1, preferredOffDays: [0], dailyWorkloadLimit: 4, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Kavya Menon", podIndex: 1, isLead: false, weeklyOffMode: "ROTATIONAL", weeklyOffCount: 1, preferredOffDays: [], dailyWorkloadLimit: 4, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Arjun Malhotra", podIndex: 1, isLead: false, weeklyOffMode: "FIXED", weeklyOffCount: 1, preferredOffDays: [1], dailyWorkloadLimit: 4, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Divya Kapoor", podIndex: 1, isLead: false, weeklyOffMode: "PREFERRED", weeklyOffCount: 1, preferredOffDays: [0], dailyWorkloadLimit: 5, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Nikhil Bansal", podIndex: 1, isLead: false, weeklyOffMode: "ROTATIONAL", weeklyOffCount: 1, preferredOffDays: [], dailyWorkloadLimit: 5, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Ishita Sengupta", podIndex: 1, isLead: false, weeklyOffMode: "PREFERRED", weeklyOffCount: 1, preferredOffDays: [6], dailyWorkloadLimit: 4, skillCodes: ["CS", "ACC"] },
    { name: "Aditya Deshmukh", podIndex: 1, isLead: false, weeklyOffMode: "ROTATIONAL", weeklyOffCount: 1, preferredOffDays: [], dailyWorkloadLimit: 4, skillCodes: ["RETENTION", "NDR"] },
    { name: "Pooja Chawla", podIndex: 1, isLead: false, weeklyOffMode: "PREFERRED", weeklyOffCount: 1, preferredOffDays: [0], dailyWorkloadLimit: 4, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },

    // Pod Gamma (16..23)
    { name: "Karan Bhatia", podIndex: 2, isLead: true, weeklyOffMode: "ROTATIONAL", weeklyOffCount: 1, preferredOffDays: [], dailyWorkloadLimit: 4, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Riya Chatterjee", podIndex: 2, isLead: false, weeklyOffMode: "ROTATIONAL", weeklyOffCount: 1, preferredOffDays: [], dailyWorkloadLimit: 4, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Manish Tiwari", podIndex: 2, isLead: false, weeklyOffMode: "ROTATIONAL", weeklyOffCount: 1, preferredOffDays: [], dailyWorkloadLimit: 6, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Neha Saxena", podIndex: 2, isLead: false, weeklyOffMode: "FIXED", weeklyOffCount: 1, preferredOffDays: [4], dailyWorkloadLimit: 4, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Varun Krishnan", podIndex: 2, isLead: false, weeklyOffMode: "PREFERRED", weeklyOffCount: 1, preferredOffDays: [0], dailyWorkloadLimit: 5, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Tanvi Patil", podIndex: 2, isLead: false, weeklyOffMode: "ROTATIONAL", weeklyOffCount: 2, preferredOffDays: [], dailyWorkloadLimit: 4, skillCodes: ["CS", "RETENTION"] },
    { name: "Harsh Agarwal", podIndex: 2, isLead: false, weeklyOffMode: "ROTATIONAL", weeklyOffCount: 1, preferredOffDays: [], dailyWorkloadLimit: 4, skillCodes: ["ACC", "NDR", "CS"] },
    { name: "Shreya Bose", podIndex: 2, isLead: false, weeklyOffMode: "ROTATIONAL", weeklyOffCount: 1, preferredOffDays: [], dailyWorkloadLimit: 4, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },

    // Pod Delta (24..31)
    { name: "Devansh Kulkarni", podIndex: 3, isLead: true, weeklyOffMode: "ROTATIONAL", weeklyOffCount: 1, preferredOffDays: [], dailyWorkloadLimit: 4, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Aishwarya Pillai", podIndex: 3, isLead: false, weeklyOffMode: "ROTATIONAL", weeklyOffCount: 1, preferredOffDays: [], dailyWorkloadLimit: 4, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Yashvardhan Singh", podIndex: 3, isLead: false, weeklyOffMode: "FIXED", weeklyOffCount: 1, preferredOffDays: [5], dailyWorkloadLimit: 4, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Simran Kaur", podIndex: 3, isLead: false, weeklyOffMode: "ROTATIONAL", weeklyOffCount: 1, preferredOffDays: [], dailyWorkloadLimit: 4, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Pranav Hegde", podIndex: 3, isLead: false, weeklyOffMode: "PREFERRED", weeklyOffCount: 1, preferredOffDays: [0], dailyWorkloadLimit: 5, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
    { name: "Nandini Das", podIndex: 3, isLead: false, weeklyOffMode: "PREFERRED", weeklyOffCount: 1, preferredOffDays: [6], dailyWorkloadLimit: 4, skillCodes: ["CS", "ACC"] },
    { name: "Saurabh Mishra", podIndex: 3, isLead: false, weeklyOffMode: "ROTATIONAL", weeklyOffCount: 1, preferredOffDays: [], dailyWorkloadLimit: 4, skillCodes: ["RETENTION", "NDR", "CS"] },
    { name: "Zoya Khan", podIndex: 3, isLead: false, weeklyOffMode: "ROTATIONAL", weeklyOffCount: 1, preferredOffDays: [], dailyWorkloadLimit: 4, skillCodes: ["CS", "ACC", "RETENTION", "NDR"] },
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
        joiningDate: utcDate(
          `2025-${String((i % 12) + 1).padStart(2, "0")}-${String(((i * 3) % 25) + 1).padStart(2, "0")}`
        ),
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

  interface BrandSeed {
    name: string;
    podIndex: number;
    mode: "SINGLE" | "MULTI";
    calendars: Record<"CS" | "ACC" | "RETENTION" | "NDR", CalendarType>;
    primaryIndex?: number;
    backupIndices?: number[];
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
    // POD ALPHA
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
      backupIndices: [],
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
      backupIndices: [7, 0],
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
      primaryIndex: 3, // Priya
      backupIndices: [4],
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
      backupIndices: [7],
      contactName: "Sanya Arora",
      contactChannel: "Slack #luminaspf-support",
      handoverTasks: "Respond to Instagram DMs + Gorgias tickets within 2h SLA.",
      pendingItems: "None — inbox at zero as of yesterday.",
    },
    {
      name: "AuraCleanse Studio",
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
        ACC: { primaries: [5, 7], backups: [1], minStaff: 2 },
        RETENTION: { primaries: [6], backups: [0] },
        NDR: { primaries: [0], backups: [7] },
      },
      contactName: "Tanya Mehta (Ops Lead)",
      contactChannel: "Slack #auracleanse-warroom | ops@auracleanse.example",
      handoverTasks: "Shared CS shift morning/evening handoff doc; ACC WhatsApp broadcast at 6 PM.",
      pendingItems: "Mega Winter Sale starts Dec 19 — extra CS coverage override configured.",
    },

    // POD BETA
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
      backupIndices: [15, 8],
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
      backupIndices: [],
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
      primaryIndex: 11, // Divya
      backupIndices: [12],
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
      backupIndices: [15],
      contactName: "Dr. Mehul Shah",
      contactChannel: "WhatsApp BioSleep Ops | mehul@biosleep.example",
      handoverTasks: "Prioritize damaged-bottle replacement tickets; log batch numbers.",
      pendingItems: "Review 5 retention win-back emails before Friday.",
    },
    {
      name: "NutriCore Pro",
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

    // POD GAMMA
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
      backupIndices: [23, 16],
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
      primaryIndex: 18, // Manish Tiwari
      backupIndices: [],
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
      backupIndices: [20],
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
      backupIndices: [23],
      contactName: "Payal Modi",
      contactChannel: "Slack #cloudknit-care",
      handoverTasks: "Exchange approvals + abandoned cart voice notes.",
      pendingItems: "None.",
    },
    {
      name: "UrbanTrail Gear",
      podIndex: 2,
      mode: "MULTI",
      calendars: {
        CS: CalendarType.DAYS_365,
        ACC: CalendarType.DAILY_EXCEPT_HOLIDAYS,
        RETENTION: CalendarType.OFF_SUNDAYS_AND_HOLIDAYS,
        NDR: CalendarType.DAILY_EXCEPT_HOLIDAYS,
      },
      processConfig: {
        CS: { primaries: [21, 23], backups: [16], minStaff: 2 },
        ACC: { primaries: [22], backups: [17] },
        RETENTION: { primaries: [21], backups: [16] },
        NDR: { primaries: [16], backups: [23] },
      },
      contactName: "Gaurav Rana",
      contactChannel: "Slack #urbantrail-ops",
      handoverTasks: "Warranty registration verification in CS; NDR follow-up for remote pin codes.",
      pendingItems: "Trekking backpack zipper replacement batch arriving Dec 18.",
    },

    // POD DELTA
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
      backupIndices: [31, 24],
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
      backupIndices: [],
      contactName: "Tarun Sinha",
      contactChannel: "Slack #voltedge-support | tarun@voltedge.example",
      handoverTasks: "Troubleshooting firmware pairing tickets; warranty RMA approvals.",
      pendingItems: "Firmware v2.4 FAQ pinned in handover page.",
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
      backupIndices: [28],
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
      backupIndices: [31],
      contactName: "Nikhil Vaid",
      contactChannel: "Email care@brewcraft.example",
      handoverTasks: "Descaling guide replies + B2B cafe sample inquiries.",
      pendingItems: "None.",
    },
    {
      name: "SparkClean Tech",
      podIndex: 3,
      mode: "MULTI",
      calendars: {
        CS: CalendarType.DAYS_365,
        ACC: CalendarType.DAYS_365,
        RETENTION: CalendarType.DAILY_EXCEPT_HOLIDAYS,
        NDR: CalendarType.DAILY_EXCEPT_HOLIDAYS,
      },
      processConfig: {
        CS: { primaries: [29, 31], backups: [24], minStaff: 2 },
        ACC: { primaries: [29], backups: [25] },
        RETENTION: { primaries: [30], backups: [24] },
        NDR: { primaries: [24], backups: [31] },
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
  const explicitStatusByBrand: Record<string, BrandWorkStatus> = {
    "PurePetal Ayurveda": BrandWorkStatus.NOT_STARTED,
    PeakHydrate: BrandWorkStatus.NOT_STARTED,
    "LoomLinen Co": BrandWorkStatus.ON_HOLD,
    "CloudKnit Lounge": BrandWorkStatus.COMPLETED,
    "BrewCraft Kettles": BrandWorkStatus.INACTIVE,
  };
  for (const b of brandSeeds) {
    const slug = b.name.toLowerCase().replace(/[^a-z0-9]+/g, "");
    const assignedPriority =
      b.name === "StrideKicks India" || b.name === "GlowSkin Botanics"
        ? BrandPriority.URGENT
        : brandPriorities[brandIdx % brandPriorities.length];
    const assignedStatus =
      explicitStatusByBrand[b.name] ?? BrandWorkStatus.ONGOING;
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

      const weight =
        b.name === "GlowSkin Botanics" && code === "CS"
          ? 3
          : b.name === "StrideKicks India" && code === "NDR"
            ? 3
            : b.mode === "MULTI" && code !== "CS" && code !== "ACC"
              ? 2
              : b.mode === "MULTI" && b.name === "UrbanTrail Gear" && code === "ACC"
                ? 2
                : b.mode === "MULTI" && b.name === "NutriCore Pro" && code === "ACC"
                  ? 2
                  : b.mode === "MULTI" && b.name === "SparkClean Tech" && code === "ACC"
                    ? 2
                    : b.mode === "MULTI" && b.name !== "AuraCleanse Studio" && code === "CS"
                      ? 2
                      : 1;

      const bp = await prisma.brandProcess.create({
        data: {
          brandId: brand.id,
          processId: processByCode[code].id,
          calendarType: b.calendars[code],
          minStaff: cfg.minStaff ?? 1,
          workloadWeight: weight,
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

  await prisma.brandProcessOverride.createMany({
    data: [
      {
        brandProcessId: createdBrandProcesses["AuraCleanse Studio"]["CS"],
        date: utcDate("2026-12-19"),
        isOpen: true,
        minStaffOverride: 3,
        reason: "Mega Winter Sale Day 1 — peak CS surge override",
      },
      {
        brandProcessId: createdBrandProcesses["PeakHydrate"]["CS"],
        date: utcDate("2026-12-21"),
        isOpen: false,
        minStaffOverride: 0,
        reason: "Annual stock & quality audit — operations paused",
      },
      {
        brandProcessId: createdBrandProcesses["PeakHydrate"]["ACC"],
        date: utcDate("2026-12-21"),
        isOpen: false,
        minStaffOverride: 0,
        reason: "Annual stock & quality audit — operations paused",
      },
      {
        brandProcessId: createdBrandProcesses["PeakHydrate"]["RETENTION"],
        date: utcDate("2026-12-21"),
        isOpen: false,
        minStaffOverride: 0,
        reason: "Annual stock & quality audit — operations paused",
      },
      {
        brandProcessId: createdBrandProcesses["PeakHydrate"]["NDR"],
        date: utcDate("2026-12-21"),
        isOpen: false,
        minStaffOverride: 0,
        reason: "Annual stock & quality audit — operations paused",
      },
      {
        brandProcessId: createdBrandProcesses["StrideKicks India"]["CS"],
        date: utcDate("2026-12-20"),
        isOpen: true,
        minStaffOverride: 2,
        reason: "Limited Drop #SK-12 launch — minimum 2 staff required",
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

  await prisma.leaveRequest.create({
    data: {
      employeeId: employees[1].id, // Ananya Iyer
      startDate: utcDate("2026-12-08"),
      endDate: utcDate("2026-12-09"),
      leaveType: LeaveType.PLANNED,
      status: LeaveStatus.APPROVED,
      reason: "Family wedding in Chennai (covered in early December)",
    },
  });

  await prisma.leaveRequest.create({
    data: {
      employeeId: employees[1].id, // Ananya Iyer
      startDate: utcDate("2026-12-27"),
      endDate: utcDate("2026-12-27"),
      leaveType: LeaveType.PLANNED,
      status: LeaveStatus.PENDING,
      reason: "Sunday family function (GlowSkin Botanics working day — preview impact)",
    },
  });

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

  await prisma.leaveRequest.create({
    data: {
      employeeId: employees[18].id, // Manish Tiwari
      startDate: utcDate("2026-12-20"),
      endDate: utcDate("2026-12-21"),
      leaveType: LeaveType.PLANNED,
      status: LeaveStatus.PENDING,
      reason: "Personal travel (overlaps StrideKicks drop!)",
    },
  });

  await prisma.leaveRequest.create({
    data: {
      employeeId: employees[9].id, // Kavya Menon
      startDate: utcDate("2026-12-22"),
      endDate: utcDate("2026-12-24"),
      leaveType: LeaveType.PLANNED,
      status: LeaveStatus.PENDING,
      reason: "Pre-Christmas travel",
    },
  });

  await prisma.leaveRequest.create({
    data: {
      employeeId: employees[26].id, // Yashvardhan Singh
      startDate: utcDate("2026-12-26"),
      endDate: utcDate("2026-12-27"),
      leaveType: LeaveType.SICK,
      status: LeaveStatus.PENDING,
      reason: "Fever / medical rest",
    },
  });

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

  return {
    employeesCount: employees.length,
    podsCount: pods.length,
    brandsCount: brandSeeds.length,
    processesCount: processes.length,
  };
}

export async function resetAndSeedDemoData() {
  await clearDemoDatabase();
  const entityCounts = await seedDemoEntities();
  const rosterRes = await generateAndPersistRoster(2026, 12);

  // Leave AuraCleanse Studio (CS) on 2026-12-19 at 2 of 3 required staff so
  // the reset state surfaces 1 realistic gap with trained free cover candidates.
  const auraCsBp = await prisma.brandProcess.findFirst({
    where: {
      brand: { name: "AuraCleanse Studio" },
      process: { code: "CS" },
    },
    select: { id: true },
  });
  let totalAssignments = rosterRes.plan.brandAssignments.length;
  let totalConflicts = rosterRes.plan.conflicts.length;

  if (auraCsBp) {
    const dec19Assignments = await prisma.rosterBrandAssignment.findMany({
      where: {
        rosterMonthId: rosterRes.rosterMonth.id,
        brandProcessId: auraCsBp.id,
        date: utcDate("2026-12-19"),
      },
      orderBy: [{ isReplacement: "asc" }, { id: "asc" }],
    });
    if (dec19Assignments.length > 2) {
      const toRemove = dec19Assignments.slice(2).map((a) => a.id);
      await prisma.rosterBrandAssignment.deleteMany({
        where: { id: { in: toRemove } },
      });
      totalAssignments = await prisma.rosterBrandAssignment.count({
        where: { rosterMonthId: rosterRes.rosterMonth.id },
      });
      const reval = await validateAndPersistRoster("2026-12");
      const finalConflicts = reval?.conflicts ?? rosterRes.plan.conflicts;
      totalConflicts = finalConflicts.length;

      const allBps = await prisma.brandProcess.findMany({
        select: { id: true, brandId: true },
      });
      const bpToBrandId = new Map(allBps.map((bp) => [bp.id, bp.brandId]));
      const classified = classifyRosterConflicts(finalConflicts);
      const noBackupBrandsCount = new Set(
        classified.backupWarnings.map((c) =>
          c.brandProcessId ? bpToBrandId.get(c.brandProcessId) ?? c.brandProcessId : c.title
        )
      ).size;
      const toFixCount =
        classified.coverageGaps.length +
        classified.ruleIssues.length +
        noBackupBrandsCount;
      const notesCount = classified.preferenceNotes.length;

      const histRow = await prisma.changeHistory.findFirst({
        where: { rosterMonthId: rosterRes.rosterMonth.id },
        orderBy: { createdAt: "desc" },
      });
      if (histRow) {
        await prisma.changeHistory.update({
          where: { id: histRow.id },
          data: {
            summary: `Built 2026-12 roster (${totalAssignments} shifts, ${toFixCount} to fix${
              notesCount > 0 ? `, ${notesCount} ${notesCount === 1 ? "note" : "notes"}` : ""
            }).`,
          },
        });
      }
    }
  }

  const historyCount = await prisma.changeHistory.count();
  const approvedLeaves = await prisma.leaveRequest.count({
    where: { status: LeaveStatus.APPROVED },
  });
  const pendingLeaves = await prisma.leaveRequest.count({
    where: { status: LeaveStatus.PENDING },
  });

  return {
    ...entityCounts,
    monthKey: "2026-12",
    rosterAssignments: totalAssignments,
    conflictsCount: totalConflicts,
    historyCount,
    approvedLeaves,
    pendingLeaves,
  };
}
