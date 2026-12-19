// Clicks through the built site in a real browser, against a throwaway database with the demo accounts.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const SERVER = fileURLToPath(new URL("../../server", import.meta.url));
const PORT = "4310";
const BASE = `http://127.0.0.1:${PORT}`;
const dir = mkdtempSync(path.join(tmpdir(), "civic-e2e-"));
// Empty keys stop server/.env from switching on paid services.
const env = {
  ...process.env, PORT, DATABASE_PATH: path.join(dir, "test.db"), JWT_SECRET: "e2e-secret-e2e-secret-e2e",
  NODE_ENV: "test", GEMINI_API_KEY: "", WEATHER_API_KEY: "", NEWS_API_KEY: "",
};
const ACCOUNTS = {
  admin: ["admin@gmail.com", "adminadmin"],
  department: ["police@gmail.com", "police123"],
  staff: ["police.staff1@civicalert.local", "police123"],
};

let server;
let browser;
const pages = {};

async function newPage(options) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  return page;
}

async function signIn(email, password) {
  const page = await newPage();
  await page.goto(`${BASE}/auth/signin`);
  await page.fill("input[type=email]", email);
  await page.fill("input[type=password]", password);
  await page.click("button[type=submit]");
  await page.waitForURL(`${BASE}/`);
  return page;
}

/** A fresh police report without an address, so nothing is looked up online. */
async function newReport() {
  const res = await fetch(`${BASE}/api/reports`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "EMERGENCY", specificType: "report crime", title: "Wallet stolen", description: "At the market" }),
  });
  assert.equal(res.status, 201);
  return (await res.json()).reportId;
}
const statusOf = async (id) => (await (await fetch(`${BASE}/api/reports/${id}/track`)).json()).status;

/** Assigns through the dialog, as a person would. */
async function assignStaff(page, role, id, name) {
  await page.goto(`${BASE}/dashboard/${role}/reports/${id}`);
  await page.getByRole("button", { name: "Manage Assignments" }).click();
  await page.locator("label", { hasText: name }).locator("input").check();
  await page.getByRole("button", { name: "Assign Selected" }).click();
  await page.locator("li", { hasText: name }).waitFor();
}

before(async () => {
  execFileSync(process.execPath, ["--import", "tsx", "scripts/seed.ts"], { cwd: SERVER, env });
  server = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], { cwd: SERVER, env, stdio: ["ignore", "ignore", "inherit"] });
  for (let i = 0; ; i++) {
    if (await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false)) break;
    assert.ok(i < 100, "the server did not start");
    await new Promise((r) => setTimeout(r, 100));
  }
  browser = await chromium.launch({ channel: process.env.E2E_BROWSER ?? (process.platform === "win32" ? "msedge" : "chrome") });
  for (const [role, login] of Object.entries(ACCOUNTS)) pages[role] = await signIn(...login);
});

after(async () => {
  await browser?.close();
  if (server && server.exitCode === null) {
    server.kill();
    await new Promise((r) => server.once("exit", r));
  }
  rmSync(dir, { recursive: true, force: true });
});

for (const role of ["admin", "department"]) {
  test(`${role} changes a status on the report page`, async () => {
    const id = await newReport();
    const page = pages[role];
    await page.goto(`${BASE}/dashboard/${role}/reports/${id}`);
    await page.getByRole("button", { name: "IN PROGRESS", exact: true }).click();
    await page.getByRole("button", { name: "Mark as In Progress" }).click();
    await page.getByRole("button", { name: "IN PROGRESS", exact: true, pressed: true }).waitFor();
    assert.equal(await statusOf(id), "IN_PROGRESS");
  });

  test(`${role} changes a status from the dashboard list`, async () => {
    const id = await newReport();
    const page = pages[role];
    await page.goto(`${BASE}/dashboard/${role}`);
    // The status menu sits beside this report's own "View Details" link.
    const menu = page.locator(`a[href="/dashboard/${role}/reports/${id}"]`).locator("xpath=following::select[1]");
    await menu.selectOption("RESOLVED");
    await page.getByRole("button", { name: "Mark as Resolved" }).click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    assert.equal(await statusOf(id), "RESOLVED");
  });

  test(`${role} assigns and removes staff`, async () => {
    const id = await newReport();
    const page = pages[role];
    await assignStaff(page, role, id, "Police Staff 2");
    await page.getByRole("button", { name: "Manage Assignments" }).click();
    await page.locator("label", { hasText: "Police Staff 2" }).locator("input").uncheck();
    await page.getByRole("button", { name: "Assign Selected" }).click();
    await page.getByText("No staff assigned yet.").waitFor();
  });
}

test("staff open an assigned report and change its status", async () => {
  const id = await newReport();
  await assignStaff(pages.department, "department", id, "Police Staff 1");
  const page = pages.staff;
  await page.goto(`${BASE}/dashboard/staff`);
  await page.locator(`a[href="/dashboard/staff/reports/${id}"]`).first().click();
  await page.getByRole("button", { name: "RESOLVED", exact: true }).click();
  await page.getByRole("button", { name: "Mark as Resolved" }).click();
  await page.getByRole("button", { name: "RESOLVED", exact: true, pressed: true }).waitFor();
  assert.equal(await statusOf(id), "RESOLVED");
});

test("a failed status change says why and changes nothing", async () => {
  const id = await newReport();
  const page = pages.admin;
  await page.goto(`${BASE}/dashboard/admin/reports/${id}`);
  await page.route("**/api/reports/*", (route) =>
    route.request().method() === "PATCH" ? route.fulfill({ status: 500, json: { error: "Database is busy" } }) : route.continue()
  );
  await page.getByRole("button", { name: "DISMISSED", exact: true }).click();
  await page.getByRole("button", { name: "Mark as Dismissed" }).click();
  await page.getByRole("alert").getByText("Database is busy").waitFor();
  await page.unroute("**/api/reports/*");
  await page.getByRole("button", { name: "Cancel" }).click();
  assert.equal(await statusOf(id), "PENDING");
});

test("a failed staff removal says why", async () => {
  const id = await newReport();
  const page = pages.admin;
  await assignStaff(page, "admin", id, "Police Staff 1");
  await page.goto(`${BASE}/dashboard/reports/${id}`);
  await page.route("**/assignments", (route) => route.fulfill({ status: 500, json: { error: "Database is busy" } }));
  await page.getByRole("button", { name: "Remove" }).click();
  await page.getByRole("alert").getByText("Database is busy").waitFor();
  await page.unroute("**/assignments");
});

test("the emergency button and the helpline numbers are phone links", async () => {
  const page = await newPage();
  await page.goto(`${BASE}/contact`);
  assert.equal(await page.getByRole("link", { name: "Emergency: 112" }).getAttribute("href"), "tel:112");
  assert.equal(await page.getByRole("link", { name: "1930", exact: true }).getAttribute("href"), "tel:1930");
  assert.equal(await page.getByText("+91", { exact: true }).count(), 0);
});

for (const viewport of [{ width: 320, height: 568 }, { width: 375, height: 667 }, { width: 1280, height: 800 }]) {
  test(`the chat window fits a ${viewport.width}x${viewport.height} screen`, async () => {
    const page = await newPage({ viewport });
    await page.goto(BASE);
    await page.locator("div.fixed.bottom-6 button").click();
    const input = page.getByPlaceholder(/message|ask|type/i).last();
    const panel = await page.locator("div.fixed", { has: page.getByText("Civic Alert Assistant") }).last().boundingBox();
    const box = await input.boundingBox();
    for (const b of [panel, box]) {
      assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.width <= viewport.width && b.y + b.height <= viewport.height, JSON.stringify(b));
    }
    assert.ok(box.y + box.height <= panel.y + panel.height, "the message box is inside the window");
    if (process.env.E2E_SHOTS) await page.screenshot({ path: path.join(process.env.E2E_SHOTS, `chat-${viewport.width}.png`) });
  });
}

test("feedback comments are readable on the dark background", async () => {
  const id = await newReport();
  const page = pages.admin;
  await page.request.post(`${BASE}/api/feedback`, { data: { reportId: id, comment: "Quick response" } });
  await page.goto(`${BASE}/dashboard/admin/reports/${id}`);
  const comment = page.getByText("Quick response");
  await comment.waitFor();
  // Painting the colour gives its real brightness whatever notation the stylesheet uses.
  const brightness = await comment.evaluate((el) => {
    const c = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d");
    c.fillStyle = getComputedStyle(el).color;
    c.fillRect(0, 0, 1, 1);
    const [r, g, b] = c.getImageData(0, 0, 1, 1).data;
    return (r + g + b) / 3;
  });
  assert.ok(brightness > 170, `brightness ${brightness}`);
  if (process.env.E2E_SHOTS) await page.screenshot({ path: path.join(process.env.E2E_SHOTS, "admin-detail.png"), fullPage: true });
});
