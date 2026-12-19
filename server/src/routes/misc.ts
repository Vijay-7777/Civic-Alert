import { Router } from "express";
import { requireUser } from "../auth.ts";
import { answer } from "../chat/agent.ts";
import { departments, feedback, users, type FeedbackRow, type Report } from "../db.ts";
import { analyzeImage, classifySentiment } from "../gemini.ts";
import { HttpError, limit, text } from "../http.ts";
import { findReport } from "./reports.ts";

export const miscRouter = Router();

miscRouter.get("/departments", (_req, res) => {
  res.json(departments.list());
});

miscRouter.get("/users/department-staff", (req, res) => {
  const user = requireUser(req, ["ADMIN", "DEPARTMENT", "DEPARTMENT_HEAD"]);
  const departmentId = user.role === "ADMIN" ? Number(req.query.departmentId) : user.departmentId;
  if (!departmentId) throw new HttpError(400, "No department selected");
  res.json(users.staffOf(departmentId).filter((s) => s.id !== user.id));
});

function feedbackView(row: FeedbackRow, report: Report) {
  const { userId, ...rest } = row;
  // Naming the author of an anonymous report here would reveal who filed it.
  const hideName = report.isAnonymous === 1 && userId !== null && userId === report.reporterUserId;
  return { ...rest, userName: hideName ? null : row.userName, isPublic: row.isPublic === 1 };
}

miscRouter.get("/feedback", (req, res) => {
  const report = findReport(req.query.reportId);
  const user = req.user;
  const rows = feedback
    .forReport(report.id)
    .filter((f) => f.isPublic === 1 || user?.role === "ADMIN" || (user && f.userId === user.id));
  res.json(rows.map((f) => feedbackView(f, report)));
});

miscRouter.post("/feedback", limit(20, 15), async (req, res) => {
  const report = findReport(req.body?.reportId);
  const comment = text(req.body?.comment, "Feedback", 2000);
  const row = feedback.create({
    reportId: report.id,
    userId: req.user?.id ?? null,
    comment,
    isPublic: req.body?.isPublic !== false,
    sentiment: await classifySentiment(comment),
  });
  res.status(201).json(feedbackView(row, report));
});

miscRouter.post("/analyze-image", limit(10, 1), async (req, res) => {
  const match = /^data:(image\/[a-z+.-]+);base64,(.+)$/.exec(typeof req.body?.image === "string" ? req.body.image : "");
  if (!match) throw new HttpError(400, "No image provided");
  res.json(await analyzeImage(match[1], match[2], departments.list().map((d) => d.name)));
});

miscRouter.post("/chat", limit(30, 1), async (req, res) => {
  const message = text(req.body?.message, "Message", 1000);
  const { lat, lon } = req.body?.user_location ?? {};
  const here = typeof lat === "number" && typeof lon === "number" ? { lat, lon } : undefined;
  res.json(await answer(message, here));
});
