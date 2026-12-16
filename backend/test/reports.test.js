import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dataDir = mkdtempSync(join(tmpdir(), "anfaani-reports-test-"));
process.env.DATA_DIR = dataDir;
delete process.env.BLOB_STORE_ID;
delete process.env.BLOB_READ_WRITE_TOKEN;

const { createHandler, REPORT_REASONS } = await import("../src/server.js");
const handler = createHandler();
const frontend = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");

test.after(() => {
  rmSync(dataDir, { recursive: true, force: true });
});

function frontendReportOptions() {
  const select = frontend.match(/<select id="reportReason"[^>]*>([\s\S]*?)<\/select>/);
  assert.ok(select, "report reason select exists");
  return [...select[1].matchAll(/<option value="([^"]*)">([^<]+)<\/option>/g)]
    .filter(([, value]) => value)
    .map(([, value, label]) => ({ value, label }));
}

async function postReport(body) {
  const req = {
    method: "POST",
    url: "/api/reports",
    async *[Symbol.asyncIterator]() {
      yield Buffer.from(JSON.stringify(body));
    },
  };
  const res = {
    status: null,
    body: "",
    setHeader() {},
    writeHead(status) {
      this.status = status;
    },
    end(body = "") {
      this.body = body;
    },
  };
  await handler(req, res);
  return { status: res.status, data: JSON.parse(res.body) };
}

test("reports: every frontend reason label maps to a backend value", () => {
  assert.deepEqual(frontendReportOptions(), [
    { value: "scam", label: "Scam or fake listing" },
    { value: "asks for payment", label: "Asks for payment" },
    { value: "wrong location", label: "Wrong location" },
    { value: "dead link", label: "Dead link or listing closed" },
    { value: "wrong details", label: "Wrong salary, funding or details" },
    { value: "other", label: "Something else" },
  ]);
  assert.deepEqual(
    frontendReportOptions().map((option) => option.value),
    REPORT_REASONS,
  );
});

test("reports: backend accepts each mapped frontend value and stores listing context", async () => {
  for (const { value } of frontendReportOptions()) {
    const result = await postReport({
      job_id: "https://example.com/jobs/no-longer-listed",
      reason: value,
      note: "Checked by the report test",
      listing_type: "job",
      title: "Support Specialist",
      org: "Acme",
    });
    assert.equal(result.status, 201);
    assert.equal(result.data.ok, true);
    assert.equal(result.data.report.reason, value);
    assert.equal(result.data.report.title, "Support Specialist");
    assert.equal(result.data.report.org, "Acme");
  }

  const stored = JSON.parse(readFileSync(join(dataDir, "reports.json"), "utf8"));
  assert.equal(stored.length, REPORT_REASONS.length);
  assert.deepEqual(stored.map((report) => report.reason), REPORT_REASONS);
});

test("reports: missing job id, unmapped label, and unknown listing type are rejected", async () => {
  for (const body of [
    { reason: "scam" },
    { job_id: "   ", reason: "scam" },
    { job_id: "sample-job-1", reason: "Scam or fake listing" },
    { job_id: "sample-job-1", reason: "scam", listing_type: "company" },
  ]) {
    const result = await postReport(body);
    assert.equal(result.status, 400);
    assert.equal(result.data.ok, false);
  }
});

test("reports: frontend posts to the backend and only claims success after acceptance", () => {
  assert.match(frontend, /fetch\("\/api\/reports"/);
  assert.match(frontend, /method: "POST"/);
  assert.match(frontend, /if\(reportSubmitting\) return;/);
  assert.match(frontend, /Your report was not sent/);
  assert.match(frontend, /Report received/);
  assert.doesNotMatch(frontend, /REPORTS\.push/);
  assert.doesNotMatch(frontend, /Report saved on this device/);
});
