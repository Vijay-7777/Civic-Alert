import fs from "node:fs";
import path from "node:path";
import cookieParser from "cookie-parser";
import express from "express";
import helmet from "helmet";
import { loadUser } from "./auth.ts";
import { SERVER_ROOT } from "./config.ts";
import { errorHandler } from "./http.ts";
import { authRouter } from "./routes/auth.ts";
import { miscRouter } from "./routes/misc.ts";
import { reportsRouter } from "./routes/reports.ts";

export const app = express();

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        imgSrc: ["'self'", "data:", "https://*.tile.openstreetmap.org"],
        connectSrc: ["'self'", "https://api.geoapify.com"],
        upgradeInsecureRequests: null,
      },
    },
    // OpenStreetMap's tile servers require a Referer.
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
  })
);
app.use(express.json({ limit: "8mb" }));
app.use(cookieParser());

app.get("/api/health", (_req, res) => void res.json({ status: "ok" }));
app.use("/api", loadUser);
app.use("/api/auth", authRouter);
app.use("/api/reports", reportsRouter);
app.use("/api", miscRouter);
app.use("/api", (_req, res) => void res.status(404).json({ error: "Not found" }));

// After `npm run build` in frontend/, this server also serves the website.
const dist = path.resolve(SERVER_ROOT, "../frontend/dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get("/{*path}", (_req, res) => res.sendFile(path.join(dist, "index.html")));
}

app.use(errorHandler);
