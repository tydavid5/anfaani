import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const frontend = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");

// The countdown helpers live in the single page frontend. Pull that exact
// block out and run it, so the tests cover the code the browser runs.
const start = frontend.indexOf("function parseScholarshipDeadline");
const end = frontend.indexOf("function scholScopeOk");
assert.ok(start >= 0 && end > start, "countdown helpers present in frontend");
const helpers = new Function(
  frontend.slice(start, end) +
    "\nreturn { parseScholarshipDeadline, scholarshipDaysLeft, scholarshipCountdownLabel, scholarshipSortDays };",
)();
const { scholarshipDaysLeft, scholarshipCountdownLabel, scholarshipSortDays } = helpers;

// 16 Dec 2026, 01:00 in Lagos.
const NOW = new Date("2026-12-16T00:00:00.000Z");

test("countdown: a future deadline computes the real day count", () => {
  const s = { deadline: "15 Mar 2027" };
  assert.equal(scholarshipDaysLeft(s, NOW), 89);
  assert.equal(scholarshipCountdownLabel(s, NOW), "Closes in 89 days");
});

test("countdown: tomorrow and today read plainly", () => {
  assert.equal(scholarshipCountdownLabel({ deadline: "17 Dec 2026" }, NOW), "Closes in 1 day");
  assert.equal(scholarshipDaysLeft({ deadline: "16 Dec 2026" }, NOW), 0);
  assert.equal(scholarshipCountdownLabel({ deadline: "16 Dec 2026" }, NOW), "Closes today");
});

test("countdown: a passed deadline is marked passed, never a positive count", () => {
  assert.equal(scholarshipDaysLeft({ deadline: "15 Dec 2026" }, NOW), -1);
  assert.equal(scholarshipCountdownLabel({ deadline: "15 Dec 2026" }, NOW), "Deadline passed");
  assert.equal(scholarshipCountdownLabel({ deadline: "01 Jan 2026" }, NOW), "Deadline passed");
});

test("countdown: the day rolls over at midnight Lagos time", () => {
  // 23:30 UTC on 15 Dec is already 00:30 on 16 Dec in Lagos.
  const justAfterLagosMidnight = new Date("2026-12-15T23:30:00.000Z");
  assert.equal(scholarshipDaysLeft({ deadline: "16 Dec 2026" }, justAfterLagosMidnight), 0);
  // 22:30 UTC is 23:30 in Lagos, still 15 Dec there.
  const justBeforeLagosMidnight = new Date("2026-12-15T22:30:00.000Z");
  assert.equal(scholarshipDaysLeft({ deadline: "16 Dec 2026" }, justBeforeLagosMidnight), 1);
});

test("countdown: missing or invalid deadline dates give no count", () => {
  for (const deadline of [undefined, null, "", "soon", "31 Feb 2027", "2027-13-01", 115]) {
    assert.equal(scholarshipDaysLeft({ deadline }, NOW), null, String(deadline));
    assert.equal(
      scholarshipCountdownLabel({ deadline }, NOW),
      "Deadline date not stated",
      String(deadline),
    );
  }
});

test("countdown: ISO deadline dates work too", () => {
  assert.equal(scholarshipDaysLeft({ deadline: "2027-03-15" }, NOW), 89);
});

test("countdown: sorting puts upcoming first, then passed, then unknown", () => {
  const soon = scholarshipSortDays({ deadline: "20 Dec 2026" }, NOW);
  const later = scholarshipSortDays({ deadline: "15 Mar 2027" }, NOW);
  const passed = scholarshipSortDays({ deadline: "15 Dec 2026" }, NOW);
  const unknown = scholarshipSortDays({ deadline: "" }, NOW);
  assert.ok(soon < later && later < passed && passed < unknown);
});

test("countdown: the frontend no longer carries the frozen static count", () => {
  assert.ok(!frontend.includes("deadlineDays"));
  assert.ok(!frontend.includes("prototype snapshot"));
});
