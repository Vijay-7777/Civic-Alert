const PWD = "Roads & Public Works (PWD)";

const ROAD_DAMAGE = [
  "pothole", "road damage", "broken road", "cracked road", "damaged road",
  "asphalt", "pavement", "sunken", "uneven", "eroded",
];

const BY_CATEGORY: Record<string, string> = {
  "report crime": "Police",
  "fire outbreak": "Fire Department",
  "medical emergency": "Medical/Health Department",
  "natural disaster": "Disaster Management",
  violence: "Women & Child Safety Cell",
  "locality issue": "Municipal Corporation",
};

/** Road damage always goes to PWD; then the department suggested by photo analysis; then the category. */
export function inferDepartment(report: { specificType: string; title: string; description: string; suggested?: string }): string {
  const content = `${report.specificType} ${report.title} ${report.description}`.toLowerCase();
  if (ROAD_DAMAGE.some((word) => content.includes(word))) return PWD;
  return report.suggested ?? BY_CATEGORY[report.specificType.toLowerCase()] ?? "Other";
}
