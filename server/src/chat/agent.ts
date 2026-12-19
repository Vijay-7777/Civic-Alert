import { config } from "../config.ts";
import { reports } from "../db.ts";
import { generate } from "../gemini.ts";
import { trackingView } from "../routes/reports.ts";
import { detectIntent, extractPlace, extractReportId } from "./intent.ts";
import { distanceKm, geocode, localNews, news, placeName, weather, type Coordinates } from "./tools.ts";

/** Shape the chat widget expects. */
interface Reply {
  success: boolean;
  intent: "weather" | "news" | "local_issues" | "reports" | "general";
  message?: string;
  data?: unknown;
}

const RADIUS_KM = 30;
const say = (response: string, intent: Reply["intent"] = "general"): Reply => ({ success: true, intent, data: { response } });
const fail = (message: string, intent: Reply["intent"] = "general"): Reply => ({ success: false, intent, message });
const NEED_PLACE = "Please name a city, or allow location access in your browser.";

const SYSTEM = `You are the Civic Alert assistant. Civic Alert lets people submit civic and crime reports, track them by report ID, and see a hotspot map. You also help with local news, weather and general safety advice. Be friendly and concise. For any emergency, tell the user to call 112 straight away. Never invent report details.`;

async function chat(message: string): Promise<Reply> {
  try {
    if (config.geminiApiKey) return say(await generate([{ text: message }], { system: SYSTEM }));
    const res = await fetch(config.ollamaUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: config.ollamaModel, system: SYSTEM, prompt: message, stream: false }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`Ollama returned ${res.status}`);
    const data: any = await res.json();
    return say(data.response.trim());
  } catch (error) {
    console.error("Chat model failed:", error);
    return say("I can't answer general questions right now, but I can still help you with:\n- Tracking a report by its ID\n- Weather and local news\n- Issues reported near you\n\nIn an emergency, call 112.");
  }
}

function track(message: string): Reply {
  const id = extractReportId(message);
  if (!id) return say("Please send me your report ID. It is the 16-character code you got when you submitted the report.", "reports");
  const report = reports.byReportId(id) ?? reports.byReportId(id.replaceAll("-", ""));
  if (!report) return fail(`I couldn't find report ${id}. Please check the ID and try again.`, "reports");
  const r = trackingView(report);
  const status = r.status.replace("_", " ").toLowerCase();
  return {
    success: true,
    intent: "reports",
    data: {
      response: `📋 Report ${r.reportId}\n\n🔹 Status: ${status}\n🔹 Title: ${r.title}\n🔹 Location: ${r.location ?? "Not provided"}\n🔹 Created: ${r.createdAt}`,
      report_data: r,
    },
  };
}

/** Only category, status and distance: titles and descriptions can identify people. */
function issuesNear(center: Coordinates): Reply {
  const items = reports
    .list()
    .filter((r) => r.latitude !== null && r.longitude !== null && (r.status === "PENDING" || r.status === "IN_PROGRESS"))
    .map((r) => ({
      category: r.specificType,
      status: r.status,
      distanceKm: Math.round(distanceKm(center, { lat: r.latitude!, lon: r.longitude! })),
    }))
    .filter((r) => r.distanceKm <= RADIUS_KM)
    .sort((a, b) => a.distanceKm - b.distanceKm);
  return { success: true, intent: "local_issues", data: { items, radiusKm: RADIUS_KM } };
}

export async function answer(message: string, here?: Coordinates): Promise<Reply> {
  const intent = detectIntent(message);
  const place = extractPlace(message);
  try {
    switch (intent) {
      case "track_report":
        return track(message);
      case "reports":
        return say("To file a new report, open Submit Report in the menu. To check an existing one, send me its report ID.\n\nIn an emergency, call 112.", "reports");
      case "india_news":
        return { success: true, intent: "news", data: { items: await news("India") } };
      case "local_news": {
        const name = place ?? (here && (await placeName(here)));
        return name ? { success: true, intent: "news", data: { items: await localNews(name) } } : fail(NEED_PLACE, "news");
      }
      case "weather": {
        if (!config.weatherApiKey) return fail("Weather isn't set up on this server yet.", "weather");
        const center = place ? await geocode(place) : here;
        if (!center) return fail(place ? `I couldn't find "${place}".` : NEED_PLACE, "weather");
        return { success: true, intent: "weather", data: await weather(center) };
      }
      case "local_issues": {
        const center = place ? await geocode(place) : here;
        if (!center) return fail(place ? `I couldn't find "${place}".` : NEED_PLACE, "local_issues");
        return issuesNear(center);
      }
      case "location": {
        const name = here && (await placeName(here));
        return say(name ? `You appear to be in ${name}.` : NEED_PLACE);
      }
      default:
        return await chat(message);
    }
  } catch (error) {
    console.error(`Chat tool failed (${intent}):`, error);
    return fail("That service isn't responding right now. Please try again in a moment.");
  }
}
