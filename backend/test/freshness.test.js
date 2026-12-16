import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  filterFreshJobs,
  MAX_JOB_AGE_DAYS,
  MAX_FUTURE_SKEW_DAYS,
} from "../src/normalize.js";

const NOW = new Date("2026-12-16T02:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;

function jobDaysOld(days, title = "Role") {
  return {
    title,
    postedDate: new Date(NOW.getTime() - days * DAY_MS).toISOString(),
  };
}

test("freshness: a job older than the cutoff is dropped and counted", () => {
  const ancient = { title: "Old role", postedDate: "2023-06-21T14:22:59.000Z" };
  const result = filterFreshJobs([ancient, jobDaysOld(MAX_JOB_AGE_DAYS + 1)], NOW);
  assert.equal(result.jobs.length, 0);
  assert.equal(result.droppedStale, 2);
  assert.equal(result.droppedUndated, 0);
});

test("freshness: a job inside the cutoff is kept", () => {
  const result = filterFreshJobs([jobDaysOld(0), jobDaysOld(30), jobDaysOld(89)], NOW);
  assert.equal(result.jobs.length, 3);
  assert.equal(result.droppedStale, 0);
  assert.equal(result.droppedUndated, 0);
});

test("freshness: exactly at the cutoff is kept, one millisecond past it is dropped", () => {
  const atBoundary = jobDaysOld(MAX_JOB_AGE_DAYS, "Boundary");
  const pastBoundary = {
    title: "Past boundary",
    postedDate: new Date(NOW.getTime() - MAX_JOB_AGE_DAYS * DAY_MS - 1).toISOString(),
  };
  const result = filterFreshJobs([atBoundary, pastBoundary], NOW);
  assert.deepEqual(result.jobs.map((j) => j.title), ["Boundary"]);
  assert.equal(result.droppedStale, 1);
});

test("freshness: missing or invalid dates are dropped and counted, not kept silently", () => {
  const result = filterFreshJobs(
    [
      { title: "No date", postedDate: null },
      { title: "Missing", },
      { title: "Garbage", postedDate: "not a date" },
      jobDaysOld(1, "Dated"),
    ],
    NOW,
  );
  assert.deepEqual(result.jobs.map((j) => j.title), ["Dated"]);
  assert.equal(result.droppedUndated, 3);
  assert.equal(result.droppedStale, 0);
});

test("freshness: small future skew is kept, far future dates count as undated", () => {
  const skewed = jobDaysOld(-1, "Clock skew");
  const atSkewLimit = jobDaysOld(-MAX_FUTURE_SKEW_DAYS, "Skew limit");
  const farFuture = { title: "Far future", postedDate: "2030-01-01T00:00:00.000Z" };
  const result = filterFreshJobs([skewed, atSkewLimit, farFuture], NOW);
  assert.deepEqual(result.jobs.map((j) => j.title), ["Clock skew", "Skew limit"]);
  assert.equal(result.droppedUndated, 1);
});

test("freshness: a source whose feed is entirely stale contributes nothing", () => {
  const staleFeed = [jobDaysOld(120), jobDaysOld(400), jobDaysOld(1000)];
  const result = filterFreshJobs(staleFeed, NOW);
  assert.equal(result.jobs.length, 0);
  assert.equal(result.droppedStale, 3);
});

test("freshness: the fetch pipeline filters per source and logs the drops", () => {
  const pipeline = readFileSync(new URL("../src/fetch-jobs.js", import.meta.url), "utf8");
  assert.ok(pipeline.includes("filterFreshJobs(normalised, fetchedAt)"));
  assert.ok(pipeline.includes("dropped ${droppedStale} stale, ${droppedUndated} undated"));
  assert.ok(pipeline.includes("droppedStale,"));
  assert.ok(pipeline.includes("droppedUndated,"));
});
