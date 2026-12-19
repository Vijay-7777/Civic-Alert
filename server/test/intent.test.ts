import assert from "node:assert/strict";
import { test } from "node:test";
import { detectIntent, extractPlace, extractReportId } from "../src/chat/intent.ts";

test("detectIntent", () => {
  const cases: Record<string, string> = {
    "I want to report a theft": "reports",
    "how do I report an accident": "reports",
    "track report 4d14ffa4138d4bd0": "track_report",
    "4d14ffa4138d4bd0": "track_report",
    "track my report": "track_report",
    "What's the weather like?": "weather",
    "Show local issues near me": "local_issues",
    "show me issues in Delhi": "local_issues",
    "latest news": "local_news",
    "india news": "india_news",
    "where am i": "location",
    "Help me with reports": "reports",
    hello: "general",
  };
  for (const [message, intent] of Object.entries(cases)) assert.equal(detectIntent(message), intent, message);
});

test("extractPlace", () => {
  assert.equal(extractPlace("weather in New Delhi today?"), "new delhi");
  assert.equal(extractPlace("show issues near me"), null);
  assert.equal(extractPlace("news in my area"), null);
  assert.equal(extractPlace("What's the weather like?"), null);
});

test("extractReportId", () => {
  assert.equal(extractReportId("status of 4D14FFA4138D4BD0 please"), "4d14ffa4138d4bd0");
  assert.equal(extractReportId("report a theft"), null);
});
