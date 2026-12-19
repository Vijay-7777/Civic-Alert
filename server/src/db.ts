import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { config } from "./config.ts";

export const ROLES = ["ADMIN", "MODERATOR", "USER", "DEPARTMENT", "DEPARTMENT_HEAD", "DEPARTMENT_STAFF"] as const;
export const STATUSES = ["PENDING", "IN_PROGRESS", "RESOLVED", "DISMISSED"] as const;
export const REPORT_TYPES = ["EMERGENCY", "NON_EMERGENCY"] as const;

export type Role = (typeof ROLES)[number];
export type ReportStatus = (typeof STATUSES)[number];
export type ReportType = (typeof REPORT_TYPES)[number];
export type Sentiment = "POSITIVE" | "NEUTRAL" | "NEGATIVE";

export interface User {
  id: number;
  email: string;
  name: string;
  password: string;
  role: Role;
  departmentId: number | null;
  department: string | null;
  isActive: number | null;
}

export interface Report {
  id: string;
  reportId: string;
  type: ReportType;
  title: string;
  description: string;
  specificType: string;
  location: string | null;
  latitude: number | null;
  longitude: number | null;
  image: string | null;
  status: ReportStatus;
  isAnonymous: number;
  reporterName: string | null;
  reporterEmail: string | null;
  reporterPhone: string | null;
  reporterUserId: number | null;
  departmentId: number | null;
  departmentName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Department {
  id: number;
  name: string;
  description: string | null;
}

export interface FeedbackRow {
  id: number;
  userId: number | null;
  comment: string;
  sentimentLabel: Sentiment | null;
  isPublic: number;
  createdAt: string;
  userName: string | null;
}

fs.mkdirSync(path.dirname(config.databasePath), { recursive: true });
export const db = new Database(config.databasePath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

// The only place the schema is defined. Safe to run on every start.
const NOW = "(datetime('now', 'localtime'))";
const inList = (values: readonly string[]) => values.map((v) => `'${v}'`).join(",");
db.exec(`
  CREATE TABLE IF NOT EXISTS Department (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    description TEXT,
    createdAt TEXT NOT NULL DEFAULT ${NOW},
    updatedAt TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE TABLE IF NOT EXISTS User (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    password TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'USER' CHECK (role IN (${inList(ROLES)})),
    departmentId INTEGER REFERENCES Department(id) ON DELETE SET NULL,
    isActive INTEGER DEFAULT 1,
    lastLoginAt TEXT,
    createdAt TEXT NOT NULL DEFAULT ${NOW},
    updatedAt TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE TABLE IF NOT EXISTS Report (
    id TEXT PRIMARY KEY,
    reportId TEXT NOT NULL UNIQUE,
    type TEXT NOT NULL CHECK (type IN (${inList(REPORT_TYPES)})),
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    specificType TEXT NOT NULL,
    location TEXT,
    latitude REAL,
    longitude REAL,
    image TEXT,
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN (${inList(STATUSES)})),
    isAnonymous INTEGER NOT NULL DEFAULT 1,
    reporterName TEXT,
    reporterEmail TEXT,
    reporterPhone TEXT,
    reporterUserId INTEGER REFERENCES User(id) ON DELETE SET NULL,
    departmentId INTEGER REFERENCES Department(id) ON DELETE SET NULL,
    departmentName TEXT,
    createdAt TEXT NOT NULL DEFAULT ${NOW},
    updatedAt TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE TABLE IF NOT EXISTS ReportAssignment (
    reportId TEXT NOT NULL REFERENCES Report(id) ON DELETE CASCADE,
    userId INTEGER NOT NULL REFERENCES User(id) ON DELETE CASCADE,
    createdAt TEXT NOT NULL DEFAULT ${NOW},
    PRIMARY KEY (reportId, userId)
  );
  CREATE TABLE IF NOT EXISTS Feedback (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reportId TEXT NOT NULL REFERENCES Report(id) ON DELETE CASCADE,
    userId INTEGER REFERENCES User(id) ON DELETE SET NULL,
    comment TEXT NOT NULL,
    sentimentScore REAL,
    sentimentLabel TEXT,
    isPublic INTEGER NOT NULL DEFAULT 1,
    createdAt TEXT NOT NULL DEFAULT ${NOW},
    updatedAt TEXT NOT NULL DEFAULT ${NOW}
  );
  CREATE INDEX IF NOT EXISTS idx_report_reporter ON Report(reporterUserId);
  CREATE INDEX IF NOT EXISTS idx_report_department_name ON Report(departmentName);
  CREATE INDEX IF NOT EXISTS idx_feedback_report ON Feedback(reportId);

  -- Reports made by the old Python API have no id, which breaks feedback and assignment.
  UPDATE Report SET id = lower(hex(randomblob(16))) WHERE id IS NULL;
`);

const USER_SELECT = `
  SELECT u.id, u.email, u.name, u.password, u.role, u.departmentId, u.isActive, d.name AS department
  FROM User u LEFT JOIN Department d ON d.id = u.departmentId`;

export const users = {
  byEmail: (email: string) =>
    db.prepare(`${USER_SELECT} WHERE u.email = ? COLLATE NOCASE`).get(email) as User | undefined,
  byId: (id: number) => db.prepare(`${USER_SELECT} WHERE u.id = ?`).get(id) as User | undefined,
  create(data: { email: string; name: string; password: string }): User {
    const info = db.prepare("INSERT INTO User (email, name, password) VALUES (?, ?, ?)").run(data.email, data.name, data.password);
    return users.byId(Number(info.lastInsertRowid))!;
  },
  touchLogin: (id: number) => db.prepare(`UPDATE User SET lastLoginAt = ${NOW} WHERE id = ?`).run(id),
  staffOf: (departmentId: number) =>
    db
      .prepare(
        `SELECT id, name, email, role FROM User
         WHERE departmentId = ? AND role IN ('DEPARTMENT_HEAD', 'DEPARTMENT_STAFF') AND COALESCE(isActive, 1) = 1
         ORDER BY role DESC, name`
      )
      .all(departmentId) as Pick<User, "id" | "name" | "email" | "role">[],
};

export const departments = {
  list: () => db.prepare("SELECT id, name, description FROM Department ORDER BY name = 'Other', id").all() as Department[],
  byName: (name: string) => db.prepare("SELECT id, name, description FROM Department WHERE name = ?").get(name) as Department | undefined,
};

export interface ReportFilter {
  status?: ReportStatus;
  type?: ReportType;
  specificType?: string;
  departmentName?: string;
  reporterUserId?: number;
  assigneeId?: number;
}

export const reports = {
  byReportId: (reportId: string) =>
    db.prepare("SELECT * FROM Report WHERE reportId = ? COLLATE NOCASE").get(reportId) as Report | undefined,
  list(filter: ReportFilter = {}): Report[] {
    const where: string[] = [];
    const params: unknown[] = [];
    for (const field of ["status", "type", "specificType", "departmentName", "reporterUserId"] as const) {
      if (filter[field] !== undefined) {
        where.push(`${field} = ?`);
        params.push(filter[field]);
      }
    }
    if (filter.assigneeId !== undefined) {
      where.push("id IN (SELECT reportId FROM ReportAssignment WHERE userId = ?)");
      params.push(filter.assigneeId);
    }
    const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
    return db.prepare(`SELECT * FROM Report ${clause} ORDER BY datetime(createdAt) DESC`).all(...params) as Report[];
  },
  create(data: Omit<Report, "status" | "createdAt" | "updatedAt">): Report {
    db.prepare(
      `INSERT INTO Report (id, reportId, type, title, description, specificType, location, latitude, longitude, image,
         isAnonymous, reporterName, reporterEmail, reporterPhone, reporterUserId, departmentId, departmentName,
         createdAt, updatedAt)
       VALUES (@id, @reportId, @type, @title, @description, @specificType, @location, @latitude, @longitude, @image,
         @isAnonymous, @reporterName, @reporterEmail, @reporterPhone, @reporterUserId, @departmentId, @departmentName,
         ${NOW}, ${NOW})`
    ).run(data);
    return reports.byReportId(data.reportId)!;
  },
  setStatus: (id: string, status: ReportStatus) =>
    db.prepare(`UPDATE Report SET status = ?, updatedAt = ${NOW} WHERE id = ?`).run(status, id),
  setPosition: (id: string, latitude: number, longitude: number) =>
    db.prepare("UPDATE Report SET latitude = ?, longitude = ? WHERE id = ?").run(latitude, longitude, id),
  remove: (id: string) => db.prepare("DELETE FROM Report WHERE id = ?").run(id),
  assignments: (id: string) =>
    db
      .prepare(
        `SELECT u.id, u.name, u.email, u.role FROM ReportAssignment a JOIN User u ON u.id = a.userId
         WHERE a.reportId = ? ORDER BY u.role DESC, u.name`
      )
      .all(id),
  assign: db.transaction((id: string, userIds: number[]) => {
    db.prepare("DELETE FROM ReportAssignment WHERE reportId = ?").run(id);
    const insert = db.prepare("INSERT INTO ReportAssignment (reportId, userId) VALUES (?, ?)");
    for (const userId of new Set(userIds)) insert.run(id, userId);
  }),
};

const FEEDBACK_SELECT = `
  SELECT f.id, f.userId, f.comment, f.sentimentLabel, f.isPublic, f.createdAt, u.name AS userName
  FROM Feedback f LEFT JOIN User u ON u.id = f.userId`;

export const feedback = {
  byId: (id: number) => db.prepare(`${FEEDBACK_SELECT} WHERE f.id = ?`).get(id) as FeedbackRow,
  forReport: (id: string) =>
    db.prepare(`${FEEDBACK_SELECT} WHERE f.reportId = ? ORDER BY f.createdAt DESC, f.id DESC`).all(id) as FeedbackRow[],
  create(data: { reportId: string; userId: number | null; comment: string; isPublic: boolean; sentiment: Sentiment | null }): FeedbackRow {
    const info = db
      .prepare(`INSERT INTO Feedback (reportId, userId, comment, isPublic, sentimentLabel, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ${NOW}, ${NOW})`)
      .run(data.reportId, data.userId, data.comment, data.isPublic ? 1 : 0, data.sentiment);
    return feedback.byId(Number(info.lastInsertRowid));
  },
};
