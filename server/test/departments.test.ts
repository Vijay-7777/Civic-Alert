import assert from "node:assert/strict";
import { test } from "node:test";
import { inferDepartment } from "../src/departments.ts";

const CASES: [category: string, text: string, department: string][] = [
  ["Violence", "Street fight with weapons", "Police"],
  ["Violence", "Husband beating his wife next door", "Women & Child Safety Cell"],
  ["Violence", "Domestic violence in flat 4", "Women & Child Safety Cell"],
  ["report crime", "Bike stolen", "Police"],
  ["report crime", "Woman's purse stolen at the market", "Police"],
  ["report crime", "Robbery where the ground is uneven", "Police"],
  ["report crime", "Chain snatched near the broken road", "Police"],
  ["report crime", "Online UPI fraud, lost 5000 rupees", "Cyber Crime Cell"],
  ["report crime", "My account was hacked", "Cyber Crime Cell"],
  ["locality issue", "Water pipe leaking", "Water Supply & Sewage"],
  ["locality issue", "Broken electric wire on the road", "Electricity Department"],
  ["locality issue", "Stray animal attack", "Animal Control"],
  ["locality issue", "Garbage not collected", "Municipal Corporation"],
  ["locality issue", "Garbage dumped on the pavement", "Municipal Corporation"],
  ["locality issue", "Broken street light", "Municipal Corporation"],
  ["locality issue", "Huge pothole filled with water", "Roads & Public Works (PWD)"],
  ["locality issue", "The road is badly damaged", "Roads & Public Works (PWD)"],
  ["Natural Disaster", "Landslide left a cracked road", "Roads & Public Works (PWD)"],
  ["Natural Disaster", "Flood in the valley", "Disaster Management"],
  ["Medical Emergency", "Man fell into a pothole and is bleeding", "Medical/Health Department"],
  ["Fire Outbreak", "Shop on fire", "Fire Department"],
  ["Other", "Something else", "Other"],
];

for (const [specificType, title, expected] of CASES) {
  test(`${specificType}: "${title}" goes to ${expected}`, () => {
    assert.equal(inferDepartment({ specificType, title, description: "Please help" }), expected);
  });
}

test("photo analysis beats keywords, but road damage still goes to PWD", () => {
  const infer = (title: string) => inferDepartment({ specificType: "locality issue", title, description: "", suggested: "Traffic Police" });
  assert.equal(infer("Stray cow blocking cars"), "Traffic Police");
  assert.equal(infer("Deep pothole"), "Roads & Public Works (PWD)");
});
