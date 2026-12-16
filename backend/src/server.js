// Anfààní API server. Plain Node, zero dependencies.
// Run: npm start  (or: node src/server.js)
// Env: PORT (default 3000), DATA_DIR, RESEND_API_KEY, FROM_EMAIL.

import { createServer } from "node:http";
import { readJobs, readData, writeData } from "./store.js";
import { sendEmail } from "./email.js";
import { emailConfigured } from "./email.js";
import { fieldMatches, normalizeField } from "./fields.js";

const PORT = Number(process.env.PORT || 3000);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const REPORT_REASONS = ["scam", "asks for payment", "wrong location", "dead link", "wrong details", "other"];
const REPORT_LISTING_TYPES = ["job", "scholarship"];

function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
    if (Buffer.concat(chunks).length > 200_000) throw new Error("body too large");
  }
  const text = Buffer.concat(chunks).toString("utf8");
  if (!text) return {};
  return JSON.parse(text);
}

function keyFor(body) {
  if (body.email && EMAIL_RE.test(body.email)) return `email:${body.email.toLowerCase()}`;
  if (typeof body.device_id === "string" && body.device_id.trim()) {
    return `device:${body.device_id.trim().slice(0, 128)}`;
  }
  return null;
}

// Stored source names are compact adapter names. The API serves the
// display name so source labels match what a reader sees on the card
// and in the source counts, with no second mapping in the browser.
const SOURCE_LABELS = {
  RemoteOK: "Remote OK",
  WeWorkRemotely: "We Work Remotely",
};

export function normalizeSourceName(source) {
  return SOURCE_LABELS[source] || source || "Anfààní API";
}

function publicJob(job) {
  // Stored jobs can carry an old field spelling until the next fetch.
  // Normalising on read keeps the API canonical straight away.
  return { ...job, field: normalizeField(job.field), source: normalizeSourceName(job.source) };
}

export function filterJobs(jobs, query) {
  const q = (query.get("q") || "").toLowerCase().trim();
  const field = (query.get("field") || "").trim();
  const location = (query.get("location") || "").toLowerCase().trim();
  const mode = (query.get("mode") || "").toLowerCase().trim();
  const nigeriaOnly = query.get("nigeria_only") === "true" || query.get("nigeria_only") === "1";

  return jobs.filter((job) => {
    if (q && !`${job.title} ${job.company} ${job.location} ${normalizeField(job.field) || ""} ${normalizeSourceName(job.source)}`.toLowerCase().includes(q)) return false;
    if (field && !fieldMatches(job.field, field)) return false;
    if (location && !`${job.location} ${job.scope}`.toLowerCase().includes(location)) return false;
    if (mode && (job.workMode || "").toLowerCase() !== mode) return false;
    if (nigeriaOnly && job.eligibility?.openToNigeria !== "yes") return false;
    return true;
  });
}

export function createHandler() {
  return async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url, "http://localhost");
    const path = url.pathname;

    try {
      if (req.method === "GET" && path === "/api/health") {
        const data = readJobs();
        return sendJson(res, 200, {
          ok: true,
          service: "anfaani",
          jobs: data.total || 0,
          fetched_at: data.fetched_at || null,
          email_configured: emailConfigured(),
        });
      }

      if (req.method === "GET" && path === "/api/jobs") {
        const data = readJobs();
        const jobs = filterJobs(data.jobs || [], url.searchParams);
        const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 50), 1), 200);
        const offset = Math.max(Number(url.searchParams.get("offset") || 0), 0);
        return sendJson(res, 200, {
          fetched_at: data.fetched_at || null,
          total: jobs.length,
          jobs: jobs.slice(offset, offset + limit).map(publicJob),
        });
      }

      if (req.method === "POST" && path === "/api/alerts") {
        const body = await readBody(req);
        if (!body.email || !EMAIL_RE.test(body.email)) {
          return sendJson(res, 400, { ok: false, error: "a valid email is required" });
        }
        if (body.consent !== true) {
          return sendJson(res, 400, { ok: false, error: "consent is required" });
        }
        const field = typeof body.field === "string"
          ? normalizeField(body.field, { allowAll: true })
          : null;
        if (!field) {
          return sendJson(res, 400, {
            ok: false,
            error: "field must be one of the 52 Anfààní fields or all",
          });
        }
        const alerts = await readData("alerts.json", []);
        const alert = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          email: body.email.toLowerCase(),
          field,
          location: body.location || "anywhere",
          mode: body.mode || "any",
          consent: true,
          created_at: new Date().toISOString(),
        };
        alerts.push(alert);
        await writeData("alerts.json", alerts);
        // Welcome email, best effort. Registration succeeds even if the
        // email fails, the caller is told plainly whether it was sent.
        const fieldLabel = alert.field === "all" ? "all 52 fields" : alert.field;
        const welcome = await sendEmail({
          to: alert.email,
          subject: "Anfààní: your job alert is on",
          text: `You signed up for job alerts on Anfààní for ${fieldLabel}, location ${alert.location}, mode ${alert.mode}.\n\nWe will email you when new jobs match. You can delete this alert in the app at any time.`,
        }).catch(() => ({ sent: false, reason: "send_failed" }));
        // Honest: registration is stored, no email is sent here. Real
        // emails only go out via src/send-alerts.js when a Resend key is set.
        return sendJson(res, 201, {
          ok: true,
          alert,
          email_sending: emailConfigured() ? "configured" : "not_configured",
          welcome_email_sent: welcome.sent === true,
        });
      }

      if (req.method === "POST" && path === "/api/reports") {
        const body = await readBody(req);
        if (!body.job_id || typeof body.job_id !== "string" || !body.job_id.trim()) {
          return sendJson(res, 400, { ok: false, error: "job_id is required" });
        }
        if (body.job_id.trim().length > 2048) {
          return sendJson(res, 400, { ok: false, error: "job_id is too long" });
        }
        if (!REPORT_REASONS.includes(body.reason)) {
          return sendJson(res, 400, { ok: false, error: `reason must be one of: ${REPORT_REASONS.join(", ")}` });
        }
        if (body.listing_type != null && !REPORT_LISTING_TYPES.includes(body.listing_type)) {
          return sendJson(res, 400, { ok: false, error: "listing_type must be job or scholarship" });
        }
        const reports = await readData("reports.json", []);
        const report = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          job_id: body.job_id.trim(),
          reason: body.reason,
          note: typeof body.note === "string" ? body.note.slice(0, 1000) : "",
          listing_type: body.listing_type || "job",
          title: typeof body.title === "string" ? body.title.slice(0, 300) : "",
          org: typeof body.org === "string" ? body.org.slice(0, 300) : "",
          created_at: new Date().toISOString(),
        };
        reports.push(report);
        await writeData("reports.json", reports);
        return sendJson(res, 201, { ok: true, report });
      }

      if (req.method === "GET" && path === "/api/saved") {
        const key = keyFor(Object.fromEntries(url.searchParams));
        if (!key) return sendJson(res, 400, { ok: false, error: "email or device_id is required" });
        const saved = await readData("saved.json", {});
        const ids = saved[key] || [];
        const data = readJobs();
        const jobs = (data.jobs || []).filter((j) => ids.includes(j.id)).map(publicJob);
        return sendJson(res, 200, { ok: true, key, job_ids: ids, jobs });
      }

      if (req.method === "POST" && path === "/api/saved") {
        const body = await readBody(req);
        const key = keyFor(body);
        if (!key) return sendJson(res, 400, { ok: false, error: "email or device_id is required" });
        if (!body.job_id || typeof body.job_id !== "string") {
          return sendJson(res, 400, { ok: false, error: "job_id is required" });
        }
        const saved = await readData("saved.json", {});
        const ids = new Set(saved[key] || []);
        if (body.action === "remove") ids.delete(body.job_id);
        else ids.add(body.job_id);
        saved[key] = [...ids];
        await writeData("saved.json", saved);
        return sendJson(res, 200, { ok: true, key, job_ids: saved[key] });
      }

      return sendJson(res, 404, { ok: false, error: "not found" });
    } catch (err) {
      if (err instanceof SyntaxError) {
        return sendJson(res, 400, { ok: false, error: "invalid JSON body" });
      }
      console.error(err);
      return sendJson(res, 500, { ok: false, error: "internal error" });
    }
  };
}

const isMain = process.argv[1]?.endsWith("server.js");
if (isMain) {
  const server = createServer(createHandler());
  server.listen(PORT, () => {
    console.log(`Anfààní backend listening on http://localhost:${PORT}`);
    console.log(`Email configured: ${emailConfigured() ? "yes" : "no (RESEND_API_KEY not set)"}`);
  });
}
