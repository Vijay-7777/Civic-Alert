import path from "node:path";
import { fileURLToPath } from "node:url";

export const SERVER_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

try {
  process.loadEnvFile(path.join(SERVER_ROOT, ".env"));
} catch {
  // No .env file: rely on the real environment.
}

const env = process.env;

export const config = {
  port: Number(env.PORT) || 4000,
  host: env.HOST || "127.0.0.1",
  production: env.NODE_ENV === "production",
  jwtSecret: env.JWT_SECRET ?? "",
  databasePath: env.DATABASE_PATH === ":memory:" ? ":memory:" : env.DATABASE_PATH
    ? path.resolve(SERVER_ROOT, env.DATABASE_PATH)
    : path.join(SERVER_ROOT, "data", "civic_alert.db"),
  geminiApiKey: env.GEMINI_API_KEY ?? "",
  geminiModel: (env.GEMINI_MODEL || "gemini-2.5-flash").replace(/^models\//, ""),
  ollamaUrl: env.OLLAMA_URL || "http://localhost:11434/api/generate",
  ollamaModel: env.OLLAMA_MODEL || "gemma:2b",
  weatherApiKey: env.WEATHER_API_KEY ?? "",
  newsApiKey: env.NEWS_API_KEY ?? "",
};
