// The 52 canonical Anfààní field labels, using the same wording people
// see in the frontend. Infer one of them from a job title only.
// Tags are deliberately ignored: source tags are often a broad industry
// category (for example WeWorkRemotely tags a biotech job "Finance"),
// which misfiles jobs. This is an inference, not a fact from the source,
// so the normalised job carries field_source: "inferred". If nothing
// matches, field is null.

const FIELD_KEYWORDS = [
  ["Software Engineering", ["software engineer", "software developer", "full stack", "full-stack", "frontend", "front-end", "backend", "back-end", "web developer", "mobile developer", "ios developer", "android developer", "python developer", "javascript developer", "react developer", "node.js", "programmer"]],
  ["AI and Machine Learning", ["machine learning", "ml engineer", "ai engineer", "artificial intelligence", "llm", "data scientist", "prompt engineer", "computer vision", "nlp engineer"]],
  ["Data Science and Analytics", ["data analyst", "data engineer", "analytics", "business intelligence", "bi analyst", "data science"]],
  ["Cybersecurity", ["cyber security", "cybersecurity", "security engineer", "penetration", "soc analyst", "infosec"]],
  ["Crypto, Blockchain and Web3", ["blockchain", "web3", "crypto", "solidity", "smart contract", "defi"]],
  ["Product Management", ["product manager", "product owner", "product lead"]],
  ["UI and UX Design", ["ux designer", "ui designer", "product designer", "ui/ux", "graphic designer", "visual designer"]],
  ["Cloud, DevOps and IT", ["devops", "cloud engineer", "site reliability", "sre", "system administrator", "sysadmin", "it support", "network engineer"]],
  ["Game Development", ["game developer", "game designer", "unity developer", "unreal"]],
  ["QA, Testing and Support", ["qa engineer", "quality assurance", "software tester", "test engineer", "technical support", "support engineer"]],
  ["Medicine and Clinical Care", ["doctor", "physician", "clinical", "surgeon", "medical officer"]],
  ["Nursing and Midwifery", ["nurse", "nursing", "midwife", "midwifery"]],
  ["Pharmacy", ["pharmacist", "pharmacy"]],
  ["Public Health and Immunology", ["public health", "epidemiolog", "immunolog", "health officer"]],
  ["Medical Laboratory and Diagnostics", ["laboratory", "lab technician", "diagnostic", "medical lab"]],
  ["Mental Health and Counselling", ["therapist", "counsellor", "counselor", "psychologist", "mental health"]],
  ["Research and Laboratory Science", ["research scientist", "research associate", "researcher", "lab scientist", "statistician", "biostatistician", "biostatistics"]],
  ["Veterinary and Animal Health", ["veterinarian", "veterinary", "animal health"]],
  ["Finance", ["finance manager", "financial analyst", "finance", "accountant", "treasury"]],
  ["Accounting and Audit", ["accounting", "auditor", "audit", "bookkeeper"]],
  ["Banking", ["banking", "bank manager", "credit analyst"]],
  ["Insurance", ["insurance", "underwriter", "actuarial"]],
  ["Investment and Fintech", ["investment", "fintech", "venture capital", "equity analyst", "trader"]],
  ["Marketing and Growth", ["marketing", "growth manager", "seo", "content marketer", "digital marketing", "social media manager"]],
  ["Sales and Business Development", ["sales", "business development", "account executive", "account manager"]],
  ["Human Resources and Recruiting", ["recruiter", "human resources", "hr manager", "talent acquisition", "people operations"]],
  ["Law and Legal", ["lawyer", "legal counsel", "attorney", "paralegal", "compliance officer"]],
  ["Civil and Construction Engineering", ["civil engineer", "construction engineer", "structural engineer"]],
  ["Mechanical and Electrical Engineering", ["mechanical engineer", "electrical engineer", "electronics engineer"]],
  ["Energy, Oil, Gas and Renewables", ["energy", "oil and gas", "renewable", "solar", "petroleum engineer"]],
  ["Environmental Science and Sustainability", ["environmental", "sustainability", "climate"]],
  ["Agriculture and Food Systems", ["agriculture", "agronomist", "farm manager", "food science"]],
  ["Architecture and Urban Planning", ["architect", "urban planner"]],
  ["Mining and Natural Resources", ["mining", "geologist"]],
  ["Education and Teaching", ["teacher", "teaching", "lecturer", "educator", "tutor", "professor"]],
  ["Training and Vocational Skills", ["trainer", "training", "instructor", "coach"]],
  ["Government and Public Service", ["government", "public service", "civil service", "policy analyst"]],
  ["NGO, Nonprofit and Development", ["ngo", "nonprofit", "non-profit", "development officer", "humanitarian"]],
  ["International Organisations and Diplomacy", ["diplomat", "international organisation", "united nations", "embassy"]],
  ["Community, Social Work and Care", ["social worker", "community", "care worker", "caregiver"]],
  ["Security, Defence and Emergency Services", ["security officer", "police", "firefighter", "paramedic", "emergency"]],
  ["Media, Journalism and Writing", ["journalist", "writer", "editor", "copywriter", "content writer", "reporter"]],
  ["Film, Music and Entertainment", ["film", "musician", "actor", "video editor", "producer"]],
  ["Fashion and Beauty", ["fashion", "beautician", "stylist", "makeup artist"]],
  ["Hospitality, Tourism and Travel", ["hospitality", "hotel", "tourism", "travel agent", "chef", "tour guide"]],
  ["Sports and Fitness", ["fitness", "personal trainer", "sports coach", "physiotherapist"]],
  ["Food, Beverage and Catering", ["catering", "food and beverage", "barista", "restaurant manager"]],
  ["Operations, Supply Chain and Procurement", ["operations manager", "supply chain", "procurement", "logistics manager", "operations"]],
  ["Transport, Aviation and Logistics", ["driver", "pilot", "aviation", "logistics", "transport", "warehouse"]],
  ["Manufacturing and Production", ["manufacturing", "production manager", "factory", "operator"]],
  ["Construction Trades and Skilled Crafts", ["plumber", "electrician", "carpenter", "welder", "construction worker"]],
  ["Retail, E-commerce and Customer Service", ["retail", "customer service", "customer support", "cashier", "store manager", "e-commerce"]],
];

export function inferField(title = "", _tags = []) {
  const text = title.toLowerCase();
  for (const [field, keywords] of FIELD_KEYWORDS) {
    if (keywords.some((kw) => text.includes(kw))) return field;
  }
  return null;
}

export const FIELDS = FIELD_KEYWORDS.map(([field]) => field);

function fieldKey(value) {
  if (typeof value !== "string") return "";
  return value
    .trim()
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/,/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const FIELD_BY_KEY = new Map(FIELDS.map((field) => [fieldKey(field), field]));
const FIELD_ALIASES = new Map([
  // The old backend QA label named the same field with extra wording.
  ["qa testing and technical support", "QA, Testing and Support"],
]);

export function normalizeField(value, { allowAll = false } = {}) {
  const key = fieldKey(value);
  if (!key) return null;
  if (key === "all" || key === "all fields" || key === "all 52 fields") {
    return allowAll ? "all" : null;
  }
  return FIELD_ALIASES.get(key) || FIELD_BY_KEY.get(key) || null;
}

export function fieldMatches(jobField, requestedField) {
  const requested = normalizeField(requestedField, { allowAll: true });
  if (!requested) return false;
  const job = normalizeField(jobField);
  if (requested === "all") return job !== null;
  return job === requested;
}
