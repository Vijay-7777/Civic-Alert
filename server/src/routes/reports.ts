import { randomBytes, randomUUID } from "node:crypto";
import { Router } from "express";
import { requireUser } from "../auth.ts";
import { geocodeAddress } from "../chat/tools.ts";
import { departments, reports, users, REPORT_TYPES, STATUSES, type Report, type ReportFilter, type Role, type User } from "../db.ts";
import { inferDepartment } from "../departments.ts";
import { HttpError, limit, oneOf, text } from "../http.ts";

export const reportsRouter = Router();

const DEPARTMENT_ROLES: readonly Role[] = ["DEPARTMENT", "DEPARTMENT_HEAD", "DEPARTMENT_STAFF"];
const MAX_IMAGE_CHARS = 7_000_000; // about 5 MB once decoded

const isOwner = (report: Report, user: User) => report.reporterUserId === user.id;
const handles = (report: Report, user: User) =>
  user.role === "ADMIN" ||
  (DEPARTMENT_ROLES.includes(user.role) && !!user.department && user.department === report.departmentName);

/** Reporter details of an anonymous report are only ever returned to its own author. */
function view(report: Report, viewer: User) {
  const result = { ...report, isAnonymous: report.isAnonymous === 1 };
  if (result.isAnonymous && !isOwner(report, viewer)) {
    Object.assign(result, { reporterName: null, reporterEmail: null, reporterPhone: null, reporterUserId: null });
  }
  return result;
}

/** What anyone holding a report ID may see. */
export const trackingView = ({ reportId, status, type, title, description, location, createdAt, updatedAt }: Report) => ({
  reportId, status, type, title, description, location, createdAt, updatedAt,
});

export function findReport(reportId: unknown): Report {
  const report = reports.byReportId(String(reportId ?? "").trim());
  if (!report) throw new HttpError(404, "Report not found");
  return report;
}

function coordinate(value: unknown, max: number): number | null {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= max ? value : null;
}

/** Puts a report with only a typed address on the map. Runs after the response, so a slow lookup delays nobody. */
async function locate(report: Report) {
  if (!report.location || (report.latitude !== null && report.longitude !== null)) return;
  try {
    const found = await geocodeAddress(report.location);
    if (found) reports.setPosition(report.id, found.lat, found.lon);
  } catch (error) {
    console.error("Address lookup failed:", error);
  }
}

reportsRouter.get("/", (req, res) => {
  const q = req.query;
  const filter: ReportFilter = {};
  if (q.status) filter.status = oneOf(q.status, STATUSES, "status");
  if (q.type) filter.type = oneOf(q.type, REPORT_TYPES, "type");
  if (typeof q.specificType === "string" && q.specificType) filter.specificType = q.specificType;

  // Hotspot map: category and an approximate (about 1 km) position only.
  if (q.public === "true") {
    const points = reports
      .list(filter)
      .filter((r) => r.latitude !== null && r.longitude !== null)
      .map((r, i) => ({
        id: String(i),
        specificType: r.specificType,
        latitude: Number(r.latitude!.toFixed(2)),
        longitude: Number(r.longitude!.toFixed(2)),
      }));
    return void res.json(points);
  }

  const user = requireUser(req);
  if (q.assigned === "true") filter.assigneeId = user.id;
  else if (q.mine === "true") filter.reporterUserId = user.id;
  else if (user.role === "ADMIN") {
    if (typeof q.department === "string" && q.department) filter.departmentName = q.department;
  } else if (DEPARTMENT_ROLES.includes(user.role) && user.department) filter.departmentName = user.department;
  else filter.reporterUserId = user.id;

  res.json(reports.list(filter).map((r) => view(r, user)));
});

reportsRouter.post("/", limit(20, 15), (req, res) => {
  const body = req.body ?? {};
  const type = oneOf(body.type, REPORT_TYPES, "incident type");
  const specificType = text(body.specificType, "Incident category", 100);
  const title = text(body.title, "Title", 200);
  const description = text(body.description, "Description", 5000);

  let image: string | null = null;
  if (body.image) {
    if (typeof body.image !== "string" || !/^data:image\/(png|jpe?g|webp|gif|heic|heif);base64,/.test(body.image)) {
      throw new HttpError(400, "The photo must be an image file");
    }
    if (body.image.length > MAX_IMAGE_CHARS) throw new HttpError(413, "The photo must be smaller than 5 MB");
    image = body.image;
  }

  const suggested = typeof body.department === "string" ? departments.byName(body.department) : undefined;
  const departmentName = inferDepartment({ specificType, title, description, suggested: suggested?.name });

  // Identity always comes from the session, never from the request body.
  const user = req.user;
  const named = body.isAnonymous === false && user ? user : null;
  const report = reports.create({
    id: randomUUID(),
    reportId: randomBytes(8).toString("hex"),
    type,
    specificType,
    title,
    description,
    location: text(body.location, "Location", 500, false) || null,
    latitude: coordinate(body.latitude, 90),
    longitude: coordinate(body.longitude, 180),
    image,
    isAnonymous: named ? 0 : 1,
    reporterName: named && (text(body.reporterName, "Name", 100, false) || named.name),
    reporterEmail: named && named.email,
    reporterPhone: named && (text(body.reporterPhone, "Phone number", 30, false) || null),
    reporterUserId: user?.id ?? null,
    departmentId: departments.byName(departmentName)?.id ?? null,
    departmentName,
  });
  res.status(201).json({ success: true, reportId: report.reportId, department: report.departmentName });
  void locate(report);
});

reportsRouter.get("/:reportId/track", (req, res) => {
  res.json(trackingView(findReport(req.params.reportId)));
});

reportsRouter.get("/:reportId", (req, res) => {
  const user = requireUser(req);
  const report = findReport(req.params.reportId);
  if (!handles(report, user) && !isOwner(report, user)) {
    throw new HttpError(403, "You do not have permission to view this report");
  }
  res.json({ ...view(report, user), assignments: reports.assignments(report.id) });
});

reportsRouter.patch("/:reportId", (req, res) => {
  const user = requireUser(req, ["ADMIN", ...DEPARTMENT_ROLES]);
  const status = oneOf(req.body?.status, STATUSES, "status");
  const report = findReport(req.params.reportId);
  if (!handles(report, user)) throw new HttpError(403, "This report belongs to another department");
  reports.setStatus(report.id, status);
  res.json({ ...view(findReport(report.reportId), user), assignments: reports.assignments(report.id) });
});

reportsRouter.put("/:reportId/assignments", (req, res) => {
  const user = requireUser(req, ["ADMIN", "DEPARTMENT", "DEPARTMENT_HEAD"]);
  const userIds: unknown = req.body?.userIds;
  if (!Array.isArray(userIds)) throw new HttpError(400, "userIds must be a list");
  const report = findReport(req.params.reportId);
  if (!handles(report, user)) throw new HttpError(403, "This report belongs to another department");
  if (!report.departmentId) throw new HttpError(400, "Report is not assigned to a department yet");

  const staff = new Set(users.staffOf(report.departmentId).map((s) => s.id));
  reports.assign(report.id, userIds.map(Number).filter((id) => staff.has(id)));
  res.json({ success: true, assigned: reports.assignments(report.id) });
});

reportsRouter.delete("/:reportId", (req, res) => {
  const user = requireUser(req);
  const report = findReport(req.params.reportId);
  if (user.role !== "ADMIN" && !isOwner(report, user)) {
    throw new HttpError(403, "You can only delete your own reports");
  }
  reports.remove(report.id);
  res.json({ success: true });
});
