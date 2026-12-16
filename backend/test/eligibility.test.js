import { test } from "node:test";
import assert from "node:assert/strict";
import { analyseEligibility } from "../src/eligibility.js";

// normaliseJob passes the location and the eligibility text, which for most
// sources state the same place twice. Tests do the same, so duplicated
// wording cannot change the answer.
function eligibility(location) {
  return analyseEligibility(location, location);
}

test("eligibility: Anywhere in France is France, not worldwide", () => {
  const e = eligibility("Anywhere in France");
  assert.equal(e.openToNigeria, "no");
  assert.equal(e.openToWorldwide, "not stated");
  assert.equal(e.scope, "country");
});

test("eligibility: Anywhere in the World and bare Anywhere are open", () => {
  for (const location of ["Anywhere in the World", "Anywhere", "Worldwide"]) {
    const e = eligibility(location);
    assert.equal(e.openToNigeria, "yes", location);
    assert.equal(e.scope, "worldwide", location);
  }
});

test("eligibility: named countries and regions are restricted, not unstated", () => {
  for (const location of [
    "UK",
    "United Kingdom",
    "London, England, United Kingdom",
    "Germany",
    "Deutschland",
    "Paris, France",
    "Spain",
    "Brazil",
    "Europe",
    "Asia",
    "APAC",
    "UAE",
    "Latin America",
    "Canada, USA",
    "Germany, Netherlands, UK",
  ]) {
    assert.equal(eligibility(location).openToNigeria, "no", location);
  }
});

test("eligibility: Nigeria and Africa are separate reachable scopes", () => {
  const nigeria = eligibility("Lagos, Nigeria");
  assert.equal(nigeria.openToNigeria, "yes");
  assert.equal(nigeria.scope, "nigeria");
  assert.equal(nigeria.timezoneOverlapWAT, 8);

  const africa = eligibility("Remote, Africa");
  assert.equal(africa.openToNigeria, "yes");
  assert.equal(africa.scope, "africa");
  assert.equal(africa.timezoneOverlapWAT, 6);

  assert.equal(eligibility("Anywhere in Nigeria").scope, "nigeria");
  assert.equal(eligibility("Anywhere in Africa").openToNigeria, "yes");
  assert.equal(eligibility("West Africa").openToNigeria, "yes");
  assert.equal(eligibility("Sub-Saharan Africa").openToNigeria, "yes");
});

test("eligibility: another named African country is not open to Nigeria", () => {
  for (const location of [
    "Accra, Ghana",
    "South Africa",
    "Kenya",
    "East Africa",
    "North Africa",
    "Niger",
  ]) {
    const e = eligibility(location);
    assert.equal(e.openToNigeria, "no", location);
    assert.equal(e.scope, "country", location);
  }
});

test("eligibility: genuinely unstated stays not stated", () => {
  for (const location of ["Berlin", "Remote", "Not stated", ""]) {
    assert.equal(eligibility(location).openToNigeria, "not stated", location);
  }
});

test("eligibility: EMEA alone is ambiguous and stays not stated", () => {
  const e = eligibility("Remote, EMEA");
  assert.equal(e.openToNigeria, "not stated");
  // EMEA next to a named restriction is restricted by that restriction.
  assert.equal(eligibility("Europe, EMEA, Germany").openToNigeria, "no");
});

test("eligibility: exclusions name who is shut out", () => {
  assert.equal(eligibility("Worldwide except US").openToNigeria, "yes");
  assert.equal(eligibility("Worldwide excluding South Africa").openToNigeria, "yes");
  assert.equal(eligibility("Worldwide except Nigeria").openToNigeria, "no");
  assert.equal(eligibility("Worldwide except US and Nigeria").openToNigeria, "no");
  assert.equal(eligibility("Worldwide except Africa").openToNigeria, "no");

  const africaExceptNigeria = eligibility("Africa except Nigeria");
  assert.equal(africaExceptNigeria.openToNigeria, "no");
  assert.equal(africaExceptNigeria.openToAfrica, "yes");
  assert.equal(africaExceptNigeria.scope, "africa");
});

test("eligibility: Nigeria or Africa named with other places is still open", () => {
  assert.equal(eligibility("Nigeria and Germany").openToNigeria, "yes");
  assert.equal(eligibility("Africa and Europe").openToNigeria, "yes");
  assert.equal(eligibility("Nigeria only").openToNigeria, "yes");
});

test("eligibility: a specific only restriction beats broad wording", () => {
  assert.equal(eligibility("Worldwide, US only").openToNigeria, "no");
  assert.equal(eligibility("Africa, Ghana only").openToNigeria, "no");
  assert.equal(eligibility("Only in France").openToNigeria, "no");
  assert.equal(eligibility("France only").openToNigeria, "no");
});

test("eligibility: worldwide wording next to a named country is ambiguous", () => {
  // Nothing explains the pairing, so this stays not stated rather than
  // claiming the job is open to Nigeria.
  assert.equal(eligibility("Global, Germany").openToNigeria, "not stated");
});

test("eligibility: casing and punctuation variants read the same", () => {
  assert.equal(eligibility("ANYWHERE IN FRANCE").openToNigeria, "no");
  assert.equal(eligibility("U.S.A.").openToNigeria, "no");
  assert.equal(eligibility("U.K. only").openToNigeria, "no");
  assert.equal(eligibility("Remote (Deutschland)").openToNigeria, "no");
  assert.equal(eligibility("lagos, nigeria").scope, "nigeria");
});
