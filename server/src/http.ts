import type { NextFunction, Request, Response } from "express";
import { rateLimit } from "express-rate-limit";

/** An error whose message is safe to show to the client. */
export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Trimmed string from a request body; throws 400 if missing (when required) or too long. */
export function text(value: unknown, field: string, max: number, required = true): string {
  const result = typeof value === "string" ? value.trim() : "";
  if (required && !result) throw new HttpError(400, `${field} is required`);
  if (result.length > max) throw new HttpError(400, `${field} must be at most ${max} characters`);
  return result;
}

export function oneOf<T extends string>(value: unknown, allowed: readonly T[], field: string): T {
  if (!allowed.includes(value as T)) throw new HttpError(400, `Invalid ${field}`);
  return value as T;
}

export const limit = (max: number, minutes: number) =>
  rateLimit({
    windowMs: minutes * 60_000,
    limit: max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many requests. Please try again later." },
  });

export function errorHandler(err: any, _req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) return next(err);
  if (err instanceof HttpError) return void res.status(err.status).json({ error: err.message });
  if (err?.type === "entity.too.large") return void res.status(413).json({ error: "The photo is too large" });
  if (err?.type === "entity.parse.failed") return void res.status(400).json({ error: "Invalid JSON" });
  console.error(err);
  res.status(500).json({ error: "Something went wrong. Please try again." });
}
