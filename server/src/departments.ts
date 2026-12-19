const PWD = "Roads & Public Works (PWD)";

const BY_CATEGORY: Record<string, string> = {
  "report crime": "Police",
  "fire outbreak": "Fire Department",
  "medical emergency": "Medical/Health Department",
  "natural disaster": "Disaster Management",
  violence: "Police",
  "locality issue": "Municipal Corporation",
};

const ROAD = "(?:roads?|streets?(?! ?lights?)|pavements?|footpaths?|highways?|asphalt|tarmac)";
const DAMAGE = "(?:damaged?|broken|cracked|cracks|sunken|uneven|eroded|caved|collapsed)";
// The damage has to describe the road itself: "uneven road", "road surface is badly cracked".
const ROAD_DAMAGE = new RegExp(
  `\\bpot ?holes?\\b|\\b${DAMAGE} (?:\\w+ )?${ROAD}\\b|\\b${ROAD} (?:surface )?(?:is |are |was |has |have )?(?:\\w+ )?${DAMAGE}\\b`
);

type Rule = [department: string, matches: (text: string) => boolean];
const has = (...patterns: RegExp[]) => (text: string) => patterns.every((p) => p.test(text));

const CRIME_RULES: Rule[] = [
  ["Cyber Crime Cell", has(/\bcyber ?(crime|fraud|bully\w*|attack)?\b|\bphishing\b|\bhack(ed|ing|er|ers)\b|\bsim swap\b|\bfake (profile|website|account)\b/)],
  ["Cyber Crime Cell", has(/\bonline\b|\bupi\b|\botp\b|\bnet ?banking\b|\bwhatsapp\b/, /\bfraud\w*|\bscam\w*|\bcheat\w*|\bblackmail\w*|\bdebited\b|\bdeducted\b/)],
  ["Women & Child Safety Cell", has(/\bdomestic (violence|abuse)\b|\bdowry\b|\beve.?teas\w+|\bmolest\w*|\bsexual\w*|\brap(e|ed|ist)\b|\bchild (abuse|labou?r|marriage|trafficking)\b/)],
  ["Women & Child Safety Cell", has(/\b(woman|women|wife|girls?|child|children|minor)\b/, /\bharass\w*|\babus\w*|\bbeat\w*|\bassault\w*|\bstalk\w*|\bkidnap\w*|\bmissing\b/)],
];

const LOCALITY_RULES: Rule[] = [
  ["Traffic Police", has(/\btraffic\b|\billegal(ly)? park(ed|ing)\b/)],
  ["Electricity Department", has(/\belectric\w*|\blive wires?\b|\btransformers?\b|\bpower (cut|cuts|outage|failure|line|lines|supply)\b|\bshort circuit\b|\bvoltage\b/)],
  ["Water Supply & Sewage", has(/\bsew(age|er|ers|erage)\b|\bwater (pipes?|pipeline|supply|leak\w*|tank\w*|shortage|main)\b|\bpipe ?(line|s)? (is )?(leak\w*|burst|broken)|\b(leak\w*|burst|broken) (water )?pipe|\b(no|dirty|contaminated) (drinking |tap )?water\b/)],
  ["Animal Control", has(/\bstray\b|\banimals?\b|\b(dogs?|cows?|cattle|bulls?|monkeys?|snakes?|leopards?)\b/)],
  ["Environmental & Pollution Control", has(/\bpollut\w*|\b(chemical|toxic|industrial) waste\b|\bburning (garbage|waste|plastic|trash)\b/)],
  ["Local Administration / District Office", has(/\b(illegal|unauthori[sz]ed) (construction|building|encroachment)\b|\bencroachments?\b/)],
];

const RULES: Record<string, Rule[]> = {
  "report crime": CRIME_RULES,
  violence: CRIME_RULES,
  "locality issue": LOCALITY_RULES,
  other: [...CRIME_RULES, ...LOCALITY_RULES],
};
const ROAD_CATEGORIES = ["locality issue", "natural disaster", "other"];

/**
 * Road damage goes to PWD (unless the report is about a crime, fire or injury); then the department
 * suggested by photo analysis; then keywords; then the category's default.
 */
export function inferDepartment(report: { specificType: string; title: string; description: string; suggested?: string }): string {
  const category = report.specificType.toLowerCase();
  const content = `${report.title} ${report.description}`.toLowerCase().replace(/\s+/g, " ");
  if (ROAD_CATEGORIES.includes(category) && ROAD_DAMAGE.test(content)) return PWD;
  if (report.suggested) return report.suggested;
  const rule = RULES[category]?.find(([, matches]) => matches(content));
  return rule?.[0] ?? BY_CATEGORY[category] ?? "Other";
}
