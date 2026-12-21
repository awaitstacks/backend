// utils/tourImport.js — Add Tour la "pazhaya tour details import" + trip end date helpers.
//   • Latest tour: adhe variant la, tour create aana costings la periya serial + letter (KER03 < KER03A < KER04)
//   • Costing tour illana: costing illaadha pazhaya tours la variant peyar (eg. KERALA) irukkura latest tour
//   • Import: itinerary, price, includes… ellaam. Title / trip code / dates / bookings / status import aagaadhu.
import mongoose from "mongoose";
import tripModel from "../models/tourCostingModel.js";
import tourModel from "../models/tourModel.js";

const isId = (v) => mongoose.isValidObjectId(String(v || ""));
const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ""));
const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Date (Mongo Date) → "YYYY-MM-DD" (IST)
export const istDay = (d) => {
  if (!d) return "";
  if (isDay(d)) return d;
  const t = new Date(d).getTime();
  return Number.isNaN(t) ? "" : new Date(t + 330 * 60000).toISOString().slice(0, 10);
};

// Trip end date check — "" = sari. End date optional.
export const endDateProblem = (start, end) => {
  if (!end) return "";
  if (!isDay(end)) return "Please select a valid trip end date.";
  const s = istDay(start);
  if (s && end < s) return "Trip end date must be on or after the trip start date.";
  return "";
};

// Suffix order: "" < "A" < … < "Z" < "AA"
const suffixRank = (s = "") => (s ? s.length * 1000 + s.split("").reduce((a, c) => a * 26 + (c.charCodeAt(0) - 64), 0) : 0);

// "KERALA TOUR PACKAGE" → ["KERALA"] (peyar match ku — pothuvaana words thavira)
const STOP = new Set(["TOUR", "TOURS", "PACKAGE", "PACKAGES", "TRIP", "YATRA", "SPECIAL", "THE", "AND", "WITH", "DAYS", "NIGHTS",
  "JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]);
const keywords = (name = "") =>
  String(name).toUpperCase().split(/[^A-Z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w));

const summary = (t, extra = {}) => ({
  _id: t._id,
  title: t.title || "",
  tripCode: t.tripCode || "",
  startDate: istDay(t.lastBookingDate),
  cancelled: t.tripCancelled === true,
  ...extra,
});

// Pudhu costing ku — import panna suggest panra tour (illana null)
export const importSourceFor = async (costingId) => {
  if (!isId(costingId)) return null;
  const c = await tripModel.findById(costingId).select("variant variantName serial suffix").lean();
  if (!c) return null;
  if (c.variant) {
    const rows = await tripModel
      .find({ variant: c.variant, tour: { $ne: null }, _id: { $ne: c._id }, fromOldTour: { $ne: true } })
      .select("serial suffix tour tripCode")
      .lean();
    rows.sort((a, b) => (Number(b.serial) || 0) - (Number(a.serial) || 0) || suffixRank(b.suffix) - suffixRank(a.suffix));
    if (rows.length) {
      const tours = await tourModel
        .find({ _id: { $in: rows.map((r) => r.tour) } })
        .select("title tripCode lastBookingDate tripCancelled")
        .lean();
      const byId = new Map(tours.map((t) => [String(t._id), t]));
      const hit = rows.find((r) => byId.has(String(r.tour))); // delete aana tour skip
      if (hit) return summary(byId.get(String(hit.tour)), { source: "serial", tripCode: hit.tripCode });
    }
  }
  // Tour Costing ku munnaadi create panna pazhaya tours — peyar vechu
  const words = keywords(c.variantName);
  if (!words.length) return null;
  const old = await tourModel
    .findOne({ $or: [{ costing: null }, { costing: { $exists: false } }], title: { $regex: escapeRe(words[0]), $options: "i" } })
    .select("title tripCode lastBookingDate tripCancelled")
    .sort({ lastBookingDate: -1 })
    .lean();
  return old ? summary(old, { source: "name" }) : null;
};

// Add Tour: Completed Trips Count — trip start date padi munnaadi irukkura cancel aagaadha tour oda count + 1
//   NEP01 (0) → NEP02 = 1 → NEP02A, NEP02B cancelled → NEP03 = 2 (NEP02 nadandhirundhaa) / 1 (NEP02 um cancel na)
//   Munnaadi tour illana null (mudhal trip — kaiyaala type pannanum)
export const tripCountFor = async (costingId) => {
  if (!isId(costingId)) return null;
  const c = await tripModel.findById(costingId).select("variant serial suffix tripStartDate").lean();
  if (!c?.variant) return null;
  const key = (r) => `${r.tripStartDate || ""}|${String(Number(r.serial) || 0).padStart(6, "0")}|${String(suffixRank(r.suffix)).padStart(6, "0")}`;
  const mine = key(c);
  const rows = (
    await tripModel
      .find({ variant: c.variant, tour: { $ne: null }, _id: { $ne: c._id }, fromOldTour: { $ne: true } })
      .select("serial suffix tour tripCode tripStartDate")
      .lean()
  )
    .filter((r) => key(r) < mine)
    .sort((x, y) => (key(x) < key(y) ? 1 : -1));
  if (!rows.length) return null;
  const tours = await tourModel
    .find({ _id: { $in: rows.map((r) => r.tour) } })
    .select("completedTripsCount tripCancelled")
    .lean();
  const byId = new Map(tours.map((t) => [String(t._id), t]));
  for (const r of rows) {
    const t = byId.get(String(r.tour));
    if (!t || t.tripCancelled === true) continue; // delete / cancel aana tour skip
    const n = Number(t.completedTripsCount) || 0;
    return { count: n + 1, fromTripCode: r.tripCode, fromCount: n };
  }
  return null;
};

// Completed Trips Count — adhe variant la ella tours um trip start date padi thirumba kanakku
//   Munnaadi irukkura cancel aagaadha tour count + 1. Cancel / delete aana tour skip (adhoda count thodaadhu).
//   afterTour: indha tour oda count ah vechu adhukku apram irukkura tours mattum (Tour profile la count maathunaa)
//   fromDate: indha date la irundhu (adhuvum serthu) — costing date maarinaa / pudhu tour
export const recountTrips = async (variantId, { afterTour = null, fromDate = "" } = {}) => {
  if (!isId(variantId)) return 0;
  const key = (r) => `${r.tripStartDate || ""}|${String(Number(r.serial) || 0).padStart(6, "0")}|${String(suffixRank(r.suffix)).padStart(6, "0")}`;
  const rows = (
    await tripModel
      .find({ variant: variantId, tour: { $ne: null }, fromOldTour: { $ne: true } })
      .select("serial suffix tour tripStartDate")
      .lean()
  ).sort((x, y) => (key(x) < key(y) ? -1 : 1));
  const tours = await tourModel
    .find({ _id: { $in: rows.map((r) => r.tour) } })
    .select("completedTripsCount tripCancelled")
    .lean();
  const byId = new Map(tours.map((t) => [String(t._id), t]));
  let start = 0;
  if (afterTour) start = rows.findIndex((r) => String(r.tour) === String(afterTour)) + 1;
  else if (fromDate) start = Math.max(0, rows.findIndex((r) => (r.tripStartDate || "") >= fromDate));
  if (start <= 0 && afterTour) return 0;
  if (fromDate && rows.every((r) => (r.tripStartDate || "") < fromDate)) return 0;
  const live = (r) => {
    const t = byId.get(String(r.tour));
    return t && t.tripCancelled !== true ? t : null;
  };
  let prev = null;
  for (let i = start - 1; i >= 0; i -= 1) {
    const t = live(rows[i]);
    if (t) {
      prev = Number(t.completedTripsCount) || 0;
      break;
    }
  }
  let changed = 0;
  for (let i = start; i < rows.length; i += 1) {
    const t = live(rows[i]);
    if (!t) continue;
    if (prev === null) {
      prev = Number(t.completedTripsCount) || 0; // mudhal trip — kaiyaala kuduthadhu apdiye
      continue;
    }
    const want = prev + 1;
    if ((Number(t.completedTripsCount) || 0) !== want) {
      await tourModel.updateOne({ _id: t._id }, { $set: { completedTripsCount: want } });
      changed += 1;
    }
    prev = want;
  }
  return changed;
};

// Oru tour save aanaa — adhoda variant la count thirumba kanakku
//   manual = Tour profile la count maathunadhu → indha tour count apdiye, adhukku apram ullavai maarum
//   illana → indha tour um serthu (trip start date la irundhu) maarum
export const recountForTour = async (tourId, { manual = false } = {}) => {
  if (!isId(tourId)) return 0;
  const c = await tripModel.findOne({ tour: tourId, fromOldTour: { $ne: true } }).select("variant tripStartDate").lean();
  if (!c?.variant) return 0;
  return manual ? recountTrips(c.variant, { afterTour: tourId }) : recountTrips(c.variant, { fromDate: c.tripStartDate });
};

// Tour Costing la irukkura dates (tour la thappaa irundhaa sari panna) — { start: Date, end: "YYYY-MM-DD" } / null
export const costingDatesFor = async (costingId) => {
  if (!isId(costingId)) return null;
  const c = await tripModel.findById(costingId).select("tripStartDate tripEndDate fromOldTour").lean();
  if (!c || c.fromOldTour || !isDay(c.tripStartDate)) return null;
  return { start: new Date(c.tripStartDate), end: c.tripEndDate || "" };
};

// "Choose another tour" list — title la search
export const searchTours = async (q = "") => {
  const text = String(q).trim().slice(0, 60);
  const tours = await tourModel
    .find(text ? { title: { $regex: escapeRe(text), $options: "i" } } : {})
    .select("title tripCode lastBookingDate tripCancelled")
    .sort({ lastBookingDate: -1 })
    .limit(40)
    .lean();
  return tours.map((t) => summary(t));
};

// Indha tour indha costing oda variant ah? (illana frontend confirm kekkum)
const sameTour = async (tour, costing) => {
  if (!costing) return true;
  if (tour.costing && costing.variant) {
    const tc = await tripModel.findById(tour.costing).select("variant").lean();
    if (tc?.variant) return String(tc.variant) === String(costing.variant);
  }
  const words = keywords(costing.variantName);
  const title = String(tour.title || "").toUpperCase();
  return !words.length || words.some((w) => title.includes(w));
};

// _id / __v ellaam edu (pudhu tour ku pudhu ids)
const clean = (v) => {
  if (Array.isArray(v)) return v.map(clean);
  if (v && typeof v === "object" && !(v instanceof Date)) {
    if (v._bsontype === "ObjectId") return String(v);
    const out = {};
    for (const [k, x] of Object.entries(v)) if (k !== "_id" && k !== "__v") out[k] = clean(x);
    return out;
  }
  return v;
};
// Train ticket open date — andha trip ku mattum; pudhu trip ku empty
const noTicketDate = (list) => (Array.isArray(list) ? list.map((t) => ({ ...t, ticketOpenDate: "" })) : []);

// Itinerary "Day 01 - 01/02/27 (Monday): ..." → pudhu trip start date padi date + kizhamai maathum
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAY_LINE = /^(\s*Day\s*0*(\d{1,2})\s*[-–—:.]?\s*)(\d{1,2})([/.-])(\d{1,2})\4(\d{4}|\d{2})(?![\d])(?:(\s*\(?\s*)(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sun|Mon|Tue|Wed|Thu|Fri|Sat)\b(\s*\)?))?/i;

export const redateItinerary = (lines, start) => {
  const day0 = istDay(start);
  if (!day0 || !Array.isArray(lines)) return lines || [];
  const base = Date.parse(`${day0}T00:00:00Z`);
  return lines.map((line) => {
    if (typeof line !== "string") return line;
    return line.replace(DAY_LINE, (all, head, dayNo, dd, sep, mm, yy, wPre, wName, wPost) => {
      const n = Number(dayNo);
      if (!n) return all;
      const d = new Date(base + (n - 1) * 86400000);
      const pad = (v, len) => String(v).padStart(len, "0");
      const day = dd.length === 2 ? pad(d.getUTCDate(), 2) : String(d.getUTCDate());
      const month = mm.length === 2 ? pad(d.getUTCMonth() + 1, 2) : String(d.getUTCMonth() + 1);
      const year = yy.length === 4 ? String(d.getUTCFullYear()) : pad(d.getUTCFullYear() % 100, 2);
      let out = `${head}${day}${sep}${month}${sep}${year}`;
      if (wName) {
        const full = WEEKDAYS[d.getUTCDay()];
        out += `${wPre}${wName.length > 3 ? full : full.slice(0, 3)}${wPost}`;
      }
      return out;
    });
  });
};

const IMPORT_FIELDS = "title batch tripCode costing lastBookingDate tripCancelled duration price gst advanceAmount destination sightseeing itinerary includes excludes trainDetails flightDetails addons boardingPoints deboardingPoints remarks variantPackage titleImage mapImage galleryImages";

// Import data — Add Tour form la apdiye podalaam
export const importDataFor = async (tourId, costingId) => {
  if (!isId(tourId)) return { error: "Tour not found." };
  const tour = await tourModel.findById(tourId).select(IMPORT_FIELDS).lean();
  if (!tour) return { error: "Tour not found. It may have been deleted." };
  const costing = isId(costingId) ? await tripModel.findById(costingId).select("variant variantName tripStartDate").lean() : null;
  const t = clean(tour);
  const data = {
    batch: t.batch || "",
    duration: t.duration || null,
    price: t.price || null,
    gst: t.gst ?? "",
    advanceAmount: t.advanceAmount || null,
    destination: t.destination || [],
    sightseeing: t.sightseeing || [],
    itinerary: redateItinerary(t.itinerary, costing?.tripStartDate),
    includes: t.includes || [],
    excludes: t.excludes || [],
    trainDetails: noTicketDate(t.trainDetails),
    flightDetails: t.flightDetails || [],
    addons: t.addons || [],
    boardingPoints: t.boardingPoints || [],
    deboardingPoints: t.deboardingPoints || [],
    remarks: t.remarks || "",
    // Variant package la andha trip oda date / balance venaam
    variantPackage: (t.variantPackage || []).map(({ balanceDouble, balanceTriple, balanceChildWithBerth, balanceChildWithoutBerth, ...v }) => ({
      ...v,
      lastBookingDate: "",
      itinerary: redateItinerary(v.itinerary, costing?.tripStartDate),
      trainDetails: noTicketDate(v.trainDetails),
    })),
  };
  const images = {
    titleImage: t.titleImage || "",
    mapImage: t.mapImage || "",
    galleryImages: Array.isArray(t.galleryImages) ? t.galleryImages.filter(Boolean) : [],
  };
  return {
    tour: summary(tour),
    data,
    images,
    matches: await sameTour(tour, costing),
    costingName: costing?.variantName || "",
  };
};

// Add Tour: import panna tour oda image URL ah reuse (pudhusaa upload pannaadha). Edhaavadhu tour la irukkura URL mattum.
export const keptImages = async (body = {}) => {
  const one = (v) => (typeof v === "string" && /^https:\/\//.test(v) ? v : "");
  let gallery = [];
  try {
    gallery = JSON.parse(body.galleryImageUrls || "[]");
  } catch {
    gallery = [];
  }
  const want = { titleImage: one(body.titleImageUrl), mapImage: one(body.mapImageUrl), galleryImages: (Array.isArray(gallery) ? gallery : []).map(one).filter(Boolean).slice(0, 3) };
  const all = [want.titleImage, want.mapImage, ...want.galleryImages].filter(Boolean);
  if (!all.length) return want;
  const found = await tourModel
    .find({ $or: [{ titleImage: { $in: all } }, { mapImage: { $in: all } }, { galleryImages: { $in: all } }] })
    .select("titleImage mapImage galleryImages")
    .lean();
  const known = new Set(found.flatMap((t) => [t.titleImage, t.mapImage, ...(t.galleryImages || [])]));
  return {
    titleImage: known.has(want.titleImage) ? want.titleImage : "",
    mapImage: known.has(want.mapImage) ? want.mapImage : "",
    galleryImages: want.galleryImages.filter((u) => known.has(u)),
  };
};

// Add Tour save: endha tour la irundhu import aachu nu record (Tour profile la kaattum)
export const importedFromFor = async (tourId) => {
  if (!isId(tourId)) return undefined;
  const t = await tourModel.findById(tourId).select("title tripCode").lean();
  return t ? { tour: t._id, tripCode: t.tripCode || "", title: t.title || "" } : undefined;
};