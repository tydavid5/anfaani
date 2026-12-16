import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FIELDS, fieldMatches, inferField, normalizeField } from "../src/fields.js";
import { filterJobs } from "../src/server.js";
import { alertMatchesJob } from "../src/send-alerts.js";

const frontend = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");

function frontendFields() {
  const groups = frontend.match(/var GROUPS = \[([\s\S]*?)\n\];/);
  assert.ok(groups, "frontend field groups exist");
  return [...groups[1].matchAll(/cats:\[([^\]]+)\]/g)].flatMap((match) =>
    [...match[1].matchAll(/"([^"]+)"/g)].map((field) => field[1]),
  );
}

test("fields: every frontend label is a canonical backend field", () => {
  assert.equal(FIELDS.length, 52);
  assert.equal(new Set(FIELDS).size, 52);
  assert.deepEqual(frontendFields(), FIELDS);
});

test("fields: inference returns the label people see in the frontend", () => {
  assert.equal(inferField("QA Engineer"), "QA, Testing and Support");
  assert.equal(inferField("Software Engineer"), "Software Engineering");
  assert.equal(inferField("Registered Nurse"), "Nursing and Midwifery");
});

test("fields: old spellings, casing, and whitespace normalise to canonical labels", () => {
  assert.equal(
    normalizeField("  QA, testing, and technical support  "),
    "QA, Testing and Support",
  );
  assert.equal(
    normalizeField("crypto,   blockchain, and web3"),
    "Crypto, Blockchain and Web3",
  );
  assert.equal(normalizeField("SOFTWARE   ENGINEERING"), "Software Engineering");
  assert.equal(normalizeField("all", { allowAll: true }), "all");
  assert.equal(normalizeField("All 52 fields", { allowAll: true }), "all");
  assert.equal(normalizeField("all"), null);
  assert.equal(normalizeField("Not a real field", { allowAll: true }), null);
  assert.equal(normalizeField(null), null);
  assert.equal(normalizeField(52), null);
});

test("fields: filtering finds jobs stored under an old spelling", () => {
  const jobs = [
    { title: "QA Engineer", company: "Acme", location: "Worldwide", field: "QA, testing, and technical support" },
    { title: "Software Engineer", company: "Acme", location: "Worldwide", field: "Software engineering" },
    { title: "Unclassified role", company: "Acme", location: "Worldwide", field: null },
  ];

  const qa = filterJobs(jobs, new URLSearchParams({ field: "QA, Testing and Support" }));
  assert.deepEqual(qa.map((job) => job.title), ["QA Engineer"]);

  const oldQa = filterJobs(jobs, new URLSearchParams({ field: "qa, testing, and technical support" }));
  assert.deepEqual(oldQa.map((job) => job.title), ["QA Engineer"]);

  const noJobs = filterJobs(jobs, new URLSearchParams({ field: "Pharmacy" }));
  assert.deepEqual(noJobs, []);

  const allClassified = filterJobs(jobs, new URLSearchParams({ field: "all" }));
  assert.deepEqual(
    allClassified.map((job) => job.title),
    ["QA Engineer", "Software Engineer"],
  );

  const unfiltered = filterJobs(jobs, new URLSearchParams());
  assert.equal(unfiltered.length, 3);
});

test("alerts: field matching is case insensitive and understands old spellings", () => {
  const job = {
    field: "QA, testing, and technical support",
    location: "Worldwide",
    scope: "worldwide",
    workMode: "Remote",
  };

  assert.equal(alertMatchesJob(job, { field: "qa, testing and support" }), true);
  assert.equal(alertMatchesJob(job, { field: "QA, Testing and Technical Support" }), true);
  assert.equal(alertMatchesJob(job, { field: "Software Engineering" }), false);
  assert.equal(fieldMatches("Software engineering", "SOFTWARE ENGINEERING"), true);
});

test("alerts: unclassified jobs never match a field alert", () => {
  const job = { field: null, location: "Worldwide", scope: "worldwide", workMode: "Remote" };

  assert.equal(alertMatchesJob(job, { field: "Software Engineering" }), false);
  assert.equal(alertMatchesJob(job, { field: "all" }), false);
});

test("alerts: all matches every classified job and nothing else", () => {
  const classified = {
    field: "Nursing and midwifery",
    location: "Worldwide",
    scope: "worldwide",
    workMode: "Remote",
  };
  const unclassified = { ...classified, field: null };

  assert.equal(alertMatchesJob(classified, { field: "all" }), true);
  assert.equal(alertMatchesJob(classified, { field: "All 52 fields" }), true);
  assert.equal(alertMatchesJob(unclassified, { field: "all" }), false);
  assert.equal(alertMatchesJob(classified, { field: "Not a real field" }), false);
  assert.equal(alertMatchesJob(classified, {}), false);
});

test("alerts: location and mode checks still apply after field matching", () => {
  const job = {
    field: "Software Engineering",
    location: "Lagos, Nigeria",
    scope: "nigeria",
    workMode: "Hybrid",
  };

  assert.equal(
    alertMatchesJob(job, { field: "software engineering", location: "Nigeria", mode: "hybrid" }),
    true,
  );
  assert.equal(
    alertMatchesJob(job, { field: "software engineering", location: "Ghana", mode: "hybrid" }),
    false,
  );
  assert.equal(
    alertMatchesJob(job, { field: "software engineering", location: "Nigeria", mode: "remote" }),
    false,
  );
});

test("frontend: API jobs keep their canonical field for filtering", () => {
  assert.match(frontend, /field: it\.field \|\| null/);
  assert.match(frontend, /ALL_CATS\.indexOf\(job\.field\) >= 0 \? job\.field/);
});
