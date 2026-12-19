import { config } from "../config.ts";

export interface Coordinates { lat: number; lon: number }
export interface NewsItem { title: string; description: string; source: string; url: string }

async function get(url: string, params: Record<string, string>): Promise<Response> {
  const res = await fetch(`${url}?${new URLSearchParams(params)}`, {
    headers: { "User-Agent": "CivicAlert/1.0" },
    signal: AbortSignal.timeout(10_000),
  });
  // Name only the host: some of these URLs carry API keys.
  if (!res.ok) throw new Error(`${new URL(url).host} returned ${res.status}`);
  return res;
}
const getJson = async (url: string, params: Record<string, string>): Promise<any> => (await get(url, params)).json();

export async function geocode(place: string): Promise<Coordinates | null> {
  const [hit] = await getJson("https://nominatim.openstreetmap.org/search", { q: place, format: "json", limit: "1" });
  return hit ? { lat: Number(hit.lat), lon: Number(hit.lon) } : null;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Position of a typed Indian address, or null. House numbers and landmarks are often unknown to
 * OpenStreetMap, so leading parts are dropped one at a time. The last two parts are never split:
 * a bare city name would put the report in the city centre.
 */
export async function geocodeAddress(address: string): Promise<Coordinates | null> {
  const parts = address.split(",").map((p) => p.trim()).filter(Boolean);
  for (let i = 0; i < 4 && (i === 0 || parts.length - i >= 2); i++) {
    if (i > 0) await wait(1_100); // Nominatim allows one request a second.
    const [hit] = await getJson("https://nominatim.openstreetmap.org/search", {
      q: parts.slice(i).join(", "), format: "json", limit: "1", countrycodes: "in",
    });
    if (hit) return { lat: Number(hit.lat), lon: Number(hit.lon) };
  }
  return null;
}

export async function placeName({ lat, lon }: Coordinates): Promise<string | null> {
  const data = await getJson("https://nominatim.openstreetmap.org/reverse", { lat: String(lat), lon: String(lon), format: "json" });
  const a = data.address ?? {};
  return [a.city ?? a.town ?? a.village ?? a.county, a.state].filter(Boolean).join(", ") || null;
}

export async function weather({ lat, lon }: Coordinates) {
  const data = await getJson("https://api.weatherapi.com/v1/current.json", { key: config.weatherApiKey, q: `${lat},${lon}` });
  return {
    city: data.location.name,
    country: data.location.country,
    temperature: data.current.temp_c,
    feels_like: data.current.feelslike_c,
    humidity: data.current.humidity,
    description: data.current.condition.text,
  };
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'" };
const decode = (s: string) =>
  s.replace(/<!\[CDATA\[(.*?)\]\]>/gs, "$1").replace(/&(amp|lt|gt|quot|apos|#39);/g, (_, e) => ENTITIES[e]).trim();

async function googleNews(query: string): Promise<NewsItem[]> {
  const xml = await (await get("https://news.google.com/rss/search", { q: query, hl: "en-IN", gl: "IN", ceid: "IN:en" })).text();
  const tag = (item: string, name: string) => decode(item.match(new RegExp(`<${name}[^>]*>(.*?)</${name}>`, "s"))?.[1] ?? "");
  return [...xml.matchAll(/<item>(.*?)<\/item>/gs)].slice(0, 5).map(([, item]) => ({
    title: tag(item, "title"),
    description: "",
    source: tag(item, "source") || "Google News",
    url: tag(item, "link"),
  }));
}

async function newsApi(query: string): Promise<NewsItem[]> {
  const data = await getJson("https://newsapi.org/v2/everything", {
    q: query, sortBy: "publishedAt", language: "en", pageSize: "5", apiKey: config.newsApiKey,
  });
  return (data.articles ?? [])
    .filter((a: any) => a.title && a.title !== "[Removed]")
    .map((a: any) => ({ title: a.title, description: a.description ?? "", source: a.source?.name ?? "", url: a.url }));
}

const NOT_NEWS = `-"price in" -"gold rate" -"petrol price" -"rate today"`;

/** Google News stories about one place: those naming it in the headline first, then any that mention it. */
export async function localNews(place: string): Promise<NewsItem[]> {
  const name = place.split(",")[0].replaceAll('"', "").trim();
  const items = await googleNews(`intitle:"${name}" when:14d ${NOT_NEWS}`);
  if (items.length < 5) {
    const seen = new Set(items.map((i) => i.title));
    items.push(...(await googleNews(`"${name}" ${NOT_NEWS}`)).filter((i) => !seen.has(i.title)));
  }
  return items.slice(0, 5);
}

/** NewsAPI when a key is set, otherwise (or if it fails or is empty) Google News. */
export async function news(query: string): Promise<NewsItem[]> {
  if (config.newsApiKey) {
    try {
      const items = await newsApi(query);
      if (items.length) return items;
    } catch (error) {
      console.error("NewsAPI failed, using Google News:", error);
    }
  }
  return googleNews(`${query} news`);
}

export function distanceKm(a: Coordinates, b: Coordinates): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
