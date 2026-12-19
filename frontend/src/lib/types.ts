export type Role = "ADMIN" | "MODERATOR" | "USER" | "DEPARTMENT" | "DEPARTMENT_HEAD" | "DEPARTMENT_STAFF";
export type ReportStatus = "PENDING" | "IN_PROGRESS" | "RESOLVED" | "DISMISSED";
export type ReportType = "EMERGENCY" | "NON_EMERGENCY";

export interface SessionUser {
  id: number;
  email: string;
  name: string;
  role: Role;
  departmentId: number | null;
  department: string | null;
}
