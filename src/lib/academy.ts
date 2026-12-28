/** Public catalogue only. Paid lesson text, answer keys and media stay server-side. */
export type AcademyTier = "free" | "ga" | "vip" | "vault" | "accelerator";
export type LessonKind = "lesson" | "session";
export type LessonMeta = {
  id: string;
  title: string;
  stage: string;
  tier: AcademyTier;
  summary: string;
  skill: string;
  /** `lesson` has notes, a knowledge check and an activity sheet. `session` is a tracked replay. */
  kind: LessonKind;
  /** Server environment key suffix for this slot's Vimeo URL and chapters. */
  envKey: string;
};
/** Number of Accelerator build-room days that receive a Vimeo slot. Adjust in one place. */
export const ACCELERATOR_DAY_COUNT = 12;
export function envKeyFor(id: string) {
  return id.replace(/-/g, "_").toUpperCase();
}
const CORE: Omit<LessonMeta, "kind" | "envKey">[] = [
  {
    id: "free-webinar",
    title: "Your business, cleared for takeoff",
    stage: "Free training",
    tier: "free",
    summary: "Find one business bottleneck and design the first job your AI team should handle.",
    skill: "Define a useful automation",
  },
  {
    id: "business-before-ai",
    title: "Build the business before you automate it",
    stage: "Summit · Day 1",
    tier: "ga",
    summary: "Capture founder knowledge. Define the customer, offer and process.",
    skill: "Diagnose the business",
  },
  {
    id: "hire-the-ai-team",
    title: "Hire the AI team",
    stage: "Summit · Day 2",
    tier: "ga",
    summary: "Give each agent a bounded job, an owner and a completion receipt.",
    skill: "Design an accountable workflow",
  },
  {
    id: "coordinate-the-business",
    title: "Coordinate the whole business",
    stage: "VIP · After hours 1",
    tier: "vip",
    summary: "Make separate teams work from the same business context.",
    skill: "Coordinate handoffs",
  },
  {
    id: "measure-the-system",
    title: "The money and the structure",
    stage: "VIP · After hours 2",
    tier: "vip",
    summary: "Separate activity from value and test the economics of a workflow.",
    skill: "Measure results",
  },
  {
    id: "own-the-platform",
    title: "Own your operating system",
    stage: "Emerald · Intensive",
    tier: "vault",
    summary: "Map account ownership, access, operating costs and recovery.",
    skill: "Operate responsibly",
  },
  {
    id: "accelerator-2026-09-14",
    title: "CEO Calendar, AI Workflows & Client Outreach",
    stage: "Accelerator · September 14, 2026",
    tier: "accelerator",
    summary:
      "Turn your calendar into a working operating plan, specify one AI workflow, and research your first ten prospects.",
    skill: "Plan and verify an executable business workflow",
  },
  {
    id: "accelerator-2026-09-21",
    title: "Departments, the bottleneck and your corporate offer",
    stage: "Accelerator · September 21, 2026",
    tier: "accelerator",
    summary:
      "Map marketing, sales and fulfilment, find the real bottleneck, value the backlog and shape a four-minute corporate pitch.",
    skill: "Diagnose the constraint and define the offer",
  },
  {
    id: "accelerator-2026-09-22",
    title: "Orientation ladder, checkpoints and your first tested step",
    stage: "Accelerator · September 22, 2026",
    tier: "accelerator",
    summary:
      "Follows September 21. Know your stage, verify access and the tutor, and take one customer step you can test this week.",
    skill: "Verify your stage and test one customer step",
  },
  {
    id: "implementation-lab",
    title: "Build, test, improve",
    stage: "Accelerator · Lab",
    tier: "accelerator",
    summary: "Take one workflow from a job card to a tested operating routine.",
    skill: "Demonstrate a working system",
  },
];
export const ACCELERATOR_DAYS: LessonMeta[] = Array.from({ length: ACCELERATOR_DAY_COUNT }, (_, i) => {
  const n = String(i + 1).padStart(2, "0");
  const id = `accelerator-day-${n}`;
  return {
    id,
    title: `Build room · Day ${n}`,
    stage: `Accelerator · Day ${n}`,
    tier: "accelerator" as const,
    summary: "Replay of the live implementation session. Ask AI Spin to find the part you need.",
    skill: "Implement with the group",
    kind: "session" as const,
    envKey: envKeyFor(id),
  };
});
/** Dated Accelerator meeting replays without authored notes yet. */
const DATED_REPLAYS: LessonMeta[] = [
  {
    id: "accelerator-2026-09-28",
    title: "Class 05 replay",
    stage: "Accelerator · Monday, September 28, 2026",
    tier: "accelerator",
    summary: "Replay of the September 28 class. Ask AI Spin to help you apply it.",
    skill: "Implement with the group",
    kind: "session",
    envKey: envKeyFor("accelerator-2026-09-28"),
  },
  {
    id: "accelerator-class-06",
    title: "Class 06 replay",
    stage: "Accelerator · Class 06",
    tier: "accelerator",
    summary: "Replay of Class 06. Ask AI Spin to help you apply it.",
    skill: "Implement with the group",
    kind: "session",
    envKey: envKeyFor("accelerator-class-06"),
  },
  {
    id: "accelerator-class-07",
    title: "Class 07 replay",
    stage: "Accelerator · Class 07",
    tier: "accelerator",
    summary: "Replay of Class 07. Ask AI Spin to help you apply it.",
    skill: "Implement with the group",
    kind: "session",
    envKey: envKeyFor("accelerator-class-07"),
  },
  {
    id: "accelerator-class-08",
    title: "Class 08 replay",
    stage: "Accelerator · Class 08",
    tier: "accelerator",
    summary: "Replay of Class 08. Ask AI Spin to help you apply it.",
    skill: "Implement with the group",
    kind: "session",
    envKey: envKeyFor("accelerator-class-08"),
  },
  {
    id: "accelerator-class-09",
    title: "Class 09 replay",
    stage: "Accelerator · Class 09",
    tier: "accelerator",
    summary: "Replay of Class 09. Ask AI Spin to help you apply it.",
    skill: "Implement with the group",
    kind: "session",
    envKey: envKeyFor("accelerator-class-09"),
  },
  {
    id: "accelerator-2026-10-26",
    title: "ICP, Search Intent and Governed AI Employees",
    stage: "Accelerator · Monday, October 26, 2026",
    tier: "accelerator",
    summary:
      "Focus on one ideal client, map search intent to useful content, and train an AI employee with reviewed examples and escalation rules.",
    skill: "Design a source-grounded, reviewable content workflow",
    kind: "session",
    envKey: envKeyFor("accelerator-2026-10-26"),
  },
  {
    id: "accelerator-class-11",
    title: "Three Stories Behind Your Offer",
    stage: "Accelerator · Class 11",
    tier: "accelerator",
    summary: "Tie three personal stories to your one offer instead of pitching. Have AI interview you podcast-style, connect each story to a favorite movie or book, and reverse-engineer how that story was marketed. Each story names the problem, your solution and a call to action.",
    skill: "Implement with the group",
    kind: "session",
    envKey: envKeyFor("accelerator-class-11"),
  },
  {
    id: "accelerator-class-12",
    title: "P A S E: Buyer Psychology for Holiday Offers",
    stage: "Accelerator · Class 12",
    tier: "accelerator",
    summary: "Line up how your buyers decide: practical, action, social or emotional. Match your ad, landing page and whole funnel to one buyer type, and build four landing pages on one site so each person sees the right page for Black Friday, Cyber Monday and the holidays.",
    skill: "Implement with the group",
    kind: "session",
    envKey: envKeyFor("accelerator-class-12"),
  },
  {
    id: "accelerator-class-13",
    title: "Build Your Monetization System with Chad Focus",
    stage: "Accelerator · Class 13",
    tier: "accelerator",
    summary: "Guest Chad Focus shows his daily content routine and why competitive research comes before planning: see what's working, then build your framework. Spin turns an affiliate offer page into a Meta ads plan for Black Friday through Christmas, using only real claims and real numbers.",
    skill: "Implement with the group",
    kind: "session",
    envKey: envKeyFor("accelerator-class-13"),
  },
  {
    id: "accelerator-class-14",
    title: "Turn Your Content Into IP Assets with Dr. Tonee",
    stage: "Accelerator · Class 14",
    tier: "accelerator",
    summary: "Dr. Tonee lays out the IP asset system: every piece of content gets an intake record, its agreements, and a registered place inside your company — building valuation instead of letting a platform keep the upside of 512 million views for a $1,000 payout. Spin then works distribution live: ClickBank button math, warm lookalike audiences converted at $5 a message, and the channel map — Google as the defensive goalie, Meta, TikTok and Roku on offense.",
    skill: "Implement with the group",
    kind: "session",
    envKey: envKeyFor("accelerator-class-14"),
  },
];
// Date-keyed make-up replays; do not renumber or replace the numbered classes.
// Only high-level public metadata belongs here. The player binding stays server-side.
export const SUPPLEMENTAL_REPLAYS: LessonMeta[] = [
  ["2026-09-23", "September 23", "Emergency Lab 2: Finish & Test", "Test a workflow before calling it finished."],
  ["2026-10-29", "October 29", "Offer Experience and the DIY/DWY/DFY Ladder", "Distinguish three levels of customer support."],
  ["2026-11-30", "November 30", "Clear Assignments and Question-Led Articles", "Turn a customer question into a clear content assignment."],
  ["2026-12-07", "December 7", "Messaging and Content Handoffs", "Define a useful handoff between content roles."],
  ["2026-12-10", "December 10", "One Workflow, Real Proof", "Define what would count as proof that a workflow works."],
  ["2026-12-14", "December 14", "Holiday Offers and the Path from Ad to Article", "Match an offer tier to a buyer’s needs and connect the ad to a useful article."],
  ["2026-12-28", "December 28", "Audience Fit: One Message, Real Evidence", "Decide what to test next from audience evidence.",
    "Choose one buyer, adapt one lesson across channels, and use audience evidence to decide what to test next."],
].map(([date, label, title, skill, summary]) => {
  const id = `accelerator-${date}`;
  return { id, title, stage: `Accelerator · ${label}, 2026`, summary: summary ?? skill, skill,
    tier: "accelerator", kind: "session", envKey: envKeyFor(id) };
});
/** Supplemental dates that may show private written notes while no recording is playable. */
export const STUDY_ROW_IDS = ["accelerator-2026-09-23", "accelerator-2026-10-29", "accelerator-2026-11-30", "accelerator-2026-12-28"] as const;
// Written-only Accelerator dates. Listed only once their private notes are configured.
// The summary here is a neutral placeholder; notes and their source stay server-side.
export const WRITTEN_STUDY_LESSONS: LessonMeta[] = [
  ["2026-09-24", "September 24", "Test demand before building a campaign"],
  ["2026-10-19", "October 19", "Choose the right path for each audience"],
  ["2026-11-19", "November 19", "Give an AI employee a job you can inspect"],
  ["2026-12-21", "December 21", "Q4 Set Us Up. Now Let’s Dominate Q1."],
].map(([date, label, title]) => {
  const id = `accelerator-${date}`;
  return { id, title, stage: `Accelerator · ${label}, 2026`,
    summary: "Class notes and exercises for this Accelerator date.", skill: "Apply the class notes",
    tier: "accelerator", kind: "session", envKey: envKeyFor(id) };
});
/**
 * Written lessons whose class recording has not been supplied yet. The label is
 * shown only while the slot has no player; attaching ACADEMY_VIMEO_<KEY> later
 * turns the same lesson into a replay with no other change.
 */
export const RECORDING_PENDING_IDS: readonly string[] = ["accelerator-2026-12-21", "accelerator-2026-12-28"];
const supplementalIds = new Set([...SUPPLEMENTAL_REPLAYS, ...WRITTEN_STUDY_LESSONS].map((l) => l.id));
export function isSupplementalReplay(id: string) {
  return supplementalIds.has(id);
}
/** `connected` may also carry study slot IDs; both kinds are listed only when configured. */
export function listedLessons(connected: readonly string[]) {
  return LESSONS.filter((l) => !isSupplementalReplay(l.id) || connected.includes(l.id));
}
export const LESSONS: LessonMeta[] = [
  ...CORE.map((l) => ({ ...l, kind: "lesson" as const, envKey: envKeyFor(l.id) })),
  ...ACCELERATOR_DAYS,
  ...DATED_REPLAYS,
  ...SUPPLEMENTAL_REPLAYS,
  ...WRITTEN_STUDY_LESSONS,
];
export function lessonHref(id: string) {
  return id === "free-webinar" ? "/class" : `/lesson/${id}`;
}
/**
 * Nothing is sold in this app. Membership is bought inside the Skool community
 * and the app simply opens for a member. Prices stay 0 here so no page can
 * render a checkout price, and every link points at a page or at Skool.
 */
export const SUMMIT_OFFERS = [
  {
    tier: "ga",
    name: "General Admission",
    price: 0,
    label: "The foundation",
    includes: "Day 1 Main + Day 2 Main recordings",
    url: "/summit",
  },
  {
    tier: "vip",
    name: "Summit + VIP",
    price: 0,
    label: "Go deeper",
    includes: "General Admission + both VIP after-hours recordings",
    url: "/summit",
  },
  {
    tier: "vault",
    name: "Emerald Vault Key",
    price: 0,
    label: "The complete Summit",
    includes: "VIP + Day 3 Emerald intensive + the Vault: skills, prompts, plug-ins and templates",
    url: "/vault",
  },
] as const;
export const ACCELERATOR_OFFER = {
  tier: "accelerator",
  name: "Autopilot Accelerator",
  price: 0,
  label: "Guided implementation",
  includes:
    "September–December 2026 group build rooms, every day's replay, live AI Spin avatar and 1-on-1 time with SpinCity",
  url: "/accelerator",
} as const;
export const COMMUNITY_URL = "https://www.skool.com/the-ascended-masters/about?ref=ce11d00bd3994b97bfd25e10976d9f0b";
/** Membership is handled in Skool; both paid tiers are joined from the same community. */
export const SKOOL_SUMMIT_URL = COMMUNITY_URL;
export const SKOOL_ACCELERATOR_URL = COMMUNITY_URL;
export const MEMBERSHIP_SUMMIT_PRICE = "$97/month or $567/year";
export const MEMBERSHIP_ACCELERATOR_PRICE = "$555/month or $2,000/year";
/** Tier names as they appear in Skool. */
export const MEMBERSHIP_SUMMIT_NAME = "Premium";
export const MEMBERSHIP_ACCELERATOR_NAME = "VIP";

/** One text line for Accelerator questions and 1-on-1 interest. */
export const SUPPORT_TEXT_NUMBER = "510-747-5291";
export const SUPPORT_TEXT_HREF = "sms:+15107475291";
/** Shown wherever tickets used to be sold. */
export const MEMBERSHIP_NOTICE = `The whole Summit is included with the ${MEMBERSHIP_SUMMIT_NAME} membership (${MEMBERSHIP_SUMMIT_PRICE}) in our Skool community. Join there, then sign in here with the same email and everything opens.`;
/** Back-compat name used by pages that used to show the free-week banner. */
export const OPEN_ACCESS_NOTICE = MEMBERSHIP_NOTICE;
export type SupportOption = {
  id: string;
  eyebrow: string;
  title: string;
  body: string;
  bullets?: string[];
  actionLabel: string;
  href: string;
  external?: boolean;
};
export const SUPPORT_OPTIONS: SupportOption[] = [
  {
    id: "community",
    eyebrow: "Standard · Free to join",
    title: "Free community and free training",
    body: "Join free, then step up whenever you are ready.",
    bullets: ["Thursday classes live", "Weekly worksheet", "1 MasterClass recording and workbook"],
    actionLabel: "Open the community",
    href: COMMUNITY_URL,
    external: true,
  },
  {
    id: "summit-membership",
    eyebrow: `${MEMBERSHIP_SUMMIT_NAME} · ${MEMBERSHIP_SUMMIT_PRICE}`,
    title: "Full Summit app access",
    body: "Day 1, Day 2, both VIP rooms, the Emerald intensive and the Vault all open here.",
    bullets: [
      "Everything in Standard",
      "Affiliate training and growth with Spin",
      "Sunday weekly set-up classes",
      "SpinCity connect",
      "The B.AI.NK — all recorded MasterClasses",
    ],
    actionLabel: "Join in Skool",
    href: SKOOL_SUMMIT_URL,
    external: true,
  },
  {
    id: "accelerator-membership",
    eyebrow: `${MEMBERSHIP_ACCELERATOR_NAME} · ${MEMBERSHIP_ACCELERATOR_PRICE}`,
    title: "Accelerator classroom",
    body: "Everything in Premium plus the Accelerator classroom and every class replay.",
    bullets: ["Everything in Premium", "NuAmenti Founder classes every Tuesday", "2 strategy sessions with Spin"],
    actionLabel: "Join in Skool",
    href: SKOOL_ACCELERATOR_URL,
    external: true,
  },
  {
    id: "consult",
    eyebrow: "Questions",
    title: "Talk to Spin",
    body: `Text ${SUPPORT_TEXT_NUMBER} about the Accelerator or a 1-on-1. Spin replies personally.`,
    actionLabel: `Text ${SUPPORT_TEXT_NUMBER}`,
    href: SUPPORT_TEXT_HREF,
  },
];

/**
 * Two guides. Thoth, keeper of every word and its time, tutors the public floors:
 * free training, Summit and the Vault. AI Spin, Spin's own AI representation with
 * the live avatar, lives inside the Accelerator.
 */
export type GuideId = "thoth" | "spin";
export type Guide = {
  id: GuideId;
  name: string;
  role: string;
  avatar: string;
  room: string;
  tagline: string;
};
export const GUIDES: Record<GuideId, Guide> = {
  thoth: {
    id: "thoth",
    name: "Thoth",
    role: "Your tutor",
    avatar: "/thoth.webp",
    room: "/thoth",
    tagline: "Knows every word and its time, and where you stopped.",
  },
  spin: {
    id: "spin",
    name: "AI Spin",
    role: "Spin’s AI · Accelerator",
    avatar: "/ai-spin-mark.svg",
    room: "/ai-spin",
    tagline: "Spin’s own AI, in text and live avatar, for Accelerator builders.",
  },
};
export function guideFor(ticket?: { accelerator: boolean } | null): Guide {
  return ticket?.accelerator ? GUIDES.spin : GUIDES.thoth;
}
/** The "ticket" a student holds: their Summit tier plus whether Accelerator is active. */
export type Ticket = {
  summit: "free" | "ga" | "vip" | "vault";
  accelerator: boolean;
  label: string;
  code: string;
};
const SUMMIT_LABELS = {
  free: "Free Training",
  ga: "General Admission",
  vip: "Summit + VIP",
  vault: "Emerald Vault Key",
} as const;
export function ticketFor(grants: string[]): Ticket {
  const rank: Record<string, number> = { ga: 1, vip: 2, vault: 3 };
  let summit: Ticket["summit"] = "free";
  for (const g of grants) if ((rank[g] ?? 0) > (rank[summit] ?? 0)) summit = g as Ticket["summit"];
  const accelerator = grants.includes("accelerator");
  const parts = [accelerator ? "Autopilot Accelerator" : null, SUMMIT_LABELS[summit]].filter(Boolean) as string[];
  const label = accelerator && summit === "free" ? "Autopilot Accelerator" : parts.join(" + ");
  return {
    summit,
    accelerator,
    label,
    code: `${accelerator ? "ACC" : "SMT"}-${summit.toUpperCase()}`,
  };
}
export type Offer = {
  tier: AcademyTier;
  name: string;
  price: number;
  label: string;
  includes: string;
  url: string;
};
/**
 * Nothing is sold in this app. The only onward step is the Accelerator
 * membership in Skool, which a student joins there or asks about by text.
 */
export function nextOffer(ticket: Ticket): Offer | null {
  if (!ticket.accelerator) return ACCELERATOR_OFFER;
  return null;
}
export type Interval = [number, number];
/** Union coverage: repeated viewing and seeking never inflate watched duration. */
export function mergeIntervals(ranges: Interval[], duration: number): Interval[] {
  if (!Number.isFinite(duration) || duration <= 0) return [];
  const clean = ranges
    .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b > a)
    .map(([a, b]): Interval => [Math.max(0, a), Math.min(duration, b)])
    .filter(([a, b]) => b > a)
    .sort((a, b) => a[0] - b[0]);
  const merged: Interval[] = [];
  for (const [a, b] of clean) {
    const last = merged.at(-1);
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else merged.push([a, b]);
  }
  return merged;
}
export function coverage(ranges: Interval[], duration: number): number {
  return duration > 0
    ? Math.round((100 * mergeIntervals(ranges, duration).reduce((n, [a, b]) => n + b - a, 0)) / duration)
    : 0;
}
/** The Vault opens for Emerald Vault Key holders and Accelerator students. */
export function vaultAllows(grants: string[]) {
  return grants.includes("vault") || grants.includes("accelerator");
}
export function tierAllows(grants: string[], tier: AcademyTier) {
  if (tier === "free") return true;
  if (tier === "accelerator") return grants.includes("accelerator");
  const rank: Record<string, number> = { ga: 1, vip: 2, vault: 3 };
  return grants.some((g) => (rank[g] ?? 0) >= rank[tier]);
}
export type Chapter = { start: number; title: string };
export type LessonMedia = {
  url: string;
  version: string;
  duration: number;
  captions: string | null;
  /** `vimeo` plays through the Vimeo player API; `file` plays a signed HTTPS recording. */
  provider: "vimeo" | "file";
  chapters: Chapter[];
  /** False when the duration could not be confirmed server-side and comes from the player. */
  durationVerified: boolean;
};
export type LessonProgress = {
  lesson_id: string;
  media_version: string;
  intervals: Interval[];
  duration: number;
  position: number;
  quiz_score: number | null;
  quiz_total: number | null;
  workbook: Record<string, string>;
  workbook_status: string;
  reviewer_feedback: string | null;
  updated_at: string;
};
export function formatTime(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60),
    r = s % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`
    : `${m}:${String(r).padStart(2, "0")}`;
}
/**
 * Parse "0|Intro;312|Job cards" or "0=Intro;5:12=Job cards" into ordered chapters.
 * Accepts seconds or m:ss / h:mm:ss. Invalid entries are dropped, never invented.
 */
export function parseChapters(raw: string | undefined | null, duration = Infinity): Chapter[] {
  if (!raw) return [];
  const out: Chapter[] = [];
  for (const part of raw.split(/[;\n]/)) {
    const m = part.trim().match(/^([0-9:]+)\s*[|=]\s*(.+)$/);
    if (!m) continue;
    const pieces = m[1].split(":").map(Number);
    if (pieces.some((n) => !Number.isFinite(n))) continue;
    const start = pieces.reduce((acc, n) => acc * 60 + n, 0);
    if (start < 0 || start >= duration) continue;
    out.push({ start, title: m[2].trim().slice(0, 120) });
  }
  return out.sort((a, b) => a.start - b.start).filter((c, i, arr) => i === 0 || c.start > arr[i - 1].start);
}
export type ChapterStatus = Chapter & {
  end: number;
  watched: number;
  status: "watched" | "partial" | "missed";
};
/** Per-chapter coverage so the guide and the watch map can name the exact part a student missed. */
export function chapterStatus(chapters: Chapter[], intervals: Interval[], duration: number): ChapterStatus[] {
  if (!duration || !chapters.length) return [];
  const merged = mergeIntervals(intervals, duration);
  return chapters.map((c, i) => {
    const end = chapters[i + 1]?.start ?? duration;
    const span = Math.max(0, end - c.start);
    let covered = 0;
    for (const [a, b] of merged) covered += Math.max(0, Math.min(b, end) - Math.max(a, c.start));
    const watched = span > 0 ? Math.round((100 * covered) / span) : 0;
    return {
      ...c,
      end,
      watched,
      status: (watched >= 85 ? "watched" : watched >= 15 ? "partial" : "missed") as ChapterStatus["status"],
    };
  });
}
export type WatchSummary = {
  coverage: number;
  furthest: number;
  /** Where the student last stopped, when the recording is not effectively complete. */
  dropOffAt: number | null;
  /** Unwatched spans longer than 30 seconds. */
  gaps: Interval[];
  minutesWatched: number;
};
export function watchSummary(p?: Pick<LessonProgress, "intervals" | "duration" | "position">): WatchSummary {
  if (!p || !p.duration) return { coverage: 0, furthest: 0, dropOffAt: null, gaps: [], minutesWatched: 0 };
  const merged = mergeIntervals(p.intervals, p.duration);
  const watched = merged.reduce((n, [a, b]) => n + b - a, 0);
  const pct = Math.round((100 * watched) / p.duration);
  const furthest = merged.at(-1)?.[1] ?? 0;
  const gaps: Interval[] = [];
  let cursor = 0;
  for (const [a, b] of merged) {
    if (a - cursor >= 30) gaps.push([cursor, a]);
    cursor = Math.max(cursor, b);
  }
  if (p.duration - cursor >= 30) gaps.push([cursor, p.duration]);
  return {
    coverage: pct,
    furthest,
    dropOffAt: pct >= 90 ? null : Math.min(p.duration, Math.max(p.position, 0)),
    gaps,
    minutesWatched: Math.round(watched / 60),
  };
}
export function nextStep(p?: LessonProgress, kind: LessonKind = "lesson") {
  if (kind === "session") {
    const w = watchSummary(p);
    if (!p || !p.duration) return "Press play on this replay when you have 20 focused minutes.";
    if (w.coverage < 90) return `You stopped at ${formatTime(w.dropOffAt ?? 0)}. Pick up there and finish the session.`;
    return "You finished this session. Apply one thing from it in the implementation lab.";
  }
  if (!p) return "Start the lesson and identify one real business problem.";
  if (p.quiz_score === null) return "Try the knowledge check to find what needs practice.";
  if (p.quiz_score < (p.quiz_total ?? 1)) return "Review the feedback, then try the knowledge check again.";
  if (p.workbook_status === "draft") return "Apply the lesson to your business in the activity sheet.";
  if (p.workbook_status === "submitted")
    return "Your activity is ready for instructor review. Practise the workflow while you wait.";
  if (p.workbook_status === "needs_revision") return "Use the instructor feedback to revise your activity.";
  return "You demonstrated this skill. Revisit it with a new example in a week.";
}
export type LessonContent = {
  id: string;
  version: string;
  paragraphs: { heading: string; text: string }[];
  questions: { id: string; prompt: string; choices: string[] }[];
  workbook: { id: string; label: string; hint: string }[];
  media: LessonMedia | null;
  /** Caption cues when a transcript is connected. Machine captions, not verified verbatim speech. */
  transcript?: TranscriptCue[] | null;
  /** Provenance and privacy note for the recording's teaching source. */
  sourceNote?: string | null;
  /** Source transcript clocks must not be advertised as aligned player timestamps. */
  transcriptTiming?: "media" | "source_landmarks";
  /** Written class notes shown without a player; never a claim that a recording exists. */
  written?: boolean;
  /** Honest, lesson-specific status shown when no recording is attached. */
  mediaNotice?: string | null;
  /** A written lesson whose class recording has not been supplied yet. */
  recordingPending?: boolean;
  /** Private downloads that are really stored; fetched through the authorized lesson only. */
  resources?: { key: string; label: string }[];
};
export type TranscriptCue = {
  start: number;
  end: number;
  text: string;
  /** Start of each written word, only when the caption file itself timed the words. */
  words?: number[];
};
