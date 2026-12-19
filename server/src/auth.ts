import type { Request, RequestHandler, Response } from "express";
import jwt from "jsonwebtoken";
import { config } from "./config.ts";
import { users, type Role, type User } from "./db.ts";
import { HttpError } from "./http.ts";

const COOKIE = "civic_session";
const MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

declare global {
  namespace Express {
    interface Request {
      user?: User;
    }
  }
}

const cookieOptions = { httpOnly: true, sameSite: "lax", secure: config.production, path: "/" } as const;

export function startSession(res: Response, user: User) {
  const token = jwt.sign({}, config.jwtSecret, { subject: String(user.id), expiresIn: MAX_AGE_SECONDS });
  res.cookie(COOKIE, token, { ...cookieOptions, maxAge: MAX_AGE_SECONDS * 1000 });
}

export const endSession = (res: Response) => res.clearCookie(COOKIE, cookieOptions);

/** Loads the user fresh from the database, so role changes and deactivation apply immediately. */
export const loadUser: RequestHandler = (req, _res, next) => {
  const token = req.cookies?.[COOKIE];
  if (token) {
    try {
      const payload = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] });
      const user = users.byId(Number(payload.sub));
      if (user && user.isActive !== 0) req.user = user;
    } catch {
      // Invalid or expired cookie: treat as signed out.
    }
  }
  next();
};

export function requireUser(req: Request, roles?: readonly Role[]): User {
  if (!req.user) throw new HttpError(401, "Please sign in");
  if (roles && !roles.includes(req.user.role)) throw new HttpError(403, "Permission denied");
  return req.user;
}

export const publicUser = ({ id, email, name, role, departmentId, department }: User) => ({
  id, email, name, role, departmentId, department,
});
