// Eligibility rules for Anfààní.
// Conservative on purpose: only claim "yes" when the source actually says so.
// A named country or region that is not Nigeria or Africa is a restriction,
// so it reads "no", not "not stated". "Anywhere" is only worldwide when no
// country follows it: "Anywhere in France" is France. Nigeria and Africa are
// separate scopes, and a job open to Africa is open to Nigeria, while a job
// open only to another named African country is not. Wording that is
// genuinely ambiguous stays "not stated" rather than claiming open.

// Places that restrict a job away from Nigeria when they are the stated
// location. Country and region names only, no cities: a bare city like
// Berlin does not state who may apply, so it stays "not stated".
const RESTRICTED_PLACES = [
  // Europe
  "united kingdom", "uk", "england", "scotland", "wales", "ireland",
  "germany", "deutschland", "france", "netherlands", "nederland", "holland",
  "spain", "portugal", "italy", "sweden", "norway", "denmark", "finland",
  "poland", "belgium", "switzerland", "austria", "greece", "romania",
  "bulgaria", "croatia", "serbia", "ukraine", "czechia", "czech republic",
  "slovakia", "slovenia", "hungary", "estonia", "latvia", "lithuania",
  "iceland", "luxembourg", "malta", "cyprus", "albania", "bosnia",
  "montenegro", "north macedonia", "moldova", "belarus", "russia",
  "europe", "european union", "eu", "eea", "schengen", "nordics",
  "scandinavia", "benelux", "dach",
  // Americas
  "united states", "usa", "us", "america", "canada", "mexico", "brazil",
  "argentina", "chile", "colombia", "peru", "venezuela", "ecuador",
  "bolivia", "paraguay", "uruguay", "guatemala", "costa rica", "panama",
  "dominican republic", "puerto rico", "jamaica", "trinidad", "bahamas",
  "barbados", "guyana", "suriname", "belize", "honduras", "nicaragua",
  "el salvador", "cuba", "haiti", "latin america", "latam", "north america",
  "south america", "central america", "americas", "caribbean",
  // Asia, Pacific and Middle East
  "india", "pakistan", "bangladesh", "sri lanka", "nepal", "china", "japan",
  "south korea", "korea", "singapore", "malaysia", "indonesia",
  "philippines", "vietnam", "thailand", "cambodia", "myanmar", "laos",
  "taiwan", "hong kong", "australia", "new zealand", "fiji",
  "papua new guinea", "asia", "apac", "asia pacific", "southeast asia",
  "south asia", "east asia", "oceania", "anz", "uae",
  "united arab emirates", "saudi arabia", "qatar", "kuwait", "bahrain",
  "oman", "israel", "jordan", "lebanon", "iraq", "iran", "yemen", "syria",
  "palestine", "turkey", "middle east", "mena", "gcc", "kazakhstan",
  "uzbekistan", "georgia", "armenia", "azerbaijan", "mongolia",
  "afghanistan",
  // Named African countries and sub-regions that do not include Nigeria.
  // "South Africa" and friends are masked before the Africa check, so the
  // word Africa inside them never reads as open to the continent.
  "south africa", "east africa", "southern africa", "north africa",
  "central africa", "ghana", "kenya", "egypt", "morocco", "tunisia",
  "algeria", "libya", "sudan", "south sudan", "ethiopia", "tanzania",
  "uganda", "rwanda", "burundi", "senegal", "cameroon", "ivory coast",
  "cote d ivoire", "angola", "zambia", "zimbabwe", "mozambique", "botswana",
  "namibia", "mauritius", "madagascar", "mali", "burkina faso", "niger",
  "chad", "guinea", "guinea bissau", "equatorial guinea", "benin", "togo",
  "sierra leone", "liberia", "gabon", "congo", "democratic republic of congo",
  "drc", "somalia", "eritrea", "djibouti", "mauritania", "gambia", "lesotho",
  "eswatini", "malawi", "seychelles", "cape verde", "central african republic",
  "comoros", "sao tome",
];

const AFRICAN_RESTRICTED = new Set([
  "south africa", "east africa", "southern africa", "north africa",
  "central africa", "ghana", "kenya", "egypt", "morocco", "tunisia",
  "algeria", "libya", "sudan", "south sudan", "ethiopia", "tanzania",
  "uganda", "rwanda", "burundi", "senegal", "cameroon", "ivory coast",
  "cote d ivoire", "angola", "zambia", "zimbabwe", "mozambique", "botswana",
  "namibia", "mauritius", "madagascar", "mali", "burkina faso", "niger",
  "chad", "guinea", "guinea bissau", "equatorial guinea", "benin", "togo",
  "sierra leone", "liberia", "gabon", "congo", "democratic republic of congo",
  "drc", "somalia", "eritrea", "djibouti", "mauritania", "gambia", "lesotho",
  "eswatini", "malawi", "seychelles", "cape verde", "central african republic",
  "comoros", "sao tome",
]);

// Timezone overlap with WAT is only stated where the region makes it a fact.
const EUROPE_TZ = [
  "united kingdom", "uk", "england", "ireland", "germany", "deutschland",
  "france", "netherlands", "nederland", "spain", "portugal", "italy",
  "sweden", "norway", "denmark", "finland", "poland", "belgium",
  "switzerland", "austria", "europe", "emea",
];

function normalise(text) {
  return ` ${text} `
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\bu s a\b/g, "usa")
    .replace(/\bu s\b/g, "us")
    .replace(/\bu k\b/g, "uk")
    .replace(/\s+/g, " ");
}

function alternation(places) {
  return [...places].sort((a, b) => b.length - a.length).join("|");
}

const RESTRICTED_RE = new RegExp(`\\b(${alternation(RESTRICTED_PLACES)})\\b`, "g");
// An exclusion names its places directly: "except US and Nigeria",
// "not open to Africa". Matching the named places, instead of a loose
// window of words, stops duplicated location text ("Africa except
// Nigeria" stated twice) reading as an exclusion of Africa itself.
const EXCLUSION_RE = new RegExp(
  `\\b(?:except|excluding|excludes|exclude|not open to|not available in|no applicants from|not eligible in)\\s+` +
    `(?:for\\s+|the\\s+|applicants\\s+(?:in|from)\\s+)?` +
    `((?:${alternation(RESTRICTED_PLACES)}|nigeria|africa)` +
    `(?:\\s+(?:and|or)\\s+(?:${alternation(RESTRICTED_PLACES)}|nigeria|africa))*)\\b`,
  "g",
);
const ONLY_RE = new RegExp(
  `\\b(?:${alternation(RESTRICTED_PLACES)})\\s+only\\b` +
    `|\\bonly\\s+(?:in\\s+)?(?:${alternation(RESTRICTED_PLACES)})\\b`,
);

export function analyseEligibility(locationText = "", extraText = "") {
  let text = normalise(`${locationText} ${extraText}`);

  // An explicit exclusion of Nigeria or Africa wins over everything else.
  // "Worldwide except US" excludes somewhere else and stays open, so only
  // the excluded place is removed before the positive checks below.
  const excludedPlaces = [...text.matchAll(EXCLUSION_RE)].flatMap((match) =>
    match[1].split(/\s+(?:and|or)\s+/).map((place) => place.trim()),
  );
  const excludedAfrica =
    excludedPlaces.includes("africa") ||
    /\bafrica\s+(?:excluded|not eligible|not open)\b/.test(text) ||
    /\bno\s+africa\b/.test(text);
  const excludedNigeria =
    excludedAfrica ||
    excludedPlaces.includes("nigeria") ||
    /\bnigeria\s+(?:excluded|not eligible|not open)\b/.test(text) ||
    /\bno\s+nigeria\b/.test(text);
  text = text.replace(EXCLUSION_RE, " ");

  // Mask restricted places first. This is what stops "South Africa" and
  // "East Africa" reading as open to Africa, and keeps the country in
  // "Anywhere in France" visible as a restriction.
  const restrictedFound = [];
  const masked = text.replace(RESTRICTED_RE, (match) => {
    restrictedFound.push(match);
    return " ";
  });
  const restricted = restrictedFound.length > 0;
  const africanRestricted = restrictedFound.some((place) =>
    AFRICAN_RESTRICTED.has(place),
  );
  const onlyRestriction = ONLY_RE.test(text);

  const mentionsNigeria = /\bnigeria\b/.test(masked) || /\bng\b/.test(masked);
  // West Africa and Sub-Saharan Africa include Nigeria. EMEA is left out on
  // purpose: employers use it loosely, so alone it stays "not stated"
  // rather than claiming open.
  const mentionsAfrica =
    /\bafrica\b/.test(masked) ||
    /\bafrican\b/.test(masked) ||
    /\bsub saharan\b/.test(masked);
  const mentionsWorldwide =
    /\bworldwide\b/.test(masked) ||
    /\bworld wide\b/.test(masked) ||
    /\bglobal\b/.test(masked) ||
    /\beverywhere\b/.test(masked) ||
    /\bany country\b/.test(masked) ||
    /\ball countries\b/.test(masked) ||
    /\bany location\b/.test(masked) ||
    /\banywhere in the world\b/.test(masked) ||
    /\banywhere in world\b/.test(masked) ||
    // Bare "anywhere" is worldwide. "Anywhere in France" is not, because a
    // country follows it and that country was masked above as restricted.
    /\banywhere\b(?!\s+in\b)/.test(masked);

  let openToNigeria = "not stated";
  if (excludedNigeria) {
    openToNigeria = "no";
  } else if (onlyRestriction && !mentionsNigeria) {
    // A specific restriction beats broad wording. "Worldwide, US only" and
    // "Africa, Ghana only" are not open to Nigeria.
    openToNigeria = "no";
  } else if (mentionsNigeria || mentionsAfrica) {
    // Nigeria named alongside another country is still open to Nigeria,
    // and so is Africa named alongside Europe.
    openToNigeria = "yes";
  } else if (mentionsWorldwide && !restricted) {
    openToNigeria = "yes";
  } else if (restricted) {
    // A named country or region with no Nigeria, Africa or worldwide
    // statement is a restriction. Worldwide wording next to a named
    // country, with nothing to explain the pairing, is ambiguous and
    // stays "not stated" instead of claiming open.
    openToNigeria = mentionsWorldwide ? "not stated" : "no";
  }

  let scope = "not stated";
  if (mentionsWorldwide && !onlyRestriction && (!restricted || excludedNigeria)) {
    scope = "worldwide";
  }
  else if (mentionsAfrica) scope = "africa";
  else if (mentionsNigeria) scope = "nigeria";
  else if (restricted || /\bemea\b/.test(masked)) scope = "country";
  else if (
    masked.replace(/\b(?:remote|not stated|job|work|from home|hybrid|on site)\b/g, "").trim()
  ) {
    // A bare city or similar stated place. Scope is country, but who may
    // apply is still not stated.
    scope = "country";
  }

  let timezoneOverlapWAT = null;
  if (mentionsNigeria) timezoneOverlapWAT = 8;
  else if (mentionsAfrica || africanRestricted) timezoneOverlapWAT = 6;
  else if (EUROPE_TZ.some((place) => new RegExp(`\\b${place}\\b`).test(text))) {
    timezoneOverlapWAT = 7;
  }

  return {
    openToNigeria,
    // "Africa except Nigeria" is still open to the rest of Africa. Only an
    // exclusion of Africa itself removes that.
    openToAfrica:
      !excludedAfrica && (mentionsAfrica || mentionsNigeria || mentionsWorldwide)
        ? "yes"
        : "not stated",
    openToWorldwide:
      mentionsWorldwide && !onlyRestriction ? "yes" : "not stated",
    scope,
    timezoneOverlapWAT,
  };
}
