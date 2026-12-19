import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";

// Set before importing the app. Empty values also stop .env from filling them in.
Object.assign(process.env, {
  DATABASE_PATH: ":memory:", JWT_SECRET: "test-secret-test-secret",
  GEMINI_API_KEY: "", WEATHER_API_KEY: "", NEWS_API_KEY: "",
});
const { app } = await import("../src/app.ts");
const { db } = await import("../src/db.ts");
const bcrypt = (await import("bcryptjs")).default;

const server = app.listen(0);
after(() => server.close());
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;

const PASSWORD = "password1";
const hash = bcrypt.hashSync(PASSWORD, 4);
for (const name of ["Police", "Fire Department", "Animal Control"]) db.prepare("INSERT INTO Department (name) VALUES (?)").run(name);
const addUser = (email: string, role: string, dept: number | null) =>
  Number(db.prepare("INSERT INTO User (email, name, password, role, departmentId) VALUES (?, ?, ?, ?, ?)").run(email, email, hash, role, dept).lastInsertRowid);
addUser("admin@t.io", "ADMIN", null);
addUser("alice@t.io", "USER", null);
addUser("bob@t.io", "USER", null);
addUser("police@t.io", "DEPARTMENT", 1);
addUser("fire@t.io", "DEPARTMENT", 2);
const staffId = addUser("staff@t.io", "DEPARTMENT_STAFF", 1);

async function call(method: string, path: string, body?: unknown, cookie = "") {
  const res = await fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json", cookie },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any, cookie: res.headers.get("set-cookie")?.split(";")[0] ?? "" };
}
const login = async (email: string) => (await call("POST", "/auth/signin", { email, password: PASSWORD })).cookie;
const [admin, alice, bob, police, fire, staff] = await Promise.all(
  ["admin", "alice", "bob", "police", "fire", "staff"].map((n) => login(`${n}@t.io`))
);

const input = {
  type: "EMERGENCY", specificType: "report crime", title: "Theft", description: "Bike stolen",
  latitude: 29.35123, longitude: 79.55123,
};
const submit = async (extra: object, cookie = "") => (await call("POST", "/reports", { ...input, ...extra }, cookie)).body.reportId as string;

test("signup ignores a requested role", async () => {
  const r = await call("POST", "/auth/signup", { email: "evil@t.io", password: PASSWORD, name: "x", role: "ADMIN" });
  assert.equal(r.status, 201);
  assert.equal(r.body.user.role, "USER");
  assert.equal("password" in r.body.user, false);
});

test("signup validates input", async () => {
  assert.equal((await call("POST", "/auth/signup", { email: "a@t.io", password: "short", name: "x" })).status, 400);
  assert.equal((await call("POST", "/auth/signup", { email: "ALICE@t.io", password: PASSWORD, name: "x" })).status, 409);
});

test("session follows sign in, deactivation and bad cookies", async () => {
  assert.equal((await call("GET", "/auth/session", undefined, alice)).body.user.email, "alice@t.io");
  assert.equal((await call("GET", "/auth/session", undefined, "civic_session=forged")).body.user, null);
  db.prepare("UPDATE User SET isActive = 0 WHERE email = 'alice@t.io'").run();
  assert.equal((await call("GET", "/auth/session", undefined, alice)).body.user, null);
  db.prepare("UPDATE User SET isActive = 1 WHERE email = 'alice@t.io'").run();
  assert.equal((await call("POST", "/auth/signin", { email: "alice@t.io", password: "wrong-one" })).status, 401);
});

test("create ignores client-set status, id and reporter", async () => {
  const id = await submit({ reportId: "mine", status: "RESOLVED", reporterId: 1, reporterName: "Forged", isAnonymous: false });
  assert.match(id, /^[0-9a-f]{16}$/);
  const r = (await call("GET", `/reports/${id}`, undefined, admin)).body;
  assert.deepEqual([r.status, r.reporterUserId, r.reporterName, r.isAnonymous, r.departmentName], ["PENDING", null, null, true, "Police"]);
});

test("create validates input", async () => {
  assert.equal((await call("POST", "/reports", { ...input, type: "BANANA" })).status, 400);
  assert.equal((await call("POST", "/reports", { ...input, title: " " })).status, 400);
  assert.equal((await call("POST", "/reports", { ...input, image: "javascript:alert(1)" })).status, 400);
});

test("department suggested by photo analysis is used only if it exists", async () => {
  const dept = async (department: string) => (await call("POST", "/reports", { ...input, department })).body.department;
  assert.equal(await dept("Animal Control"), "Animal Control");
  assert.equal(await dept("Nonsense"), "Police");
});

test("anonymous reports hide the author from everyone else", async () => {
  const id = await submit({ isAnonymous: true }, alice);
  assert.equal((await call("GET", `/reports/${id}`, undefined, admin)).body.reporterUserId, null);
  const listed = (await call("GET", "/reports?all=true", undefined, admin)).body.find((r: any) => r.reportId === id);
  assert.equal(listed.reporterUserId, null);
  assert.ok((await call("GET", "/reports?mine=true", undefined, alice)).body.some((r: any) => r.reportId === id));
  await call("POST", "/feedback", { reportId: id, comment: "It was me" }, alice);
  const [item] = (await call("GET", `/feedback?reportId=${id}`)).body;
  assert.equal(item.userName, null);
  assert.equal("userId" in item, false);
});

test("public endpoints expose no personal details", async () => {
  const id = await submit({ isAnonymous: false, reporterPhone: "999" }, alice);
  const points = (await call("GET", "/reports?public=true")).body;
  assert.deepEqual(Object.keys(points[0]).sort(), ["id", "latitude", "longitude", "specificType"]);
  assert.equal(points[0].latitude, 29.35);
  const tracked = await call("GET", `/reports/${id}%20/track`);
  assert.equal(tracked.status, 200);
  assert.ok(!JSON.stringify(tracked.body).includes("999") && !JSON.stringify(tracked.body).includes("alice"));
});

test("access is limited to owner, own department and admin", async () => {
  const id = await submit({}, alice);
  const get = async (cookie: string) => (await call("GET", `/reports/${id}`, undefined, cookie)).status;
  assert.deepEqual([await get(""), await get(bob), await get(fire), await get(alice), await get(police), await get(admin)], [401, 403, 403, 200, 200, 200]);
  const patch = async (cookie: string) => (await call("PATCH", `/reports/${id}`, { status: "IN_PROGRESS" }, cookie)).status;
  assert.deepEqual([await patch(""), await patch(alice), await patch(fire), await patch(police)], [401, 403, 403, 200]);
  assert.equal((await call("GET", "/reports?department=Police", undefined, bob)).body.length, 0);
  assert.equal((await call("GET", "/reports?department=Police", undefined, fire)).body.length, 0);
  assert.equal((await call("DELETE", `/reports/${id}`, undefined, bob)).status, 403);
  assert.equal((await call("DELETE", `/reports/${id}`, undefined, alice)).status, 200);
  assert.equal((await call("GET", `/reports/${id}/track`)).status, 404);
});

test("assignment is limited to the department's own staff", async () => {
  const id = await submit({});
  const r = await call("PUT", `/reports/${id}/assignments`, { userIds: [staffId, 1, 999] }, police);
  assert.deepEqual(r.body.assigned.map((s: any) => s.id), [staffId]);
  assert.equal((await call("PUT", `/reports/${id}/assignments`, { userIds: [] }, fire)).status, 403);
  assert.deepEqual((await call("GET", "/reports?assigned=true", undefined, staff)).body.map((x: any) => x.reportId), [id]);
});

test("private feedback is visible only to its author and admins", async () => {
  const id = await submit({});
  assert.equal((await call("POST", "/feedback", { reportId: id, comment: "secret", isPublic: false }, bob)).status, 201);
  const count = async (cookie: string) => (await call("GET", `/feedback?reportId=${id}`, undefined, cookie)).body.length;
  assert.deepEqual([await count(""), await count(alice), await count(bob), await count(admin)], [0, 0, 1, 1]);
});

test("chat tracks reports and lists nearby issues without titles", async () => {
  const id = await submit({});
  assert.match((await call("POST", "/chat", { message: `track ${id}` })).body.data.response, /Status: pending/);
  assert.equal((await call("POST", "/chat", { message: "track 0000000000000000" })).body.success, false);
  const near = (await call("POST", "/chat", { message: "local issues near me", user_location: { lat: 29.35, lon: 79.55 } })).body;
  assert.ok(near.data.items.length > 0);
  assert.deepEqual(Object.keys(near.data.items[0]).sort(), ["category", "distanceKm", "status"]);
});

test("photo analysis without a key reports an error instead of fake details", async () => {
  const r = await call("POST", "/analyze-image", { image: "data:image/png;base64,AAAA" });
  assert.equal(r.status, 503);
  assert.deepEqual(Object.keys(r.body), ["error"]);
});

test("a typed address is looked up and put on the map; the pin's position is kept", async (t) => {
  const realFetch = globalThis.fetch;
  const queries: string[] = [];
  t.mock.method(globalThis, "fetch", (async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    if (url.host !== "nominatim.openstreetmap.org") return realFetch(input, init);
    queries.push(url.searchParams.get("q")!);
    return Response.json(url.searchParams.get("q") === "Mallital, Nainital" ? [{ lat: "29.39", lon: "79.45" }] : []);
  }) as typeof fetch);

  const position = async (id: string) => {
    const { latitude, longitude } = (await call("GET", `/reports/${id}`, undefined, admin)).body;
    return [latitude, longitude];
  };
  const typed = await submit({ latitude: null, longitude: null, location: "Shop 4, Mallital, Nainital" });
  for (let i = 0; i < 50 && (await position(typed))[0] === null; i++) await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(await position(typed), [29.39, 79.45]);
  assert.deepEqual(queries, ["Shop 4, Mallital, Nainital", "Mallital, Nainital"]);

  const pinned = await submit({ location: "Mallital, Nainital" });
  assert.deepEqual(await position(pinned), [29.35123, 79.55123]);
  assert.equal(queries.length, 2);
});

test("local news prefers headlines naming the place then adds other mentions without repeats", async (t) => {
  const { localNews } = await import("../src/chat/tools.ts");
  const rss = (...titles: string[]) => titles.map((x) => `<item><title>${x}</title><link>https://x</link></item>`).join("");
  t.mock.method(globalThis, "fetch", (async (input: string) =>
    new Response(new URL(input).searchParams.get("q")!.startsWith("intitle:") ? rss("Dehradun A") : rss("Dehradun A", "Other B"))) as typeof fetch);
  assert.deepEqual((await localNews("Dehradun, Uttarakhand")).map((n) => n.title), ["Dehradun A", "Other B"]);
});
