// utils/taskPlannerLogic.js — Task Planner pure logic (DB illa). Test panna easy.

// ─── Dates: "YYYY-MM-DD" (IST day) ───
const IST_MS = 5.5 * 60 * 60 * 1000;
export const dayOf = (d = Date.now()) => new Date(new Date(d).getTime() + IST_MS).toISOString().slice(0, 10);
export const todayIST = () => dayOf(Date.now());
export const isDay = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
export const addDays = (day, n) => {
  const t = Date.parse(`${day}T00:00:00Z`) + n * 864e5;
  return new Date(t).toISOString().slice(0, 10);
};

// ─── Trip code ───
// "" → "A" → "B" … "Z" → "AA" (cancel aana ovvoru thadavaiyum adutha letter)
export const nextSuffix = (s = "") => {
  if (!s) return "A";
  const chars = s.split("");
  let i = chars.length - 1;
  while (i >= 0) {
    if (chars[i] !== "Z") {
      chars[i] = String.fromCharCode(chars[i].charCodeAt(0) + 1);
      return chars.join("");
    }
    chars[i] = "A";
    i -= 1;
  }
  return `A${chars.join("")}`;
};
// Suffix order: "" < "A" < "B" < … < "Z" < "AA"
const suffixRank = (s = "") => (s ? s.length * 1000 + s.split("").reduce((a, c) => a * 26 + (c.charCodeAt(0) - 64), 0) : 0);

export const formatTripCode = (code, serial, suffix = "") => `${code}${String(serial).padStart(3, "0")}${suffix}`;

/**
 * Adutha trip code.
 *   trips = adhe variant oda pazhaya trips [{ serial, suffix, status }]
 *   Rules:
 *     • Trip illana                       → 001
 *     • Kadaisi trip Cancelled            → adhe number + adutha letter (AV002 → AV002A → AV002B)
 *     • Kadaisi trip Open / Booking Closed→ adutha number (AV001 → AV002)
 *     • skip = true ("Skip serial")       → eppovum adutha number (AV002 cancel aanaalum → AV003)
 */
export const nextTripNumber = (trips = [], { skip = false } = {}) => {
  if (!trips.length) return { serial: 1, suffix: "" };
  const maxSerial = Math.max(...trips.map((t) => Number(t.serial) || 0));
  const top = trips
    .filter((t) => Number(t.serial) === maxSerial)
    .sort((a, b) => suffixRank(a.suffix) - suffixRank(b.suffix))
    .pop();
  if (!skip && top?.status === "Cancelled") return { serial: maxSerial, suffix: nextSuffix(top.suffix || "") };
  return { serial: maxSerial + 1, suffix: "" };
};

// ─── Task remind dates ───
//   manual        → [manualDate]
//   auto once  30 → [start − 30]
//   auto repeat 20→ [start − 20, start − 19]   (2 naal mattum)
export const remindDatesFor = (template, tripStartDate) => {
  if (template.type === "manual") return template.manualDate ? [template.manualDate] : [];
  if (!tripStartDate) return [];
  const d = Math.max(0, Number(template.daysBefore) || 0);
  const first = addDays(tripStartDate, -d);
  if (template.mode === "repeat" && d > 0) return [first, addDays(tripStartDate, -(d - 1))];
  return [first];
};

// "30 days before trip" / "20 & 19 days before trip" / "On 12 Dec 2026"
export const ruleText = (t) => {
  if (t.type === "manual") return t.manualDate ? `On ${t.manualDate}` : "Manual";
  const d = Number(t.daysBefore) || 0;
  if (t.mode === "repeat" && d > 0) return `${d} & ${d - 1} days before trip`;
  return d === 0 ? "On trip start date" : `${d} days before trip`;
};