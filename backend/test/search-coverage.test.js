import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dataDir = mkdtempSync(join(tmpdir(), "anfaani-search-test-"));
process.env.DATA_DIR = dataDir;
delete process.env.BLOB_STORE_ID;
delete process.env.BLOB_READ_WRITE_TOKEN;

// A catalogue bigger than the old 120 slice, with the only match for a
// search term sitting well beyond position 120.
const jobs = [];
for (let i = 0; i < 610; i++) {
  jobs.push({
    id: `job-${i}`,
    title: i === 400 ? "Paediatric Nurse, Night Ward" : `Engineer ${i}`,
    company: "Acme",
    location: i === 400 ? "Worldwide" : "Berlin",
    scope: i === 400 ? "worldwide" : "country",
    workMode: "Remote",
    field: i === 400 ? "Nursing and Midwifery" : null,
    salary: null,
    postedDate: "2026-12-15T00:00:00.000Z",
    applyUrl: `https://example.com/j/${i}`,
    source: i % 2 ? "WeWorkRemotely" : "RemoteOK",
    eligibility: {
      openToNigeria: i === 400 ? "yes" : "not stated",
      scope: i === 400 ? "worldwide" : "country",
      timezoneOverlapWAT: null,
    },
  });
}
writeFileSync(
  join(dataDir, "jobs.json"),
  JSON.stringify({ fetched_at: "2026-12-15T11:04:14.160Z", total: jobs.length, jobs }),
);

const { createHandler, filterJobs, normalizeSourceName } = await import("../src/server.js");
const handler = createHandler();
const frontend = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");

test.after(() => {
  rmSync(dataDir, { recursive: true, force: true });
});

async function getJobs(query) {
  const req = { method: "GET", url: `/api/jobs?${query}` };
  const res = {
    status: null,
    body: "",
    setHeader() {},
    writeHead(status) {
      this.status = status;
    },
    end(body) {
      this.body = body || "";
    },
  };
  await handler(req, res);
  return { status: res.status, data: JSON.parse(res.body) };
}

test("search: a match beyond the old 120 slice is found", async () => {
  const { status, data } = await getJobs("q=paediatric");
  assert.equal(status, 200);
  assert.equal(data.total, 1);
  assert.equal(data.jobs[0].id, "job-400");
});

test("search: field name and source name are searchable", async () => {
  const byField = await getJobs("q=nursing");
  assert.equal(byField.data.total, 1);
  const bySource = await getJobs("q=we%20work%20remotely");
  assert.equal(bySource.data.total, 305);
});

test("filters pass through over the whole catalogue", async () => {
  const byField = await getJobs("field=Nursing%20and%20Midwifery");
  assert.equal(byField.data.total, 1);
  const nigeria = await getJobs("nigeria_only=true");
  assert.equal(nigeria.data.total, 1);
  const none = await getJobs("q=zzzz-no-match");
  assert.equal(none.data.total, 0);
  assert.deepEqual(none.data.jobs, []);
});

test("pagination covers the full catalogue and fetched_at is surfaced", async () => {
  const seen = new Set();
  let offset = 0;
  let fetchedAt = null;
  for (;;) {
    const { data } = await getJobs(`limit=200&offset=${offset}`);
    fetchedAt = data.fetched_at;
    assert.equal(data.total, 610);
    data.jobs.forEach((j) => seen.add(j.id));
    offset += data.jobs.length;
    if (!data.jobs.length || offset >= data.total) break;
  }
  assert.equal(seen.size, 610);
  assert.equal(fetchedAt, "2026-12-15T11:04:14.160Z");
});

test("source names normalise to display names", async () => {
  assert.equal(normalizeSourceName("RemoteOK"), "Remote OK");
  assert.equal(normalizeSourceName("WeWorkRemotely"), "We Work Remotely");
  assert.equal(normalizeSourceName("Arbeitnow"), "Arbeitnow");
  assert.equal(normalizeSourceName(""), "Anfààní API");
  const { data } = await getJobs("limit=2");
  assert.deepEqual(
    data.jobs.map((j) => j.source),
    ["Remote OK", "We Work Remotely"],
  );
});

test("filterJobs: q matches beyond position 120 in the raw list", () => {
  const found = filterJobs(jobs, new URLSearchParams("q=paediatric"));
  assert.equal(found.length, 1);
  assert.equal(found[0].id, "job-400");
});

test("frontend: one API data path, no 120 slice, no direct feeds", () => {
  assert.ok(!frontend.includes("slice(0, 120)"), "120 slice is gone");
  assert.ok(!frontend.includes("limit=100"), "old limit=100 fetch is gone");
  assert.ok(!frontend.includes("remoteok.com/api"), "no direct Remote OK fetch");
  assert.ok(!frontend.includes("arbeitnow.com/api"), "no direct Arbeitnow fetch");
  assert.ok(!frontend.includes("jobicy.com/api"), "no direct Jobicy fetch");
  assert.ok(!frontend.includes("allorigins"), "no CORS relay fetch");
  assert.ok(frontend.includes('"/api/jobs?limit=" + LIVE_PAGE_SIZE + "&offset=" + offset'), "pages through the API");
});

test("frontend: real fetched_at, stale warning, partial state", () => {
  assert.ok(frontend.includes("Catalogue updated "), "shows catalogue time");
  assert.ok(frontend.includes("over 12 hours old"), "stale warning present");
  assert.ok(frontend.includes("Only part of the catalogue loaded"), "partial state is plain");
  assert.ok(!frontend.includes('"Updated " + t'), "browser fetch time no longer shown as updated");
});
