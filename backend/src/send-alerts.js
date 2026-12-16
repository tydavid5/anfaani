// Send new-job alert emails to registered alert subscribers.
// Run manually or on a schedule: node src/send-alerts.js
// No-op when RESEND_API_KEY or FROM_EMAIL is not set. Nothing is ever
// claimed as sent when it was not.

import { readJobs, readData } from "./store.js";
import { sendEmail, emailConfigured } from "./email.js";
import { fieldMatches, normalizeField } from "./fields.js";

export function alertMatchesJob(job, alert) {
  if (!job || !alert) return false;
  // A missing or unknown alert field fails closed. Sending jobs from the
  // wrong field, or unclassified jobs, would break the alert promise.
  if (!fieldMatches(job.field, alert.field)) return false;

  const location = typeof alert.location === "string" ? alert.location.trim().toLowerCase() : "";
  if (location && location !== "anywhere") {
    if (!`${job.location || ""} ${job.scope || ""}`.toLowerCase().includes(location)) return false;
  }

  const mode = typeof alert.mode === "string" ? alert.mode.trim().toLowerCase() : "";
  if (mode && mode !== "any") {
    if ((job.workMode || "").trim().toLowerCase() !== mode) return false;
  }
  return true;
}

async function main() {
  if (!emailConfigured()) {
    console.log("Email not configured: RESEND_API_KEY or FROM_EMAIL is not set. Nothing sent.");
    return;
  }
  const data = readJobs();
  const alerts = await readData("alerts.json", []);
  if (alerts.length === 0) {
    console.log("No alert registrations. Nothing sent.");
    return;
  }
  // Jobs fetched in the last 24 hours only, so repeat runs do not resend.
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  const fresh = (data.jobs || []).filter((j) => j.postedDate && new Date(j.postedDate).getTime() > cutoff);

  let sent = 0;
  for (const alert of alerts) {
    const matchesForAlert = fresh.filter((job) => alertMatchesJob(job, alert)).slice(0, 10);
    if (matchesForAlert.length === 0) continue;
    const lines = matchesForAlert
      .map((job) => `- ${job.title} at ${job.company} (${job.location}) - ${job.applyUrl}`)
      .join("\n");
    const field = normalizeField(alert.field, { allowAll: true });
    const fieldLabel = field === "all" ? "all 52 fields" : field;
    const result = await sendEmail({
      to: alert.email,
      subject: `Anfààní: ${matchesForAlert.length} new job${matchesForAlert.length > 1 ? "s" : ""} in ${fieldLabel}`,
      text: `New jobs in ${fieldLabel} on Anfààní:\n\n${lines}\n\nYou are receiving this because you registered a job alert. Reply to unsubscribe, or delete your alert in the app.`,
    });
    if (result.sent) sent += 1;
    else console.error(`Failed to send to ${alert.email}: ${result.reason}`);
  }
  console.log(`Sent ${sent} alert email(s) to ${alerts.length} registration(s).`);
}

const isMain = process.argv[1]?.endsWith("send-alerts.js");
if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
