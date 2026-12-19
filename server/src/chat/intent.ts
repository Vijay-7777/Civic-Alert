export type Intent =
  | "track_report" | "india_news" | "local_news" | "weather"
  | "local_issues" | "location" | "reports" | "general";

/** Report IDs are 16 hex characters; older ones may be full UUIDs. */
export function extractReportId(message: string): string | null {
  const match = message.match(/\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b|\b[0-9a-f]{32}\b|\b[0-9a-f]{16}\b/i);
  return match ? match[0].toLowerCase() : null;
}

export function detectIntent(message: string): Intent {
  const m = message.toLowerCase();
  if (extractReportId(m) || /\btrack\b|\bstatus of\b.*\breport\b|\breport status\b/.test(m)) return "track_report";
  if (/\bweather\b|\btemperature\b|\brain(ing)?\b|\bforecast\b/.test(m)) return "weather";
  if (/\bnews\b|\bheadlines?\b/.test(m)) return /\bindia\b|\bnational\b/.test(m) ? "india_news" : "local_news";
  if (/\b(issues?|problems?)\b.*\b(near|nearby|here|in|around|my area)\b|\blocal (issues?|problems?)\b/.test(m)) return "local_issues";
  if (/\bwhere am i\b|\bmy (current )?location\b/.test(m)) return "location";
  if (/\breports?\b|\breporting\b|\bcomplaints?\b/.test(m)) return "reports";
  return "general";
}

/** "weather in New Delhi?" -> "new delhi". Returns null for "here", "my area" and similar. */
export function extractPlace(message: string): string | null {
  const match = message.toLowerCase().match(/\b(?:in|at|for|near|around)\s+([\p{L}\p{M}][\p{L}\p{M}\s.'-]*)/u);
  if (!match) return null;
  const place = match[1].replace(/\b(today|tomorrow|right now|now|please|this week)\b/g, "").replace(/[\s.]+$/, "").trim();
  return !place || /^(me|here|my\b.*|the area|this area|us)$/.test(place) ? null : place;
}
