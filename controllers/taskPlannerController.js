// controllers/taskPlannerController.js
// 1. Variant (standard tour name)  2. Costing (trip start / vendor start / auto trip code)
// 3. Task Scheduler (manual / auto once / auto repeat → assign → My Tasks → ETA / Forward requests)
// Routes: routes/taskPlannerRoute.js  →  /api/task-planner/...
// PUDHU collections mattum. Staff READ mattum. Costing la irundhu create aana tour oda lastBookingDate (Trip Start Date) mattum update.
import mongoose from "mongoose";
import staffModel from "../models/staffProfileModel.js";
import tourModel from "../models/tourModel.js"; // linked tour oda status + trip start date sync
import { freeCostings } from "../utils/tourCostingLink.js";
import variantModel from "../models/tourVariantModel.js";
import tripModel from "../models/tourCostingModel.js"; // costing = ovvoru trip
import { taskTemplateModel, assignmentModel, taskModel, requestModel } from "../models/taskSchedulerModel.js";
import {
  todayIST,
  isDay,
  addDays,
  nextTripNumber,
  formatTripCode,
  remindDatesFor,
  ruleText,
} from "../utils/taskPlannerLogic.js";

// ─── helpers ───
const ok = (res, body = {}) => res.status(200).json({ success: true, ...body });
const fail = (res, message, code = 400) => res.status(code).json({ success: false, message });
const oops = (res, error) => {
  console.error("[taskPlanner]", error);
  return res.status(500).json({ success: false, message: "Something went wrong. Please try again." });
};
const isId = (v) => mongoose.isValidObjectId(String(v || ""));
const clip = (v, n = 500) => String(v ?? "").trim().slice(0, n);

// Yaar pannaanga — Admin (atoken) / Tour Admin (ttoken) / staff (stoken)
const actorOf = (req) =>
  req.userType === "staff" && req.staff
    ? { type: "staff", id: String(req.staff._id), name: req.staff.fullName || "", employeeId: req.staff.employeeId || "" }
    : req.headers?.atoken
      ? { type: "admin", id: "", name: "Admin", employeeId: "" }
      : { type: "tourAdmin", id: "", name: "Tour Admin", employeeId: "" };

const hist = (req, action, extra = {}) => ({ action, at: new Date(), by: actorOf(req), ...extra });

// ─── Linked tour status (tourModel: available / bookingClosed / tripCancelled) ───
const toursFor = async (costings) => {
  const ids = [...new Set(costings.filter((c) => c.tour).map((c) => String(c.tour)))];
  if (!ids.length) return new Map();
  const tours = await tourModel.find({ _id: { $in: ids } }).select("title available bookingClosed tripCancelled").lean();
  return new Map(tours.map((t) => [String(t._id), t]));
};
//  Cancelled / Booking Closed / Available / Unavailable / Not linked (tour innum create aagala)
export const statusOf = (costing, tours) => {
  if (!costing.tour) return "Not linked";
  const t = tours.get(String(costing.tour));
  if (!t) return "Tour deleted";
  if (t.tripCancelled === true) return "Cancelled";
  if (t.bookingClosed === true) return "Booking Closed";
  return t.available === false ? "Unavailable" : "Available";
};

const staffLite = (s) => (s ? { _id: s._id, fullName: s.fullName || "", employeeId: s.employeeId || "", designation: s.designation || "" } : null);

// ════════════════════════════════════════════════════════════════
//  Auto task create: assignment + trip → staff ku task (illana mattum)
//  My Tasks open / assign / trip create aagum bodhu run aagum.
// ════════════════════════════════════════════════════════════════
const SYNC_PAST_DAYS = 60; // 60 naal munnaadi start aana trips varaikkum
export const syncTasks = async ({ staffId, variantId, tripId } = {}) => {
  const aQuery = { active: true };
  if (staffId) aQuery.staff = staffId;
  if (variantId) aQuery.variant = variantId;
  const assignments = await assignmentModel.find(aQuery).populate("template").lean();
  const live = assignments.filter((a) => a.template && a.template.active);
  if (!live.length) return 0;

  const variantIds = [...new Set(live.map((a) => String(a.variant)))];
  const tQuery = { variant: { $in: variantIds }, tripStartDate: { $gte: addDays(todayIST(), -SYNC_PAST_DAYS) } };
  if (tripId) tQuery._id = tripId;
  const allTrips = live.some((a) => a.template.type === "auto") ? await tripModel.find(tQuery).lean() : [];
  // Linked tour cancel aanaa → andha trip oda pending tasks maraiyum; marupadi reopen aanaa thirumba varum
  const tours = await toursFor(allTrips);
  const cancelledIds = allTrips.filter((t) => statusOf(t, tours) === "Cancelled").map((t) => t._id);
  const liveIds = allTrips.filter((t) => statusOf(t, tours) !== "Cancelled").map((t) => t._id);
  const sys = { action: "", at: new Date(), by: { type: "system", name: "System" } };
  if (cancelledIds.length) {
    await taskModel.updateMany(
      { trip: { $in: cancelledIds }, status: "pending" },
      { $set: { status: "cancelled", cancelReason: "trip" }, $push: { history: { ...sys, action: "Trip cancelled" } } },
    );
  }
  if (liveIds.length) {
    await taskModel.updateMany(
      { trip: { $in: liveIds }, status: "cancelled", cancelReason: "trip" },
      { $set: { status: "pending", cancelReason: "" }, $push: { history: { ...sys, action: "Trip reopened" } } },
    );
  }
  const trips = allTrips.filter((t) => statusOf(t, tours) !== "Cancelled");
  const variants = await variantModel.find({ _id: { $in: variantIds } }).select("name").lean();
  const vName = new Map(variants.map((v) => [String(v._id), v.name]));

  const ops = [];
  // assignment / trip filter la irukku — $setOnInsert la marupadi poda vendaam
  const base = (a) => ({
    template: a.template._id,
    variant: a.variant,
    variantName: vName.get(String(a.variant)) || "",
    title: a.template.title,
    description: a.template.description || "",
    daysBefore: a.template.daysBefore,
    assignedTo: a.staff,
    status: "pending",
    history: [{ action: "Assigned", at: new Date(), by: a.assignedBy || {} }],
  });

  for (const a of live) {
    if (a.template.type === "manual") {
      if (tripId) continue;
      const remind = remindDatesFor(a.template);
      if (!remind.length) continue;
      ops.push({
        updateOne: {
          filter: { assignment: a._id, trip: null },
          update: { $setOnInsert: { ...base(a), kind: "manual", remindDates: remind, dueDate: remind[remind.length - 1] } },
          upsert: true,
        },
      });
      continue;
    }
    for (const t of trips) {
      if (String(t.variant) !== String(a.variant)) continue;
      const remind = remindDatesFor(a.template, t.tripStartDate);
      if (!remind.length) continue;
      ops.push({
        updateOne: {
          filter: { assignment: a._id, trip: t._id },
          update: {
            $setOnInsert: {
              ...base(a),
              tripCode: t.tripCode,
              tripStartDate: t.tripStartDate,
              kind: a.template.mode === "repeat" ? "repeat" : "once",
              remindDates: remind,
              dueDate: remind[remind.length - 1],
            },
          },
          upsert: true,
        },
      });
    }
  }
  if (!ops.length) return 0;
  try {
    const r = await taskModel.bulkWrite(ops, { ordered: false });
    return r.upsertedCount || 0;
  } catch (e) {
    if (e?.code === 11000 || e?.writeErrors) return 0; // rendu request ore nerathula — duplicate skip
    throw e;
  }
};

// ════════════════════════════════════════════════════════════════
//  STAFF LIST (assign / forward dropdown) — Active staff mattum
// ════════════════════════════════════════════════════════════════
export const listStaffOptions = async (req, res) => {
  try {
    const staff = await staffModel
      .find({ status: { $ne: "Inactive" } })
      .select("fullName employeeId designation department loginEnabled")
      .sort({ fullName: 1 })
      .lean();
    return ok(res, { data: staff.map((s) => ({ ...staffLite(s), loginEnabled: !!s.loginEnabled })) });
  } catch (error) {
    return oops(res, error);
  }
};

// ════════════════════════════════════════════════════════════════
//  1. VARIANTS
// ════════════════════════════════════════════════════════════════
export const listVariants = async (req, res) => {
  try {
    const variants = await variantModel.find({}).sort({ name: 1 }).lean();
    const counts = await tripModel.aggregate([{ $group: { _id: "$variant", n: { $sum: 1 }, last: { $max: "$tripStartDate" } } }]);
    const cMap = new Map(counts.map((c) => [String(c._id), c]));
    return ok(res, {
      data: variants.map((v) => ({ ...v, tripCount: cMap.get(String(v._id))?.n || 0, lastTripDate: cMap.get(String(v._id))?.last || "" })),
    });
  } catch (error) {
    return oops(res, error);
  }
};

export const createVariant = async (req, res) => {
  try {
    const name = clip(req.body.name, 120);
    if (!name) return fail(res, "Please enter the tour name.");
    const dupName = await variantModel.findOne({ name }).collation({ locale: "en", strength: 2 }).lean();
    if (dupName) return fail(res, "A variant with this tour name already exists.");
    const v = await variantModel.create({ name, createdBy: actorOf(req) });
    return ok(res, { message: "Variant created.", data: v });
  } catch (error) {
    if (error?.code === 11000) return fail(res, "This tour name already exists.");
    return oops(res, error);
  }
};

export const updateVariant = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, "Variant not found.", 404);
    const v = await variantModel.findById(req.params.id);
    if (!v) return fail(res, "Variant not found.", 404);
    if (req.body.name !== undefined) {
      const name = clip(req.body.name, 120);
      if (!name) return fail(res, "Please enter the tour name.");
      const dup = await variantModel.findOne({ name, _id: { $ne: v._id } }).collation({ locale: "en", strength: 2 }).lean();
      if (dup) return fail(res, "A variant with this tour name already exists.");
      v.name = name;
    }
    if (req.body.active !== undefined) v.active = !!req.body.active;
    await v.save();
    if (req.body.name !== undefined) {
      await tripModel.updateMany({ variant: v._id }, { $set: { variantName: v.name } });
      await taskModel.updateMany({ variant: v._id }, { $set: { variantName: v.name } });
    }
    return ok(res, { message: "Variant updated.", data: v });
  } catch (error) {
    if (error?.code === 11000) return fail(res, "This tour name or code already exists.");
    return oops(res, error);
  }
};

// ════════════════════════════════════════════════════════════════
//  2. COSTING (ovvoru trip — auto trip code)
//     Mudhal costing: trip code manual (e.g. AV012). Apram ellaam auto.
//     Kadaisi trip oda linked tour:
//       Booking closed / Available / Unavailable / innum link aagala → adutha number (AV013)
//       Cancelled → adhe number + letter (AV012A, AV012B …)
//       "Skip serial" → eppovum adutha number
// ════════════════════════════════════════════════════════════════
const MANUAL_CODE = /^([A-Z]{1,6})(\d{1,4})?$/; // "AV012" or "AV" (→ 001)

const computeNextCode = async (variant, skip) => {
  if (!variant.code) return { needsManual: true };
  const trips = await tripModel.find({ variant: variant._id }).select("serial suffix tripCode tour").lean();
  const tours = await toursFor(trips);
  const withStatus = trips.map((t) => ({ ...t, status: statusOf(t, tours) }));
  const n = nextTripNumber(withStatus, { skip });
  const normal = nextTripNumber(withStatus, { skip: false });
  const last = withStatus.length
    ? withStatus.slice().sort((a, b) => a.serial - b.serial || String(a.suffix).length - String(b.suffix).length || String(a.suffix).localeCompare(String(b.suffix))).pop()
    : null;
  return {
    needsManual: false,
    tripCode: formatTripCode(variant.code, n.serial, n.suffix),
    serial: n.serial,
    suffix: n.suffix,
    normalCode: formatTripCode(variant.code, normal.serial, normal.suffix),
    skipCode: formatTripCode(variant.code, nextTripNumber(withStatus, { skip: true }).serial, ""),
    lastTrip: last ? { tripCode: last.tripCode, status: last.status } : null,
  };
};

export const nextTripCode = async (req, res) => {
  try {
    const { variantId } = req.query;
    if (!isId(variantId)) return fail(res, "Please select a variant.");
    const variant = await variantModel.findById(variantId).lean();
    if (!variant) return fail(res, "Variant not found.", 404);
    const out = await computeNextCode(variant, req.query.skip === "1");
    return ok(res, { data: out });
  } catch (error) {
    return oops(res, error);
  }
};

export const listTrips = async (req, res) => {
  try {
    const q = {};
    if (isId(req.query.variantId)) q.variant = req.query.variantId;
    if (isDay(req.query.from)) q.tripStartDate = { ...(q.tripStartDate || {}), $gte: req.query.from };
    if (isDay(req.query.to)) q.tripStartDate = { ...(q.tripStartDate || {}), $lte: req.query.to };
    const trips = await tripModel.find(q).select("-history").sort({ tripStartDate: 1, tripCode: 1 }).limit(2000).lean();
    const tours = await toursFor(trips);
    let data = trips.map((t) => ({ ...t, status: statusOf(t, tours) }));
    if (req.query.status) data = data.filter((t) => t.status === req.query.status);
    return ok(res, { data });
  } catch (error) {
    return oops(res, error);
  }
};

// Add Tour page dropdown — innum tour create pannaadha costings
export const listCostingsForTour = async (req, res) => {
  try {
    return ok(res, { data: await freeCostings() });
  } catch (error) {
    return oops(res, error);
  }
};

export const createTrip = async (req, res) => {
  try {
    const { variantId, tripStartDate, vendorStartDate } = req.body;
    const skip = !!req.body.skipSerial;
    if (!isId(variantId)) return fail(res, "Please select a variant.");
    if (!isDay(tripStartDate)) return fail(res, "Please select the trip start date.");
    if (vendorStartDate && !isDay(vendorStartDate)) return fail(res, "Please select a valid vendor start date.");
    let variant = await variantModel.findById(variantId).lean();
    if (!variant) return fail(res, "Variant not found.", 404);
    if (!variant.active) return fail(res, "This variant is inactive.");

    // ── Mudhal costing: trip code manual ──
    if (!variant.code) {
      const typed = clip(req.body.manualCode, 12).toUpperCase().replace(/\s+/g, "");
      const m = MANUAL_CODE.exec(typed);
      if (!m) return fail(res, "Please enter the first trip code, e.g. AV001 (letters, then the number).");
      const code = m[1];
      const serial = m[2] ? parseInt(m[2], 10) : 1;
      if (serial < 1) return fail(res, "The trip number must be 1 or more.");
      const used = await variantModel.findOne({ code, _id: { $ne: variant._id } }).lean();
      if (used) return fail(res, `Code ${code} is already used for "${used.name}".`);
      const tripCode = formatTripCode(code, serial, "");
      if (await tripModel.exists({ tripCode })) return fail(res, `Trip code ${tripCode} already exists.`);
      try {
        const set = await variantModel.updateOne({ _id: variant._id, code: { $exists: false } }, { $set: { code } });
        if (!set.modifiedCount) return fail(res, "The trip code for this variant was just set by someone else. Please refresh.");
      } catch (e) {
        if (e?.code === 11000) return fail(res, `Code ${code} is already used.`);
        throw e;
      }
      const trip = await tripModel.create({
        variant: variant._id,
        variantName: variant.name,
        code,
        serial,
        suffix: "",
        tripCode,
        tripStartDate,
        vendorStartDate: vendorStartDate || undefined,
        manualCode: true,
        createdBy: actorOf(req),
        history: [hist(req, "Created", { to: tripCode, note: "First trip code entered manually" })],
      });
      await syncTasks({ variantId: variant._id, tripId: trip._id });
      return ok(res, { message: `Costing ${trip.tripCode} created.`, data: trip });
    }

    // ── Apram: auto. Rendu per ore nerathula create pannaa duplicate code varaama — retry ──
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const next = await computeNextCode(variant, skip);
      try {
        const trip = await tripModel.create({
          variant: variant._id,
          variantName: variant.name,
          code: variant.code,
          serial: next.serial,
          suffix: next.suffix,
          tripCode: next.tripCode,
          tripStartDate,
          vendorStartDate: vendorStartDate || undefined,
          skippedSerial: skip && next.tripCode !== next.normalCode,
          createdBy: actorOf(req),
          history: [hist(req, "Created", { to: next.tripCode, note: skip && next.tripCode !== next.normalCode ? `Serial skipped (instead of ${next.normalCode})` : "" })],
        });
        await syncTasks({ variantId: variant._id, tripId: trip._id });
        return ok(res, { message: `Costing ${trip.tripCode} created.`, data: trip });
      } catch (e) {
        if (e?.code !== 11000) throw e;
        variant = await variantModel.findById(variantId).lean();
      }
    }
    return fail(res, "Could not create the trip code. Please try again.");
  } catch (error) {
    return oops(res, error);
  }
};

// Dates maathradhu (tour link → Add Tour page la costing select pannum podhu thaanaa aagum)
export const updateTrip = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, "Costing not found.", 404);
    const trip = await tripModel.findById(req.params.id);
    if (!trip) return fail(res, "Costing not found.", 404);
    const { tripStartDate, vendorStartDate } = req.body;
    const prevStart = trip.tripStartDate;

    if (tripStartDate !== undefined) {
      if (!isDay(tripStartDate)) return fail(res, "Please select a valid trip start date.");
      if (tripStartDate !== prevStart) {
        trip.history.push(hist(req, "Start date changed", { from: prevStart, to: tripStartDate }));
        trip.tripStartDate = tripStartDate;
      }
    }
    if (vendorStartDate !== undefined) {
      if (vendorStartDate && !isDay(vendorStartDate)) return fail(res, "Please select a valid vendor start date.");
      if ((vendorStartDate || "") !== (trip.vendorStartDate || "")) {
        trip.history.push(hist(req, "Vendor start date changed", { from: trip.vendorStartDate || "", to: vendorStartDate || "" }));
        trip.vendorStartDate = vendorStartDate || undefined;
      }
    }
    await trip.save();

    // Trip date maarina → pending tasks oda remind date um maarum (ETA approve aanadhu thavira)
    if (trip.tripStartDate !== prevStart) {
      const tasks = await taskModel.find({ trip: trip._id, status: "pending", etaChanged: false }).populate("template");
      for (const t of tasks) {
        if (!t.template) continue;
        const remind = remindDatesFor(t.template, trip.tripStartDate);
        t.remindDates = remind;
        t.dueDate = remind[remind.length - 1];
        t.tripStartDate = trip.tripStartDate;
        t.history.push(hist(req, "Trip date changed", { from: prevStart, to: trip.tripStartDate }));
        await t.save();
      }
      await taskModel.updateMany({ trip: trip._id }, { $set: { tripStartDate: trip.tripStartDate } });
      // Link aana tour la um "Trip Start Date" (tourModel.lastBookingDate) update — adhu mattum
      if (trip.tour) await tourModel.updateOne({ _id: trip.tour, costing: trip._id }, { $set: { lastBookingDate: new Date(trip.tripStartDate) } });
    }
    await syncTasks({ variantId: trip.variant, tripId: trip._id });
    const tours = await toursFor([trip]);
    return ok(res, { message: "Costing updated.", data: { ...trip.toObject(), status: statusOf(trip, tours) } });
  } catch (error) {
    return oops(res, error);
  }
};

// ════════════════════════════════════════════════════════════════
//  3a. TASK TEMPLATES (manual / auto once / auto repeat)
// ════════════════════════════════════════════════════════════════
const readTemplateBody = (body) => {
  const title = clip(body.title, 150);
  const description = clip(body.description, 1000);
  const type = body.type === "manual" ? "manual" : body.type === "auto" ? "auto" : "";
  if (!title) return { error: "Please enter the task title." };
  if (!type) return { error: "Please choose Manual or Auto." };
  if (type === "manual") {
    if (!isDay(body.manualDate)) return { error: "Please select the task date." };
    return { data: { title, description, type, mode: "", daysBefore: null, manualDate: body.manualDate } };
  }
  const mode = body.mode === "repeat" ? "repeat" : "once";
  const days = Number(body.daysBefore);
  if (!Number.isInteger(days) || days < 0 || days > 365) return { error: "Days before trip must be a whole number from 0 to 365." };
  return { data: { title, description, type, mode, daysBefore: days, manualDate: undefined } };
};

export const listTemplates = async (req, res) => {
  try {
    const q = req.query.all === "1" ? {} : { active: true };
    const list = await taskTemplateModel.find(q).sort({ type: 1, daysBefore: -1, title: 1 }).lean();
    return ok(res, { data: list.map((t) => ({ ...t, rule: ruleText(t) })) });
  } catch (error) {
    return oops(res, error);
  }
};

export const createTemplate = async (req, res) => {
  try {
    const { error, data } = readTemplateBody(req.body);
    if (error) return fail(res, error);
    const t = await taskTemplateModel.create({ ...data, createdBy: actorOf(req) });
    return ok(res, { message: "Task created.", data: { ...t.toObject(), rule: ruleText(t) } });
  } catch (error) {
    return oops(res, error);
  }
};

// Edit: ini varra pudhu tasks ku mattum. Already create aana staff tasks maaraadhu.
export const updateTemplate = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, "Task not found.", 404);
    const t = await taskTemplateModel.findById(req.params.id);
    if (!t) return fail(res, "Task not found.", 404);
    if (req.body.active !== undefined && Object.keys(req.body).length === 1) {
      t.active = !!req.body.active;
    } else {
      const { error, data } = readTemplateBody({ ...t.toObject(), ...req.body });
      if (error) return fail(res, error);
      Object.assign(t, data);
      if (req.body.active !== undefined) t.active = !!req.body.active;
    }
    await t.save();
    // Title / description maarina → innum mudikkaadha tasks la um maathu
    await taskModel.updateMany({ template: t._id, status: "pending" }, { $set: { title: t.title, description: t.description } });
    return ok(res, { message: "Task updated.", data: { ...t.toObject(), rule: ruleText(t) } });
  } catch (error) {
    return oops(res, error);
  }
};

// ════════════════════════════════════════════════════════════════
//  3b. ASSIGN — variant + tasks (checkbox) + staff (multiple)
// ════════════════════════════════════════════════════════════════
export const listAssignments = async (req, res) => {
  try {
    const q = { active: true };
    if (isId(req.query.variantId)) q.variant = req.query.variantId;
    const list = await assignmentModel
      .find(q)
      .populate("template", "title type mode daysBefore manualDate active")
      .populate("staff", "fullName employeeId designation status")
      .populate("variant", "name code")
      .sort({ createdAt: -1 })
      .lean();
    return ok(res, {
      data: list
        .filter((a) => a.template && a.staff)
        .map((a) => ({ ...a, template: { ...a.template, rule: ruleText(a.template) }, staff: staffLite(a.staff) })),
    });
  } catch (error) {
    return oops(res, error);
  }
};

export const assignTasks = async (req, res) => {
  try {
    const { variantId } = req.body;
    const templateIds = [...new Set((req.body.templateIds || []).filter(isId).map(String))];
    const staffIds = [...new Set((req.body.staffIds || []).filter(isId).map(String))];
    if (!isId(variantId)) return fail(res, "Please select a variant.");
    if (!templateIds.length) return fail(res, "Please tick at least one task.");
    if (!staffIds.length) return fail(res, "Please select at least one employee.");
    const [variant, templates, staff] = await Promise.all([
      variantModel.findById(variantId).lean(),
      taskTemplateModel.find({ _id: { $in: templateIds }, active: true }).select("_id").lean(),
      staffModel.find({ _id: { $in: staffIds }, status: { $ne: "Inactive" } }).select("_id").lean(),
    ]);
    if (!variant) return fail(res, "Variant not found.", 404);
    if (!templates.length) return fail(res, "Selected tasks are not available.");
    if (!staff.length) return fail(res, "Selected employees are not active.");

    const by = actorOf(req);
    const ops = [];
    templates.forEach((t) =>
      staff.forEach((s) =>
        ops.push({
          updateOne: {
            filter: { variant: variant._id, template: t._id, staff: s._id },
            update: { $set: { active: true, assignedBy: by } },
            upsert: true,
          },
        }),
      ),
    );
    await assignmentModel.bulkWrite(ops, { ordered: false });
    // Munnaadi remove panni marupadi assign pannaa — andha pazhaya tasks thirumba varum
    const asgIds = await assignmentModel
      .find({ variant: variant._id, template: { $in: templates.map((t) => t._id) }, staff: { $in: staff.map((s) => s._id) } })
      .distinct("_id");
    await taskModel.updateMany(
      { assignment: { $in: asgIds }, status: "cancelled", cancelReason: "assignment" },
      { $set: { status: "pending", cancelReason: "" }, $push: { history: hist(req, "Assigned again") } },
    );
    const created = await syncTasks({ variantId: variant._id });
    return ok(res, {
      message: `Assigned ${templates.length} task(s) to ${staff.length} employee(s).`,
      created,
    });
  } catch (error) {
    return oops(res, error);
  }
};

// Assign remove: ini pudhu trips ku varaadhu. Innum mudikkaadha tasks um poagum (completed apdiye irukkum).
export const removeAssignment = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, "Assignment not found.", 404);
    const a = await assignmentModel.findById(req.params.id);
    if (!a) return fail(res, "Assignment not found.", 404);
    a.active = false;
    await a.save();
    const r = await taskModel.updateMany(
      { assignment: a._id, status: "pending" },
      { $set: { status: "cancelled", cancelReason: "assignment" }, $push: { history: hist(req, "Assignment removed") } },
    );
    return ok(res, { message: "Assignment removed.", removedTasks: r.modifiedCount || 0 });
  } catch (error) {
    return oops(res, error);
  }
};

// Admin view: ellaa staff tasks (filter: variant / staff / status / date)
export const listAllTasks = async (req, res) => {
  try {
    await syncTasks({});
    const q = {};
    if (isId(req.query.variantId)) q.variant = req.query.variantId;
    if (isId(req.query.staffId)) q.assignedTo = req.query.staffId;
    if (["pending", "completed"].includes(req.query.status)) q.status = req.query.status;
    else q.status = { $in: ["pending", "completed"] };
    if (isDay(req.query.from)) q.dueDate = { ...(q.dueDate || {}), $gte: req.query.from };
    if (isDay(req.query.to)) q.dueDate = { ...(q.dueDate || {}), $lte: req.query.to };
    const list = await taskModel.find(q).populate("assignedTo", "fullName employeeId").sort({ dueDate: 1 }).limit(3000).lean();
    return ok(res, { data: list.map((t) => ({ ...t, assignedTo: staffLite(t.assignedTo) })) });
  } catch (error) {
    return oops(res, error);
  }
};

// ════════════════════════════════════════════════════════════════
//  4. MY TASKS (staff login — stoken)
// ════════════════════════════════════════════════════════════════
const myTaskOr404 = async (req, res) => {
  if (!isId(req.params.id)) {
    fail(res, "Task not found.", 404);
    return null;
  }
  const task = await taskModel.findOne({ _id: req.params.id, assignedTo: req.staff._id });
  if (!task) {
    fail(res, "Task not found.", 404);
    return null;
  }
  return task;
};

export const myTasks = async (req, res) => {
  try {
    await syncTasks({ staffId: req.staff._id });
    const tasks = await taskModel
      .find({ assignedTo: req.staff._id, status: { $in: ["pending", "completed"] } })
      .select("-history")
      .sort({ dueDate: 1, tripStartDate: 1 })
      .lean();
    const pendingReq = await requestModel
      .find({ task: { $in: tasks.map((t) => t._id) }, status: "pending" })
      .populate("toStaff", "fullName employeeId")
      .lean();
    const rMap = new Map(pendingReq.map((r) => [String(r.task), { _id: r._id, type: r.type, newDate: r.newDate, toStaff: staffLite(r.toStaff), reason: r.reason, createdAt: r.createdAt }]));
    // Kadaisi reject aana request — staff ku theriyanum
    const lastDecided = await requestModel
      .find({ task: { $in: tasks.map((t) => t._id) }, requestedBy: req.staff._id, status: { $ne: "pending" } })
      .sort({ decidedAt: -1 })
      .lean();
    const dMap = new Map();
    lastDecided.forEach((r) => {
      if (!dMap.has(String(r.task))) dMap.set(String(r.task), { type: r.type, status: r.status, note: r.decisionNote, at: r.decidedAt });
    });
    return ok(res, {
      today: todayIST(),
      data: tasks.map((t) => ({ ...t, pendingRequest: rMap.get(String(t._id)) || null, lastDecision: dMap.get(String(t._id)) || null })),
    });
  } catch (error) {
    return oops(res, error);
  }
};

export const myTaskHistory = async (req, res) => {
  try {
    const task = await myTaskOr404(req, res);
    if (!task) return null;
    return ok(res, { data: task.history || [] });
  } catch (error) {
    return oops(res, error);
  }
};

export const completeMyTask = async (req, res) => {
  try {
    const task = await myTaskOr404(req, res);
    if (!task) return null;
    if (task.status !== "pending") return fail(res, "This task is not pending.");
    task.status = "completed";
    task.completedAt = new Date();
    task.completedBy = actorOf(req);
    task.history.push(hist(req, "Marked complete", { note: clip(req.body.note, 300) }));
    await task.save();
    return ok(res, { message: "Task marked as complete." });
  } catch (error) {
    return oops(res, error);
  }
};

export const reopenMyTask = async (req, res) => {
  try {
    const task = await myTaskOr404(req, res);
    if (!task) return null;
    if (task.status !== "completed") return fail(res, "Only completed tasks can be reopened.");
    task.status = "pending";
    task.completedAt = null;
    task.completedBy = null;
    task.history.push(hist(req, "Reopened", { note: clip(req.body.note, 300) }));
    await task.save();
    return ok(res, { message: "Task moved back to pending." });
  } catch (error) {
    return oops(res, error);
  }
};

export const requestEta = async (req, res) => {
  try {
    const task = await myTaskOr404(req, res);
    if (!task) return null;
    if (task.status !== "pending") return fail(res, "Only pending tasks can be extended.");
    const { newDate } = req.body;
    const reason = clip(req.body.reason, 500);
    if (!isDay(newDate)) return fail(res, "Please select the new date.");
    if (newDate < todayIST()) return fail(res, "The new date cannot be in the past.");
    if (newDate === task.dueDate) return fail(res, "The new date is the same as the current date.");
    if (!reason) return fail(res, "Please enter the reason.");
    if (await requestModel.exists({ task: task._id, status: "pending" })) return fail(res, "A request for this task is already waiting for approval.");
    await requestModel.create({ task: task._id, type: "eta", requestedBy: req.staff._id, newDate, reason });
    task.history.push(hist(req, "ETA requested", { from: task.dueDate, to: newDate, note: reason }));
    await task.save();
    return ok(res, { message: "ETA request sent for approval." });
  } catch (error) {
    return oops(res, error);
  }
};

export const requestForward = async (req, res) => {
  try {
    const task = await myTaskOr404(req, res);
    if (!task) return null;
    if (task.status !== "pending") return fail(res, "Only pending tasks can be forwarded.");
    const { toStaffId } = req.body;
    const reason = clip(req.body.reason, 500);
    if (!isId(toStaffId)) return fail(res, "Please select the employee.");
    if (String(toStaffId) === String(req.staff._id)) return fail(res, "You cannot forward a task to yourself.");
    if (!reason) return fail(res, "Please enter the reason.");
    const to = await staffModel.findOne({ _id: toStaffId, status: { $ne: "Inactive" } }).select("fullName employeeId").lean();
    if (!to) return fail(res, "Selected employee is not active.");
    if (await requestModel.exists({ task: task._id, status: "pending" })) return fail(res, "A request for this task is already waiting for approval.");
    await requestModel.create({ task: task._id, type: "forward", requestedBy: req.staff._id, toStaff: to._id, reason });
    task.history.push(hist(req, "Forward requested", { to: `${to.fullName} (${to.employeeId || ""})`, note: reason }));
    await task.save();
    return ok(res, { message: "Forward request sent for approval." });
  } catch (error) {
    return oops(res, error);
  }
};

// Staff thaane pending request-a cancel pannalaam
export const cancelMyRequest = async (req, res) => {
  try {
    if (!isId(req.params.requestId)) return fail(res, "Request not found.", 404);
    const r = await requestModel.findOne({ _id: req.params.requestId, requestedBy: req.staff._id, status: "pending" });
    if (!r) return fail(res, "Request not found.", 404);
    await requestModel.deleteOne({ _id: r._id });
    await taskModel.updateOne({ _id: r.task }, { $push: { history: hist(req, r.type === "eta" ? "ETA request withdrawn" : "Forward request withdrawn") } });
    return ok(res, { message: "Request withdrawn." });
  } catch (error) {
    return oops(res, error);
  }
};

// ════════════════════════════════════════════════════════════════
//  5. REQUESTS — admin team approve / reject
// ════════════════════════════════════════════════════════════════
export const listRequests = async (req, res) => {
  try {
    const q = {};
    if (["pending", "approved", "rejected"].includes(req.query.status)) q.status = req.query.status;
    if (["eta", "forward"].includes(req.query.type)) q.type = req.query.type;
    const list = await requestModel
      .find(q)
      .populate("task", "title tripCode tripStartDate variantName dueDate remindDates status kind")
      .populate("requestedBy", "fullName employeeId designation")
      .populate("toStaff", "fullName employeeId designation")
      .sort({ createdAt: -1 })
      .limit(1000)
      .lean();
    const counts = await requestModel.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]);
    return ok(res, {
      counts: Object.fromEntries(counts.map((c) => [c._id, c.n])),
      data: list.map((r) => ({ ...r, requestedBy: staffLite(r.requestedBy), toStaff: staffLite(r.toStaff) })),
    });
  } catch (error) {
    return oops(res, error);
  }
};

export const decideRequest = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, "Request not found.", 404);
    const decision = req.params.decision === "approve" ? "approved" : req.params.decision === "reject" ? "rejected" : "";
    if (!decision) return fail(res, "Invalid action.");
    const note = clip(req.body.note, 500);
    // Ore request ah rendu per approve panna koodaadhu — pending ah irundha mattum
    const r = await requestModel.findOneAndUpdate(
      { _id: req.params.id, status: "pending" },
      { $set: { status: decision, decidedBy: actorOf(req), decidedAt: new Date(), decisionNote: note } },
      { new: true },
    );
    if (!r) return fail(res, "This request is already decided or not found.");
    const task = await taskModel.findById(r.task);
    if (!task) return ok(res, { message: `Request ${decision}.` });

    if (decision === "rejected") {
      task.history.push(hist(req, r.type === "eta" ? "ETA rejected" : "Forward rejected", { note }));
      await task.save();
      return ok(res, { message: "Request rejected." });
    }
    if (r.type === "eta") {
      const from = task.dueDate;
      task.dueDate = r.newDate;
      task.remindDates = [r.newDate];
      task.etaChanged = true;
      task.history.push(hist(req, "ETA approved", { from, to: r.newDate, note }));
    } else {
      const to = await staffModel.findById(r.toStaff).select("fullName employeeId status").lean();
      if (!to || to.status === "Inactive") {
        await requestModel.updateOne({ _id: r._id }, { $set: { status: "pending", decidedBy: null, decidedAt: null, decisionNote: "" } });
        return fail(res, "The employee to forward to is no longer active. Please reject this request.");
      }
      const prev = await staffModel.findById(task.assignedTo).select("fullName employeeId").lean();
      task.assignedTo = to._id;
      task.history.push(
        hist(req, "Forward approved", {
          from: prev ? `${prev.fullName} (${prev.employeeId || ""})` : "",
          to: `${to.fullName} (${to.employeeId || ""})`,
          note,
        }),
      );
    }
    await task.save();
    return ok(res, { message: "Request approved." });
  } catch (error) {
    return oops(res, error);
  }
};