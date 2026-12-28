import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export const DAILY_CREDIT_LIMIT = 10;

type UserCreditState = {
  day: string;
  used: number;
  submissions: string[];
};

type CreditStore = Record<string, UserCreditState>;

const storagePath = path.join(process.cwd(), ".data", "daily-credits.json");
let memoryStore: CreditStore = {};

function istDay(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function nextIstReset(now = new Date()) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const [year, month, day] = formatter
    .format(now)
    .split("-")
    .map((value) => Number(value));
  const utcOffsetMinutes = 330;
  const midnightUtc = Date.UTC(year, month - 1, day + 1, 0, 0, 0) - utcOffsetMinutes * 60 * 1000;
  return new Date(midnightUtc).toISOString();
}

function readStore(): CreditStore {
  try {
    const fileStore = JSON.parse(readFileSync(storagePath, "utf8")) as CreditStore;
    return { ...fileStore, ...memoryStore };
  } catch {
    return memoryStore;
  }
}

function writeStore(store: CreditStore) {
  memoryStore = store;
  try {
    mkdirSync(path.dirname(storagePath), { recursive: true });
    writeFileSync(storagePath, JSON.stringify(store), "utf8");
  } catch {
    // Serverless deployments may have a read-only filesystem. Keep quota
    // state in memory for the lifetime of this process instead of returning 500.
  }
}

function resetIfNeeded(userId: string, store: CreditStore) {
  const day = istDay();
  const current = store[userId];
  if (!current || current.day !== day) {
    store[userId] = { day, used: 0, submissions: [] };
  }
  return store[userId];
}

export function getDailyCredits(userId: string) {
  const store = readStore();
  const state = resetIfNeeded(userId, store);
  writeStore(store);
  return {
    day: state.day,
    used: state.used,
    remaining: Math.max(0, DAILY_CREDIT_LIMIT - state.used),
    limit: DAILY_CREDIT_LIMIT,
    resetAt: nextIstReset(),
  };
}

export function hasDailySubmission(userId: string, submissionId: string) {
  const store = readStore();
  const state = resetIfNeeded(userId, store);
  writeStore(store);
  return state.submissions.includes(submissionId);
}

export function reserveDailyCredit(userId: string, submissionId: string) {
  const store = readStore();
  const state = resetIfNeeded(userId, store);

  if (state.submissions.includes(submissionId)) {
    return {
      ...getDailyCredits(userId),
      duplicate: true,
      reserved: false,
    };
  }
  if (state.used >= DAILY_CREDIT_LIMIT) {
    return {
      ...getDailyCredits(userId),
      limitReached: true,
      reserved: false,
    };
  }

  state.used += 1;
  state.submissions.push(submissionId);
  if (state.submissions.length > 100) {
    state.submissions = state.submissions.slice(-100);
  }
  writeStore(store);

  return {
    day: state.day,
    used: state.used,
    remaining: Math.max(0, DAILY_CREDIT_LIMIT - state.used),
    limit: DAILY_CREDIT_LIMIT,
    resetAt: nextIstReset(),
    duplicate: false,
    limitReached: state.used >= DAILY_CREDIT_LIMIT,
    reserved: true,
  };
}

export function rollbackDailyCredit(userId: string, submissionId: string) {
  const store = readStore();
  const state = resetIfNeeded(userId, store);
  const submissionIndex = state.submissions.indexOf(submissionId);
  if (submissionIndex >= 0) {
    state.submissions.splice(submissionIndex, 1);
    state.used = Math.max(0, state.used - 1);
    writeStore(store);
  }
  return getDailyCredits(userId);
}
