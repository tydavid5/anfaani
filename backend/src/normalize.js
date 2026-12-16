import { createHash } from "node:crypto";
import { analyseEligibility } from "./eligibility.js";
import { inferField } from "./fields.js";

export function normaliseUrl(raw) {
  if (!raw) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:") return null;
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (key.toLowerCase().startsWith("utm_")) url.searchParams.delete(key);
    }
    return url.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}

export function makeId(applyUrl) {
  return createHash("sha256").update(applyUrl).digest("hex").slice(0, 16);
}

function cleanSalary(min, max, currency) {
  if (min == null && max == null) return null;
  const num = (v) => (v == null || v === "" ? null : Number(v));
  const salaryMin = num(min);
  const salaryMax = num(max);
  if (salaryMin == null && salaryMax == null) return null;
  if (salaryMin != null && salaryMax != null && salaryMin > salaryMax) return null;
  return { min: salaryMin, max: salaryMax, currency: currency || null };
}

function toIsoDate(value) {
  if (value == null || value === "") return null;

  let timestamp = value;
  if (typeof value === "string" && /^-?\d+(?:\.\d+)?$/.test(value.trim())) {
    timestamp = Number(value);
  }

  if (typeof timestamp === "number") {
    if (!Number.isFinite(timestamp) || timestamp <= 0) return null;
    // Arbeitnow sends Unix seconds, while Date expects milliseconds.
    // Current millisecond timestamps are far above this threshold, so
    // converting only smaller numeric values cannot misread a modern
    // millisecond timestamp from another source.
    if (timestamp < 100_000_000_000) timestamp *= 1000;
  } else if (typeof timestamp !== "string") {
    return null;
  }

  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

// Every normalised job has the same shape, and every job has an
// eligibility line. Salary is only present when the source gave it.
export function normaliseJob(raw, source) {
  const applyUrl = normaliseUrl(raw.applyUrl);
  if (!applyUrl) return null;
  const title = (raw.title || "").trim();
  const company = (raw.company || "").trim() || "Not stated";
  if (!title) return null;

  const location = (raw.location || "").trim() || "Not stated";
  const eligibility = analyseEligibility(location, raw.eligibilityText || "");
  const field = inferField(title, raw.tags || []);

  return {
    id: makeId(applyUrl),
    title,
    company,
    location,
    scope: eligibility.scope,
    workMode: raw.workMode || "Not stated",
    field,
    fieldSource: field ? "inferred" : null,
    salary: raw.salary || null,
    postedDate: toIsoDate(raw.postedDate),
    applyUrl,
    source,
    sourceUrl: applyUrl,
    eligibility,
    fetchedAt: new Date().toISOString(),
  };
}

// A listing older than this is treated as stale and dropped at fetch
// time. 90 days is long enough for slow hiring rounds, which matter
// for a catalogue that is still thin in many fields, and short enough
// that a role posted years ago cannot sit in search results looking
// live. The fetch runs four times a day, so a job crosses the line
// within hours of reaching it, not weeks later.
export const MAX_JOB_AGE_DAYS = 90;

// A posted date a little in the future is clock skew or a timezone
// edge and is kept. One far in the future cannot be trusted as a
// posting date at all, and keeping it would let a listing dodge the
// age cutoff until that date arrives, so it counts as undated.
export const MAX_FUTURE_SKEW_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

// Splits normalised jobs into the ones fresh enough to store and
// counts of the ones dropped, so the fetch pipeline can log per
// source what the cutoff removed. A job with no usable posted date
// is dropped and counted, never kept silently: every current source
// supplies a date, and a listing whose age cannot be shown cannot be
// presented as a live opening. Exactly at the cutoff is kept, one
// moment past it is dropped.
export function filterFreshJobs(jobs, now = new Date()) {
  const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const fresh = [];
  let droppedStale = 0;
  let droppedUndated = 0;
  for (const job of jobs) {
    const postedMs = job?.postedDate ? new Date(job.postedDate).getTime() : NaN;
    if (!Number.isFinite(postedMs) || postedMs - nowMs > MAX_FUTURE_SKEW_DAYS * DAY_MS) {
      droppedUndated += 1;
    } else if (nowMs - postedMs > MAX_JOB_AGE_DAYS * DAY_MS) {
      droppedStale += 1;
    } else {
      fresh.push(job);
    }
  }
  return { jobs: fresh, droppedStale, droppedUndated };
}

export function dedupeJobs(jobs) {
  const seen = new Set();
  const out = [];
  for (const job of jobs) {
    if (!job || seen.has(job.applyUrl)) continue;
    seen.add(job.applyUrl);
    out.push(job);
  }
  return out;
}

export { cleanSalary };
