// Fills an empty database with demo departments and accounts. For development only.
import bcrypt from "bcryptjs";
import { config } from "../src/config.ts";
import { db } from "../src/db.ts";

const DEPARTMENTS: [name: string, description: string, login: string][] = [
  ["Roads & Public Works (PWD)", "Road maintenance, pothole repair, infrastructure", "pwd"],
  ["Police", "Local law enforcement", "police"],
  ["Traffic Police", "Traffic management and control", "traffic"],
  ["Fire Department", "Fire and rescue services", "fire"],
  ["Medical/Health Department", "Emergency medical services", "medical"],
  ["Disaster Management", "Natural disaster response", "disaster"],
  ["Municipal Corporation", "Sanitation, drainage, garbage management", "municipal"],
  ["Electricity Department", "Power supply and electrical issues", "electricity"],
  ["Water Supply & Sewage", "Water supply and sewage management", "water"],
  ["Animal Control", "Animal nuisance and control", "animal"],
  ["Women & Child Safety Cell", "Women and child safety issues", "womensafety"],
  ["Cyber Crime Cell", "Digital crimes division", "cyber"],
  ["Environmental & Pollution Control", "Environmental protection and pollution control", "environment"],
  ["Local Administration / District Office", "Local administrative services", "localadmin"],
  ["Emergency Response Control Room", "Emergency response coordination", "emergency"],
  ["Other", "Miscellaneous issues not covered by other departments", "other"],
];

if (config.production) {
  console.error("Refusing to create demo accounts with known passwords in production.");
  process.exit(1);
}
const { count } = db.prepare("SELECT COUNT(*) AS count FROM User").get() as { count: number };
if (count > 0) {
  console.log(`Database already has ${count} users; nothing changed. To start over, delete ${config.databasePath} and run this again.`);
  process.exit(0);
}

const addUser = db.prepare("INSERT INTO User (email, name, password, role, departmentId) VALUES (?, ?, ?, ?, ?)");
const addDepartment = db.prepare("INSERT INTO Department (name, description) VALUES (?, ?)");
const hash = (password: string) => bcrypt.hashSync(password, 10);

db.transaction(() => {
  addUser.run("admin@gmail.com", "Admin User", hash("adminadmin"), "ADMIN", null);
  addUser.run("user@gmail.com", "Regular User", hash("useruser"), "USER", null);
  for (const [name, description, login] of DEPARTMENTS) {
    const id = addDepartment.run(name, description).lastInsertRowid;
    const password = hash(`${login}123`);
    addUser.run(`${login}@gmail.com`, `${name} Department`, password, "DEPARTMENT", id);
    addUser.run(`${login}.head@civicalert.local`, `${name} Department Head`, password, "DEPARTMENT_HEAD", id);
    for (let i = 1; i <= 3; i++) {
      addUser.run(`${login}.staff${i}@civicalert.local`, `${name} Staff ${i}`, password, "DEPARTMENT_STAFF", id);
    }
  }
})();

console.log(`Demo accounts created (email / password):
  admin@gmail.com / adminadmin
  user@gmail.com / useruser
  <dept>@gmail.com, <dept>.head@civicalert.local, <dept>.staff1-3@civicalert.local / <dept>123
  where <dept> is one of: ${DEPARTMENTS.map((d) => d[2]).join(", ")}`);
