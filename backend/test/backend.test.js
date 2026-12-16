import { test } from "node:test";
import assert from "node:assert/strict";
import { analyseEligibility } from "../src/eligibility.js";
import { inferField } from "../src/fields.js";
import { normaliseJob, normaliseUrl, dedupeJobs } from "../src/normalize.js";
import { parseWeWorkRemotelyFeed } from "../src/fetch-jobs.js";

test("eligibility: Nigeria named is yes, 8h overlap", () => {
  const e = analyseEligibility("Lagos, Nigeria");
  assert.equal(e.openToNigeria, "yes");
  assert.equal(e.timezoneOverlapWAT, 8);
});

test("eligibility: worldwide is yes, overlap not stated", () => {
  const e = analyseEligibility("Worldwide");
  assert.equal(e.openToNigeria, "yes");
  assert.equal(e.timezoneOverlapWAT, null);
});

test("eligibility: US only is no", () => {
  const e = analyseEligibility("United States");
  assert.equal(e.openToNigeria, "no");
});

test("eligibility: unspecified location is not stated", () => {
  const e = analyseEligibility("Berlin");
  assert.equal(e.openToNigeria, "not stated");
});

test("field inference: nursing title maps to Nursing and Midwifery", () => {
  assert.equal(inferField("Registered Nurse, ICU"), "Nursing and Midwifery");
});

test("field inference: unknown title maps to null", () => {
  assert.equal(inferField("Chief Vibes Officer"), null);
});

test("normaliseUrl: http and non-URLs are rejected, utm stripped", () => {
  assert.equal(normaliseUrl("http://example.com/job"), null);
  assert.equal(normaliseUrl("not a url"), null);
  assert.equal(
    normaliseUrl("https://example.com/job?utm_source=x&ref=1"),
    "https://example.com/job?ref=1",
  );
});

test("normaliseJob: salary only when given, eligibility always present", () => {
  const job = normaliseJob(
    { title: "Nurse", company: "Clinic", location: "Worldwide", applyUrl: "https://example.com/j/1" },
    "RemoteOK",
  );
  assert.equal(job.salary, null);
  assert.equal(job.eligibility.openToNigeria, "yes");
  assert.equal(job.source, "RemoteOK");
});

test("normaliseJob: no https apply link is dropped", () => {
  assert.equal(
    normaliseJob({ title: "Nurse", company: "Clinic", applyUrl: "http://example.com/j/1" }, "RemoteOK"),
    null,
  );
});

test("dedupeJobs: same apply URL counted once", () => {
  const a = normaliseJob({ title: "A", company: "C", applyUrl: "https://example.com/j/1" }, "RemoteOK");
  const b = normaliseJob({ title: "A", company: "C", applyUrl: "https://example.com/j/1" }, "Jobicy");
  assert.equal(dedupeJobs([a, b]).length, 1);
});

function jobWithPostedDate(postedDate) {
  return normaliseJob(
    {
      title: "Support Specialist",
      company: "Acme",
      location: "Berlin",
      postedDate,
      applyUrl: "https://example.com/j/date",
    },
    "Arbeitnow",
  );
}

test("postedDate: Arbeitnow Unix seconds become the correct ISO date", () => {
  assert.equal(jobWithPostedDate(1797371726).postedDate, "2026-12-15T21:55:26.000Z");
});

test("postedDate: numeric strings in Unix seconds are handled the same way", () => {
  assert.equal(jobWithPostedDate("1797371726").postedDate, "2026-12-15T21:55:26.000Z");
});

test("postedDate: millisecond timestamps are not converted again", () => {
  assert.equal(jobWithPostedDate(1797371726000).postedDate, "2026-12-15T21:55:26.000Z");
});

test("postedDate: existing ISO and RSS date strings still work", () => {
  assert.equal(
    jobWithPostedDate("2026-12-15T21:55:26.000Z").postedDate,
    "2026-12-15T21:55:26.000Z",
  );
  assert.equal(
    jobWithPostedDate("Tue, 15 Dec 2026 21:55:26 +0000").postedDate,
    "2026-12-15T21:55:26.000Z",
  );
});

test("postedDate: missing, zero, and invalid values stay null", () => {
  assert.equal(jobWithPostedDate(undefined).postedDate, null);
  assert.equal(jobWithPostedDate(null).postedDate, null);
  assert.equal(jobWithPostedDate(0).postedDate, null);
  assert.equal(jobWithPostedDate("not a date").postedDate, null);
});

test("postedDate: a future source date is preserved, not silently rewritten", () => {
  assert.equal(jobWithPostedDate(1893456000).postedDate, "2030-01-01T00:00:00.000Z");
});

function wwrFeed({ title = "Acme: Support Specialist", region, description = "" } = {}) {
  const regionTag = region == null ? "" : `<region>${region}</region>`;
  return `<rss><channel><item><title>${title}</title>${regionTag}` +
    `<category>Customer Support</category><description>${description}</description>` +
    `<pubDate>Tue, 15 Dec 2026 21:12:51 +0000</pubDate>` +
    `<link>https://weworkremotely.com/remote-jobs/acme-support-specialist</link>` +
    `</item></channel></rss>`;
}

function wwrJob(options) {
  const [raw] = parseWeWorkRemotelyFeed(wwrFeed(options));
  return normaliseJob(raw, "WeWorkRemotely");
}

test("weworkremotely: USA Only region is not open to Nigeria", () => {
  const job = wwrJob({ region: "USA Only" });
  assert.equal(job.location, "USA Only");
  assert.equal(job.eligibility.openToNigeria, "no");
});

test("weworkremotely: UK Only and Canada Only regions are not open to Nigeria", () => {
  assert.equal(wwrJob({ region: "UK Only" }).eligibility.openToNigeria, "no");
  assert.equal(wwrJob({ region: "Canada Only" }).eligibility.openToNigeria, "no");
});

test("weworkremotely: Anywhere in the World region is open to Nigeria", () => {
  const job = wwrJob({ region: "Anywhere in the World" });
  assert.equal(job.location, "Anywhere in the World");
  assert.equal(job.eligibility.openToNigeria, "yes");
  assert.equal(job.scope, "worldwide");
});

test("weworkremotely: missing region is not stated, never worldwide", () => {
  const job = wwrJob({});
  assert.equal(job.location, "Not stated");
  assert.equal(job.eligibility.openToNigeria, "not stated");
});

test("weworkremotely: empty and unknown regions are not assumed worldwide", () => {
  assert.equal(wwrJob({ region: "   " }).eligibility.openToNigeria, "not stated");
  const unknown = wwrJob({ region: "Latin America Only" });
  assert.equal(unknown.location, "Latin America Only");
  assert.notEqual(unknown.eligibility.openToNigeria, "yes");
});

test("weworkremotely: region whitespace and casing are normalised", () => {
  const job = wwrJob({ region: "  usa    only " });
  assert.equal(job.location, "usa only");
  assert.equal(job.eligibility.openToNigeria, "no");
});

test("weworkremotely: US only in the title overrides a worldwide region", () => {
  const job = wwrJob({
    title: "Omni: US ONLY! REMOTE- Customer Service!",
    region: "Anywhere in the World",
  });
  assert.equal(job.location, "USA Only");
  assert.equal(job.eligibility.openToNigeria, "no");
});

test("weworkremotely: description copy cannot override a restricted region", () => {
  const job = wwrJob({
    region: "USA Only",
    description: "Join our global team working anywhere in the world.",
  });
  assert.equal(job.eligibility.openToNigeria, "no");
});

test("weworkremotely: ordinary wording in the title is not a restriction", () => {
  const job = wwrJob({
    title: "Acme: Tell us only your best work, Support Specialist",
    region: "Anywhere in the World",
  });
  assert.equal(job.eligibility.openToNigeria, "yes");
});
