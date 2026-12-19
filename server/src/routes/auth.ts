import { Router } from "express";
import bcrypt from "bcryptjs";
import { endSession, publicUser, startSession } from "../auth.ts";
import { users } from "../db.ts";
import { HttpError, limit, text } from "../http.ts";

export const authRouter = Router();
const attempts = limit(20, 15);

authRouter.get("/session", (req, res) => {
  res.json({ user: req.user ? publicUser(req.user) : null });
});

authRouter.post("/signup", attempts, async (req, res) => {
  const name = text(req.body?.name, "Name", 100);
  const email = text(req.body?.email, "Email", 254).toLowerCase();
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Enter a valid email address");
  if (password.length < 8) throw new HttpError(400, "Password must be at least 8 characters");
  if (Buffer.byteLength(password) > 72) throw new HttpError(400, "Password is too long");

  const hash = await bcrypt.hash(password, 10);
  if (users.byEmail(email)) throw new HttpError(409, "User already exists");
  // New accounts are always USER; a role sent by the client is ignored.
  res.status(201).json({ user: publicUser(users.create({ name, email, password: hash })) });
});

authRouter.post("/signin", attempts, async (req, res) => {
  const email = text(req.body?.email, "Email", 254);
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const user = users.byEmail(email);
  if (!user || user.isActive === 0 || !(await bcrypt.compare(password, user.password))) {
    throw new HttpError(401, "Invalid credentials");
  }
  users.touchLogin(user.id);
  startSession(res, user);
  res.json({ user: publicUser(user) });
});

authRouter.post("/signout", (_req, res) => {
  endSession(res);
  res.json({ success: true });
});
