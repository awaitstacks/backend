// // // // utils/taskPlannerLogic.js — Task Planner pure logic (DB illa). Test panna easy.

// // // // ─── Dates: "YYYY-MM-DD" (IST day) ───
// // // const IST_MS = 5.5 * 60 * 60 * 1000;
// // // export const dayOf = (d = Date.now()) => new Date(new Date(d).getTime() + IST_MS).toISOString().slice(0, 10);
// // // export const todayIST = () => dayOf(Date.now());
// // // export const isDay = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
// // // export const addDays = (day, n) => {
// // //   const t = Date.parse(`${day}T00:00:00Z`) + n * 864e5;
// // //   return new Date(t).toISOString().slice(0, 10);
// // // };

// // // // ─── Trip code ───
// // // // "" → "A" → "B" … "Z" → "AA" (cancel aana ovvoru thadavaiyum adutha letter)
// // // export const nextSuffix = (s = "") => {
// // //   if (!s) return "A";
// // //   const chars = s.split("");
// // //   let i = chars.length - 1;
// // //   while (i >= 0) {
// // //     if (chars[i] !== "Z") {
// // //       chars[i] = String.fromCharCode(chars[i].charCodeAt(0) + 1);
// // //       return chars.join("");
// // //     }
// // //     chars[i] = "A";
// // //     i -= 1;
// // //   }
// // //   return `A${chars.join("")}`;
// // // };
// // // // Suffix order: "" < "A" < "B" < … < "Z" < "AA"
// // // const suffixRank = (s = "") => (s ? s.length * 1000 + s.split("").reduce((a, c) => a * 26 + (c.charCodeAt(0) - 64), 0) : 0);

// // // // digits = mudhal code la evlo digit type pannaango (NEP01 → 2, AV012 → 3). Default 3.
// // // export const formatTripCode = (code, serial, suffix = "", digits = 3) =>
// // //   `${code}${String(serial).padStart(Math.min(Math.max(Number(digits) || 3, 1), 6), "0")}${suffix}`;

// // // /**
// // //  * Adutha trip code.
// // //  *   trips = adhe variant oda pazhaya trips [{ serial, suffix, status }]
// // //  *   Rules:
// // //  *     • Trip illana                       → 001
// // //  *     • Kadaisi trip Cancelled            → adhe number + adutha letter (AV002 → AV002A → AV002B)
// // //  *     • Kadaisi trip Open / Booking Closed→ adutha number (AV001 → AV002)
// // //  *     • skip = true ("Skip serial")       → eppovum adutha number (AV002 cancel aanaalum → AV003)
// // //  */
// // // export const nextTripNumber = (trips = [], { skip = false } = {}) => {
// // //   if (!trips.length) return { serial: 1, suffix: "" };
// // //   const maxSerial = Math.max(...trips.map((t) => Number(t.serial) || 0));
// // //   const top = trips
// // //     .filter((t) => Number(t.serial) === maxSerial)
// // //     .sort((a, b) => suffixRank(a.suffix) - suffixRank(b.suffix))
// // //     .pop();
// // //   if (!skip && top?.status === "Cancelled") return { serial: maxSerial, suffix: nextSuffix(top.suffix || "") };
// // //   return { serial: maxSerial + 1, suffix: "" };
// // // };

// // // // ─── Task remind dates ───
// // // //   manual        → manualDate … manualEndDate (ellaa naal um; manualWeekdays kuduthaa andha kizhamai mattum)
// // // //   auto once  30 → [start − 30]
// // // //   auto repeat 20→ [start − 20, start − 19]   (2 naal mattum)
// // // //   start = template.baseOn "vendor" na vendor start date, illana trip start date
// // // //   (vendor date illaadha trip ku vendor-based task varaadhu — vendor date pottadhum varum)
// // // // "2026-12-11" → 5 (Friday). 0 = Sunday … 6 = Saturday
// // // export const weekdayOf = (day) => new Date(`${day}T00:00:00Z`).getUTCDay();
// // // const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
// // // export const weekdaysText = (wd = []) => [...wd].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => WD[d]).join(", ");
// // // export const baseDateFor = (template, tripStartDate, vendorStartDate) => (template.baseOn === "vendor" ? vendorStartDate || "" : tripStartDate || "");
// // // export const remindDatesFor = (template, tripStartDate, vendorStartDate) => {
// // //   if (template.type === "manual") {
// // //     if (!template.manualDate) return [];
// // //     const end = template.manualEndDate && template.manualEndDate > template.manualDate ? template.manualEndDate : template.manualDate;
// // //     const wd = Array.isArray(template.manualWeekdays) ? template.manualWeekdays : [];
// // //     const out = [];
// // //     for (let d = template.manualDate; d <= end && out.length < 62; d = addDays(d, 1)) {
// // //       if (!wd.length || wd.includes(weekdayOf(d))) out.push(d);
// // //     }
// // //     return out;
// // //   }
// // //   const start = baseDateFor(template, tripStartDate, vendorStartDate);
// // //   if (!start) return [];
// // //   const d = Math.max(0, Number(template.daysBefore) || 0);
// // //   const first = addDays(start, -d);
// // //   if (template.mode === "repeat" && d > 0) return [first, addDays(start, -(d - 1))];
// // //   return [first];
// // // };

// // // // ─── Occurrence basis: ovvoru vaaram (kizhamai) / ovvoru maasam (date) ───
// // // //   manualDate = start, manualEndDate = end ("" = mudivu illa). Ovvoru date um thani task.
// // // //   Maasam: 31 kuduthu Feb na → 28/29 (andha maasa kadaisi naal)
// // // export const isRepeat = (t) => !!t && t.type === "manual" && (t.repeatEvery === "week" || t.repeatEvery === "month");
// // // const lastDayOf = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m = 1…12
// // // export const occursOn = (t, day) => {
// // //   if (!isRepeat(t) || !isDay(day)) return false;
// // //   if (t.manualDate && day < t.manualDate) return false;
// // //   if (t.manualEndDate && day > t.manualEndDate) return false;
// // //   if (t.repeatEvery === "week") return (t.repeatWeekdays || []).includes(weekdayOf(day));
// // //   const [y, m, d] = day.split("-").map(Number);
// // //   const last = lastDayOf(y, m);
// // //   return (t.repeatMonthDays || []).some((n) => Math.min(Number(n), last) === d);
// // // };
// // // // from … to la ulla occurrence dates (max kitta nirutthum)
// // // export const occurrencesBetween = (t, from, to, max = 60) => {
// // //   const out = [];
// // //   if (!isRepeat(t) || !isDay(from) || !isDay(to)) return out;
// // //   for (let d = from; d <= to && out.length < max; d = addDays(d, 1)) if (occursOn(t, d)) out.push(d);
// // //   return out;
// // // };
// // // // from (andha naal um sertthu) apram vara mudhal occurrence — illana ""
// // // export const nextOccurrence = (t, from) => {
// // //   const end = t.manualEndDate && t.manualEndDate < addDays(from, 400) ? t.manualEndDate : addDays(from, 400);
// // //   return occurrencesBetween(t, from, end, 1)[0] || "";
// // // };
// // // const ordinal = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
// // // export const monthDaysText = (days = []) => [...days].map(Number).sort((a, b) => a - b).map(ordinal).join(", ");
// // // export const repeatText = (t) =>
// // //   t.repeatEvery === "week" ? `Every ${weekdaysText(t.repeatWeekdays || [])}` : `Every month on the ${monthDaysText(t.repeatMonthDays || [])}`;

// // // // "30 days before trip" / "20 & 19 days before trip" / "On 12 Dec 2026"
// // // export const ruleText = (t) => {
// // //   if (isRepeat(t)) return `${repeatText(t)}, from ${t.manualDate}${t.manualEndDate ? ` to ${t.manualEndDate}` : ""}`;
// // //   if (t.type === "manual") {
// // //     if (!t.manualDate) return "Manual";
// // //     if (t.manualEndDate && t.manualEndDate > t.manualDate && t.manualWeekdays?.length) return `Every ${weekdaysText(t.manualWeekdays)} from ${t.manualDate} to ${t.manualEndDate}`;
// // //     return t.manualEndDate && t.manualEndDate > t.manualDate ? `From ${t.manualDate} to ${t.manualEndDate}` : `On ${t.manualDate}`;
// // //   }
// // //   const d = Number(t.daysBefore) || 0;
// // //   const base = t.baseOn === "vendor" ? "vendor start" : "trip start";
// // //   if (t.mode === "repeat" && d > 0) return `${d} & ${d - 1} days before ${base}`;
// // //   return d === 0 ? `On ${base} date` : `${d} days before ${base}`;
// // // };

// // // // "AV012 - AGRA VARANASI FEB 2027" — tour title (trip code + variant + trip start month & year)
// // // const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
// // // export const tripTitle = (variantName, tripStartDate, tripCode = "") => {
// // //   const m = /^(\d{4})-(\d{2})/.exec(tripStartDate || "");
// // //   const base = m ? `${variantName} ${MON[Number(m[2]) - 1]} ${m[1]}` : variantName || "";
// // //   return tripCode ? `${tripCode} - ${base}` : base;
// // // };

// // // utils/taskPlannerLogic.js — Task Planner pure logic (DB illa). Test panna easy.

// // // ─── Dates: "YYYY-MM-DD" (IST day) ───
// // const IST_MS = 5.5 * 60 * 60 * 1000;
// // export const dayOf = (d = Date.now()) => new Date(new Date(d).getTime() + IST_MS).toISOString().slice(0, 10);
// // export const todayIST = () => dayOf(Date.now());
// // export const isDay = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
// // export const addDays = (day, n) => {
// //   const t = Date.parse(`${day}T00:00:00Z`) + n * 864e5;
// //   return new Date(t).toISOString().slice(0, 10);
// // };

// // // ─── Trip code ───
// // // "" → "A" → "B" … "Z" → "AA" (cancel aana ovvoru thadavaiyum adutha letter)
// // export const nextSuffix = (s = "") => {
// //   if (!s) return "A";
// //   const chars = s.split("");
// //   let i = chars.length - 1;
// //   while (i >= 0) {
// //     if (chars[i] !== "Z") {
// //       chars[i] = String.fromCharCode(chars[i].charCodeAt(0) + 1);
// //       return chars.join("");
// //     }
// //     chars[i] = "A";
// //     i -= 1;
// //   }
// //   return `A${chars.join("")}`;
// // };
// // // Suffix order: "" < "A" < "B" < … < "Z" < "AA"
// // const suffixRank = (s = "") => (s ? s.length * 1000 + s.split("").reduce((a, c) => a * 26 + (c.charCodeAt(0) - 64), 0) : 0);

// // // digits = mudhal code la evlo digit type pannaango (NEP01 → 2, AV012 → 3). Default 3.
// // export const formatTripCode = (code, serial, suffix = "", digits = 3) =>
// //   `${code}${String(serial).padStart(Math.min(Math.max(Number(digits) || 3, 1), 6), "0")}${suffix}`;

// // /**
// //  * Adutha trip code.
// //  *   trips = adhe variant oda pazhaya trips [{ serial, suffix, status }]
// //  *   Rules:
// //  *     • Trip illana                       → 001
// //  *     • Kadaisi trip Cancelled            → adhe number + adutha letter (AV002 → AV002A → AV002B)
// //  *     • Kadaisi trip Open / Booking Closed→ adutha number (AV001 → AV002)
// //  *     • skip = true ("Skip serial")       → eppovum adutha number (AV002 cancel aanaalum → AV003)
// //  */
// // export const nextTripNumber = (trips = [], { skip = false } = {}) => {
// //   if (!trips.length) return { serial: 1, suffix: "" };
// //   const maxSerial = Math.max(...trips.map((t) => Number(t.serial) || 0));
// //   const top = trips
// //     .filter((t) => Number(t.serial) === maxSerial)
// //     .sort((a, b) => suffixRank(a.suffix) - suffixRank(b.suffix))
// //     .pop();
// //   if (!skip && top?.status === "Cancelled") return { serial: maxSerial, suffix: nextSuffix(top.suffix || "") };
// //   return { serial: maxSerial + 1, suffix: "" };
// // };

// // // ─── Task remind dates ───
// // //   manual        → manualDate … manualEndDate (ellaa naal um; manualWeekdays kuduthaa andha kizhamai mattum)
// // //   auto once  30 → [start − 30]
// // //   auto repeat 20→ [start − 20, start − 19]   (2 naal mattum)
// // //   start = template.baseOn "vendor" na vendor start date, illana trip start date
// // //   (vendor date illaadha trip ku vendor-based task varaadhu — vendor date pottadhum varum)
// // // "2026-12-11" → 5 (Friday). 0 = Sunday … 6 = Saturday
// // export const weekdayOf = (day) => new Date(`${day}T00:00:00Z`).getUTCDay();
// // const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
// // export const weekdaysText = (wd = []) => [...wd].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => WD[d]).join(", ");
// // export const baseDateFor = (template, tripStartDate, vendorStartDate) => (template.baseOn === "vendor" ? vendorStartDate || "" : tripStartDate || "");
// // export const remindDatesFor = (template, tripStartDate, vendorStartDate) => {
// //   if (template.type === "dynamic") return []; // Dynamic — date Assign la dhaan (rangeDays)
// //   if (template.type === "manual") {
// //     if (!template.manualDate) return [];
// //     const end = template.manualEndDate && template.manualEndDate > template.manualDate ? template.manualEndDate : template.manualDate;
// //     const wd = Array.isArray(template.manualWeekdays) ? template.manualWeekdays : [];
// //     const out = [];
// //     for (let d = template.manualDate; d <= end && out.length < 62; d = addDays(d, 1)) {
// //       if (!wd.length || wd.includes(weekdayOf(d))) out.push(d);
// //     }
// //     return out;
// //   }
// //   const start = baseDateFor(template, tripStartDate, vendorStartDate);
// //   if (!start) return [];
// //   const d = Math.max(0, Number(template.daysBefore) || 0);
// //   const first = addDays(start, -d);
// //   if (template.mode === "repeat" && d > 0) return [first, addDays(start, -(d - 1))];
// //   return [first];
// // };

// // // Dynamic task: from … to (ellaa naal um), max 62 naal. to illana from mattum.
// // export const rangeDays = (from, to) => {
// //   if (!isDay(from) || (to && !isDay(to)) || (to && to < from)) return [];
// //   const end = to || from;
// //   const out = [];
// //   for (let d = from; d <= end && out.length < 62; d = addDays(d, 1)) out.push(d);
// //   return out;
// // };
// // // a → b evvalavu naal (b − a)
// // export const dayGap = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

// // // ─── Occurrence basis: ovvoru vaaram (kizhamai) / ovvoru maasam (date) ───
// // //   manualDate = start, manualEndDate = end ("" = mudivu illa). Ovvoru date um thani task.
// // //   Maasam: 31 kuduthu Feb na → 28/29 (andha maasa kadaisi naal)
// // export const isRepeat = (t) => !!t && t.type === "manual" && (t.repeatEvery === "week" || t.repeatEvery === "month");
// // const lastDayOf = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m = 1…12
// // export const occursOn = (t, day) => {
// //   if (!isRepeat(t) || !isDay(day)) return false;
// //   if (t.manualDate && day < t.manualDate) return false;
// //   if (t.manualEndDate && day > t.manualEndDate) return false;
// //   if (t.repeatEvery === "week") return (t.repeatWeekdays || []).includes(weekdayOf(day));
// //   const [y, m, d] = day.split("-").map(Number);
// //   const last = lastDayOf(y, m);
// //   return (t.repeatMonthDays || []).some((n) => Math.min(Number(n), last) === d);
// // };
// // // from … to la ulla occurrence dates (max kitta nirutthum)
// // export const occurrencesBetween = (t, from, to, max = 60) => {
// //   const out = [];
// //   if (!isRepeat(t) || !isDay(from) || !isDay(to)) return out;
// //   for (let d = from; d <= to && out.length < max; d = addDays(d, 1)) if (occursOn(t, d)) out.push(d);
// //   return out;
// // };
// // // from (andha naal um sertthu) apram vara mudhal occurrence — illana ""
// // export const nextOccurrence = (t, from) => {
// //   const end = t.manualEndDate && t.manualEndDate < addDays(from, 400) ? t.manualEndDate : addDays(from, 400);
// //   return occurrencesBetween(t, from, end, 1)[0] || "";
// // };
// // const ordinal = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
// // export const monthDaysText = (days = []) => [...days].map(Number).sort((a, b) => a - b).map(ordinal).join(", ");
// // export const repeatText = (t) =>
// //   t.repeatEvery === "week" ? `Every ${weekdaysText(t.repeatWeekdays || [])}` : `Every month on the ${monthDaysText(t.repeatMonthDays || [])}`;

// // // "30 days before trip" / "20 & 19 days before trip" / "On 12 Dec 2026"
// // export const ruleText = (t) => {
// //   if (t.type === "dynamic") return "Dates given when you assign to a trip";
// //   if (isRepeat(t)) return `${repeatText(t)}, from ${t.manualDate}${t.manualEndDate ? ` to ${t.manualEndDate}` : ""}`;
// //   if (t.type === "manual") {
// //     if (!t.manualDate) return "Manual";
// //     if (t.manualEndDate && t.manualEndDate > t.manualDate && t.manualWeekdays?.length) return `Every ${weekdaysText(t.manualWeekdays)} from ${t.manualDate} to ${t.manualEndDate}`;
// //     return t.manualEndDate && t.manualEndDate > t.manualDate ? `From ${t.manualDate} to ${t.manualEndDate}` : `On ${t.manualDate}`;
// //   }
// //   const d = Number(t.daysBefore) || 0;
// //   const base = t.baseOn === "vendor" ? "vendor start" : "trip start";
// //   if (t.mode === "repeat" && d > 0) return `${d} & ${d - 1} days before ${base}`;
// //   return d === 0 ? `On ${base} date` : `${d} days before ${base}`;
// // };

// // // "AV012 - AGRA VARANASI FEB 2027" — tour title (trip code + variant + trip start month & year)
// // const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
// // export const tripTitle = (variantName, tripStartDate, tripCode = "") => {
// //   const m = /^(\d{4})-(\d{2})/.exec(tripStartDate || "");
// //   const base = m ? `${variantName} ${MON[Number(m[2]) - 1]} ${m[1]}` : variantName || "";
// //   return tripCode ? `${tripCode} - ${base}` : base;
// // };

// // utils/taskPlannerLogic.js — Task Planner pure logic (DB illa). Test panna easy.

// // ─── Dates: "YYYY-MM-DD" (IST day) ───
// const IST_MS = 5.5 * 60 * 60 * 1000;
// export const dayOf = (d = Date.now()) => new Date(new Date(d).getTime() + IST_MS).toISOString().slice(0, 10);
// export const todayIST = () => dayOf(Date.now());
// export const isDay = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
// export const addDays = (day, n) => {
//   const t = Date.parse(`${day}T00:00:00Z`) + n * 864e5;
//   return new Date(t).toISOString().slice(0, 10);
// };

// // ─── Trip code ───
// // "" → "A" → "B" … "Z" → "AA" (cancel aana ovvoru thadavaiyum adutha letter)
// export const nextSuffix = (s = "") => {
//   if (!s) return "A";
//   const chars = s.split("");
//   let i = chars.length - 1;
//   while (i >= 0) {
//     if (chars[i] !== "Z") {
//       chars[i] = String.fromCharCode(chars[i].charCodeAt(0) + 1);
//       return chars.join("");
//     }
//     chars[i] = "A";
//     i -= 1;
//   }
//   return `A${chars.join("")}`;
// };
// // Suffix order: "" < "A" < "B" < … < "Z" < "AA"
// const suffixRank = (s = "") => (s ? s.length * 1000 + s.split("").reduce((a, c) => a * 26 + (c.charCodeAt(0) - 64), 0) : 0);

// // digits = mudhal code la evlo digit type pannaango (NEP01 → 2, AV012 → 3). Default 3.
// export const formatTripCode = (code, serial, suffix = "", digits = 3) =>
//   `${code}${String(serial).padStart(Math.min(Math.max(Number(digits) || 3, 1), 6), "0")}${suffix}`;

// /**
//  * Adutha trip code.
//  *   trips = adhe variant oda pazhaya trips [{ serial, suffix, status }]
//  *   Rules:
//  *     • Trip illana                       → 001
//  *     • Kadaisi trip Cancelled            → adhe number + adutha letter (AV002 → AV002A → AV002B)
//  *     • Kadaisi trip Open / Booking Closed→ adutha number (AV001 → AV002)
//  *     • skip = true ("Skip serial")       → eppovum adutha number (AV002 cancel aanaalum → AV003)
//  */
// export const nextTripNumber = (trips = [], { skip = false } = {}) => {
//   if (!trips.length) return { serial: 1, suffix: "" };
//   const maxSerial = Math.max(...trips.map((t) => Number(t.serial) || 0));
//   const top = trips
//     .filter((t) => Number(t.serial) === maxSerial)
//     .sort((a, b) => suffixRank(a.suffix) - suffixRank(b.suffix))
//     .pop();
//   if (!skip && top?.status === "Cancelled") return { serial: maxSerial, suffix: nextSuffix(top.suffix || "") };
//   return { serial: maxSerial + 1, suffix: "" };
// };

// // ─── Task remind dates ───
// //   manual        → manualDate … manualEndDate (ellaa naal um; manualWeekdays kuduthaa andha kizhamai mattum)
// //   auto once  30 → [start − 30]
// //   auto repeat 20→ [start − 20, start − 19]   (2 naal mattum)
// //   start = template.baseOn "vendor" na vendor start date, illana trip start date
// //   (vendor date illaadha trip ku vendor-based task varaadhu — vendor date pottadhum varum)
// // "2026-12-11" → 5 (Friday). 0 = Sunday … 6 = Saturday
// export const weekdayOf = (day) => new Date(`${day}T00:00:00Z`).getUTCDay();
// const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
// export const weekdaysText = (wd = []) => [...wd].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => WD[d]).join(", ");
// export const baseDateFor = (template, tripStartDate, vendorStartDate) => (template.baseOn === "vendor" ? vendorStartDate || "" : tripStartDate || "");
// export const remindDatesFor = (template, tripStartDate, vendorStartDate) => {
//   if (template.type === "dynamic") return []; // Dynamic — date Assign la dhaan (rangeDays)
//   if (template.type === "manual") {
//     if (!template.manualDate) return [];
//     const end = template.manualEndDate && template.manualEndDate > template.manualDate ? template.manualEndDate : template.manualDate;
//     const wd = Array.isArray(template.manualWeekdays) ? template.manualWeekdays : [];
//     const out = [];
//     for (let d = template.manualDate; d <= end && out.length < 62; d = addDays(d, 1)) {
//       if (!wd.length || wd.includes(weekdayOf(d))) out.push(d);
//     }
//     return out;
//   }
//   const start = baseDateFor(template, tripStartDate, vendorStartDate);
//   if (!start) return [];
//   const d = Math.max(0, Number(template.daysBefore) || 0);
//   const first = addDays(start, -d);
//   if (template.mode === "repeat" && d > 0) return [first, addDays(start, -(d - 1))];
//   return [first];
// };

// // Dynamic task: from … to (ellaa naal um), max 62 naal. to illana from mattum.
// export const rangeDays = (from, to) => {
//   if (!isDay(from) || (to && !isDay(to)) || (to && to < from)) return [];
//   const end = to || from;
//   const out = [];
//   for (let d = from; d <= end && out.length < 62; d = addDays(d, 1)) out.push(d);
//   return out;
// };
// // a → b evvalavu naal (b − a)
// export const dayGap = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

// // ─── Occurrence basis: ovvoru vaaram (kizhamai) / ovvoru maasam (date) ───
// //   manualDate = start, manualEndDate = end ("" = mudivu illa). Ovvoru date um thani task.
// //   Maasam: 31 kuduthu Feb na → 28/29 (andha maasa kadaisi naal)
// export const isRepeat = (t) => !!t && t.type === "manual" && (t.repeatEvery === "week" || t.repeatEvery === "month");
// const lastDayOf = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m = 1…12
// export const occursOn = (t, day) => {
//   if (!isRepeat(t) || !isDay(day)) return false;
//   // Sunday — skip pannadhu / vera date ku maathunadhu
//   if ((t.occSkip || []).includes(day)) return false;
//   const moves = t.occMove || [];
//   if (moves.some((m) => m.to === day)) return true;
//   if (moves.some((m) => m.from === day)) return false;
//   if (t.manualDate && day < t.manualDate) return false;
//   if (t.manualEndDate && day > t.manualEndDate) return false;
//   if (t.repeatEvery === "week") return (t.repeatWeekdays || []).includes(weekdayOf(day));
//   const [y, m, d] = day.split("-").map(Number);
//   const last = lastDayOf(y, m);
//   return (t.repeatMonthDays || []).some((n) => Math.min(Number(n), last) === d);
// };
// // from … to la ulla occurrence dates (max kitta nirutthum)
// export const occurrencesBetween = (t, from, to, max = 60) => {
//   const out = [];
//   if (!isRepeat(t) || !isDay(from) || !isDay(to)) return out;
//   for (let d = from; d <= to && out.length < max; d = addDays(d, 1)) if (occursOn(t, d)) out.push(d);
//   return out;
// };
// // from (andha naal um sertthu) apram vara mudhal occurrence — illana ""
// export const nextOccurrence = (t, from) => {
//   const end = t.manualEndDate && t.manualEndDate < addDays(from, 400) ? t.manualEndDate : addDays(from, 400);
//   return occurrencesBetween(t, from, end, 1)[0] || "";
// };
// const ordinal = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
// export const monthDaysText = (days = []) => [...days].map(Number).sort((a, b) => a - b).map(ordinal).join(", ");
// export const repeatText = (t) =>
//   t.repeatEvery === "week" ? `Every ${weekdaysText(t.repeatWeekdays || [])}` : `Every month on the ${monthDaysText(t.repeatMonthDays || [])}`;

// // "30 days before trip" / "20 & 19 days before trip" / "On 12 Dec 2026"
// export const ruleText = (t) => {
//   if (t.type === "dynamic") return "Dates given when you assign to a trip";
//   if (isRepeat(t)) return `${repeatText(t)}, from ${t.manualDate}${t.manualEndDate ? ` to ${t.manualEndDate}` : ""}`;
//   if (t.type === "manual") {
//     if (!t.manualDate) return "Manual";
//     if (t.manualEndDate && t.manualEndDate > t.manualDate && t.manualWeekdays?.length) return `Every ${weekdaysText(t.manualWeekdays)} from ${t.manualDate} to ${t.manualEndDate}`;
//     return t.manualEndDate && t.manualEndDate > t.manualDate ? `From ${t.manualDate} to ${t.manualEndDate}` : `On ${t.manualDate}`;
//   }
//   const d = Number(t.daysBefore) || 0;
//   const base = t.baseOn === "vendor" ? "vendor start" : "trip start";
//   if (t.mode === "repeat" && d > 0) return `${d} & ${d - 1} days before ${base}`;
//   return d === 0 ? `On ${base} date` : `${d} days before ${base}`;
// };

// // "AV012 - AGRA VARANASI FEB 2027" — tour title (trip code + variant + trip start month & year)
// const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
// export const tripTitle = (variantName, tripStartDate, tripCode = "") => {
//   const m = /^(\d{4})-(\d{2})/.exec(tripStartDate || "");
//   const base = m ? `${variantName} ${MON[Number(m[2]) - 1]} ${m[1]}` : variantName || "";
//   return tripCode ? `${tripCode} - ${base}` : base;
// };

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

// digits = mudhal code la evlo digit type pannaango (NEP01 → 2, AV012 → 3). Default 3.
export const formatTripCode = (code, serial, suffix = "", digits = 3) =>
  `${code}${String(serial).padStart(Math.min(Math.max(Number(digits) || 3, 1), 6), "0")}${suffix}`;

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
//   manual        → manualDate … manualEndDate (ellaa naal um; manualWeekdays kuduthaa andha kizhamai mattum)
//   auto once  30 → [start − 30]
//   auto repeat 20→ [start − 20, start − 19]   (2 naal mattum)
//   start = template.baseOn "vendor" na vendor start date, illana trip start date
//   (vendor date illaadha trip ku vendor-based task varaadhu — vendor date pottadhum varum)
// "2026-12-11" → 5 (Friday). 0 = Sunday … 6 = Saturday
export const weekdayOf = (day) => new Date(`${day}T00:00:00Z`).getUTCDay();
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const weekdaysText = (wd = []) => [...wd].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => WD[d]).join(", ");
export const baseDateFor = (template, tripStartDate, vendorStartDate) => (template.baseOn === "vendor" ? vendorStartDate || "" : tripStartDate || "");
export const remindDatesFor = (template, tripStartDate, vendorStartDate) => {
  if (template.type === "dynamic") return []; // Dynamic — date Assign la dhaan (rangeDays)
  if (template.type === "manual") {
    if (!template.manualDate) return [];
    const end = template.manualEndDate && template.manualEndDate > template.manualDate ? template.manualEndDate : template.manualDate;
    const wd = Array.isArray(template.manualWeekdays) ? template.manualWeekdays : [];
    const out = [];
    for (let d = template.manualDate; d <= end && out.length < 62; d = addDays(d, 1)) {
      if (!wd.length || wd.includes(weekdayOf(d))) out.push(d);
    }
    return out;
  }
  const start = baseDateFor(template, tripStartDate, vendorStartDate);
  if (!start) return [];
  const d = Math.max(0, Number(template.daysBefore) || 0);
  const first = addDays(start, -d);
  if (template.mode === "repeat" && d > 0) return [first, addDays(start, -(d - 1))];
  return [first];
};

// Dynamic task: from … to (ellaa naal um), max 62 naal. to illana from mattum.
export const rangeDays = (from, to) => {
  if (!isDay(from) || (to && !isDay(to)) || (to && to < from)) return [];
  const end = to || from;
  const out = [];
  for (let d = from; d <= end && out.length < 62; d = addDays(d, 1)) out.push(d);
  return out;
};
// a → b evvalavu naal (b − a)
export const dayGap = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

// ─── Occurrence basis: ovvoru vaaram (kizhamai) / ovvoru maasam (date) ───
//   manualDate = start, manualEndDate = end ("" = mudivu illa). Ovvoru date um thani task.
//   Maasam: 31 kuduthu Feb na → 28/29 (andha maasa kadaisi naal)
export const isRepeat = (t) => !!t && t.type === "manual" && (t.repeatEvery === "week" || t.repeatEvery === "month");
const lastDayOf = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m = 1…12
export const occursOn = (t, day) => {
  if (!isRepeat(t) || !isDay(day)) return false;
  // Sunday — skip pannadhu / vera date ku maathunadhu
  if ((t.occSkip || []).includes(day)) return false;
  const moves = t.occMove || [];
  if (moves.some((m) => m.to === day)) return true;
  if (moves.some((m) => m.from === day)) return false;
  if (Array.isArray(t.periods) && t.periods.length) {
    // Aal ku pala periods (eg. 2027–2030, apram 2031–2032) — edhavadhu oru period kulla irukkanum
    if (!t.periods.some((p) => (!p.from || day >= p.from) && (!p.to || day <= p.to))) return false;
  } else {
    if (t.manualDate && day < t.manualDate) return false;
    if (t.manualEndDate && day > t.manualEndDate) return false;
  }
  if (t.repeatEvery === "week") return (t.repeatWeekdays || []).includes(weekdayOf(day));
  const [y, m, d] = day.split("-").map(Number);
  const last = lastDayOf(y, m);
  return (t.repeatMonthDays || []).some((n) => Math.min(Number(n), last) === d);
};
// Rendu from – to overlap aagudhaa ("" to = mudivu illa)
export const periodsOverlap = (a, b) => (!b.to || a.from <= b.to) && (!a.to || b.from <= a.to);
// from … to la ulla occurrence dates (max kitta nirutthum)
export const occurrencesBetween = (t, from, to, max = 60) => {
  const out = [];
  if (!isRepeat(t) || !isDay(from) || !isDay(to)) return out;
  for (let d = from; d <= to && out.length < max; d = addDays(d, 1)) if (occursOn(t, d)) out.push(d);
  return out;
};
// from (andha naal um sertthu) apram vara mudhal occurrence — illana ""
export const nextOccurrence = (t, from) => {
  const end = t.manualEndDate && t.manualEndDate < addDays(from, 400) ? t.manualEndDate : addDays(from, 400);
  return occurrencesBetween(t, from, end, 1)[0] || "";
};
const ordinal = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
export const monthDaysText = (days = []) => [...days].map(Number).sort((a, b) => a - b).map(ordinal).join(", ");
export const repeatText = (t) =>
  t.repeatEvery === "week" ? `Every ${weekdaysText(t.repeatWeekdays || [])}` : `Every month on the ${monthDaysText(t.repeatMonthDays || [])}`;

// "30 days before trip" / "20 & 19 days before trip" / "On 12 Dec 2026"
export const ruleText = (t) => {
  if (t.type === "dynamic") return "Dates given when you assign to a trip";
  if (isRepeat(t)) return `${repeatText(t)}, from ${t.manualDate}${t.manualEndDate ? ` to ${t.manualEndDate}` : ""}`;
  if (t.type === "manual") {
    if (!t.manualDate) return "Manual";
    if (t.manualEndDate && t.manualEndDate > t.manualDate && t.manualWeekdays?.length) return `Every ${weekdaysText(t.manualWeekdays)} from ${t.manualDate} to ${t.manualEndDate}`;
    return t.manualEndDate && t.manualEndDate > t.manualDate ? `From ${t.manualDate} to ${t.manualEndDate}` : `On ${t.manualDate}`;
  }
  const d = Number(t.daysBefore) || 0;
  const base = t.baseOn === "vendor" ? "vendor start" : "trip start";
  if (t.mode === "repeat" && d > 0) return `${d} & ${d - 1} days before ${base}`;
  return d === 0 ? `On ${base} date` : `${d} days before ${base}`;
};

// "AV012 - AGRA VARANASI FEB 2027" — tour title (trip code + variant + trip start month & year)
const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
export const tripTitle = (variantName, tripStartDate, tripCode = "") => {
  const m = /^(\d{4})-(\d{2})/.exec(tripStartDate || "");
  const base = m ? `${variantName} ${MON[Number(m[2]) - 1]} ${m[1]}` : variantName || "";
  return tripCode ? `${tripCode} - ${base}` : base;
};