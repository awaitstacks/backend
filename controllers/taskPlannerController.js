// // // // // controllers/taskPlannerController.js
// // // // // 1. Variant (standard tour name)  2. Costing (trip start / vendor start / auto trip code)
// // // // // 3. Task Scheduler (manual / auto once / auto repeat → assign → My Tasks → ETA / Forward requests)
// // // // // Routes: routes/taskPlannerRoute.js  →  /api/task-planner/...
// // // // // PUDHU collections mattum. Staff READ mattum. Costing la irundhu create aana tour oda lastBookingDate (Trip Start Date) mattum update.
// // // // import mongoose from "mongoose";
// // // // import staffModel from "../models/staffProfileModel.js";
// // // // import tourModel from "../models/tourModel.js"; // linked tour oda status + trip start date sync
// // // // import { freeCostings } from "../utils/tourCostingLink.js";
// // // // import variantModel from "../models/tourVariantModel.js";
// // // // import tripModel from "../models/tourCostingModel.js"; // costing = ovvoru trip
// // // // import { taskTemplateModel, assignmentModel, taskModel, requestModel } from "../models/taskSchedulerModel.js";
// // // // import {
// // // //   todayIST,
// // // //   isDay,
// // // //   addDays,
// // // //   nextTripNumber,
// // // //   formatTripCode,
// // // //   tripTitle,
// // // //   remindDatesFor,
// // // //   ruleText,
// // // //   dayOf,
// // // //   isRepeat,
// // // //   occursOn,
// // // //   occurrencesBetween,
// // // //   nextOccurrence,
// // // // } from "../utils/taskPlannerLogic.js";

// // // // // ─── helpers ───
// // // // const ok = (res, body = {}) => res.status(200).json({ success: true, ...body });
// // // // const fail = (res, message, code = 400) => res.status(code).json({ success: false, message });
// // // // const oops = (res, error) => {
// // // //   console.error("[taskPlanner]", error);
// // // //   return res.status(500).json({ success: false, message: "Something went wrong. Please try again." });
// // // // };
// // // // const isId = (v) => mongoose.isValidObjectId(String(v || ""));
// // // // const clip = (v, n = 500) => String(v ?? "").trim().slice(0, n);

// // // // // Yaar pannaanga — Admin (atoken) / Tour Admin (ttoken) / staff (stoken)
// // // // const actorOf = (req) =>
// // // //   req.userType === "staff" && req.staff
// // // //     ? { type: "staff", id: String(req.staff._id), name: req.staff.fullName || "", employeeId: req.staff.employeeId || "" }
// // // //     : req.headers?.atoken
// // // //       ? { type: "admin", id: "", name: "Admin", employeeId: "" }
// // // //       : { type: "tourAdmin", id: "", name: "Tour Admin", employeeId: "" };

// // // // const hist = (req, action, extra = {}) => ({ action, at: new Date(), by: actorOf(req), ...extra });
// // // // // Reopen yaar pannadhu — andha staff thaane na "Self", illana login name (Admin / Tour Admin / admin staff peyar)
// // // // const reopenerName = (reo, assigneeId) =>
// // // //   !reo?.by ? "" : reo.by.type === "staff" && reo.by.id && String(reo.by.id) === String(assigneeId || "") ? "Self" : reo.by.name || "";

// // // // // ─── Linked tour status (tourModel: available / bookingClosed / tripCancelled) ───
// // // // const toursFor = async (costings) => {
// // // //   const ids = [...new Set(costings.filter((c) => c.tour).map((c) => String(c.tour)))];
// // // //   if (!ids.length) return new Map();
// // // //   const tours = await tourModel.find({ _id: { $in: ids } }).select("title available bookingClosed tripCancelled").lean();
// // // //   return new Map(tours.map((t) => [String(t._id), t]));
// // // // };
// // // // //  Cancelled / Booking Closed / Available / Unavailable / Not linked (tour innum create aagala)
// // // // export const statusOf = (costing, tours) => {
// // // //   if (!costing.tour) return "Not linked";
// // // //   const t = tours.get(String(costing.tour));
// // // //   if (!t) return "Tour deleted";
// // // //   if (t.tripCancelled === true) return "Cancelled";
// // // //   if (t.bookingClosed === true) return "Booking Closed";
// // // //   return t.available === false ? "Unavailable" : "Available";
// // // // };

// // // // const staffLite = (s) => (s ? { _id: s._id, fullName: s.fullName || "", employeeId: s.employeeId || "", designation: s.designation || "" } : null);

// // // // // ════════════════════════════════════════════════════════════════
// // // // //  Auto task create: assignment + trip → staff ku task (illana mattum)
// // // // //  My Tasks open / assign / trip create aagum bodhu run aagum.
// // // // // ════════════════════════════════════════════════════════════════
// // // // const SYNC_PAST_DAYS = 60; // 60 naal munnaadi start aana trips varaikkum
// // // // const REPEAT_PAST_DAYS = 31; // Occurrence task: miss aana pazhaya thadavaigal — max 31 naal munnaadi varaikkum

// // // // // Pazhaya unique index {assignment, trip} → {assignment, trip, occurrence}. Data maaraadhu; index mattum.
// // // // // Mudhalla pudhusa create (pazhaya data ellaam unique dhaan), apram pazhaiyadha drop. Ore oru thadavai run aagum.
// // // // let taskIndexReady = null;
// // // // export const ensureTaskIndexes = () => {
// // // //   if (!taskIndexReady) {
// // // //     taskIndexReady = (async () => {
// // // //       const col = taskModel.collection;
// // // //       await col.createIndex({ assignment: 1, trip: 1, occurrence: 1 }, { unique: true });
// // // //       const list = await col.indexes().catch(() => []);
// // // //       if (list.some((i) => i.name === "assignment_1_trip_1")) await col.dropIndex("assignment_1_trip_1");
// // // //     })().catch((e) => {
// // // //       taskIndexReady = null;
// // // //       console.error("Task index update failed:", e?.message || e);
// // // //     });
// // // //   }
// // // //   return taskIndexReady;
// // // // };

// // // // // Occurrence task — ore thadavai (date d) ku task document
// // // // const repeatDoc = (a, t, d) => ({
// // // //   template: t._id,
// // // //   variant: null,
// // // //   variantName: "",
// // // //   title: t.title,
// // // //   description: t.description || "",
// // // //   daysBefore: null,
// // // //   assignedTo: a.staff?._id || a.staff,
// // // //   status: "pending",
// // // //   history: [{ action: "Assigned", at: new Date(), by: a.assignedBy || {} }],
// // // //   tripCode: "",
// // // //   tripStartDate: "",
// // // //   vendorStartDate: "",
// // // //   baseOn: "trip",
// // // //   kind: "manual",
// // // //   repeatEvery: t.repeatEvery,
// // // //   remindDates: [d],
// // // //   dueDate: d,
// // // // });

// // // // // Occurrence task: indha assignment ku inniku varaikkum ulla thadavaigal + adutha oru thadavai (staff ku munnaadiye theriyum)
// // // // const repeatOps = (a) => {
// // // //   const t = a.template;
// // // //   const today = todayIST();
// // // //   let from = t.manualDate || today;
// // // //   const since = a.since || dayOf(a.createdAt || Date.now());
// // // //   if (since > from) from = since;
// // // //   if (t.resumedAt && dayOf(t.resumedAt) > from) from = dayOf(t.resumedAt);
// // // //   if (addDays(today, -REPEAT_PAST_DAYS) > from) from = addDays(today, -REPEAT_PAST_DAYS);
// // // //   const next = nextOccurrence(t, today); // inniku / apram vara mudhal thadavai (since adhukku apram na — innum onnum illa)
// // // //   let to = next || today;
// // // //   if (t.manualEndDate && to > t.manualEndDate) to = t.manualEndDate;
// // // //   return occurrencesBetween(t, from, to, 40).map((d) => ({
// // // //     updateOne: {
// // // //       filter: { assignment: a._id, trip: null, occurrence: d },
// // // //       update: { $setOnInsert: repeatDoc(a, t, d) },
// // // //       upsert: true,
// // // //     },
// // // //   }));
// // // // };

// // // // export const syncTasks = async ({ staffId, variantId, tripId } = {}) => {
// // // //   await ensureTaskIndexes();
// // // //   // Assign ellaam TRIP wise — ovvoru assignment ku oru task
// // // //   const aQuery = { active: true };
// // // //   if (staffId) aQuery.staff = staffId;
// // // //   if (variantId) aQuery.variant = variantId;
// // // //   if (tripId) aQuery.trip = tripId;
// // // //   const assignments = await assignmentModel.find(aQuery).populate("template").lean();
// // // //   const live = assignments.filter((a) => a.template && a.template.active && (a.trip || a.template.type === "manual"));
// // // //   if (!live.length) return 0;

// // // //   const tripIds = [...new Set(live.filter((a) => a.trip).map((a) => String(a.trip)))];
// // // //   const allTrips = await tripModel.find({ _id: { $in: tripIds }, tripStartDate: { $gte: addDays(todayIST(), -SYNC_PAST_DAYS) } }).lean();
// // // //   // Linked tour cancel aanaa → andha trip oda pending tasks maraiyum; marupadi reopen aanaa thirumba varum
// // // //   const tours = await toursFor(allTrips);
// // // //   const cancelledIds = allTrips.filter((t) => statusOf(t, tours) === "Cancelled").map((t) => t._id);
// // // //   const liveIds = allTrips.filter((t) => statusOf(t, tours) !== "Cancelled").map((t) => t._id);
// // // //   const sys = { action: "", at: new Date(), by: { type: "system", name: "System" } };
// // // //   if (cancelledIds.length) {
// // // //     await taskModel.updateMany(
// // // //       { trip: { $in: cancelledIds }, status: "pending" },
// // // //       { $set: { status: "cancelled", cancelReason: "trip" }, $push: { history: { ...sys, action: "Trip cancelled" } } },
// // // //     );
// // // //   }
// // // //   if (liveIds.length) {
// // // //     await taskModel.updateMany(
// // // //       { trip: { $in: liveIds }, status: "cancelled", cancelReason: "trip" },
// // // //       { $set: { status: "pending", cancelReason: "" }, $push: { history: { ...sys, action: "Trip reopened" } } },
// // // //     );
// // // //   }
// // // //   const tripMap = new Map(allTrips.filter((t) => statusOf(t, tours) !== "Cancelled").map((t) => [String(t._id), t]));
// // // //   // Pazhaya tasks la vendor date illana / maarirundha — copy mattum (remind date thodaadhu)
// // // //   if (allTrips.length) {
// // // //     await taskModel.bulkWrite(
// // // //       allTrips.map((t) => ({
// // // //         updateMany: { filter: { trip: t._id, vendorStartDate: { $ne: t.vendorStartDate || "" } }, update: { $set: { vendorStartDate: t.vendorStartDate || "" } } },
// // // //       })),
// // // //       { ordered: false },
// // // //     );
// // // //   }

// // // //   // Occurrence task: Inactive aana staff ku (velaiya vittu poitaanga) pudhu thadavaigal varaadhu
// // // //   const repStaff = [...new Set(live.filter((a) => isRepeat(a.template)).map((a) => String(a.staff)))];
// // // //   const inactive = new Set(
// // // //     repStaff.length ? (await staffModel.find({ _id: { $in: repStaff }, status: "Inactive" }).select("_id").lean()).map((x) => String(x._id)) : [],
// // // //   );
// // // //   const ops = [];
// // // //   for (const a of live) {
// // // //     // Occurrence basis (ovvoru vaaram / maasam) — trip illa; ovvoru thadavaiyum thani task
// // // //     if (isRepeat(a.template)) {
// // // //       if (!a.trip && !inactive.has(String(a.staff))) ops.push(...repeatOps(a));
// // // //       continue;
// // // //     }
// // // //     // Trip illaadha manual task — trip details illaama
// // // //     const t = a.trip ? tripMap.get(String(a.trip)) : { _id: null, variantName: "", tripCode: "", tripStartDate: "", vendorStartDate: "" };
// // // //     if (!t) continue;
// // // //     const remind = remindDatesFor(a.template, t.tripStartDate, t.vendorStartDate);
// // // //     if (!remind.length) continue;
// // // //     ops.push({
// // // //       updateOne: {
// // // //         filter: { assignment: a._id, trip: t._id, occurrence: null },
// // // //         update: {
// // // //           $setOnInsert: {
// // // //             template: a.template._id,
// // // //             variant: a.variant,
// // // //             variantName: t.variantName || "",
// // // //             title: a.template.title,
// // // //             description: a.template.description || "",
// // // //             daysBefore: a.template.daysBefore,
// // // //             assignedTo: a.staff,
// // // //             status: "pending",
// // // //             history: [{ action: "Assigned", at: new Date(), by: a.assignedBy || {} }],
// // // //             tripCode: t.tripCode,
// // // //             tripStartDate: t.tripStartDate,
// // // //             vendorStartDate: t.vendorStartDate || "",
// // // //             baseOn: a.template.type === "manual" ? "trip" : a.template.baseOn || "trip",
// // // //             kind: a.template.type === "manual" ? "manual" : a.template.mode === "repeat" ? "repeat" : "once",
// // // //             remindDates: remind,
// // // //             dueDate: remind[remind.length - 1],
// // // //           },
// // // //         },
// // // //         upsert: true,
// // // //       },
// // // //     });
// // // //   }
// // // //   if (!ops.length) return 0;
// // // //   try {
// // // //     const r = await taskModel.bulkWrite(ops, { ordered: false });
// // // //     return r.upsertedCount || 0;
// // // //   } catch (e) {
// // // //     if (e?.code === 11000 || e?.writeErrors) return 0; // rendu request ore nerathula — duplicate skip
// // // //     throw e;
// // // //   }
// // // // };

// // // // // ════════════════════════════════════════════════════════════════
// // // // //  STAFF LIST (assign / forward dropdown) — Active staff mattum
// // // // // ════════════════════════════════════════════════════════════════
// // // // export const listStaffOptions = async (req, res) => {
// // // //   try {
// // // //     const staff = await staffModel
// // // //       .find({ status: { $ne: "Inactive" } })
// // // //       .select("fullName employeeId designation department loginEnabled")
// // // //       .sort({ fullName: 1 })
// // // //       .lean();
// // // //     return ok(res, { data: staff.map((s) => ({ ...staffLite(s), loginEnabled: !!s.loginEnabled })) });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // // ════════════════════════════════════════════════════════════════
// // // // //  1. VARIANTS
// // // // // ════════════════════════════════════════════════════════════════
// // // // export const listVariants = async (req, res) => {
// // // //   try {
// // // //     const variants = await variantModel.find({}).sort({ name: 1 }).lean();
// // // //     const counts = await tripModel.aggregate([{ $group: { _id: "$variant", n: { $sum: 1 }, last: { $max: "$tripStartDate" } } }]);
// // // //     const cMap = new Map(counts.map((c) => [String(c._id), c]));
// // // //     return ok(res, {
// // // //       data: variants.map((v) => ({ ...v, tripCount: cMap.get(String(v._id))?.n || 0, lastTripDate: cMap.get(String(v._id))?.last || "" })),
// // // //     });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // export const createVariant = async (req, res) => {
// // // //   try {
// // // //     const name = clip(req.body.name, 120).toUpperCase(); // tour name eppovum CAPITAL la save
// // // //     if (!name) return fail(res, "Please enter the tour name.");
// // // //     const dupName = await variantModel.findOne({ name }).collation({ locale: "en", strength: 2 }).lean();
// // // //     if (dupName) return fail(res, "A variant with this tour name already exists.");
// // // //     const v = await variantModel.create({ name, createdBy: actorOf(req) });
// // // //     return ok(res, { message: "Variant created.", data: v });
// // // //   } catch (error) {
// // // //     if (error?.code === 11000) return fail(res, "This tour name already exists.");
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // export const updateVariant = async (req, res) => {
// // // //   try {
// // // //     if (!isId(req.params.id)) return fail(res, "Variant not found.", 404);
// // // //     const v = await variantModel.findById(req.params.id);
// // // //     if (!v) return fail(res, "Variant not found.", 404);
// // // //     if (req.body.name !== undefined) {
// // // //       const name = clip(req.body.name, 120).toUpperCase(); // rename um CAPITAL la
// // // //       if (!name) return fail(res, "Please enter the tour name.");
// // // //       const dup = await variantModel.findOne({ name, _id: { $ne: v._id } }).collation({ locale: "en", strength: 2 }).lean();
// // // //       if (dup) return fail(res, "A variant with this tour name already exists.");
// // // //       v.name = name;
// // // //     }
// // // //     if (req.body.active !== undefined) v.active = !!req.body.active;
// // // //     await v.save();
// // // //     if (req.body.name !== undefined) {
// // // //       await tripModel.updateMany({ variant: v._id }, { $set: { variantName: v.name } });
// // // //       await taskModel.updateMany({ variant: v._id }, { $set: { variantName: v.name } });
// // // //       // Link aana tours title um pudhu peyar la ("NEP03 - NEW NAME DEC 2026")
// // // //       const linked = await tripModel.find({ variant: v._id, tour: { $ne: null } }).select("tour tripStartDate tripCode").lean();
// // // //       if (linked.length) {
// // // //         await tourModel.bulkWrite(
// // // //           linked.map((t) => ({
// // // //             updateOne: { filter: { _id: t.tour, costing: t._id }, update: { $set: { title: tripTitle(v.name, t.tripStartDate, t.tripCode) } } },
// // // //           })),
// // // //           { ordered: false },
// // // //         );
// // // //         await tripModel.bulkWrite(
// // // //           linked.map((t) => ({ updateOne: { filter: { _id: t._id }, update: { $set: { tourTitle: tripTitle(v.name, t.tripStartDate, t.tripCode) } } } })),
// // // //           { ordered: false },
// // // //         );
// // // //       }
// // // //     }
// // // //     return ok(res, { message: "Variant updated.", data: v });
// // // //   } catch (error) {
// // // //     if (error?.code === 11000) return fail(res, "This tour name or code already exists.");
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // // Thappa create panna variant ah delete — costing / task edhuvum illana mattum
// // // // export const deleteVariant = async (req, res) => {
// // // //   try {
// // // //     if (!isId(req.params.id)) return fail(res, "Variant not found.", 404);
// // // //     const v = await variantModel.findById(req.params.id).lean();
// // // //     if (!v) return fail(res, "Variant not found.", 404);
// // // //     const trips = await tripModel.countDocuments({ variant: v._id });
// // // //     if (trips) return fail(res, `"${v.name}" has ${trips} costing${trips === 1 ? "" : "s"}. It can't be deleted. Make it inactive instead.`);
// // // //     const tasks = await taskModel.countDocuments({ variant: v._id });
// // // //     if (tasks) return fail(res, `"${v.name}" has staff tasks. It can't be deleted. Make it inactive instead.`);
// // // //     await assignmentModel.deleteMany({ variant: v._id, trip: null }); // pazhaya variant-wise assignment irundhaa
// // // //     await variantModel.deleteOne({ _id: v._id });
// // // //     return ok(res, { message: `"${v.name}" deleted.` });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // // ════════════════════════════════════════════════════════════════
// // // // //  2. COSTING (ovvoru trip — auto trip code)
// // // // //     Mudhal costing: trip code manual (e.g. AV012). Apram ellaam auto.
// // // // //     Kadaisi trip oda linked tour:
// // // // //       Booking closed / Available / Unavailable / innum link aagala → adutha number (AV013)
// // // // //       Cancelled → adhe number + letter (AV012A, AV012B …)
// // // // //       "Skip serial" → eppovum adutha number
// // // // // ════════════════════════════════════════════════════════════════
// // // // const MANUAL_CODE = /^([A-Z]{1,6})(\d{1,4})?$/; // "AV012" / "NEP01" (type panna digits apdiye) or "AV" (→ 001)

// // // // const NO_TOUR = ["Not linked", "Tour deleted"];
// // // // const blockedMsg = (code) => `Create the tour for ${code} in Add Tour first. Then you can create the next costing.`;

// // // // const computeNextCode = async (variant, skip) => {
// // // //   if (!variant.code) return { needsManual: true };
// // // //   const trips = await tripModel.find({ variant: variant._id }).select("serial suffix tripCode tour manualCode codeDigits createdAt").sort({ createdAt: 1 }).lean();
// // // //   const tours = await toursFor(trips);
// // // //   const withStatus = trips.map((t) => ({ ...t, status: statusOf(t, tours) }));
// // // //   const n = nextTripNumber(withStatus, { skip });
// // // //   // Digits — mudhal (manual) costing la type pannadhu (NEP01 → 2). Pazhaya costing la field illana 3.
// // // //   const dg = (trips.find((t) => t.manualCode) || trips[0])?.codeDigits || 3;
// // // //   const normal = nextTripNumber(withStatus, { skip: false });
// // // //   const last = withStatus.length
// // // //     ? withStatus.slice().sort((a, b) => a.serial - b.serial || String(a.suffix).length - String(b.suffix).length || String(a.suffix).localeCompare(String(b.suffix))).pop()
// // // //     : null;
// // // //   return {
// // // //     needsManual: false,
// // // //     tripCode: formatTripCode(variant.code, n.serial, n.suffix, dg),
// // // //     serial: n.serial,
// // // //     suffix: n.suffix,
// // // //     digits: dg,
// // // //     normalCode: formatTripCode(variant.code, normal.serial, normal.suffix, dg),
// // // //     skipCode: formatTripCode(variant.code, nextTripNumber(withStatus, { skip: true }).serial, "", dg),
// // // //     lastTrip: last ? { tripCode: last.tripCode, status: last.status } : null,
// // // //     // Kadaisi trip ku innum tour create pannala → adutha code venaam
// // // //     blockedBy: last && NO_TOUR.includes(last.status) ? last.tripCode : "",
// // // //   };
// // // // };

// // // // export const nextTripCode = async (req, res) => {
// // // //   try {
// // // //     const { variantId } = req.query;
// // // //     if (!isId(variantId)) return fail(res, "Please select a variant.");
// // // //     const variant = await variantModel.findById(variantId).lean();
// // // //     if (!variant) return fail(res, "Variant not found.", 404);
// // // //     const out = await computeNextCode(variant, req.query.skip === "1");
// // // //     return ok(res, { data: out });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // export const listTrips = async (req, res) => {
// // // //   try {
// // // //     const q = {};
// // // //     if (isId(req.query.variantId)) q.variant = req.query.variantId;
// // // //     if (isDay(req.query.from)) q.tripStartDate = { ...(q.tripStartDate || {}), $gte: req.query.from };
// // // //     if (isDay(req.query.to)) q.tripStartDate = { ...(q.tripStartDate || {}), $lte: req.query.to };
// // // //     const trips = await tripModel.find(q).select("-history").sort({ tripStartDate: 1, tripCode: 1 }).limit(2000).lean();
// // // //     const tours = await toursFor(trips);
// // // //     let data = trips.map((t) => ({ ...t, status: statusOf(t, tours) }));
// // // //     if (req.query.status) data = data.filter((t) => t.status === req.query.status);
// // // //     return ok(res, { data });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // // Add Tour page dropdown — innum tour create pannaadha costings
// // // // export const listCostingsForTour = async (req, res) => {
// // // //   try {
// // // //     return ok(res, { data: await freeCostings() });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // export const createTrip = async (req, res) => {
// // // //   try {
// // // //     const { variantId, tripStartDate, vendorStartDate } = req.body;
// // // //     const skip = !!req.body.skipSerial;
// // // //     if (!isId(variantId)) return fail(res, "Please select a variant.");
// // // //     if (!isDay(tripStartDate)) return fail(res, "Please select the trip start date.");
// // // //     if (vendorStartDate && !isDay(vendorStartDate)) return fail(res, "Please select a valid vendor start date.");
// // // //     let variant = await variantModel.findById(variantId).lean();
// // // //     if (!variant) return fail(res, "Variant not found.", 404);
// // // //     if (!variant.active) return fail(res, "This variant is inactive.");

// // // //     // ── Mudhal costing: trip code manual ──
// // // //     if (!variant.code) {
// // // //       const typed = clip(req.body.manualCode, 12).toUpperCase().replace(/\s+/g, "");
// // // //       const m = MANUAL_CODE.exec(typed);
// // // //       if (!m) return fail(res, "Please enter the first trip code, e.g. AV001 (letters, then the number).");
// // // //       const code = m[1];
// // // //       const serial = m[2] ? parseInt(m[2], 10) : 1;
// // // //       const digits = m[2] ? m[2].length : 3; // NEP01 → 2 digit, apram NEP02, NEP03…
// // // //       if (serial < 1) return fail(res, "The trip number must be 1 or more.");
// // // //       const used = await variantModel.findOne({ code, _id: { $ne: variant._id } }).lean();
// // // //       if (used) return fail(res, `Code ${code} is already used for "${used.name}".`);
// // // //       const tripCode = formatTripCode(code, serial, "", digits);
// // // //       if (await tripModel.exists({ tripCode })) return fail(res, `Trip code ${tripCode} already exists.`);
// // // //       try {
// // // //         const set = await variantModel.updateOne({ _id: variant._id, code: { $exists: false } }, { $set: { code } });
// // // //         if (!set.modifiedCount) return fail(res, "The trip code for this variant was just set by someone else. Please refresh.");
// // // //       } catch (e) {
// // // //         if (e?.code === 11000) return fail(res, `Code ${code} is already used.`);
// // // //         throw e;
// // // //       }
// // // //       const trip = await tripModel.create({
// // // //         variant: variant._id,
// // // //         variantName: variant.name,
// // // //         code,
// // // //         serial,
// // // //         suffix: "",
// // // //         tripCode,
// // // //         tripStartDate,
// // // //         vendorStartDate: vendorStartDate || undefined,
// // // //         manualCode: true,
// // // //         codeDigits: digits,
// // // //         createdBy: actorOf(req),
// // // //         history: [hist(req, "Created", { to: tripCode, note: "First trip code entered manually" })],
// // // //       });
// // // //       await syncTasks({ variantId: variant._id, tripId: trip._id });
// // // //       return ok(res, { message: `Costing ${trip.tripCode} created.`, data: trip });
// // // //     }

// // // //     // ── Apram: auto. Rendu per ore nerathula create pannaa duplicate code varaama — retry ──
// // // //     for (let attempt = 0; attempt < 3; attempt += 1) {
// // // //       const next = await computeNextCode(variant, skip);
// // // //       if (next.blockedBy) return fail(res, blockedMsg(next.blockedBy));
// // // //       try {
// // // //         const trip = await tripModel.create({
// // // //           variant: variant._id,
// // // //           variantName: variant.name,
// // // //           code: variant.code,
// // // //           serial: next.serial,
// // // //           suffix: next.suffix,
// // // //           tripCode: next.tripCode,
// // // //           tripStartDate,
// // // //           vendorStartDate: vendorStartDate || undefined,
// // // //           skippedSerial: skip && next.tripCode !== next.normalCode,
// // // //           codeDigits: next.digits,
// // // //           createdBy: actorOf(req),
// // // //           history: [hist(req, "Created", { to: next.tripCode, note: skip && next.tripCode !== next.normalCode ? `Serial skipped (instead of ${next.normalCode})` : "" })],
// // // //         });
// // // //         await syncTasks({ variantId: variant._id, tripId: trip._id });
// // // //         return ok(res, { message: `Costing ${trip.tripCode} created.`, data: trip });
// // // //       } catch (e) {
// // // //         if (e?.code !== 11000) throw e;
// // // //         variant = await variantModel.findById(variantId).lean();
// // // //       }
// // // //     }
// // // //     return fail(res, "Could not create the trip code. Please try again.");
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // // Dates maathradhu (tour link → Add Tour page la costing select pannum podhu thaanaa aagum)
// // // // export const updateTrip = async (req, res) => {
// // // //   try {
// // // //     if (!isId(req.params.id)) return fail(res, "Costing not found.", 404);
// // // //     const trip = await tripModel.findById(req.params.id);
// // // //     if (!trip) return fail(res, "Costing not found.", 404);
// // // //     const { tripStartDate, vendorStartDate } = req.body;
// // // //     const prevStart = trip.tripStartDate;
// // // //     const prevVendor = trip.vendorStartDate || "";

// // // //     if (tripStartDate !== undefined) {
// // // //       if (!isDay(tripStartDate)) return fail(res, "Please select a valid trip start date.");
// // // //       if (tripStartDate !== prevStart) {
// // // //         trip.history.push(hist(req, "Start date changed", { from: prevStart, to: tripStartDate }));
// // // //         trip.tripStartDate = tripStartDate;
// // // //       }
// // // //     }
// // // //     if (vendorStartDate !== undefined) {
// // // //       if (vendorStartDate && !isDay(vendorStartDate)) return fail(res, "Please select a valid vendor start date.");
// // // //       if ((vendorStartDate || "") !== (trip.vendorStartDate || "")) {
// // // //         trip.history.push(hist(req, "Vendor start date changed", { from: trip.vendorStartDate || "", to: vendorStartDate || "" }));
// // // //         trip.vendorStartDate = vendorStartDate || undefined;
// // // //       }
// // // //     }
// // // //     await trip.save();

// // // //     // Trip / vendor date maarina → adhu vechu count aagura pending tasks oda remind date um maarum (ETA approve / admin edit aanadhu thavira)
// // // //     const tripMoved = trip.tripStartDate !== prevStart;
// // // //     const vendorMoved = (trip.vendorStartDate || "") !== prevVendor;
// // // //     if (tripMoved || vendorMoved) {
// // // //       const tasks = await taskModel.find({ trip: trip._id, status: "pending", etaChanged: false }).populate("template");
// // // //       for (const t of tasks) {
// // // //         if (!t.template || t.template.type === "manual") continue;
// // // //         const onVendor = (t.baseOn || t.template.baseOn) === "vendor";
// // // //         if (onVendor ? !vendorMoved : !tripMoved) continue;
// // // //         const remind = remindDatesFor({ ...t.template.toObject(), baseOn: onVendor ? "vendor" : "trip" }, trip.tripStartDate, trip.vendorStartDate);
// // // //         if (!remind.length) continue; // vendor date eduthutaa pazhaya date apdiye
// // // //         t.remindDates = remind;
// // // //         t.dueDate = remind[remind.length - 1];
// // // //         t.history.push(
// // // //           onVendor
// // // //             ? hist(req, "Vendor date changed", { from: prevVendor, to: trip.vendorStartDate || "" })
// // // //             : hist(req, "Trip date changed", { from: prevStart, to: trip.tripStartDate }),
// // // //         );
// // // //         await t.save();
// // // //       }
// // // //       await taskModel.updateMany({ trip: trip._id }, { $set: { tripStartDate: trip.tripStartDate, vendorStartDate: trip.vendorStartDate || "" } });
// // // //     }
// // // //     if (tripMoved) {
// // // //       // Link aana tour la um "Trip Start Date" (tourModel.lastBookingDate) update — adhu mattum
// // // //       // Title um ("AV012 - AGRA VARANASI FEB 2027") month maarinaa maarum
// // // //       if (trip.tour)
// // // //         await tourModel.updateOne(
// // // //           { _id: trip.tour, costing: trip._id },
// // // //           { $set: { lastBookingDate: new Date(trip.tripStartDate), title: tripTitle(trip.variantName, trip.tripStartDate, trip.tripCode) } },
// // // //         );
// // // //     }
// // // //     await syncTasks({ variantId: trip.variant, tripId: trip._id });
// // // //     const tours = await toursFor([trip]);
// // // //     return ok(res, { message: "Costing updated.", data: { ...trip.toObject(), status: statusOf(trip, tours) } });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // // ════════════════════════════════════════════════════════════════
// // // // //  3a. TASK TEMPLATES (manual / auto once / auto repeat)
// // // // // ════════════════════════════════════════════════════════════════
// // // // const readTemplateBody = (body) => {
// // // //   const title = clip(body.title, 150);
// // // //   const description = clip(body.description, 1000);
// // // //   // "occurrence" = Occurrence basis → DB la type "manual" + repeatEvery (matha manual task maadhiriye trip illaama assign)
// // // //   const occ = body.type === "occurrence" || (body.type === "manual" && ["week", "month"].includes(body.repeatEvery));
// // // //   const type = occ || body.type === "manual" ? "manual" : body.type === "auto" ? "auto" : "";
// // // //   if (!title) return { error: "Please enter the task title." };
// // // //   if (!type) return { error: "Please choose Manual or Auto." };
// // // //   const noRepeat = { repeatEvery: "", repeatWeekdays: [], repeatMonthDays: [] };
// // // //   if (occ) {
// // // //     const every = body.repeatEvery === "month" ? "month" : body.repeatEvery === "week" ? "week" : "";
// // // //     if (!every) return { error: "Please choose every week or every month." };
// // // //     const pick = (list, lo, hi) => [...new Set((Array.isArray(list) ? list : []).map(Number).filter((n) => Number.isInteger(n) && n >= lo && n <= hi))].sort((a, b) => a - b);
// // // //     const repeatWeekdays = every === "week" ? pick(body.repeatWeekdays, 0, 6) : [];
// // // //     const repeatMonthDays = every === "month" ? pick(body.repeatMonthDays, 1, 31) : [];
// // // //     if (every === "week" && !repeatWeekdays.length) return { error: "Please pick at least one day of the week." };
// // // //     if (every === "month" && !repeatMonthDays.length) return { error: "Please pick at least one date of the month." };
// // // //     if (!isDay(body.manualDate)) return { error: "Please select the start date." };
// // // //     const end = body.manualEndDate ? String(body.manualEndDate) : "";
// // // //     if (end && !isDay(end)) return { error: "Please select a valid end date." };
// // // //     if (end && end < body.manualDate) return { error: "End date must be on or after the start date." };
// // // //     const data = { title, description, type, mode: "", daysBefore: null, manualDate: body.manualDate, manualEndDate: end, manualWeekdays: [], repeatEvery: every, repeatWeekdays, repeatMonthDays };
// // // //     if (!nextOccurrence(data, body.manualDate)) return { error: "None of the picked days fall between the start and end dates." };
// // // //     return { data };
// // // //   }
// // // //   if (type === "manual") {
// // // //     if (!isDay(body.manualDate)) return { error: "Please select the from date." };
// // // //     const end = body.manualEndDate ? String(body.manualEndDate) : "";
// // // //     if (end && !isDay(end)) return { error: "Please select a valid to date." };
// // // //     if (end && end < body.manualDate) return { error: "To date must be on or after the from date." };
// // // //     const realEnd = end && end !== body.manualDate ? end : "";
// // // //     // Kizhamai (eg. ovvoru Friday) — from–to irundhaa mattum
// // // //     const weekdays = realEnd && Array.isArray(body.manualWeekdays)
// // // //       ? [...new Set(body.manualWeekdays.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))]
// // // //       : [];
// // // //     if (!weekdays.length && realEnd && addDays(body.manualDate, 61) < realEnd) return { error: "For every-day reminders, from and to dates can be at most 62 days apart. Pick days of the week for a longer range." };
// // // //     if (weekdays.length && addDays(body.manualDate, 366) < realEnd) return { error: "From and to dates can be at most 1 year apart." };
// // // //     const data = { title, description, type, mode: "", daysBefore: null, manualDate: body.manualDate, manualEndDate: realEnd, manualWeekdays: weekdays, ...noRepeat };
// // // //     if (!remindDatesFor(data).length) return { error: "None of the selected days fall between the from and to dates." };
// // // //     return { data };
// // // //   }
// // // //   const mode = body.mode === "repeat" ? "repeat" : "once";
// // // //   const baseOn = body.baseOn === "vendor" ? "vendor" : "trip";
// // // //   const days = Number(body.daysBefore);
// // // //   if (!Number.isInteger(days) || days < 0 || days > 365) return { error: `Days before ${baseOn} start must be a whole number from 0 to 365.` };
// // // //   return { data: { title, description, type, mode, baseOn, daysBefore: days, manualDate: undefined, manualEndDate: undefined, manualWeekdays: [], ...noRepeat } };
// // // // };

// // // // export const listTemplates = async (req, res) => {
// // // //   try {
// // // //     const q = req.query.all === "1" ? { deletedAt: null } : { active: true, deletedAt: null };
// // // //     const list = await taskTemplateModel.find(q).sort({ type: 1, daysBefore: -1, title: 1 }).lean();
// // // //     // Adutha remind date (inniku / apram) — endha trip ku
// // // //     const today = todayIST();
// // // //     const next = await taskModel.aggregate([
// // // //       { $match: { template: { $in: list.map((t) => t._id) }, status: "pending" } },
// // // //       { $unwind: "$remindDates" },
// // // //       { $match: { remindDates: { $gte: today } } },
// // // //       { $sort: { remindDates: 1 } },
// // // //       { $group: { _id: "$template", date: { $first: "$remindDates" }, tripCode: { $first: "$tripCode" } } },
// // // //     ]);
// // // //     const nMap = new Map(next.map((n) => [String(n._id), n]));
// // // //     return ok(res, {
// // // //       data: list.map((t) => {
// // // //         const n = nMap.get(String(t._id));
// // // //         return { ...t, rule: ruleText(t), nextDate: n?.date || "", nextTripCode: n?.tripCode || "" };
// // // //       }),
// // // //     });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // export const createTemplate = async (req, res) => {
// // // //   try {
// // // //     const { error, data } = readTemplateBody(req.body);
// // // //     if (error) return fail(res, error);
// // // //     const t = await taskTemplateModel.create({ ...data, createdBy: actorOf(req) });
// // // //     return ok(res, { message: "Task created.", data: { ...t.toObject(), rule: ruleText(t) } });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // // Delete task type. GET /templates/:id/usage → counts mattum (confirm box ku).
// // // // //  • Staff task edhuvum illana → full ah delete (template + assignments)
// // // // //  • Irundhaa → list la irundhu maraiyum; innum mudikkaadha tasks staff list la irundhu pogum;
// // // // //    complete aanadhu history ku apdiye irukkum (Employee Performance la theriyum)
// // // // export const deleteTemplate = async (req, res) => {
// // // //   try {
// // // //     if (!isId(req.params.id)) return fail(res, "Task not found.", 404);
// // // //     const t = await taskTemplateModel.findOne({ _id: req.params.id, deletedAt: null });
// // // //     if (!t) return fail(res, "Task not found.", 404);
// // // //     const [pending, completed, trips] = await Promise.all([
// // // //       taskModel.countDocuments({ template: t._id, status: "pending" }),
// // // //       taskModel.countDocuments({ template: t._id, status: "completed" }),
// // // //       assignmentModel.distinct("trip", { template: t._id, active: true }),
// // // //     ]);
// // // //     if (req.method === "GET") return ok(res, { data: { title: t.title, pending, completed, trips: trips.filter(Boolean).length } });
// // // //     const any = await taskModel.exists({ template: t._id });
// // // //     if (!any) {
// // // //       await assignmentModel.deleteMany({ template: t._id });
// // // //       await taskTemplateModel.deleteOne({ _id: t._id });
// // // //       return ok(res, { message: `"${t.title}" deleted.` });
// // // //     }
// // // //     t.active = false;
// // // //     t.deletedAt = new Date();
// // // //     await t.save();
// // // //     await assignmentModel.updateMany({ template: t._id, active: true }, { $set: { active: false } });
// // // //     await taskModel.updateMany(
// // // //       { template: t._id, status: "pending" },
// // // //       { $set: { status: "cancelled", cancelReason: "admin" }, $push: { history: hist(req, "Task type deleted") } },
// // // //     );
// // // //     return ok(res, { message: `"${t.title}" deleted.${pending ? ` ${pending} task${pending === 1 ? "" : "s"} not yet completed by staff removed from their My Tasks.` : ""}` });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // // Edit: ini varra pudhu tasks ku mattum. Already create aana staff tasks maaraadhu.
// // // // export const updateTemplate = async (req, res) => {
// // // //   try {
// // // //     if (!isId(req.params.id)) return fail(res, "Task not found.", 404);
// // // //     const t = await taskTemplateModel.findById(req.params.id);
// // // //     if (!t || t.deletedAt) return fail(res, "Task not found.", 404);
// // // //     const wasOn = t.active;
// // // //     if (req.body.active !== undefined && Object.keys(req.body).length === 1) {
// // // //       t.active = !!req.body.active;
// // // //     } else {
// // // //       const { error, data } = readTemplateBody({ ...t.toObject(), ...req.body });
// // // //       if (error) return fail(res, error);
// // // //       Object.assign(t, data);
// // // //       if (req.body.active !== undefined) t.active = !!req.body.active;
// // // //     }
// // // //     // Occurrence task: off la irundhu on pannaa — off la irundha naatkalukku pazhaya task varaadhu
// // // //     if (!wasOn && t.active) t.resumedAt = new Date();
// // // //     await t.save();
// // // //     // Occurrence days maathunaa — inniku / apram ulla, pudhu rule la illaadha pending tasks pogum (pudhu rule padi thirumba varum)
// // // //     const future = await taskModel.find({ template: t._id, status: "pending", occurrence: { $gte: todayIST() } }).select("_id occurrence etaChanged").lean();
// // // //     const stale = future.filter((x) => !x.etaChanged && !occursOn(t, x.occurrence)).map((x) => x._id);
// // // //     if (stale.length) {
// // // //       await taskModel.updateMany({ _id: { $in: stale } }, { $set: { status: "cancelled", cancelReason: "admin" }, $push: { history: hist(req, "Task days changed") } });
// // // //     }
// // // //     // Title / description maarina → innum mudikkaadha tasks la um maathu
// // // //     await taskModel.updateMany({ template: t._id, status: "pending" }, { $set: { title: t.title, description: t.description } });
// // // //     return ok(res, { message: "Task updated.", data: { ...t.toObject(), rule: ruleText(t) } });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // // ════════════════════════════════════════════════════════════════
// // // // //  3b. ASSIGN — variant + tasks (checkbox) + staff (multiple)
// // // // // ════════════════════════════════════════════════════════════════
// // // // export const listAssignments = async (req, res) => {
// // // //   try {
// // // //     const q = { active: true };
// // // //     if (isId(req.query.variantId)) q.variant = req.query.variantId;
// // // //     if (isId(req.query.tripId)) q.trip = req.query.tripId;
// // // //     if (req.query.tripId === "none") q.trip = null;
// // // //     const list = await assignmentModel
// // // //       .find(q)
// // // //       .populate("template", "title type mode baseOn daysBefore manualDate manualEndDate manualWeekdays repeatEvery repeatWeekdays repeatMonthDays active")
// // // //       .populate("staff", "fullName employeeId designation status")
// // // //       .populate("variant", "name code")
// // // //       .sort({ createdAt: -1 })
// // // //       .lean();
// // // //     return ok(res, {
// // // //       data: list
// // // //         .filter((a) => a.template && a.staff)
// // // //         .map((a) => ({ ...a, template: { ...a.template, rule: ruleText(a.template) }, staff: staffLite(a.staff) })),
// // // //     });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // export const assignTasks = async (req, res) => {
// // // //   try {
// // // //     const { tripId } = req.body;
// // // //     const templateIds = [...new Set((req.body.templateIds || []).filter(isId).map(String))];
// // // //     const staffIds = [...new Set((req.body.staffIds || []).filter(isId).map(String))];
// // // //     if (tripId && !isId(tripId)) return fail(res, "Trip not found.", 404);
// // // //     if (!templateIds.length) return fail(res, "Please tick at least one task.");
// // // //     if (!staffIds.length) return fail(res, "Please select at least one employee.");
// // // //     const [trip, allTemplates, staff] = await Promise.all([
// // // //       tripId ? tripModel.findById(tripId).lean() : null,
// // // //       taskTemplateModel.find({ _id: { $in: templateIds }, active: true }).select("_id type repeatEvery").lean(),
// // // //       staffModel.find({ _id: { $in: staffIds }, status: { $ne: "Inactive" } }).select("_id").lean(),
// // // //     ]);
// // // //     if (tripId && !trip) return fail(res, "Trip not found.", 404);
// // // //     // Trip illana manual tasks mattum (automatic ku trip date venum)
// // // //     // Occurrence tasks (ovvoru vaaram / maasam) trip illaama mattum
// // // //     const templates = trip ? allTemplates.filter((t) => !isRepeat(t)) : allTemplates.filter((t) => t.type === "manual");
// // // //     if (!trip && allTemplates.length && !templates.length) return fail(res, "Automatic tasks need a trip. Please select the trip, or tick only manual tasks.");
// // // //     if (trip && allTemplates.length && !templates.length) return fail(res, "Occurrence tasks are given without a trip. Choose \"No trip\" to give them.");
// // // //     if (!templates.length) return fail(res, "Selected tasks are not available.");
// // // //     if (!staff.length) return fail(res, "Selected employees are not active.");

// // // //     const by = actorOf(req);
// // // //     // Pudhusaa / marupadi assign aagura assignment ku "since" = inniku (occurrence task pazhaya thadavaigal varaama)
// // // //     const before = await assignmentModel
// // // //       .find({ trip: trip ? trip._id : null, template: { $in: templates.map((t) => t._id) }, staff: { $in: staff.map((s) => s._id) } })
// // // //       .select("template staff active")
// // // //       .lean();
// // // //     const liveKey = new Set(before.filter((a) => a.active).map((a) => `${a.template}:${a.staff}`));
// // // //     const ops = [];
// // // //     templates.forEach((t) =>
// // // //       staff.forEach((s) =>
// // // //         ops.push({
// // // //           updateOne: {
// // // //             filter: { trip: trip ? trip._id : null, template: t._id, staff: s._id },
// // // //             update: { $set: { active: true, assignedBy: by, variant: trip ? trip.variant : null, ...(liveKey.has(`${t._id}:${s._id}`) ? {} : { since: todayIST() }) } },
// // // //             upsert: true,
// // // //           },
// // // //         }),
// // // //       ),
// // // //     );
// // // //     await assignmentModel.bulkWrite(ops, { ordered: false });
// // // //     // Munnaadi remove panni marupadi assign pannaa — andha pazhaya tasks thirumba varum
// // // //     const asgIds = await assignmentModel
// // // //       .find({ trip: trip ? trip._id : null, template: { $in: templates.map((t) => t._id) }, staff: { $in: staff.map((s) => s._id) } })
// // // //       .distinct("_id");
// // // //     await taskModel.updateMany(
// // // //       { assignment: { $in: asgIds }, status: "cancelled", cancelReason: "assignment" },
// // // //       { $set: { status: "pending", cancelReason: "" }, $push: { history: hist(req, "Assigned again") } },
// // // //     );
// // // //     const created = await syncTasks(trip ? { tripId: trip._id } : { staffId: { $in: staff.map((s) => s._id) } });
// // // //     const skipped = allTemplates.length - templates.length;
// // // //     return ok(res, {
// // // //       message: `Assigned ${templates.length} task(s) to ${staff.length} employee(s)${trip ? ` for ${trip.tripCode}` : ""}.${skipped ? (trip ? ` ${skipped} occurrence task(s) skipped (given without a trip).` : ` ${skipped} automatic task(s) skipped (need a trip).`) : ""}`,
// // // //       created,
// // // //     });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // export const removeAssignment = async (req, res) => {
// // // //   try {
// // // //     if (!isId(req.params.id)) return fail(res, "Assignment not found.", 404);
// // // //     const a = await assignmentModel.findById(req.params.id);
// // // //     if (!a) return fail(res, "Assignment not found.", 404);
// // // //     a.active = false;
// // // //     await a.save();
// // // //     const r = await taskModel.updateMany(
// // // //       { assignment: a._id, status: "pending" },
// // // //       { $set: { status: "cancelled", cancelReason: "assignment" }, $push: { history: hist(req, "Assignment removed") } },
// // // //     );
// // // //     return ok(res, { message: "Assignment removed.", removedTasks: r.modifiedCount || 0 });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // // Admin ku — occurrence task oda varappogum thadavaigal (staff ku innum create aagala; adutha thadavai mudinjadhum varum).
// // // // // End date irundhaa adhu varaikkum, illana 1 year varaikkum (oru assignment ku max 62).
// // // // const upcomingOccurrences = async (query = {}) => {
// // // //   const aq = { active: true, trip: null };
// // // //   if (isId(query.staffId)) aq.staff = query.staffId;
// // // //   const asgs = (await assignmentModel.find(aq).populate("template").populate("staff", "fullName employeeId status").lean()).filter(
// // // //     (a) => a.template && a.template.active && !a.template.deletedAt && isRepeat(a.template) && a.staff && a.staff.status !== "Inactive",
// // // //   );
// // // //   if (!asgs.length) return [];
// // // //   const have = await taskModel.find({ assignment: { $in: asgs.map((a) => a._id) }, occurrence: { $ne: null } }).select("assignment occurrence").lean();
// // // //   const haveKey = new Set(have.map((x) => `${x.assignment}:${x.occurrence}`));
// // // //   // Matha aal ku move / forward aana thadavaigal um — adhe template + date already irundhaa kaattaadhe
// // // //   const tplHave = await taskModel.find({ template: { $in: asgs.map((a) => a.template._id) }, occurrence: { $ne: null }, status: { $ne: "cancelled" } }).select("template occurrence assignedTo").lean();
// // // //   const tplKey = new Set(tplHave.map((x) => `${x.template}:${x.assignedTo}:${x.occurrence}`));
// // // //   const today = todayIST();
// // // //   const out = [];
// // // //   for (const a of asgs) {
// // // //     const t = a.template;
// // // //     let from = addDays(today, 1);
// // // //     if (t.manualDate && t.manualDate > from) from = t.manualDate;
// // // //     if (a.since && a.since > from) from = a.since;
// // // //     const end = t.manualEndDate || addDays(today, 365);
// // // //     occurrencesBetween(t, from, end, 62).forEach((d) => {
// // // //       if (haveKey.has(`${a._id}:${d}`) || tplKey.has(`${t._id}:${a.staff._id}:${d}`)) return;
// // // //       out.push({ _id: `up:${a._id}:${d}`, assignment: a._id, upcoming: true, occurrence: d, remindDates: [d], dueDate: d, title: t.title, repeatEvery: t.repeatEvery, kind: "manual", template: t._id, hasEnd: !!t.manualEndDate, assignedTo: staffLite(a.staff), status: "upcoming" });
// // // //     });
// // // //   }
// // // //   return out;
// // // // };

// // // // // Admin: "Upcoming" date ah Edit / Delete panna — andha date ku task ippove create (staff ku andha date vara varaikkum theriyaadhu)
// // // // export const openUpcomingTask = async (req, res) => {
// // // //   try {
// // // //     const { assignmentId, occurrence } = req.body || {};
// // // //     if (!isId(assignmentId) || !isDay(occurrence)) return fail(res, "Task not found.", 404);
// // // //     const a = await assignmentModel.findById(assignmentId).populate("template").lean();
// // // //     if (!a || !a.active || !a.template || !isRepeat(a.template) || !occursOn(a.template, occurrence)) return fail(res, "This date is not part of the task.", 404);
// // // //     await ensureTaskIndexes();
// // // //     const task = await taskModel
// // // //       .findOneAndUpdate({ assignment: a._id, trip: null, occurrence }, { $setOnInsert: repeatDoc(a, a.template, occurrence) }, { upsert: true, new: true })
// // // //       .populate("assignedTo", "fullName employeeId")
// // // //       .lean();
// // // //     const { history, ...t } = task;
// // // //     return ok(res, { data: { ...t, assignedTo: staffLite(t.assignedTo) } });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // // Admin view: ellaa staff tasks (filter: variant / staff / status / date)
// // // // export const listAllTasks = async (req, res) => {
// // // //   try {
// // // //     await syncTasks({});
// // // //     const q = {};
// // // //     if (isId(req.query.variantId)) q.variant = req.query.variantId;
// // // //     if (isId(req.query.staffId)) q.assignedTo = req.query.staffId;
// // // //     if (["pending", "completed"].includes(req.query.status)) q.status = req.query.status;
// // // //     // Trip cancel aanaa andha tasks um kaattanum ("Trip cancelled" nu) — admin delete pannadhu illa
// // // //     else q.$or = [{ status: { $in: ["pending", "completed"] } }, { status: "cancelled", cancelReason: "trip" }];
// // // //     if (isDay(req.query.from)) q.dueDate = { ...(q.dueDate || {}), $gte: req.query.from };
// // // //     if (isDay(req.query.to)) q.dueDate = { ...(q.dueDate || {}), $lte: req.query.to };
// // // //     const list = await taskModel.find(q).populate("assignedTo", "fullName employeeId").sort({ dueDate: 1 }).limit(3000).lean();
// // // //     const upcoming = await upcomingOccurrences(req.query);
// // // //     return ok(res, {
// // // //       upcoming,
// // // //       data: list.map(({ history = [], ...t }) => {
// // // //         // Completed la irundhu Reopen pannadhu — admin ku "Reopened" + yaar (login name)
// // // //         const reo = t.status === "pending" ? [...history].reverse().find((h) => h.action === "Reopened") : null;
// // // //         return {
// // // //           ...t,
// // // //           assignedTo: staffLite(t.assignedTo),
// // // //           // "ETA changed" — staff ETA request approve aanaa mattum (admin Edit la date maathunaa illa)
// // // //           etaChanged: history.some((h) => h.action === "ETA approved"),
// // // //           reopenedAt: reo?.at || null,
// // // //           reopenedBy: reopenerName(reo, t.assignedTo?._id || t.assignedTo),
// // // //         };
// // // //       }),
// // // //       today: todayIST(),
// // // //     });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // // ════════════════════════════════════════════════════════════════
// // // // //  TASK ANALYTICS — Employee Performance page "Tasks" tab
// // // // //  GET /analytics?staffId=&from=&to=
// // // // //    tasks    : assign aana ellaa task (pending / completed / trip cancel) + state (uncompleted / pending / completed)
// // // // //    requests : ETA / Forward requests (pending / approved / rejected / withdrawn)
// // // // //    templates: create panna task types (yaar, eppo)
// // // // //  Date (from–to): task → remind date (first remind date / due date range la irundhaa); request → ketta naal
// // // // // ════════════════════════════════════════════════════════════════
// // // // export const taskAnalytics = async (req, res) => {
// // // //   try {
// // // //     await syncTasks({});
// // // //     const today = todayIST();
// // // //     const from = isDay(req.query.from) ? req.query.from : "";
// // // //     const to = isDay(req.query.to) ? req.query.to : "";
// // // //     const sid = isId(req.query.staffId) ? new mongoose.Types.ObjectId(String(req.query.staffId)) : null;

// // // //     // ── Tasks ──
// // // //     const tq = { $or: [{ status: { $in: ["pending", "completed"] } }, { status: "cancelled", cancelReason: "trip" }] };
// // // //     if (sid) tq.assignedTo = sid;
// // // //     if (from || to) {
// // // //       // remind dates la edhaavadhu range kulla
// // // //       tq.remindDates = { $elemMatch: { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) } };
// // // //     }
// // // //     const tasks = await taskModel
// // // //       .find(tq)
// // // //       .populate("assignedTo", "fullName employeeId designation")
// // // //       .populate("assignment", "assignedBy createdAt")
// // // //       .sort({ dueDate: 1 })
// // // //       .limit(5000)
// // // //       .lean();
// // // //     const outTasks = tasks.map(({ history = [], ...t }) => {
// // // //       const remind = [...(t.remindDates || [])].sort();
// // // //       const late = t.status !== "completed" && t.dueDate && t.dueDate < today && !remind.includes(today);
// // // //       const reo = t.status === "pending" ? [...history].reverse().find((h) => h.action === "Reopened") : null;
// // // //       const fwd = [...history].reverse().find((h) => h.action === "Forward approved" && h.note !== "Reassigned by admin");
// // // //       const eta = [...history].reverse().find((h) => h.action === "ETA approved");
// // // //       return {
// // // //         _id: t._id,
// // // //         template: t.template,
// // // //         title: t.title,
// // // //         kind: t.occurrence ? "occurrence" : t.kind, // Employee Performance la Occurrence basis thani
// // // //         repeatEvery: t.repeatEvery || "",
// // // //         baseOn: t.baseOn || "trip",
// // // //         daysBefore: t.daysBefore,
// // // //         trip: t.trip,
// // // //         tripCode: t.tripCode,
// // // //         variantName: t.variantName,
// // // //         tripStartDate: t.tripStartDate,
// // // //         remindDates: remind,
// // // //         dueDate: t.dueDate,
// // // //         status: t.status,
// // // //         tripCancelled: t.status === "cancelled",
// // // //         state: t.status === "completed" ? "completed" : late || reo ? "pending" : "uncompleted",
// // // //         overdue: !!late,
// // // //         reopened: !!reo,
// // // //         etaApproved: eta ? { from: eta.from || "", to: eta.to || "", at: eta.at } : null,
// // // //         forwardedFrom: fwd ? { name: fwd.from || "", at: fwd.at } : null,
// // // //         assignedTo: staffLite(t.assignedTo),
// // // //         assignedBy: t.assignment?.assignedBy?.name || "",
// // // //         assignedAt: t.assignment?.createdAt || t.createdAt,
// // // //         completedAt: t.completedAt,
// // // //         completedBy: t.completedBy?.name || "",
// // // //         completedLate: t.status === "completed" && t.completedAt ? new Date(t.completedAt).toISOString().slice(0, 10) > t.dueDate : false,
// // // //       };
// // // //     });

// // // //     // ── Requests ──
// // // //     const rq = {};
// // // //     if (sid) rq.$or = [{ requestedBy: sid }, { toStaff: sid }, { toStaffs: sid }];
// // // //     if (from || to) {
// // // //       rq.createdAt = {};
// // // //       if (from) rq.createdAt.$gte = new Date(`${from}T00:00:00+05:30`);
// // // //       if (to) rq.createdAt.$lte = new Date(`${to}T23:59:59.999+05:30`);
// // // //     }
// // // //     const reqs = await requestModel
// // // //       .find(rq)
// // // //       .populate("requestedBy", "fullName employeeId designation")
// // // //       .populate("toStaff", "fullName employeeId")
// // // //       .populate("toStaffs", "fullName employeeId")
// // // //       .populate("task", "title tripCode variantName tripStartDate dueDate kind occurrence")
// // // //       .sort({ createdAt: -1 })
// // // //       .limit(5000)
// // // //       .lean();
// // // //     const outReqs = reqs.map((r) => {
// // // //       const tos = (r.toStaffs?.length ? r.toStaffs : r.toStaff ? [r.toStaff] : []).map(staffLite).filter(Boolean);
// // // //       return {
// // // //         _id: r._id,
// // // //         type: r.type,
// // // //         status: r.status,
// // // //         reason: r.reason,
// // // //         newDate: r.newDate || "",
// // // //         oldDate: r.task?.dueDate || "",
// // // //         createdAt: r.createdAt,
// // // //         decidedAt: r.decidedAt,
// // // //         decidedBy: r.decidedBy?.name || "",
// // // //         decisionNote: r.decisionNote || "",
// // // //         requestedBy: staffLite(r.requestedBy),
// // // //         toStaffs: tos,
// // // //         // Indha employee ku edhu: avanga kettadhu / avangalukku forward aanadhu
// // // //         mine: sid ? String(r.requestedBy?._id || r.requestedBy) === String(sid) : true,
// // // //         task: r.task ? { _id: r.task._id, title: r.task.title, tripCode: r.task.tripCode, variantName: r.task.variantName, tripStartDate: r.task.tripStartDate, kind: r.task.occurrence ? "occurrence" : r.task.kind } : null,
// // // //       };
// // // //     });

// // // //     // ── Task types (templates) ──
// // // //     const tplQ = { deletedAt: null };
// // // //     if (from || to) {
// // // //       tplQ.createdAt = {};
// // // //       if (from) tplQ.createdAt.$gte = new Date(`${from}T00:00:00+05:30`);
// // // //       if (to) tplQ.createdAt.$lte = new Date(`${to}T23:59:59.999+05:30`);
// // // //     }
// // // //     const tpls = await taskTemplateModel.find(tplQ).sort({ createdAt: -1 }).lean();
// // // //     const outTpls = tpls.map((t) => ({
// // // //       _id: t._id,
// // // //       title: t.title,
// // // //       type: t.type,
// // // //       mode: t.mode,
// // // //       kind: isRepeat(t) ? "occurrence" : t.type === "manual" ? "manual" : t.mode === "repeat" ? "repeat" : "once",
// // // //       repeatEvery: t.repeatEvery || "",
// // // //       baseOn: t.baseOn || "trip",
// // // //       rule: ruleText(t),
// // // //       active: t.active,
// // // //       createdAt: t.createdAt,
// // // //       createdBy: t.createdBy?.name || "",
// // // //       assignedCount: outTasks.filter((x) => String(x.template) === String(t._id)).length,
// // // //       staffCount: new Set(outTasks.filter((x) => String(x.template) === String(t._id)).map((x) => String(x.assignedTo?._id || ""))).size,
// // // //     }));

// // // //     return ok(res, { today, tasks: outTasks, requests: outReqs, templates: outTpls });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // // Occurrence velai — pazhaya staff assignment off; pudhu staff ku assignment (adutha thadavaigal avangalukku).
// // // // // Pazhaya staff kitta innum mudikkaadha thadavaigal um pudhu aal ku pogum (pudhu aal kitta adhe date already irundhaa — adhu pogum).
// // // // const moveOccurrenceWork = async (req, task, prevId, prev, to) => {
// // // //   // Pazhaya aal oda assignment (thirumba thirumba maathunaalum sari — task.assignment mudhal aal oda dhaan irukkum)
// // // //   const oldAsg = (await assignmentModel.findOne({ trip: null, template: task.template, staff: prevId })) || (await assignmentModel.findById(task.assignment));
// // // //   if (!oldAsg) return null;
// // // //   const others = await taskModel.find({ template: task.template, assignedTo: prevId, occurrence: { $ne: null }, status: "pending", _id: { $ne: task._id } });
// // // //   const lastOcc = [task.occurrence, ...others.map((x) => x.occurrence)].filter(Boolean).sort().pop() || todayIST();
// // // //   const existing = await assignmentModel.findOne({ trip: null, template: task.template, staff: to._id });
// // // //   const wasLive = !!existing?.active;
// // // //   // Pudhu aal ku already irundha thadavaigal ku duplicate venaam → since = kadaisi moved date apram
// // // //   const newAsg = await assignmentModel.findOneAndUpdate(
// // // //     { trip: null, template: task.template, staff: to._id },
// // // //     { $set: { active: true, assignedBy: actorOf(req), variant: null, ...(wasLive ? {} : { since: addDays(lastOcc, 1) }) } },
// // // //     { upsert: true, new: true },
// // // //   );
// // // //   if (String(newAsg._id) !== String(oldAsg._id)) {
// // // //     oldAsg.active = false;
// // // //     await oldAsg.save();
// // // //   }
// // // //   const theirs = new Set((await taskModel.find({ template: task.template, assignedTo: to._id, occurrence: { $ne: null }, status: { $ne: "cancelled" }, _id: { $ne: task._id } }).select("occurrence").lean()).map((x) => x.occurrence));
// // // //   const label = (s) => (s ? `${s.fullName} (${s.employeeId || ""})` : "");
// // // //   let count = 0;
// // // //   for (const x of others) {
// // // //     if (theirs.has(x.occurrence)) {
// // // //       x.status = "cancelled";
// // // //       x.cancelReason = "assignment";
// // // //       x.history.push(hist(req, "Moved to another employee", { note: `${to.fullName} already has this date` }));
// // // //     } else {
// // // //       x.assignedTo = to._id;
// // // //       x.history.push(hist(req, "Reassigned", { from: label(prev), to: label(to), note: "Reassigned by admin" }));
// // // //       count += 1;
// // // //     }
// // // //     await x.save();
// // // //   }
// // // //   return { name: to.fullName, count };
// // // // };

// // // // // Admin: oru task edit — remind date(s) / employee maathalaam
// // // // export const editTask = async (req, res) => {
// // // //   try {
// // // //     if (!isId(req.params.id)) return fail(res, "Task not found.", 404);
// // // //     const task = await taskModel.findById(req.params.id);
// // // //     if (!task || task.status === "cancelled") return fail(res, "Task not found.", 404);
// // // //     const { remindDates, assignedTo } = req.body;
// // // //     const notes = [];
// // // //     let moved = null;
// // // //     if (remindDates !== undefined) {
// // // //       const dates = [...new Set((Array.isArray(remindDates) ? remindDates : [remindDates]).filter(Boolean))].sort();
// // // //       if (!dates.length || dates.length > 62 || !dates.every(isDay)) return fail(res, "Please select valid remind date(s).");
// // // //       if (dates.join(",") !== (task.remindDates || []).join(",")) {
// // // //         notes.push(`Remind ${(task.remindDates || []).join(", ")} → ${dates.join(", ")}`);
// // // //         task.remindDates = dates;
// // // //         task.dueDate = dates[dates.length - 1];
// // // //         task.etaChanged = true; // DB la "date lock" — trip date maarinaalum admin kudutha date apdiye. (Screen la "ETA changed" staff ETA approve ku mattum)
// // // //       }
// // // //     }
// // // //     if (assignedTo !== undefined && String(assignedTo) !== String(task.assignedTo)) {
// // // //       if (!isId(assignedTo)) return fail(res, "Please select the employee.");
// // // //       const to = await staffModel.findById(assignedTo).select("fullName employeeId status").lean();
// // // //       if (!to || to.status === "Inactive") return fail(res, "This employee is not active.");
// // // //       const prevId = task.assignedTo;
// // // //       const prev = await staffModel.findById(task.assignedTo).select("fullName employeeId").lean();
// // // //       // Pending request irundhaa (pazhaya staff oda) — cancel
// // // //       await requestModel.updateMany({ task: task._id, status: "pending" }, { $set: { status: "rejected", decidedBy: actorOf(req), decidedAt: new Date(), decisionNote: "Task was reassigned by admin." } });
// // // //       task.assignedTo = to._id;
// // // //       task.history.push(
// // // //         hist(req, "Reassigned", { from: prev ? `${prev.fullName} (${prev.employeeId || ""})` : "", to: `${to.fullName} (${to.employeeId || ""})`, note: "Reassigned by admin" }),
// // // //       );
// // // //       // Occurrence task + "This and every time after" → indha velaiye pudhu aal ku (eg. pazhaya staff velaiya vittu poitaar)
// // // //       if (req.body.moveFuture === true && task.occurrence && task.assignment) moved = await moveOccurrenceWork(req, task, prevId, prev, to);
// // // //     }
// // // //     if (notes.length) task.history.push(hist(req, "Edited", { note: notes.join("; ") }));
// // // //     await task.save();
// // // //     if (moved) return ok(res, { message: `Task updated. From now on ${moved.name} gets this task every time.${moved.count ? ` ${moved.count} more upcoming task${moved.count === 1 ? "" : "s"} moved too.` : ""}` });
// // // //     return ok(res, { message: "Task updated." });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // // Admin: oru task delete (staff list la irundhu pogum). stopFuture=1 → indha staff ku indha variant la adutha trip la um varaadhu
// // // // // Admin — Completed task ah Reopen (staff Completed tab la clear pannirundhaalum). Staff ku Pending la thirumba varum.
// // // // export const adminReopenTask = async (req, res) => {
// // // //   try {
// // // //     if (!isId(req.params.id)) return fail(res, "Task not found.", 404);
// // // //     const task = await taskModel.findById(req.params.id);
// // // //     if (!task) return fail(res, "Task not found.", 404);
// // // //     if (task.status !== "completed") return fail(res, "Only completed tasks can be reopened.");
// // // //     task.status = "pending";
// // // //     task.completedAt = null;
// // // //     task.completedBy = null;
// // // //     task.staffClearedAt = null; // staff clear pannirundhaalum thirumba theriyanum
// // // //     task.history.push(hist(req, "Reopened", { note: clip(req.body?.note, 300) })); // by = login name (Admin / staff)
// // // //     await task.save();
// // // //     return ok(res, { message: "Task reopened. It is back in the employee's Pending list." });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // export const deleteTask = async (req, res) => {
// // // //   try {
// // // //     if (!isId(req.params.id)) return fail(res, "Task not found.", 404);
// // // //     const task = await taskModel.findById(req.params.id);
// // // //     if (!task || task.status === "cancelled") return fail(res, "Task not found.", 404);
// // // //     task.status = "cancelled";
// // // //     task.cancelReason = "admin";
// // // //     task.history.push(hist(req, "Deleted by admin"));
// // // //     await task.save();
// // // //     await requestModel.updateMany({ task: task._id, status: "pending" }, { $set: { status: "rejected", decidedBy: actorOf(req), decidedAt: new Date(), decisionNote: "Task was deleted by admin." } });
// // // //     let stopped = false;
// // // //     if (req.query.stopFuture === "1" && task.assignment) {
// // // //       const r = await assignmentModel.updateOne({ _id: task.assignment, active: true }, { $set: { active: false } });
// // // //       stopped = !!r.modifiedCount;
// // // //     }
// // // //     return ok(res, { message: stopped ? "Task deleted. It won't be given for future trips." : "Task deleted." });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // // ════════════════════════════════════════════════════════════════
// // // // //  4. MY TASKS (staff login — stoken)
// // // // // ════════════════════════════════════════════════════════════════
// // // // const myTaskOr404 = async (req, res) => {
// // // //   if (!isId(req.params.id)) {
// // // //     fail(res, "Task not found.", 404);
// // // //     return null;
// // // //   }
// // // //   const task = await taskModel.findOne({ _id: req.params.id, assignedTo: req.staff._id });
// // // //   if (!task) {
// // // //     fail(res, "Task not found.", 404);
// // // //     return null;
// // // //   }
// // // //   return task;
// // // // };

// // // // export const myTasks = async (req, res) => {
// // // //   try {
// // // //     await syncTasks({ staffId: req.staff._id });
// // // //     const tasks = await taskModel
// // // //       // Staff clear panna completed tasks inga varaadhu (admin pages la varum)
// // // //       .find({ assignedTo: req.staff._id, $or: [{ status: "pending" }, { status: "completed", staffClearedAt: null }] })
// // // //       .sort({ dueDate: 1, tripStartDate: 1 })
// // // //       .lean()
// // // //       .then((list) => {
// // // //         // Occurrence: admin munnaadiye edit panna future date tasks irundhaalum — staff ku adutha onnu mattum
// // // //         const today = todayIST();
// // // //         const firstFuture = new Map();
// // // //         list.forEach((t) => {
// // // //           if (!t.occurrence || t.status !== "pending" || t.occurrence < today) return;
// // // //           const k = String(t.assignment);
// // // //           if (!firstFuture.has(k) || t.occurrence < firstFuture.get(k)) firstFuture.set(k, t.occurrence);
// // // //         });
// // // //         return list.filter((t) => !t.occurrence || t.status !== "pending" || t.occurrence < today || t.occurrence === firstFuture.get(String(t.assignment)));
// // // //       });
// // // //     const pendingReq = await requestModel
// // // //       .find({ task: { $in: tasks.map((t) => t._id) }, status: "pending" })
// // // //       .populate("toStaff", "fullName employeeId")
// // // //       .populate("toStaffs", "fullName employeeId")
// // // //       .lean();
// // // //     const rMap = new Map(pendingReq.map((r) => [String(r.task), { _id: r._id, type: r.type, newDate: r.newDate, toStaff: staffLite(r.toStaff), toStaffs: (r.toStaffs || []).map(staffLite), reason: r.reason, createdAt: r.createdAt }]));
// // // //     // Kadaisi reject aana request — staff ku theriyanum
// // // //     const lastDecided = await requestModel
// // // //       .find({ task: { $in: tasks.map((t) => t._id) }, requestedBy: req.staff._id, status: { $in: ["approved", "rejected"] } })
// // // //       .sort({ decidedAt: -1 })
// // // //       .lean();
// // // //     const dMap = new Map();
// // // //     lastDecided.forEach((r) => {
// // // //       if (!dMap.has(String(r.task))) dMap.set(String(r.task), { type: r.type, status: r.status, note: r.decisionNote, at: r.decidedAt });
// // // //     });
// // // //     // Naan forward panni approve aana tasks — Forwarded tab la kaattanum (yaarukku, eppo, ippo status)
// // // //     const outReq = await requestModel
// // // //       .find({ type: "forward", requestedBy: req.staff._id, status: "approved" })
// // // //       .populate("task", "title tripCode tripStartDate vendorStartDate baseOn variantName dueDate remindDates status completedAt assignedTo")
// // // //       .populate("toStaff", "fullName employeeId")
// // // //       .populate("toStaffs", "fullName employeeId")
// // // //       .sort({ decidedAt: -1 })
// // // //       .limit(200)
// // // //       .lean();
// // // //     const forwardedOut = outReq
// // // //       .filter((r) => r.task)
// // // //       .map((r) => ({
// // // //         _id: r._id,
// // // //         reason: r.reason,
// // // //         askedAt: r.createdAt,
// // // //         approvedAt: r.decidedAt,
// // // //         approvedBy: r.decidedBy?.name || "",
// // // //         toStaff: staffLite(r.toStaff),
// // // //         toStaffs: (r.toStaffs || []).map(staffLite),
// // // //         task: {
// // // //           _id: r.task._id,
// // // //           title: r.task.title,
// // // //           tripCode: r.task.tripCode,
// // // //           tripStartDate: r.task.tripStartDate,
// // // //           vendorStartDate: r.task.vendorStartDate || "",
// // // //           baseOn: r.task.baseOn || "trip",
// // // //           variantName: r.task.variantName,
// // // //           dueDate: r.task.dueDate,
// // // //           remindDates: r.task.remindDates,
// // // //           status: r.task.status,
// // // //           completedAt: r.task.completedAt,
// // // //           withThem: String(r.task.assignedTo) === String(r.toStaff?._id || r.toStaff), // innum avanga kitta dhaana
// // // //         },
// // // //       }));
// // // //     return ok(res, {
// // // //       today: todayIST(),
// // // //       forwardedOut,
// // // //       data: tasks.map(({ history = [], ...t }) => {
// // // //         // Yaar kitta irundhu forward aagi vandhuchu (kadaisi forward)
// // // //         const fwd = [...history].reverse().find((h) => h.action === "Forward approved" && h.note !== "Reassigned by admin"); // staff forward mattum
// // // //         // ETA ku munnaadi irundha original date (day wise order maaraama irukka)
// // // //         const eta = history.find((h) => h.action === "ETA approved");
// // // //         // Completed la irundhu Reopen pannadhu → Pending tab
// // // //         const reo = [...history].reverse().find((h) => h.action === "Reopened");
// // // //         return {
// // // //           ...t,
// // // //           etaChanged: !!eta, // staff ETA approve mattum — admin Edit illa
// // // //           reopenedAt: t.status === "pending" && reo ? reo.at : null,
// // // //           reopenedBy: t.status === "pending" && reo ? reopenerName(reo, t.assignedTo) : "", // Self / admin / admin staff peyar
// // // //           forwardedFrom: fwd ? { name: fwd.from || "", at: fwd.at } : null,
// // // //           originalDueDate: eta?.from || t.dueDate,
// // // //           pendingRequest: rMap.get(String(t._id)) || null,
// // // //           lastDecision: dMap.get(String(t._id)) || null,
// // // //         };
// // // //       }),
// // // //     });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // export const myTaskHistory = async (req, res) => {
// // // //   try {
// // // //     const task = await myTaskOr404(req, res);
// // // //     if (!task) return null;
// // // //     return ok(res, { data: task.history || [] });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // export const completeMyTask = async (req, res) => {
// // // //   try {
// // // //     const task = await myTaskOr404(req, res);
// // // //     if (!task) return null;
// // // //     if (task.status !== "pending") return fail(res, "This task is not pending.");
// // // //     task.status = "completed";
// // // //     task.completedAt = new Date();
// // // //     task.completedBy = actorOf(req);
// // // //     task.staffClearedAt = null; // reopen → thirumba complete aanaa, Completed tab la thirumba theriyanum
// // // //     task.history.push(hist(req, "Marked complete", { note: clip(req.body.note, 300) }));
// // // //     await task.save();
// // // //     return ok(res, { message: "Task marked as complete." });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // // Staff — Completed tab clear (oru month / ellaam). Staff page la mattum maraiyum; data delete aagaadhu.
// // // // // body: { month: "YYYY-MM" } (completed aana month, IST) or { month: "all" }
// // // // export const clearMyCompleted = async (req, res) => {
// // // //   try {
// // // //     const month = String(req.body?.month || "").trim();
// // // //     const q = { assignedTo: req.staff._id, status: "completed", staffClearedAt: null };
// // // //     // Filter la theriyura completed tasks mattum (ids) — thannoda tasks mattum dhaan maarum
// // // //     if (Array.isArray(req.body?.ids)) {
// // // //       const ids = req.body.ids.filter(isId).slice(0, 2000);
// // // //       if (!ids.length) return fail(res, "Nothing to clear.");
// // // //       q._id = { $in: ids };
// // // //     } else if (month !== "all") {
// // // //       const m = /^(\d{4})-(\d{2})$/.exec(month);
// // // //       if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return fail(res, "Pick a month to clear.");
// // // //       const y = Number(m[1]), mo = Number(m[2]);
// // // //       // IST month — UTC la 5:30 munnaadi
// // // //       const start = new Date(Date.UTC(y, mo - 1, 1) - 330 * 60000);
// // // //       const end = new Date(Date.UTC(mo === 12 ? y + 1 : y, mo === 12 ? 0 : mo, 1) - 330 * 60000);
// // // //       q.completedAt = { $gte: start, $lt: end };
// // // //     }
// // // //     const r = await taskModel.updateMany(q, { $set: { staffClearedAt: new Date() } });
// // // //     const n = r.modifiedCount || 0;
// // // //     return ok(res, { cleared: n, message: n ? `${n} completed task${n === 1 ? "" : "s"} cleared from your list.` : "Nothing to clear." });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // export const reopenMyTask = async (req, res) => {
// // // //   try {
// // // //     const task = await myTaskOr404(req, res);
// // // //     if (!task) return null;
// // // //     if (task.status !== "completed") return fail(res, "Only completed tasks can be reopened.");
// // // //     task.status = "pending";
// // // //     task.completedAt = null;
// // // //     task.completedBy = null;
// // // //     task.history.push(hist(req, "Reopened", { note: clip(req.body.note, 300) }));
// // // //     await task.save();
// // // //     return ok(res, { message: "Task moved back to pending." });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // export const requestEta = async (req, res) => {
// // // //   try {
// // // //     const task = await myTaskOr404(req, res);
// // // //     if (!task) return null;
// // // //     if (task.status !== "pending") return fail(res, "Only pending tasks can be extended.");
// // // //     const { newDate } = req.body;
// // // //     const reason = clip(req.body.reason, 500);
// // // //     if (!isDay(newDate)) return fail(res, "Please select the new date.");
// // // //     if (newDate < todayIST()) return fail(res, "The new date cannot be in the past.");
// // // //     if (newDate === task.dueDate) return fail(res, "The new date is the same as the current date.");
// // // //     if (!reason) return fail(res, "Please enter the reason.");
// // // //     if (await requestModel.exists({ task: task._id, status: "pending" })) return fail(res, "A request for this task is already waiting for approval.");
// // // //     await requestModel.create({ task: task._id, type: "eta", requestedBy: req.staff._id, newDate, reason });
// // // //     task.history.push(hist(req, "ETA requested", { from: task.dueDate, to: newDate, note: reason }));
// // // //     await task.save();
// // // //     return ok(res, { message: "ETA request sent for approval." });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // export const requestForward = async (req, res) => {
// // // //   try {
// // // //     const task = await myTaskOr404(req, res);
// // // //     if (!task) return null;
// // // //     if (task.status !== "pending") return fail(res, "Only pending tasks can be forwarded.");
// // // //     // Pala per ku forward pannalaam: toStaffIds [..] (pazhaya toStaffId um work aagum)
// // // //     const ids = [...new Set([...(Array.isArray(req.body.toStaffIds) ? req.body.toStaffIds : []), req.body.toStaffId].filter(Boolean).map(String))].slice(0, 20);
// // // //     const reason = clip(req.body.reason, 500);
// // // //     if (!ids.length || !ids.every(isId)) return fail(res, "Please select the employee.");
// // // //     if (ids.includes(String(req.staff._id))) return fail(res, "You cannot forward a task to yourself.");
// // // //     if (!reason) return fail(res, "Please enter the reason.");
// // // //     const found = await staffModel.find({ _id: { $in: ids }, status: { $ne: "Inactive" } }).select("fullName employeeId").lean();
// // // //     if (found.length !== ids.length) return fail(res, "One of the selected employees is not active.");
// // // //     const tos = ids.map((id) => found.find((s) => String(s._id) === id)); // select panna order la
// // // //     if (await requestModel.exists({ task: task._id, status: "pending" })) return fail(res, "A request for this task is already waiting for approval.");
// // // //     await requestModel.create({ task: task._id, type: "forward", requestedBy: req.staff._id, toStaff: tos[0]._id, toStaffs: tos.map((s) => s._id), reason });
// // // //     task.history.push(hist(req, "Forward requested", { to: tos.map((s) => `${s.fullName} (${s.employeeId || ""})`).join(", "), note: reason }));
// // // //     await task.save();
// // // //     return ok(res, { message: "Forward request sent for approval." });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // // Staff thaane pending request-a cancel pannalaam
// // // // export const cancelMyRequest = async (req, res) => {
// // // //   try {
// // // //     if (!isId(req.params.requestId)) return fail(res, "Request not found.", 404);
// // // //     const r = await requestModel.findOne({ _id: req.params.requestId, requestedBy: req.staff._id, status: "pending" });
// // // //     if (!r) return fail(res, "Request not found.", 404);
// // // //     // Delete pannaama "withdrawn" nu vechukkuvom — admin Task Requests la Revoked history la theriyum
// // // //     await requestModel.updateOne({ _id: r._id }, { $set: { status: "withdrawn", decidedBy: actorOf(req), decidedAt: new Date() } });
// // // //     await taskModel.updateOne({ _id: r.task }, { $push: { history: hist(req, r.type === "eta" ? "ETA request withdrawn" : "Forward request withdrawn") } });
// // // //     return ok(res, { message: "Request withdrawn." });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // // ════════════════════════════════════════════════════════════════
// // // // //  5. REQUESTS — admin team approve / reject
// // // // // ════════════════════════════════════════════════════════════════
// // // // export const listRequests = async (req, res) => {
// // // //   try {
// // // //     const q = {};
// // // //     if (["pending", "approved", "rejected", "withdrawn"].includes(req.query.status)) q.status = req.query.status;
// // // //     if (["eta", "forward"].includes(req.query.type)) q.type = req.query.type;
// // // //     const list = await requestModel
// // // //       .find(q)
// // // //       .populate("task", "title tripCode tripStartDate vendorStartDate baseOn variantName dueDate remindDates status kind")
// // // //       .populate("requestedBy", "fullName employeeId designation")
// // // //       .populate("toStaff", "fullName employeeId designation")
// // // //       .populate("toStaffs", "fullName employeeId designation")
// // // //       .sort({ createdAt: -1 })
// // // //       .limit(1000)
// // // //       .lean();
// // // //     const counts = await requestModel.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]);
// // // //     return ok(res, {
// // // //       counts: Object.fromEntries(counts.map((c) => [c._id, c.n])),
// // // //       data: list.map((r) => ({ ...r, requestedBy: staffLite(r.requestedBy), toStaff: staffLite(r.toStaff), toStaffs: (r.toStaffs || []).map(staffLite) })),
// // // //     });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // export const decideRequest = async (req, res) => {
// // // //   try {
// // // //     if (!isId(req.params.id)) return fail(res, "Request not found.", 404);
// // // //     const decision = req.params.decision === "approve" ? "approved" : req.params.decision === "reject" ? "rejected" : "";
// // // //     if (!decision) return fail(res, "Invalid action.");
// // // //     const note = clip(req.body.note, 500);
// // // //     // Ore request ah rendu per approve panna koodaadhu — pending ah irundha mattum
// // // //     const r = await requestModel.findOneAndUpdate(
// // // //       { _id: req.params.id, status: "pending" },
// // // //       { $set: { status: decision, decidedBy: actorOf(req), decidedAt: new Date(), decisionNote: note } },
// // // //       { new: true },
// // // //     );
// // // //     if (!r) return fail(res, "This request is already decided or not found.");
// // // //     const task = await taskModel.findById(r.task);
// // // //     if (!task) return ok(res, { message: `Request ${decision}.` });

// // // //     if (decision === "rejected") {
// // // //       task.history.push(hist(req, r.type === "eta" ? "ETA rejected" : "Forward rejected", { note }));
// // // //       await task.save();
// // // //       return ok(res, { message: "Request rejected." });
// // // //     }
// // // //     if (r.type === "eta") {
// // // //       const from = task.dueDate;
// // // //       task.dueDate = r.newDate;
// // // //       task.remindDates = [r.newDate];
// // // //       task.etaChanged = true;
// // // //       task.history.push(hist(req, "ETA approved", { from, to: r.newDate, note }));
// // // //     } else {
// // // //       const toIds = (r.toStaffs?.length ? r.toStaffs : [r.toStaff]).map(String);
// // // //       const tos = await staffModel.find({ _id: { $in: toIds } }).select("fullName employeeId status").lean();
// // // //       const ordered = toIds.map((id) => tos.find((s) => String(s._id) === id));
// // // //       if (ordered.some((s) => !s || s.status === "Inactive")) {
// // // //         await requestModel.updateOne({ _id: r._id }, { $set: { status: "pending", decidedBy: null, decidedAt: null, decisionNote: "" } });
// // // //         return fail(res, "One of the employees to forward to is no longer active. Please reject this request.");
// // // //       }
// // // //       const prev = await staffModel.findById(task.assignedTo).select("fullName employeeId").lean();
// // // //       const fromText = prev ? `${prev.fullName} (${prev.employeeId || ""})` : "";
// // // //       const label = (s) => `${s.fullName} (${s.employeeId || ""})`;
// // // //       // Mudhal aal ku indha task ae pogum
// // // //       task.assignedTo = ordered[0]._id;
// // // //       task.history.push(hist(req, "Forward approved", { from: fromText, to: ordered.map(label).join(", "), note }));
// // // //       await task.save();
// // // //       // Matha per ku — adhe task oda copy (avangalukku thani assignment). Already irundhaa skip.
// // // //       const skipped = [];
// // // //       for (const s of ordered.slice(1)) {
// // // //         // Occurrence task: indha oru thadavai mattum forward — avangalukku ovvoru vaaram / maasam varaadhu (assignment off la)
// // // //         const occ = task.occurrence || null;
// // // //         const asg = await assignmentModel.findOneAndUpdate(
// // // //           { trip: task.trip || null, template: task.template, staff: s._id },
// // // //           occ
// // // //             ? { $setOnInsert: { trip: null, template: task.template, staff: s._id, variant: null, assignedBy: actorOf(req), active: false } }
// // // //             : { $setOnInsert: { trip: task.trip || null, template: task.template, staff: s._id, variant: task.variant || null, assignedBy: actorOf(req) }, $set: { active: true } },
// // // //           { upsert: true, new: true },
// // // //         );
// // // //         if (await taskModel.exists({ assignment: asg._id, trip: task.trip || null, occurrence: occ, status: { $ne: "cancelled" } })) {
// // // //           skipped.push(s.fullName);
// // // //           continue;
// // // //         }
// // // //         const base = task.toObject();
// // // //         ["_id", "createdAt", "updatedAt", "__v", "completedAt", "completedBy"].forEach((k) => delete base[k]);
// // // //         await taskModel.findOneAndUpdate(
// // // //           { assignment: asg._id, trip: task.trip || null, occurrence: occ },
// // // //           {
// // // //             $set: {
// // // //               ...base,
// // // //               assignment: asg._id,
// // // //               assignedTo: s._id,
// // // //               status: "pending",
// // // //               cancelReason: "",
// // // //               history: [...(base.history || []), hist(req, "Forward approved", { from: fromText, to: label(s), note })],
// // // //             },
// // // //           },
// // // //           { upsert: true },
// // // //         );
// // // //       }
// // // //       return ok(res, { message: skipped.length ? `Request approved. ${skipped.join(", ")} already had this task.` : "Request approved." });
// // // //     }
// // // //     await task.save();
// // // //     return ok(res, { message: "Request approved." });
// // // //   } catch (error) {
// // // //     return oops(res, error);
// // // //   }
// // // // };

// // // // controllers/taskPlannerController.js
// // // // 1. Variant (standard tour name)  2. Costing (trip start / vendor start / auto trip code)
// // // // 3. Task Scheduler (manual / auto once / auto repeat → assign → My Tasks → ETA / Forward requests)
// // // // Routes: routes/taskPlannerRoute.js  →  /api/task-planner/...
// // // // PUDHU collections mattum. Staff READ mattum. Costing la irundhu create aana tour oda lastBookingDate (Trip Start Date) mattum update.
// // // import mongoose from "mongoose";
// // // import staffModel from "../models/staffProfileModel.js";
// // // import tourModel from "../models/tourModel.js"; // linked tour oda status + trip start date sync
// // // import { freeCostings } from "../utils/tourCostingLink.js";
// // // import variantModel from "../models/tourVariantModel.js";
// // // import tripModel from "../models/tourCostingModel.js"; // costing = ovvoru trip
// // // import { taskTemplateModel, assignmentModel, taskModel, requestModel } from "../models/taskSchedulerModel.js";
// // // import {
// // //   todayIST,
// // //   isDay,
// // //   addDays,
// // //   nextTripNumber,
// // //   formatTripCode,
// // //   tripTitle,
// // //   remindDatesFor,
// // //   ruleText,
// // //   dayOf,
// // //   isRepeat,
// // //   occursOn,
// // //   occurrencesBetween,
// // //   nextOccurrence,
// // // } from "../utils/taskPlannerLogic.js";

// // // // ─── helpers ───
// // // const ok = (res, body = {}) => res.status(200).json({ success: true, ...body });
// // // const fail = (res, message, code = 400) => res.status(code).json({ success: false, message });
// // // const oops = (res, error) => {
// // //   console.error("[taskPlanner]", error);
// // //   return res.status(500).json({ success: false, message: "Something went wrong. Please try again." });
// // // };
// // // const isId = (v) => mongoose.isValidObjectId(String(v || ""));
// // // const clip = (v, n = 500) => String(v ?? "").trim().slice(0, n);

// // // // Yaar pannaanga — Admin (atoken) / Tour Admin (ttoken) / staff (stoken)
// // // const actorOf = (req) =>
// // //   req.userType === "staff" && req.staff
// // //     ? { type: "staff", id: String(req.staff._id), name: req.staff.fullName || "", employeeId: req.staff.employeeId || "" }
// // //     : req.headers?.atoken
// // //       ? { type: "admin", id: "", name: "Admin", employeeId: "" }
// // //       : { type: "tourAdmin", id: "", name: "Tour Admin", employeeId: "" };

// // // const hist = (req, action, extra = {}) => ({ action, at: new Date(), by: actorOf(req), ...extra });
// // // // Reopen yaar pannadhu — andha staff thaane na "Self", illana login name (Admin / Tour Admin / admin staff peyar)
// // // const reopenerName = (reo, assigneeId) =>
// // //   !reo?.by ? "" : reo.by.type === "staff" && reo.by.id && String(reo.by.id) === String(assigneeId || "") ? "Self" : reo.by.name || "";

// // // // ─── Linked tour status (tourModel: available / bookingClosed / tripCancelled) ───
// // // const tourOf = (c) => c.tour || c.oldTour || null; // pazhaya tour link um
// // // const toursFor = async (costings) => {
// // //   const ids = [...new Set(costings.filter((c) => tourOf(c)).map((c) => String(tourOf(c))))];
// // //   if (!ids.length) return new Map();
// // //   const tours = await tourModel.find({ _id: { $in: ids } }).select("title available bookingClosed tripCancelled lastBookingDate").lean();
// // //   return new Map(tours.map((t) => [String(t._id), t]));
// // // };
// // // //  Cancelled / Booking Closed / Available / Unavailable / Not linked (tour innum create aagala)
// // // export const statusOf = (costing, tours) => {
// // //   if (!tourOf(costing)) return "Not linked";
// // //   const t = tours.get(String(tourOf(costing)));
// // //   if (!t) return "Tour deleted";
// // //   if (t.tripCancelled === true) return "Cancelled";
// // //   if (t.bookingClosed === true) return "Booking Closed";
// // //   return t.available === false ? "Unavailable" : "Available";
// // // };

// // // const staffLite = (s) => (s ? { _id: s._id, fullName: s.fullName || "", employeeId: s.employeeId || "", designation: s.designation || "" } : null);

// // // // ════════════════════════════════════════════════════════════════
// // // //  Auto task create: assignment + trip → staff ku task (illana mattum)
// // // //  My Tasks open / assign / trip create aagum bodhu run aagum.
// // // // ════════════════════════════════════════════════════════════════
// // // const SYNC_PAST_DAYS = 60; // 60 naal munnaadi start aana trips varaikkum
// // // const REPEAT_PAST_DAYS = 31; // Occurrence task: miss aana pazhaya thadavaigal — max 31 naal munnaadi varaikkum

// // // // Pazhaya unique index {assignment, trip} → {assignment, trip, occurrence}. Data maaraadhu; index mattum.
// // // // Mudhalla pudhusa create (pazhaya data ellaam unique dhaan), apram pazhaiyadha drop. Ore oru thadavai run aagum.
// // // let taskIndexReady = null;
// // // export const ensureTaskIndexes = () => {
// // //   if (!taskIndexReady) {
// // //     taskIndexReady = (async () => {
// // //       const col = taskModel.collection;
// // //       await col.createIndex({ assignment: 1, trip: 1, occurrence: 1 }, { unique: true });
// // //       const list = await col.indexes().catch(() => []);
// // //       if (list.some((i) => i.name === "assignment_1_trip_1")) await col.dropIndex("assignment_1_trip_1");
// // //     })().catch((e) => {
// // //       taskIndexReady = null;
// // //       console.error("Task index update failed:", e?.message || e);
// // //     });
// // //   }
// // //   return taskIndexReady;
// // // };

// // // // Occurrence task — ore thadavai (date d) ku task document
// // // const repeatDoc = (a, t, d) => ({
// // //   template: t._id,
// // //   variant: null,
// // //   variantName: "",
// // //   title: t.title,
// // //   description: t.description || "",
// // //   daysBefore: null,
// // //   assignedTo: a.staff?._id || a.staff,
// // //   status: "pending",
// // //   history: [{ action: "Assigned", at: new Date(), by: a.assignedBy || {} }],
// // //   tripCode: "",
// // //   tripStartDate: "",
// // //   vendorStartDate: "",
// // //   baseOn: "trip",
// // //   kind: "manual",
// // //   repeatEvery: t.repeatEvery,
// // //   remindDates: [d],
// // //   dueDate: d,
// // // });

// // // // Occurrence task: indha assignment ku inniku varaikkum ulla thadavaigal + adutha oru thadavai (staff ku munnaadiye theriyum)
// // // const repeatOps = (a) => {
// // //   const t = a.template;
// // //   const today = todayIST();
// // //   let from = t.manualDate || today;
// // //   const since = a.since || dayOf(a.createdAt || Date.now());
// // //   if (since > from) from = since;
// // //   if (t.resumedAt && dayOf(t.resumedAt) > from) from = dayOf(t.resumedAt);
// // //   if (addDays(today, -REPEAT_PAST_DAYS) > from) from = addDays(today, -REPEAT_PAST_DAYS);
// // //   const next = nextOccurrence(t, today); // inniku / apram vara mudhal thadavai (since adhukku apram na — innum onnum illa)
// // //   let to = next || today;
// // //   if (t.manualEndDate && to > t.manualEndDate) to = t.manualEndDate;
// // //   return occurrencesBetween(t, from, to, 40).map((d) => ({
// // //     updateOne: {
// // //       filter: { assignment: a._id, trip: null, occurrence: d },
// // //       update: { $setOnInsert: repeatDoc(a, t, d) },
// // //       upsert: true,
// // //     },
// // //   }));
// // // };

// // // // Date (Mongo Date) → "YYYY-MM-DD" (IST)
// // // const istDay = (d) => {
// // //   if (!d) return "";
// // //   const t = new Date(d).getTime();
// // //   return Number.isNaN(t) ? "" : new Date(t + 330 * 60000).toISOString().slice(0, 10);
// // // };

// // // // Trip / vendor date maarina → adhu vechu count aagura pending tasks oda remind date um maarum (ETA approve / admin edit aanadhu thavira)
// // // const redateTripTasks = async (trip, prevStart, prevVendor, by) => {
// // //   const tripMoved = trip.tripStartDate !== prevStart;
// // //   const vendorMoved = (trip.vendorStartDate || "") !== (prevVendor || "");
// // //   if (!tripMoved && !vendorMoved) return;
// // //   const tasks = await taskModel.find({ trip: trip._id, status: "pending", etaChanged: false }).populate("template");
// // //   for (const t of tasks) {
// // //     if (!t.template || t.template.type === "manual") continue;
// // //     const onVendor = (t.baseOn || t.template.baseOn) === "vendor";
// // //     if (onVendor ? !vendorMoved : !tripMoved) continue;
// // //     const remind = remindDatesFor({ ...t.template.toObject(), baseOn: onVendor ? "vendor" : "trip" }, trip.tripStartDate, trip.vendorStartDate);
// // //     if (!remind.length) continue;
// // //     t.remindDates = remind;
// // //     t.dueDate = remind[remind.length - 1];
// // //     t.history.push(
// // //       onVendor
// // //         ? { ...by, action: "Vendor date changed", from: prevVendor || "", to: trip.vendorStartDate || "" }
// // //         : { ...by, action: "Trip date changed", from: prevStart, to: trip.tripStartDate },
// // //     );
// // //     await t.save();
// // //   }
// // //   await taskModel.updateMany({ trip: trip._id }, { $set: { tripStartDate: trip.tripStartDate, vendorStartDate: trip.vendorStartDate || "" } });
// // // };

// // // export const syncTasks = async ({ staffId, variantId, tripId } = {}) => {
// // //   await ensureTaskIndexes();
// // //   // Assign ellaam TRIP wise — ovvoru assignment ku oru task
// // //   const aQuery = { active: true };
// // //   if (staffId) aQuery.staff = staffId;
// // //   if (variantId) aQuery.variant = variantId;
// // //   if (tripId) aQuery.trip = tripId;
// // //   const assignments = await assignmentModel.find(aQuery).populate("template").lean();
// // //   const live = assignments.filter((a) => a.template && a.template.active && (a.trip || a.template.type === "manual"));
// // //   if (!live.length) return 0;

// // //   const tripIds = [...new Set(live.filter((a) => a.trip).map((a) => String(a.trip)))];
// // //   const allTrips = await tripModel
// // //     .find({ _id: { $in: tripIds }, $or: [{ tripStartDate: { $gte: addDays(todayIST(), -SYNC_PAST_DAYS) } }, { fromOldTour: true }] })
// // //     .lean();
// // //   // Linked tour cancel aanaa → andha trip oda pending tasks maraiyum; marupadi reopen aanaa thirumba varum
// // //   const tours = await toursFor(allTrips);
// // //   // Pazhaya tour la Trip Start Date maathirundhaa — link record + tasks date um maarum
// // //   for (const t of allTrips.filter((x) => x.fromOldTour)) {
// // //     const day = istDay(tours.get(String(t.oldTour))?.lastBookingDate);
// // //     if (day && day !== t.tripStartDate) {
// // //       const prev = t.tripStartDate;
// // //       await tripModel.updateOne({ _id: t._id }, { $set: { tripStartDate: day } });
// // //       t.tripStartDate = day;
// // //       await redateTripTasks(t, prev, t.vendorStartDate || "", { action: "", at: new Date(), by: { type: "system", name: "System" } });
// // //     }
// // //   }
// // //   const cancelledIds = allTrips.filter((t) => statusOf(t, tours) === "Cancelled").map((t) => t._id);
// // //   const liveIds = allTrips.filter((t) => statusOf(t, tours) !== "Cancelled").map((t) => t._id);
// // //   const sys = { action: "", at: new Date(), by: { type: "system", name: "System" } };
// // //   if (cancelledIds.length) {
// // //     await taskModel.updateMany(
// // //       { trip: { $in: cancelledIds }, status: "pending" },
// // //       { $set: { status: "cancelled", cancelReason: "trip" }, $push: { history: { ...sys, action: "Trip cancelled" } } },
// // //     );
// // //   }
// // //   if (liveIds.length) {
// // //     await taskModel.updateMany(
// // //       { trip: { $in: liveIds }, status: "cancelled", cancelReason: "trip" },
// // //       { $set: { status: "pending", cancelReason: "" }, $push: { history: { ...sys, action: "Trip reopened" } } },
// // //     );
// // //   }
// // //   const tripMap = new Map(allTrips.filter((t) => statusOf(t, tours) !== "Cancelled").map((t) => [String(t._id), t]));
// // //   // Pazhaya tasks la vendor date illana / maarirundha — copy mattum (remind date thodaadhu)
// // //   if (allTrips.length) {
// // //     await taskModel.bulkWrite(
// // //       allTrips.map((t) => ({
// // //         updateMany: { filter: { trip: t._id, vendorStartDate: { $ne: t.vendorStartDate || "" } }, update: { $set: { vendorStartDate: t.vendorStartDate || "" } } },
// // //       })),
// // //       { ordered: false },
// // //     );
// // //   }

// // //   // Occurrence task: Inactive aana staff ku (velaiya vittu poitaanga) pudhu thadavaigal varaadhu
// // //   const repStaff = [...new Set(live.filter((a) => isRepeat(a.template)).map((a) => String(a.staff)))];
// // //   const inactive = new Set(
// // //     repStaff.length ? (await staffModel.find({ _id: { $in: repStaff }, status: "Inactive" }).select("_id").lean()).map((x) => String(x._id)) : [],
// // //   );
// // //   const ops = [];
// // //   for (const a of live) {
// // //     // Occurrence basis (ovvoru vaaram / maasam) — trip illa; ovvoru thadavaiyum thani task
// // //     if (isRepeat(a.template)) {
// // //       if (!a.trip && !inactive.has(String(a.staff))) ops.push(...repeatOps(a));
// // //       continue;
// // //     }
// // //     // Trip illaadha manual task — trip details illaama
// // //     const t = a.trip ? tripMap.get(String(a.trip)) : { _id: null, variantName: "", tripCode: "", tripStartDate: "", vendorStartDate: "" };
// // //     if (!t) continue;
// // //     const remind = remindDatesFor(a.template, t.tripStartDate, t.vendorStartDate);
// // //     if (!remind.length) continue;
// // //     ops.push({
// // //       updateOne: {
// // //         filter: { assignment: a._id, trip: t._id, occurrence: null },
// // //         update: {
// // //           $setOnInsert: {
// // //             template: a.template._id,
// // //             variant: a.variant,
// // //             variantName: t.variantName || "",
// // //             title: a.template.title,
// // //             description: a.template.description || "",
// // //             daysBefore: a.template.daysBefore,
// // //             assignedTo: a.staff,
// // //             status: "pending",
// // //             history: [{ action: "Assigned", at: new Date(), by: a.assignedBy || {} }],
// // //             tripCode: t.tripCode,
// // //             tripStartDate: t.tripStartDate,
// // //             vendorStartDate: t.vendorStartDate || "",
// // //             baseOn: a.template.type === "manual" ? "trip" : a.template.baseOn || "trip",
// // //             kind: a.template.type === "manual" ? "manual" : a.template.mode === "repeat" ? "repeat" : "once",
// // //             remindDates: remind,
// // //             dueDate: remind[remind.length - 1],
// // //           },
// // //         },
// // //         upsert: true,
// // //       },
// // //     });
// // //   }
// // //   if (!ops.length) return 0;
// // //   try {
// // //     const r = await taskModel.bulkWrite(ops, { ordered: false });
// // //     return r.upsertedCount || 0;
// // //   } catch (e) {
// // //     if (e?.code === 11000 || e?.writeErrors) return 0; // rendu request ore nerathula — duplicate skip
// // //     throw e;
// // //   }
// // // };

// // // // ════════════════════════════════════════════════════════════════
// // // //  STAFF LIST (assign / forward dropdown) — Active staff mattum
// // // // ════════════════════════════════════════════════════════════════
// // // export const listStaffOptions = async (req, res) => {
// // //   try {
// // //     const staff = await staffModel
// // //       .find({ status: { $ne: "Inactive" } })
// // //       .select("fullName employeeId designation department loginEnabled")
// // //       .sort({ fullName: 1 })
// // //       .lean();
// // //     return ok(res, { data: staff.map((s) => ({ ...staffLite(s), loginEnabled: !!s.loginEnabled })) });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // // ════════════════════════════════════════════════════════════════
// // // //  1. VARIANTS
// // // // ════════════════════════════════════════════════════════════════
// // // export const listVariants = async (req, res) => {
// // //   try {
// // //     const variants = await variantModel.find({}).sort({ name: 1 }).lean();
// // //     const counts = await tripModel.aggregate([{ $group: { _id: "$variant", n: { $sum: 1 }, last: { $max: "$tripStartDate" } } }]);
// // //     const cMap = new Map(counts.map((c) => [String(c._id), c]));
// // //     return ok(res, {
// // //       data: variants.map((v) => ({ ...v, tripCount: cMap.get(String(v._id))?.n || 0, lastTripDate: cMap.get(String(v._id))?.last || "" })),
// // //     });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // export const createVariant = async (req, res) => {
// // //   try {
// // //     const name = clip(req.body.name, 120).toUpperCase(); // tour name eppovum CAPITAL la save
// // //     if (!name) return fail(res, "Please enter the tour name.");
// // //     const dupName = await variantModel.findOne({ name }).collation({ locale: "en", strength: 2 }).lean();
// // //     if (dupName) return fail(res, "A variant with this tour name already exists.");
// // //     const v = await variantModel.create({ name, createdBy: actorOf(req) });
// // //     return ok(res, { message: "Variant created.", data: v });
// // //   } catch (error) {
// // //     if (error?.code === 11000) return fail(res, "This tour name already exists.");
// // //     return oops(res, error);
// // //   }
// // // };

// // // export const updateVariant = async (req, res) => {
// // //   try {
// // //     if (!isId(req.params.id)) return fail(res, "Variant not found.", 404);
// // //     const v = await variantModel.findById(req.params.id);
// // //     if (!v) return fail(res, "Variant not found.", 404);
// // //     if (req.body.name !== undefined) {
// // //       const name = clip(req.body.name, 120).toUpperCase(); // rename um CAPITAL la
// // //       if (!name) return fail(res, "Please enter the tour name.");
// // //       const dup = await variantModel.findOne({ name, _id: { $ne: v._id } }).collation({ locale: "en", strength: 2 }).lean();
// // //       if (dup) return fail(res, "A variant with this tour name already exists.");
// // //       v.name = name;
// // //     }
// // //     if (req.body.active !== undefined) v.active = !!req.body.active;
// // //     await v.save();
// // //     if (req.body.name !== undefined) {
// // //       await tripModel.updateMany({ variant: v._id }, { $set: { variantName: v.name } });
// // //       await taskModel.updateMany({ variant: v._id }, { $set: { variantName: v.name } });
// // //       // Link aana tours title um pudhu peyar la ("NEP03 - NEW NAME DEC 2026")
// // //       const linked = await tripModel.find({ variant: v._id, tour: { $ne: null } }).select("tour tripStartDate tripCode").lean();
// // //       if (linked.length) {
// // //         await tourModel.bulkWrite(
// // //           linked.map((t) => ({
// // //             updateOne: { filter: { _id: t.tour, costing: t._id }, update: { $set: { title: tripTitle(v.name, t.tripStartDate, t.tripCode) } } },
// // //           })),
// // //           { ordered: false },
// // //         );
// // //         await tripModel.bulkWrite(
// // //           linked.map((t) => ({ updateOne: { filter: { _id: t._id }, update: { $set: { tourTitle: tripTitle(v.name, t.tripStartDate, t.tripCode) } } } })),
// // //           { ordered: false },
// // //         );
// // //       }
// // //     }
// // //     return ok(res, { message: "Variant updated.", data: v });
// // //   } catch (error) {
// // //     if (error?.code === 11000) return fail(res, "This tour name or code already exists.");
// // //     return oops(res, error);
// // //   }
// // // };

// // // // Thappa create panna variant ah delete — costing / task edhuvum illana mattum
// // // export const deleteVariant = async (req, res) => {
// // //   try {
// // //     if (!isId(req.params.id)) return fail(res, "Variant not found.", 404);
// // //     const v = await variantModel.findById(req.params.id).lean();
// // //     if (!v) return fail(res, "Variant not found.", 404);
// // //     const trips = await tripModel.countDocuments({ variant: v._id });
// // //     if (trips) return fail(res, `"${v.name}" has ${trips} costing${trips === 1 ? "" : "s"}. It can't be deleted. Make it inactive instead.`);
// // //     const tasks = await taskModel.countDocuments({ variant: v._id });
// // //     if (tasks) return fail(res, `"${v.name}" has staff tasks. It can't be deleted. Make it inactive instead.`);
// // //     await assignmentModel.deleteMany({ variant: v._id, trip: null }); // pazhaya variant-wise assignment irundhaa
// // //     await variantModel.deleteOne({ _id: v._id });
// // //     return ok(res, { message: `"${v.name}" deleted.` });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // // ════════════════════════════════════════════════════════════════
// // // //  2. COSTING (ovvoru trip — auto trip code)
// // // //     Mudhal costing: trip code manual (e.g. AV012). Apram ellaam auto.
// // // //     Kadaisi trip oda linked tour:
// // // //       Booking closed / Available / Unavailable / innum link aagala → adutha number (AV013)
// // // //       Cancelled → adhe number + letter (AV012A, AV012B …)
// // // //       "Skip serial" → eppovum adutha number
// // // // ════════════════════════════════════════════════════════════════
// // // const MANUAL_CODE = /^([A-Z]{1,6})(\d{1,4})?$/; // "AV012" / "NEP01" (type panna digits apdiye) or "AV" (→ 001)

// // // const NO_TOUR = ["Not linked", "Tour deleted"];
// // // const blockedMsg = (code) => `Create the tour for ${code} in Add Tour first. Then you can create the next costing.`;

// // // const computeNextCode = async (variant, skip) => {
// // //   if (!variant.code) return { needsManual: true };
// // //   const trips = await tripModel.find({ variant: variant._id }).select("serial suffix tripCode tour manualCode codeDigits createdAt").sort({ createdAt: 1 }).lean();
// // //   const tours = await toursFor(trips);
// // //   const withStatus = trips.map((t) => ({ ...t, status: statusOf(t, tours) }));
// // //   const n = nextTripNumber(withStatus, { skip });
// // //   // Digits — mudhal (manual) costing la type pannadhu (NEP01 → 2). Pazhaya costing la field illana 3.
// // //   const dg = (trips.find((t) => t.manualCode) || trips[0])?.codeDigits || 3;
// // //   const normal = nextTripNumber(withStatus, { skip: false });
// // //   const last = withStatus.length
// // //     ? withStatus.slice().sort((a, b) => a.serial - b.serial || String(a.suffix).length - String(b.suffix).length || String(a.suffix).localeCompare(String(b.suffix))).pop()
// // //     : null;
// // //   return {
// // //     needsManual: false,
// // //     tripCode: formatTripCode(variant.code, n.serial, n.suffix, dg),
// // //     serial: n.serial,
// // //     suffix: n.suffix,
// // //     digits: dg,
// // //     normalCode: formatTripCode(variant.code, normal.serial, normal.suffix, dg),
// // //     skipCode: formatTripCode(variant.code, nextTripNumber(withStatus, { skip: true }).serial, "", dg),
// // //     lastTrip: last ? { tripCode: last.tripCode, status: last.status } : null,
// // //     // Kadaisi trip ku innum tour create pannala → adutha code venaam
// // //     blockedBy: last && NO_TOUR.includes(last.status) ? last.tripCode : "",
// // //   };
// // // };

// // // export const nextTripCode = async (req, res) => {
// // //   try {
// // //     const { variantId } = req.query;
// // //     if (!isId(variantId)) return fail(res, "Please select a variant.");
// // //     const variant = await variantModel.findById(variantId).lean();
// // //     if (!variant) return fail(res, "Variant not found.", 404);
// // //     const out = await computeNextCode(variant, req.query.skip === "1");
// // //     return ok(res, { data: out });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // export const listTrips = async (req, res) => {
// // //   try {
// // //     const q = req.query.withOld === "1" ? {} : { fromOldTour: { $ne: true } }; // Tour Costing page la pazhaya tour link varaadhu
// // //     if (isId(req.query.variantId)) q.variant = req.query.variantId;
// // //     if (isDay(req.query.from)) q.tripStartDate = { ...(q.tripStartDate || {}), $gte: req.query.from };
// // //     if (isDay(req.query.to)) q.tripStartDate = { ...(q.tripStartDate || {}), $lte: req.query.to };
// // //     const trips = await tripModel.find(q).select("-history").sort({ tripStartDate: 1, tripCode: 1 }).limit(2000).lean();
// // //     const tours = await toursFor(trips);
// // //     let data = trips.map((t) => ({ ...t, status: statusOf(t, tours) }));
// // //     if (req.query.status) data = data.filter((t) => t.status === req.query.status);
// // //     return ok(res, { data });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // // Add Tour page dropdown — innum tour create pannaadha costings
// // // export const listCostingsForTour = async (req, res) => {
// // //   try {
// // //     return ok(res, { data: await freeCostings() });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // export const createTrip = async (req, res) => {
// // //   try {
// // //     const { variantId, tripStartDate, vendorStartDate } = req.body;
// // //     const skip = !!req.body.skipSerial;
// // //     if (!isId(variantId)) return fail(res, "Please select a variant.");
// // //     if (!isDay(tripStartDate)) return fail(res, "Please select the trip start date.");
// // //     if (vendorStartDate && !isDay(vendorStartDate)) return fail(res, "Please select a valid vendor start date.");
// // //     let variant = await variantModel.findById(variantId).lean();
// // //     if (!variant) return fail(res, "Variant not found.", 404);
// // //     if (!variant.active) return fail(res, "This variant is inactive.");

// // //     // ── Mudhal costing: trip code manual ──
// // //     if (!variant.code) {
// // //       const typed = clip(req.body.manualCode, 12).toUpperCase().replace(/\s+/g, "");
// // //       const m = MANUAL_CODE.exec(typed);
// // //       if (!m) return fail(res, "Please enter the first trip code, e.g. AV001 (letters, then the number).");
// // //       const code = m[1];
// // //       const serial = m[2] ? parseInt(m[2], 10) : 1;
// // //       const digits = m[2] ? m[2].length : 3; // NEP01 → 2 digit, apram NEP02, NEP03…
// // //       if (serial < 1) return fail(res, "The trip number must be 1 or more.");
// // //       const used = await variantModel.findOne({ code, _id: { $ne: variant._id } }).lean();
// // //       if (used) return fail(res, `Code ${code} is already used for "${used.name}".`);
// // //       const tripCode = formatTripCode(code, serial, "", digits);
// // //       if (await tripModel.exists({ tripCode })) return fail(res, `Trip code ${tripCode} already exists.`);
// // //       try {
// // //         const set = await variantModel.updateOne({ _id: variant._id, code: { $exists: false } }, { $set: { code } });
// // //         if (!set.modifiedCount) return fail(res, "The trip code for this variant was just set by someone else. Please refresh.");
// // //       } catch (e) {
// // //         if (e?.code === 11000) return fail(res, `Code ${code} is already used.`);
// // //         throw e;
// // //       }
// // //       const trip = await tripModel.create({
// // //         variant: variant._id,
// // //         variantName: variant.name,
// // //         code,
// // //         serial,
// // //         suffix: "",
// // //         tripCode,
// // //         tripStartDate,
// // //         vendorStartDate: vendorStartDate || undefined,
// // //         manualCode: true,
// // //         codeDigits: digits,
// // //         createdBy: actorOf(req),
// // //         history: [hist(req, "Created", { to: tripCode, note: "First trip code entered manually" })],
// // //       });
// // //       await syncTasks({ variantId: variant._id, tripId: trip._id });
// // //       return ok(res, { message: `Costing ${trip.tripCode} created.`, data: trip });
// // //     }

// // //     // ── Apram: auto. Rendu per ore nerathula create pannaa duplicate code varaama — retry ──
// // //     for (let attempt = 0; attempt < 3; attempt += 1) {
// // //       const next = await computeNextCode(variant, skip);
// // //       if (next.blockedBy) return fail(res, blockedMsg(next.blockedBy));
// // //       try {
// // //         const trip = await tripModel.create({
// // //           variant: variant._id,
// // //           variantName: variant.name,
// // //           code: variant.code,
// // //           serial: next.serial,
// // //           suffix: next.suffix,
// // //           tripCode: next.tripCode,
// // //           tripStartDate,
// // //           vendorStartDate: vendorStartDate || undefined,
// // //           skippedSerial: skip && next.tripCode !== next.normalCode,
// // //           codeDigits: next.digits,
// // //           createdBy: actorOf(req),
// // //           history: [hist(req, "Created", { to: next.tripCode, note: skip && next.tripCode !== next.normalCode ? `Serial skipped (instead of ${next.normalCode})` : "" })],
// // //         });
// // //         await syncTasks({ variantId: variant._id, tripId: trip._id });
// // //         return ok(res, { message: `Costing ${trip.tripCode} created.`, data: trip });
// // //       } catch (e) {
// // //         if (e?.code !== 11000) throw e;
// // //         variant = await variantModel.findById(variantId).lean();
// // //       }
// // //     }
// // //     return fail(res, "Could not create the trip code. Please try again.");
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // // Dates maathradhu (tour link → Add Tour page la costing select pannum podhu thaanaa aagum)
// // // export const updateTrip = async (req, res) => {
// // //   try {
// // //     if (!isId(req.params.id)) return fail(res, "Costing not found.", 404);
// // //     const trip = await tripModel.findById(req.params.id);
// // //     if (trip?.fromOldTour) return fail(res, "This is an old tour. Change its date in the tour itself.");
// // //     if (!trip) return fail(res, "Costing not found.", 404);
// // //     const { tripStartDate, vendorStartDate } = req.body;
// // //     const prevStart = trip.tripStartDate;
// // //     const prevVendor = trip.vendorStartDate || "";

// // //     if (tripStartDate !== undefined) {
// // //       if (!isDay(tripStartDate)) return fail(res, "Please select a valid trip start date.");
// // //       if (tripStartDate !== prevStart) {
// // //         trip.history.push(hist(req, "Start date changed", { from: prevStart, to: tripStartDate }));
// // //         trip.tripStartDate = tripStartDate;
// // //       }
// // //     }
// // //     if (vendorStartDate !== undefined) {
// // //       if (vendorStartDate && !isDay(vendorStartDate)) return fail(res, "Please select a valid vendor start date.");
// // //       if ((vendorStartDate || "") !== (trip.vendorStartDate || "")) {
// // //         trip.history.push(hist(req, "Vendor start date changed", { from: trip.vendorStartDate || "", to: vendorStartDate || "" }));
// // //         trip.vendorStartDate = vendorStartDate || undefined;
// // //       }
// // //     }
// // //     await trip.save();

// // //     // Trip / vendor date maarina → adhu vechu count aagura pending tasks oda remind date um maarum (ETA approve / admin edit aanadhu thavira)
// // //     const tripMoved = trip.tripStartDate !== prevStart;
// // //     const vendorMoved = (trip.vendorStartDate || "") !== prevVendor;
// // //     if (tripMoved || vendorMoved) {
// // //       const tasks = await taskModel.find({ trip: trip._id, status: "pending", etaChanged: false }).populate("template");
// // //       for (const t of tasks) {
// // //         if (!t.template || t.template.type === "manual") continue;
// // //         const onVendor = (t.baseOn || t.template.baseOn) === "vendor";
// // //         if (onVendor ? !vendorMoved : !tripMoved) continue;
// // //         const remind = remindDatesFor({ ...t.template.toObject(), baseOn: onVendor ? "vendor" : "trip" }, trip.tripStartDate, trip.vendorStartDate);
// // //         if (!remind.length) continue; // vendor date eduthutaa pazhaya date apdiye
// // //         t.remindDates = remind;
// // //         t.dueDate = remind[remind.length - 1];
// // //         t.history.push(
// // //           onVendor
// // //             ? hist(req, "Vendor date changed", { from: prevVendor, to: trip.vendorStartDate || "" })
// // //             : hist(req, "Trip date changed", { from: prevStart, to: trip.tripStartDate }),
// // //         );
// // //         await t.save();
// // //       }
// // //       await taskModel.updateMany({ trip: trip._id }, { $set: { tripStartDate: trip.tripStartDate, vendorStartDate: trip.vendorStartDate || "" } });
// // //     }
// // //     if (tripMoved) {
// // //       // Link aana tour la um "Trip Start Date" (tourModel.lastBookingDate) update — adhu mattum
// // //       // Title um ("AV012 - AGRA VARANASI FEB 2027") month maarinaa maarum
// // //       if (trip.tour)
// // //         await tourModel.updateOne(
// // //           { _id: trip.tour, costing: trip._id },
// // //           { $set: { lastBookingDate: new Date(trip.tripStartDate), title: tripTitle(trip.variantName, trip.tripStartDate, trip.tripCode) } },
// // //         );
// // //     }
// // //     await syncTasks({ variantId: trip.variant, tripId: trip._id });
// // //     const tours = await toursFor([trip]);
// // //     return ok(res, { message: "Costing updated.", data: { ...trip.toObject(), status: statusOf(trip, tours) } });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // // ════════════════════════════════════════════════════════════════
// // // //  3a. TASK TEMPLATES (manual / auto once / auto repeat)
// // // // ════════════════════════════════════════════════════════════════
// // // const readTemplateBody = (body) => {
// // //   const title = clip(body.title, 150);
// // //   const description = clip(body.description, 1000);
// // //   // "occurrence" = Occurrence basis → DB la type "manual" + repeatEvery (matha manual task maadhiriye trip illaama assign)
// // //   const occ = body.type === "occurrence" || (body.type === "manual" && ["week", "month"].includes(body.repeatEvery));
// // //   const type = occ || body.type === "manual" ? "manual" : body.type === "auto" ? "auto" : "";
// // //   if (!title) return { error: "Please enter the task title." };
// // //   if (!type) return { error: "Please choose Manual or Auto." };
// // //   const noRepeat = { repeatEvery: "", repeatWeekdays: [], repeatMonthDays: [] };
// // //   // Default employees (automatic / manual) — occurrence ku Assign la dhaan employee select
// // //   const defaultStaff = occ ? [] : [...new Set((Array.isArray(body.defaultStaff) ? body.defaultStaff : []).map((x) => String(x?._id || x)).filter(isId))].slice(0, 50);
// // //   if (occ) {
// // //     const every = body.repeatEvery === "month" ? "month" : body.repeatEvery === "week" ? "week" : "";
// // //     if (!every) return { error: "Please choose every week or every month." };
// // //     const pick = (list, lo, hi) => [...new Set((Array.isArray(list) ? list : []).map(Number).filter((n) => Number.isInteger(n) && n >= lo && n <= hi))].sort((a, b) => a - b);
// // //     const repeatWeekdays = every === "week" ? pick(body.repeatWeekdays, 0, 6) : [];
// // //     const repeatMonthDays = every === "month" ? pick(body.repeatMonthDays, 1, 31) : [];
// // //     if (every === "week" && !repeatWeekdays.length) return { error: "Please pick at least one day of the week." };
// // //     if (every === "month" && !repeatMonthDays.length) return { error: "Please pick at least one date of the month." };
// // //     if (!isDay(body.manualDate)) return { error: "Please select the start date." };
// // //     const end = body.manualEndDate ? String(body.manualEndDate) : "";
// // //     if (end && !isDay(end)) return { error: "Please select a valid end date." };
// // //     if (end && end < body.manualDate) return { error: "End date must be on or after the start date." };
// // //     const data = { title, description, type, mode: "", daysBefore: null, manualDate: body.manualDate, manualEndDate: end, manualWeekdays: [], repeatEvery: every, repeatWeekdays, repeatMonthDays, defaultStaff };
// // //     if (!nextOccurrence(data, body.manualDate)) return { error: "None of the picked days fall between the start and end dates." };
// // //     return { data };
// // //   }
// // //   if (type === "manual") {
// // //     if (!isDay(body.manualDate)) return { error: "Please select the from date." };
// // //     const end = body.manualEndDate ? String(body.manualEndDate) : "";
// // //     if (end && !isDay(end)) return { error: "Please select a valid to date." };
// // //     if (end && end < body.manualDate) return { error: "To date must be on or after the from date." };
// // //     const realEnd = end && end !== body.manualDate ? end : "";
// // //     // Kizhamai (eg. ovvoru Friday) — from–to irundhaa mattum
// // //     const weekdays = realEnd && Array.isArray(body.manualWeekdays)
// // //       ? [...new Set(body.manualWeekdays.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))]
// // //       : [];
// // //     if (!weekdays.length && realEnd && addDays(body.manualDate, 61) < realEnd) return { error: "For every-day reminders, from and to dates can be at most 62 days apart. Pick days of the week for a longer range." };
// // //     if (weekdays.length && addDays(body.manualDate, 366) < realEnd) return { error: "From and to dates can be at most 1 year apart." };
// // //     const data = { title, description, type, mode: "", daysBefore: null, manualDate: body.manualDate, manualEndDate: realEnd, manualWeekdays: weekdays, ...noRepeat, defaultStaff };
// // //     if (!remindDatesFor(data).length) return { error: "None of the selected days fall between the from and to dates." };
// // //     return { data };
// // //   }
// // //   const mode = body.mode === "repeat" ? "repeat" : "once";
// // //   const baseOn = body.baseOn === "vendor" ? "vendor" : "trip";
// // //   const days = Number(body.daysBefore);
// // //   if (!Number.isInteger(days) || days < 0 || days > 365) return { error: `Days before ${baseOn} start must be a whole number from 0 to 365.` };
// // //   return { data: { title, description, type, mode, baseOn, daysBefore: days, manualDate: undefined, manualEndDate: undefined, manualWeekdays: [], ...noRepeat, defaultStaff } };
// // // };

// // // export const listTemplates = async (req, res) => {
// // //   try {
// // //     const q = req.query.all === "1" ? { deletedAt: null } : { active: true, deletedAt: null };
// // //     const list = await taskTemplateModel.find(q).sort({ type: 1, daysBefore: -1, title: 1 }).lean();
// // //     // Adutha remind date (inniku / apram) — endha trip ku
// // //     const today = todayIST();
// // //     const next = await taskModel.aggregate([
// // //       { $match: { template: { $in: list.map((t) => t._id) }, status: "pending" } },
// // //       { $unwind: "$remindDates" },
// // //       { $match: { remindDates: { $gte: today } } },
// // //       { $sort: { remindDates: 1 } },
// // //       { $group: { _id: "$template", date: { $first: "$remindDates" }, tripCode: { $first: "$tripCode" } } },
// // //     ]);
// // //     const nMap = new Map(next.map((n) => [String(n._id), n]));
// // //     // Default employees peyar + occurrence task ippo yaarukku pogudhu (trip illaadha active assignments)
// // //     const occIds = list.filter((t) => isRepeat(t)).map((t) => t._id);
// // //     const occAsg = occIds.length ? await assignmentModel.find({ template: { $in: occIds }, trip: null, active: true }).select("template staff").lean() : [];
// // //     const staffIdsAll = [...new Set([...list.flatMap((t) => (t.defaultStaff || []).map(String)), ...occAsg.map((a) => String(a.staff))])];
// // //     const people = staffIdsAll.length ? await staffModel.find({ _id: { $in: staffIdsAll } }).select("fullName employeeId designation status").lean() : [];
// // //     const pMap = new Map(people.map((p) => [String(p._id), { ...staffLite(p), inactive: p.status === "Inactive" }]));
// // //     return ok(res, {
// // //       data: list.map((t) => {
// // //         const n = nMap.get(String(t._id));
// // //         const defaultStaff = (t.defaultStaff || []).map(String).filter((id) => pMap.has(id));
// // //         return {
// // //           ...t,
// // //           rule: ruleText(t),
// // //           nextDate: n?.date || "",
// // //           nextTripCode: n?.tripCode || "",
// // //           defaultStaff,
// // //           defaultStaffList: defaultStaff.map((id) => pMap.get(id)),
// // //           givenTo: isRepeat(t) ? [...new Set(occAsg.filter((a) => String(a.template) === String(t._id)).map((a) => String(a.staff)))].map((id) => pMap.get(id)).filter(Boolean) : [],
// // //         };
// // //       }),
// // //     });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // export const createTemplate = async (req, res) => {
// // //   try {
// // //     const { error, data } = readTemplateBody(req.body);
// // //     if (error) return fail(res, error);
// // //     const t = await taskTemplateModel.create({ ...data, createdBy: actorOf(req) });
// // //     return ok(res, { message: "Task created.", data: { ...t.toObject(), rule: ruleText(t) } });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // // Delete task type. GET /templates/:id/usage → counts mattum (confirm box ku).
// // // //  • Staff task edhuvum illana → full ah delete (template + assignments)
// // // //  • Irundhaa → list la irundhu maraiyum; innum mudikkaadha tasks staff list la irundhu pogum;
// // // //    complete aanadhu history ku apdiye irukkum (Employee Performance la theriyum)
// // // export const deleteTemplate = async (req, res) => {
// // //   try {
// // //     if (!isId(req.params.id)) return fail(res, "Task not found.", 404);
// // //     const t = await taskTemplateModel.findOne({ _id: req.params.id, deletedAt: null });
// // //     if (!t) return fail(res, "Task not found.", 404);
// // //     const [pending, completed, trips] = await Promise.all([
// // //       taskModel.countDocuments({ template: t._id, status: "pending" }),
// // //       taskModel.countDocuments({ template: t._id, status: "completed" }),
// // //       assignmentModel.distinct("trip", { template: t._id, active: true }),
// // //     ]);
// // //     if (req.method === "GET") return ok(res, { data: { title: t.title, pending, completed, trips: trips.filter(Boolean).length } });
// // //     const any = await taskModel.exists({ template: t._id });
// // //     if (!any) {
// // //       await assignmentModel.deleteMany({ template: t._id });
// // //       await taskTemplateModel.deleteOne({ _id: t._id });
// // //       return ok(res, { message: `"${t.title}" deleted.` });
// // //     }
// // //     t.active = false;
// // //     t.deletedAt = new Date();
// // //     await t.save();
// // //     await assignmentModel.updateMany({ template: t._id, active: true }, { $set: { active: false } });
// // //     await taskModel.updateMany(
// // //       { template: t._id, status: "pending" },
// // //       { $set: { status: "cancelled", cancelReason: "admin" }, $push: { history: hist(req, "Task type deleted") } },
// // //     );
// // //     return ok(res, { message: `"${t.title}" deleted.${pending ? ` ${pending} task${pending === 1 ? "" : "s"} not yet completed by staff removed from their My Tasks.` : ""}` });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // // Edit: ini varra pudhu tasks ku mattum. Already create aana staff tasks maaraadhu.
// // // export const updateTemplate = async (req, res) => {
// // //   try {
// // //     if (!isId(req.params.id)) return fail(res, "Task not found.", 404);
// // //     const t = await taskTemplateModel.findById(req.params.id);
// // //     if (!t || t.deletedAt) return fail(res, "Task not found.", 404);
// // //     const wasOn = t.active;
// // //     if (req.body.active !== undefined && Object.keys(req.body).length === 1) {
// // //       t.active = !!req.body.active;
// // //     } else {
// // //       const { error, data } = readTemplateBody({ ...t.toObject(), ...req.body });
// // //       if (error) return fail(res, error);
// // //       Object.assign(t, data);
// // //       if (req.body.active !== undefined) t.active = !!req.body.active;
// // //     }
// // //     // Occurrence task: off la irundhu on pannaa — off la irundha naatkalukku pazhaya task varaadhu
// // //     if (!wasOn && t.active) t.resumedAt = new Date();
// // //     await t.save();
// // //     // Occurrence days maathunaa — inniku / apram ulla, pudhu rule la illaadha pending tasks pogum (pudhu rule padi thirumba varum)
// // //     const future = await taskModel.find({ template: t._id, status: "pending", occurrence: { $gte: todayIST() } }).select("_id occurrence etaChanged").lean();
// // //     const stale = future.filter((x) => !x.etaChanged && !occursOn(t, x.occurrence)).map((x) => x._id);
// // //     if (stale.length) {
// // //       await taskModel.updateMany({ _id: { $in: stale } }, { $set: { status: "cancelled", cancelReason: "admin" }, $push: { history: hist(req, "Task days changed") } });
// // //     }
// // //     // Title / description maarina → innum mudikkaadha tasks la um maathu
// // //     await taskModel.updateMany({ template: t._id, status: "pending" }, { $set: { title: t.title, description: t.description } });
// // //     return ok(res, { message: "Task updated.", data: { ...t.toObject(), rule: ruleText(t) } });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // // ════════════════════════════════════════════════════════════════
// // // //  3b. ASSIGN — variant + tasks (checkbox) + staff (multiple)
// // // // ════════════════════════════════════════════════════════════════
// // // export const listAssignments = async (req, res) => {
// // //   try {
// // //     const q = { active: true };
// // //     if (isId(req.query.variantId)) q.variant = req.query.variantId;
// // //     if (isId(req.query.tripId)) q.trip = req.query.tripId;
// // //     if (req.query.tripId === "none") q.trip = null;
// // //     const list = await assignmentModel
// // //       .find(q)
// // //       .populate("template", "title type mode baseOn daysBefore manualDate manualEndDate manualWeekdays repeatEvery repeatWeekdays repeatMonthDays active")
// // //       .populate("staff", "fullName employeeId designation status")
// // //       .populate("variant", "name code")
// // //       .sort({ createdAt: -1 })
// // //       .lean();
// // //     return ok(res, {
// // //       data: list
// // //         .filter((a) => a.template && a.staff)
// // //         .map((a) => ({ ...a, template: { ...a.template, rule: ruleText(a.template) }, staff: staffLite(a.staff) })),
// // //     });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // // Oru trip (illa trip illaama) ku assign — { error, code } illana { message, created }
// // // const assignCore = async (req, body) => {
// // //   {
// // //     const { tripId } = body;
// // //     const templateIds = [...new Set((body.templateIds || []).filter(isId).map(String))];
// // //     const staffIds = [...new Set((body.staffIds || []).filter(isId).map(String))];
// // //     if (tripId && !isId(tripId)) return { error: "Trip not found.", code: 404 };
// // //     if (!templateIds.length) return { error: "Please tick at least one task." };
// // //     const [trip, allTemplates] = await Promise.all([
// // //       tripId ? tripModel.findById(tripId).lean() : null,
// // //       taskTemplateModel.find({ _id: { $in: templateIds }, active: true }).select("_id title type repeatEvery defaultStaff").lean(),
// // //     ]);
// // //     if (tripId && !trip) return { error: "Trip not found.", code: 404 };
// // //     // Trip illana manual tasks mattum (automatic ku trip date venum)
// // //     // Occurrence tasks (ovvoru vaaram / maasam) trip illaama mattum
// // //     const templates = trip ? allTemplates.filter((t) => !isRepeat(t)) : allTemplates.filter((t) => t.type === "manual");
// // //     if (!trip && allTemplates.length && !templates.length) return { error: "Automatic tasks need a trip. Please select the trip, or tick only manual tasks." };
// // //     if (trip && allTemplates.length && !templates.length) return { error: "Occurrence tasks are given without a trip. Choose \"No trip\" to give them." };
// // //     if (!templates.length) return { error: "Selected tasks are not available." };

// // //     // Yaarukku: trip select pannaa — ovvoru task um avanga default employees ku (illana Assign la select panna employees ku)
// // //     //           trip illana — Assign la select panna employees ku
// // //     const wanted = [...new Set([...staffIds, ...(trip ? templates.flatMap((t) => (t.defaultStaff || []).map(String)) : [])])];
// // //     const activeStaff = new Set(
// // //       (await staffModel.find({ _id: { $in: wanted }, status: { $ne: "Inactive" } }).select("_id").lean()).map((s) => String(s._id)),
// // //     );
// // //     const picked = staffIds.filter((id) => activeStaff.has(id));
// // //     const pairs = []; // [template, staffId]
// // //     const noOne = [];
// // //     templates.forEach((t) => {
// // //       const defs = trip ? (t.defaultStaff || []).map(String).filter((id) => activeStaff.has(id)) : [];
// // //       const who = defs.length ? defs : picked;
// // //       if (!who.length) noOne.push(t.title);
// // //       who.forEach((sid) => pairs.push([t, sid]));
// // //     });
// // //     if (noOne.length) {
// // //       if (staffIds.length && !picked.length) return { error: "Selected employees are not active." };
// // //       return { error: trip
// // //         ? `No employee is set for: ${noOne.join(", ")}. Set it in All created tasks → Edit.`
// // //         : `Please select the employee for: ${noOne.join(", ")}.` };
// // //     }
// // //     const staffUsed = [...new Set(pairs.map((p) => p[1]))];

// // //     const by = actorOf(req);
// // //     const tripKey = trip ? trip._id : null;
// // //     // Pudhusaa / marupadi assign aagura assignment ku "since" = inniku (occurrence task pazhaya thadavaigal varaama)
// // //     const before = await assignmentModel
// // //       .find({ trip: tripKey, template: { $in: templates.map((t) => t._id) }, staff: { $in: staffUsed } })
// // //       .select("_id template staff active")
// // //       .lean();
// // //     const liveKey = new Set(before.filter((a) => a.active).map((a) => `${a.template}:${a.staff}`));
// // //     const ops = pairs.map(([t, sid]) => ({
// // //       updateOne: {
// // //         filter: { trip: tripKey, template: t._id, staff: sid },
// // //         update: { $set: { active: true, assignedBy: by, variant: trip ? trip.variant : null, ...(liveKey.has(`${t._id}:${sid}`) ? {} : { since: todayIST() }) } },
// // //         upsert: true,
// // //       },
// // //     }));
// // //     await assignmentModel.bulkWrite(ops, { ordered: false });
// // //     // Munnaadi remove panni marupadi assign pannaa — andha pazhaya tasks thirumba varum
// // //     const pairKey = new Set(pairs.map(([t, sid]) => `${t._id}:${sid}`));
// // //     const asgIds = (
// // //       await assignmentModel.find({ trip: tripKey, template: { $in: templates.map((t) => t._id) }, staff: { $in: staffUsed } }).select("_id template staff").lean()
// // //     )
// // //       .filter((a) => pairKey.has(`${a.template}:${a.staff}`))
// // //       .map((a) => a._id);
// // //     await taskModel.updateMany(
// // //       { assignment: { $in: asgIds }, status: "cancelled", cancelReason: "assignment" },
// // //       { $set: { status: "pending", cancelReason: "" }, $push: { history: hist(req, "Assigned again") } },
// // //     );
// // //     const created = await syncTasks(trip ? { tripId: trip._id } : { staffId: { $in: staffUsed } });
// // //     const skipped = allTemplates.length - templates.length;
// // //     return {
// // //       message: `Assigned ${templates.length} task(s) to ${staffUsed.length} employee(s)${trip ? ` for ${trip.tripCode}` : ""}.${skipped ? (trip ? ` ${skipped} occurrence task(s) skipped (given without a trip).` : ` ${skipped} automatic task(s) skipped (need a trip).`) : ""}`,
// // //       created,
// // //     };
// // //   }
// // // };


// // // // ════════════════════════════════════════════════════════════════
// // // //  PAZHAYA TOURS — Tour Costing ku munnaadi Add Tour la create pannadhu (costing illa)
// // // //  Available / Booking Closed mattum (Sold out, Cancelled illa). Assign pannumbodhu maraivaana link record.
// // // // ════════════════════════════════════════════════════════════════
// // // const oldTourQuery = async () => {
// // //   const linkedReal = await tripModel.distinct("tour", { tour: { $ne: null } });
// // //   return {
// // //     _id: { $nin: linkedReal },
// // //     $or: [{ costing: null }, { costing: { $exists: false } }],
// // //     available: { $ne: false },
// // //     tripCancelled: { $ne: true },
// // //   };
// // // };

// // // // GET /old-tours — Assign tab trip list la
// // // export const listOldTours = async (req, res) => {
// // //   try {
// // //     const tours = await tourModel.find(await oldTourQuery()).select("title batch lastBookingDate bookingClosed").sort({ lastBookingDate: -1 }).limit(1000).lean();
// // //     const links = tours.length ? await tripModel.find({ fromOldTour: true, oldTour: { $in: tours.map((t) => t._id) } }).select("_id oldTour tripCode").lean() : [];
// // //     const lMap = new Map(links.map((l) => [String(l.oldTour), l]));
// // //     return ok(res, {
// // //       data: tours
// // //         .map((t) => ({
// // //           _id: t._id,
// // //           title: t.title || "",
// // //           batch: t.batch || "",
// // //           tripStartDate: istDay(t.lastBookingDate),
// // //           bookingClosed: !!t.bookingClosed,
// // //           linkId: lMap.get(String(t._id))?._id || null,
// // //           tripCode: lMap.get(String(t._id))?.tripCode || "",
// // //         }))
// // //         .filter((t) => t.tripStartDate),
// // //     });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // // Pazhaya tours ku link record (illana create) → costing ids
// // // const ensureOldTourLinks = async (tourIds, req) => {
// // //   const ids = [...new Set(tourIds.map(String))];
// // //   if (ids.some((id) => !isId(id))) return { error: "Tour not found." };
// // //   const tours = await tourModel.find({ ...(await oldTourQuery()), _id: { $in: ids } }).select("title lastBookingDate").lean();
// // //   // linkedReal filter `_id: $nin` override aagidum — adhanaala thirumba check
// // //   const realLinked = new Set((await tripModel.distinct("tour", { tour: { $in: ids } })).map(String));
// // //   const ok2 = tours.filter((t) => !realLinked.has(String(t._id)) && istDay(t.lastBookingDate));
// // //   if (ok2.length !== ids.length) return { error: "Some selected tours are sold out, cancelled or not found. Please refresh and select again." };
// // //   const out = [];
// // //   for (const t of ok2) {
// // //     let link = await tripModel.findOne({ fromOldTour: true, oldTour: t._id }).select("_id").lean();
// // //     if (!link) {
// // //       const base = `OLD-${String(t._id).slice(-5).toUpperCase()}`;
// // //       let code = base;
// // //       for (let i = 6; await tripModel.exists({ tripCode: code }); i += 1) code = `OLD-${String(t._id).slice(-i).toUpperCase()}`;
// // //       try {
// // //         link = await tripModel.create({
// // //           fromOldTour: true,
// // //           oldTour: t._id,
// // //           variant: null,
// // //           variantName: t.title || "",
// // //           tourTitle: t.title || "",
// // //           tripCode: code,
// // //           tripStartDate: istDay(t.lastBookingDate),
// // //           createdBy: actorOf(req),
// // //           history: [hist(req, "Old tour linked for tasks")],
// // //         });
// // //       } catch (e) {
// // //         if (e?.code !== 11000) throw e;
// // //         link = await tripModel.findOne({ fromOldTour: true, oldTour: t._id }).select("_id").lean(); // rendu per ore nerathula
// // //       }
// // //     }
// // //     out.push(String(link._id));
// // //   }
// // //   return { ids: out };
// // // };

// // // // POST /assignments — tripId (oru trip) / tripIds (pala trips) / oldTourIds (pazhaya tours) — ovvonnukkum thani thani; illana trip illaama
// // // export const assignTasks = async (req, res) => {
// // //   try {
// // //     let many = Array.isArray(req.body.tripIds) ? [...new Set(req.body.tripIds.map(String))] : req.body.tripId ? [String(req.body.tripId)] : [];
// // //     const oldIds = Array.isArray(req.body.oldTourIds) ? req.body.oldTourIds : [];
// // //     if (oldIds.length) {
// // //       const r = await ensureOldTourLinks(oldIds, req);
// // //       if (r.error) return fail(res, r.error);
// // //       many = [...new Set([...many, ...r.ids])];
// // //     }
// // //     if (many.length <= 1) {
// // //       const r = await assignCore(req, { ...req.body, tripId: many[0] || "" });
// // //       return r.error ? fail(res, r.error, r.code || 400) : ok(res, r);
// // //     }
// // //     if (many.some((id) => !isId(id))) return fail(res, "Trip not found.", 404);
// // //     const trips = await tripModel.find({ _id: { $in: many } }).select("_id tripCode").lean();
// // //     if (trips.length !== many.length) return fail(res, "Trip not found.", 404);
// // //     const done = [];
// // //     const failed = [];
// // //     const errs = new Set();
// // //     let created = 0;
// // //     for (const t of trips) {
// // //       const r = await assignCore(req, { ...req.body, tripId: String(t._id) });
// // //       if (r.error) {
// // //         failed.push(`${t.tripCode}: ${r.error}`);
// // //         errs.add(r.error);
// // //       }
// // //       else {
// // //         done.push(t.tripCode);
// // //         created += Number(r.created) || 0;
// // //       }
// // //     }
// // //     if (!done.length) return fail(res, errs.size === 1 ? [...errs][0] : failed.join(" "));
// // //     return ok(res, {
// // //       message: `Assigned for ${done.length} trip${done.length === 1 ? "" : "s"} (${done.join(", ")}).${failed.length ? ` Not done: ${failed.join(" ")}` : ""}`,
// // //       created,
// // //     });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // export const removeAssignment = async (req, res) => {
// // //   try {
// // //     if (!isId(req.params.id)) return fail(res, "Assignment not found.", 404);
// // //     const a = await assignmentModel.findById(req.params.id);
// // //     if (!a) return fail(res, "Assignment not found.", 404);
// // //     a.active = false;
// // //     await a.save();
// // //     const r = await taskModel.updateMany(
// // //       { assignment: a._id, status: "pending" },
// // //       { $set: { status: "cancelled", cancelReason: "assignment" }, $push: { history: hist(req, "Assignment removed") } },
// // //     );
// // //     return ok(res, { message: "Assignment removed.", removedTasks: r.modifiedCount || 0 });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // // Admin ku — occurrence task oda varappogum thadavaigal (staff ku innum create aagala; adutha thadavai mudinjadhum varum).
// // // // End date irundhaa adhu varaikkum, illana 1 year varaikkum (oru assignment ku max 62).
// // // const upcomingOccurrences = async (query = {}) => {
// // //   const aq = { active: true, trip: null };
// // //   if (isId(query.staffId)) aq.staff = query.staffId;
// // //   const asgs = (await assignmentModel.find(aq).populate("template").populate("staff", "fullName employeeId status").lean()).filter(
// // //     (a) => a.template && a.template.active && !a.template.deletedAt && isRepeat(a.template) && a.staff && a.staff.status !== "Inactive",
// // //   );
// // //   if (!asgs.length) return [];
// // //   const have = await taskModel.find({ assignment: { $in: asgs.map((a) => a._id) }, occurrence: { $ne: null } }).select("assignment occurrence").lean();
// // //   const haveKey = new Set(have.map((x) => `${x.assignment}:${x.occurrence}`));
// // //   // Matha aal ku move / forward aana thadavaigal um — adhe template + date already irundhaa kaattaadhe
// // //   const tplHave = await taskModel.find({ template: { $in: asgs.map((a) => a.template._id) }, occurrence: { $ne: null }, status: { $ne: "cancelled" } }).select("template occurrence assignedTo").lean();
// // //   const tplKey = new Set(tplHave.map((x) => `${x.template}:${x.assignedTo}:${x.occurrence}`));
// // //   const today = todayIST();
// // //   const out = [];
// // //   for (const a of asgs) {
// // //     const t = a.template;
// // //     let from = addDays(today, 1);
// // //     if (t.manualDate && t.manualDate > from) from = t.manualDate;
// // //     if (a.since && a.since > from) from = a.since;
// // //     const end = t.manualEndDate || addDays(today, 365);
// // //     occurrencesBetween(t, from, end, 62).forEach((d) => {
// // //       if (haveKey.has(`${a._id}:${d}`) || tplKey.has(`${t._id}:${a.staff._id}:${d}`)) return;
// // //       out.push({ _id: `up:${a._id}:${d}`, assignment: a._id, upcoming: true, occurrence: d, remindDates: [d], dueDate: d, title: t.title, repeatEvery: t.repeatEvery, kind: "manual", template: t._id, hasEnd: !!t.manualEndDate, assignedTo: staffLite(a.staff), status: "upcoming" });
// // //     });
// // //   }
// // //   return out;
// // // };

// // // // Admin: "Upcoming" date ah Edit / Delete panna — andha date ku task ippove create (staff ku andha date vara varaikkum theriyaadhu)
// // // export const openUpcomingTask = async (req, res) => {
// // //   try {
// // //     const { assignmentId, occurrence } = req.body || {};
// // //     if (!isId(assignmentId) || !isDay(occurrence)) return fail(res, "Task not found.", 404);
// // //     const a = await assignmentModel.findById(assignmentId).populate("template").lean();
// // //     if (!a || !a.active || !a.template || !isRepeat(a.template) || !occursOn(a.template, occurrence)) return fail(res, "This date is not part of the task.", 404);
// // //     await ensureTaskIndexes();
// // //     const task = await taskModel
// // //       .findOneAndUpdate({ assignment: a._id, trip: null, occurrence }, { $setOnInsert: repeatDoc(a, a.template, occurrence) }, { upsert: true, new: true })
// // //       .populate("assignedTo", "fullName employeeId")
// // //       .lean();
// // //     const { history, ...t } = task;
// // //     return ok(res, { data: { ...t, assignedTo: staffLite(t.assignedTo) } });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // // Admin view: ellaa staff tasks (filter: variant / staff / status / date)
// // // export const listAllTasks = async (req, res) => {
// // //   try {
// // //     await syncTasks({});
// // //     const q = {};
// // //     if (isId(req.query.variantId)) q.variant = req.query.variantId;
// // //     if (isId(req.query.staffId)) q.assignedTo = req.query.staffId;
// // //     if (["pending", "completed"].includes(req.query.status)) q.status = req.query.status;
// // //     // Trip cancel aanaa andha tasks um kaattanum ("Trip cancelled" nu) — admin delete pannadhu illa
// // //     else q.$or = [{ status: { $in: ["pending", "completed"] } }, { status: "cancelled", cancelReason: "trip" }];
// // //     if (isDay(req.query.from)) q.dueDate = { ...(q.dueDate || {}), $gte: req.query.from };
// // //     if (isDay(req.query.to)) q.dueDate = { ...(q.dueDate || {}), $lte: req.query.to };
// // //     const list = await taskModel.find(q).populate("assignedTo", "fullName employeeId").sort({ dueDate: 1 }).limit(3000).lean();
// // //     const upcoming = await upcomingOccurrences(req.query);
// // //     return ok(res, {
// // //       upcoming,
// // //       data: list.map(({ history = [], ...t }) => {
// // //         // Completed la irundhu Reopen pannadhu — admin ku "Reopened" + yaar (login name)
// // //         const reo = t.status === "pending" ? [...history].reverse().find((h) => h.action === "Reopened") : null;
// // //         return {
// // //           ...t,
// // //           assignedTo: staffLite(t.assignedTo),
// // //           // "ETA changed" — staff ETA request approve aanaa mattum (admin Edit la date maathunaa illa)
// // //           etaChanged: history.some((h) => h.action === "ETA approved"),
// // //           // Admin All staff tasks la date maathunadhu (eg. Sunday vilundhaa) — "Date changed" nu thani (ETA illa)
// // //           dateChanged: !!t.etaChanged && !history.some((h) => h.action === "ETA approved"),
// // //           reopenedAt: reo?.at || null,
// // //           reopenedBy: reopenerName(reo, t.assignedTo?._id || t.assignedTo),
// // //         };
// // //       }),
// // //       today: todayIST(),
// // //     });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // // ════════════════════════════════════════════════════════════════
// // // //  TASK ANALYTICS — Employee Performance page "Tasks" tab
// // // //  GET /analytics?staffId=&from=&to=
// // // //    tasks    : assign aana ellaa task (pending / completed / trip cancel) + state (uncompleted / pending / completed)
// // // //    requests : ETA / Forward requests (pending / approved / rejected / withdrawn)
// // // //    templates: create panna task types (yaar, eppo)
// // // //  Date (from–to): task → remind date (first remind date / due date range la irundhaa); request → ketta naal
// // // // ════════════════════════════════════════════════════════════════
// // // export const taskAnalytics = async (req, res) => {
// // //   try {
// // //     await syncTasks({});
// // //     const today = todayIST();
// // //     const from = isDay(req.query.from) ? req.query.from : "";
// // //     const to = isDay(req.query.to) ? req.query.to : "";
// // //     const sid = isId(req.query.staffId) ? new mongoose.Types.ObjectId(String(req.query.staffId)) : null;

// // //     // ── Tasks ──
// // //     const tq = { $or: [{ status: { $in: ["pending", "completed"] } }, { status: "cancelled", cancelReason: "trip" }] };
// // //     if (sid) tq.assignedTo = sid;
// // //     if (from || to) {
// // //       // remind dates la edhaavadhu range kulla
// // //       tq.remindDates = { $elemMatch: { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) } };
// // //     }
// // //     const tasks = await taskModel
// // //       .find(tq)
// // //       .populate("assignedTo", "fullName employeeId designation")
// // //       .populate("assignment", "assignedBy createdAt")
// // //       .sort({ dueDate: 1 })
// // //       .limit(5000)
// // //       .lean();
// // //     const outTasks = tasks.map(({ history = [], ...t }) => {
// // //       const remind = [...(t.remindDates || [])].sort();
// // //       const late = t.status !== "completed" && t.dueDate && t.dueDate < today && !remind.includes(today);
// // //       const reo = t.status === "pending" ? [...history].reverse().find((h) => h.action === "Reopened") : null;
// // //       const fwd = [...history].reverse().find((h) => h.action === "Forward approved" && h.note !== "Reassigned by admin");
// // //       const eta = [...history].reverse().find((h) => h.action === "ETA approved");
// // //       return {
// // //         _id: t._id,
// // //         template: t.template,
// // //         title: t.title,
// // //         kind: t.occurrence ? "occurrence" : t.kind, // Employee Performance la Occurrence basis thani
// // //         repeatEvery: t.repeatEvery || "",
// // //         baseOn: t.baseOn || "trip",
// // //         daysBefore: t.daysBefore,
// // //         trip: t.trip,
// // //         tripCode: t.tripCode,
// // //         variantName: t.variantName,
// // //         tripStartDate: t.tripStartDate,
// // //         remindDates: remind,
// // //         dueDate: t.dueDate,
// // //         status: t.status,
// // //         tripCancelled: t.status === "cancelled",
// // //         state: t.status === "completed" ? "completed" : late || reo ? "pending" : "uncompleted",
// // //         overdue: !!late,
// // //         reopened: !!reo,
// // //         etaApproved: eta ? { from: eta.from || "", to: eta.to || "", at: eta.at } : null,
// // //         forwardedFrom: fwd ? { name: fwd.from || "", at: fwd.at } : null,
// // //         assignedTo: staffLite(t.assignedTo),
// // //         assignedBy: t.assignment?.assignedBy?.name || "",
// // //         assignedAt: t.assignment?.createdAt || t.createdAt,
// // //         completedAt: t.completedAt,
// // //         completedBy: t.completedBy?.name || "",
// // //         completedLate: t.status === "completed" && t.completedAt ? new Date(t.completedAt).toISOString().slice(0, 10) > t.dueDate : false,
// // //       };
// // //     });

// // //     // ── Requests ──
// // //     const rq = {};
// // //     if (sid) rq.$or = [{ requestedBy: sid }, { toStaff: sid }, { toStaffs: sid }];
// // //     if (from || to) {
// // //       rq.createdAt = {};
// // //       if (from) rq.createdAt.$gte = new Date(`${from}T00:00:00+05:30`);
// // //       if (to) rq.createdAt.$lte = new Date(`${to}T23:59:59.999+05:30`);
// // //     }
// // //     const reqs = await requestModel
// // //       .find(rq)
// // //       .populate("requestedBy", "fullName employeeId designation")
// // //       .populate("toStaff", "fullName employeeId")
// // //       .populate("toStaffs", "fullName employeeId")
// // //       .populate("task", "title tripCode variantName tripStartDate dueDate kind occurrence")
// // //       .sort({ createdAt: -1 })
// // //       .limit(5000)
// // //       .lean();
// // //     const outReqs = reqs.map((r) => {
// // //       const tos = (r.toStaffs?.length ? r.toStaffs : r.toStaff ? [r.toStaff] : []).map(staffLite).filter(Boolean);
// // //       return {
// // //         _id: r._id,
// // //         type: r.type,
// // //         status: r.status,
// // //         reason: r.reason,
// // //         newDate: r.newDate || "",
// // //         oldDate: r.task?.dueDate || "",
// // //         createdAt: r.createdAt,
// // //         decidedAt: r.decidedAt,
// // //         decidedBy: r.decidedBy?.name || "",
// // //         decisionNote: r.decisionNote || "",
// // //         requestedBy: staffLite(r.requestedBy),
// // //         toStaffs: tos,
// // //         // Indha employee ku edhu: avanga kettadhu / avangalukku forward aanadhu
// // //         mine: sid ? String(r.requestedBy?._id || r.requestedBy) === String(sid) : true,
// // //         task: r.task ? { _id: r.task._id, title: r.task.title, tripCode: r.task.tripCode, variantName: r.task.variantName, tripStartDate: r.task.tripStartDate, kind: r.task.occurrence ? "occurrence" : r.task.kind } : null,
// // //       };
// // //     });

// // //     // ── Task types (templates) ──
// // //     const tplQ = { deletedAt: null };
// // //     if (from || to) {
// // //       tplQ.createdAt = {};
// // //       if (from) tplQ.createdAt.$gte = new Date(`${from}T00:00:00+05:30`);
// // //       if (to) tplQ.createdAt.$lte = new Date(`${to}T23:59:59.999+05:30`);
// // //     }
// // //     const tpls = await taskTemplateModel.find(tplQ).sort({ createdAt: -1 }).lean();
// // //     const outTpls = tpls.map((t) => ({
// // //       _id: t._id,
// // //       title: t.title,
// // //       type: t.type,
// // //       mode: t.mode,
// // //       kind: isRepeat(t) ? "occurrence" : t.type === "manual" ? "manual" : t.mode === "repeat" ? "repeat" : "once",
// // //       repeatEvery: t.repeatEvery || "",
// // //       baseOn: t.baseOn || "trip",
// // //       rule: ruleText(t),
// // //       active: t.active,
// // //       createdAt: t.createdAt,
// // //       createdBy: t.createdBy?.name || "",
// // //       assignedCount: outTasks.filter((x) => String(x.template) === String(t._id)).length,
// // //       staffCount: new Set(outTasks.filter((x) => String(x.template) === String(t._id)).map((x) => String(x.assignedTo?._id || ""))).size,
// // //     }));

// // //     return ok(res, { today, tasks: outTasks, requests: outReqs, templates: outTpls });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // // Occurrence velai — pazhaya staff assignment off; pudhu staff ku assignment (adutha thadavaigal avangalukku).
// // // // Pazhaya staff kitta innum mudikkaadha thadavaigal um pudhu aal ku pogum (pudhu aal kitta adhe date already irundhaa — adhu pogum).
// // // const moveOccurrenceWork = async (req, task, prevId, prev, to) => {
// // //   // Pazhaya aal oda assignment (thirumba thirumba maathunaalum sari — task.assignment mudhal aal oda dhaan irukkum)
// // //   const oldAsg = (await assignmentModel.findOne({ trip: null, template: task.template, staff: prevId })) || (await assignmentModel.findById(task.assignment));
// // //   if (!oldAsg) return null;
// // //   const others = await taskModel.find({ template: task.template, assignedTo: prevId, occurrence: { $ne: null }, status: "pending", _id: { $ne: task._id } });
// // //   const lastOcc = [task.occurrence, ...others.map((x) => x.occurrence)].filter(Boolean).sort().pop() || todayIST();
// // //   const existing = await assignmentModel.findOne({ trip: null, template: task.template, staff: to._id });
// // //   const wasLive = !!existing?.active;
// // //   // Pudhu aal ku already irundha thadavaigal ku duplicate venaam → since = kadaisi moved date apram
// // //   const newAsg = await assignmentModel.findOneAndUpdate(
// // //     { trip: null, template: task.template, staff: to._id },
// // //     { $set: { active: true, assignedBy: actorOf(req), variant: null, ...(wasLive ? {} : { since: addDays(lastOcc, 1) }) } },
// // //     { upsert: true, new: true },
// // //   );
// // //   if (String(newAsg._id) !== String(oldAsg._id)) {
// // //     oldAsg.active = false;
// // //     await oldAsg.save();
// // //   }
// // //   const theirs = new Set((await taskModel.find({ template: task.template, assignedTo: to._id, occurrence: { $ne: null }, status: { $ne: "cancelled" }, _id: { $ne: task._id } }).select("occurrence").lean()).map((x) => x.occurrence));
// // //   const label = (s) => (s ? `${s.fullName} (${s.employeeId || ""})` : "");
// // //   let count = 0;
// // //   for (const x of others) {
// // //     if (theirs.has(x.occurrence)) {
// // //       x.status = "cancelled";
// // //       x.cancelReason = "assignment";
// // //       x.history.push(hist(req, "Moved to another employee", { note: `${to.fullName} already has this date` }));
// // //     } else {
// // //       x.assignedTo = to._id;
// // //       x.history.push(hist(req, "Reassigned", { from: label(prev), to: label(to), note: "Reassigned by admin" }));
// // //       count += 1;
// // //     }
// // //     await x.save();
// // //   }
// // //   return { name: to.fullName, count };
// // // };

// // // // Admin: oru task edit — remind date(s) / employee maathalaam
// // // export const editTask = async (req, res) => {
// // //   try {
// // //     if (!isId(req.params.id)) return fail(res, "Task not found.", 404);
// // //     const task = await taskModel.findById(req.params.id);
// // //     if (!task || task.status === "cancelled") return fail(res, "Task not found.", 404);
// // //     const { remindDates, assignedTo } = req.body;
// // //     const notes = [];
// // //     let moved = null;
// // //     if (remindDates !== undefined) {
// // //       const dates = [...new Set((Array.isArray(remindDates) ? remindDates : [remindDates]).filter(Boolean))].sort();
// // //       if (!dates.length || dates.length > 62 || !dates.every(isDay)) return fail(res, "Please select valid remind date(s).");
// // //       if (dates.join(",") !== (task.remindDates || []).join(",")) {
// // //         notes.push(`Remind ${(task.remindDates || []).join(", ")} → ${dates.join(", ")}`);
// // //         task.remindDates = dates;
// // //         task.dueDate = dates[dates.length - 1];
// // //         task.etaChanged = true; // DB la "date lock" — trip date maarinaalum admin kudutha date apdiye. (Screen la "ETA changed" staff ETA approve ku mattum)
// // //       }
// // //     }
// // //     if (assignedTo !== undefined && String(assignedTo) !== String(task.assignedTo)) {
// // //       if (!isId(assignedTo)) return fail(res, "Please select the employee.");
// // //       const to = await staffModel.findById(assignedTo).select("fullName employeeId status").lean();
// // //       if (!to || to.status === "Inactive") return fail(res, "This employee is not active.");
// // //       const prevId = task.assignedTo;
// // //       const prev = await staffModel.findById(task.assignedTo).select("fullName employeeId").lean();
// // //       // Pending request irundhaa (pazhaya staff oda) — cancel
// // //       await requestModel.updateMany({ task: task._id, status: "pending" }, { $set: { status: "rejected", decidedBy: actorOf(req), decidedAt: new Date(), decisionNote: "Task was reassigned by admin." } });
// // //       task.assignedTo = to._id;
// // //       task.history.push(
// // //         hist(req, "Reassigned", { from: prev ? `${prev.fullName} (${prev.employeeId || ""})` : "", to: `${to.fullName} (${to.employeeId || ""})`, note: "Reassigned by admin" }),
// // //       );
// // //       // Occurrence task + "This and every time after" → indha velaiye pudhu aal ku (eg. pazhaya staff velaiya vittu poitaar)
// // //       if (req.body.moveFuture === true && task.occurrence && task.assignment) moved = await moveOccurrenceWork(req, task, prevId, prev, to);
// // //     }
// // //     if (notes.length) task.history.push(hist(req, "Edited", { note: notes.join("; ") }));
// // //     await task.save();
// // //     if (moved) return ok(res, { message: `Task updated. From now on ${moved.name} gets this task every time.${moved.count ? ` ${moved.count} more upcoming task${moved.count === 1 ? "" : "s"} moved too.` : ""}` });
// // //     return ok(res, { message: "Task updated." });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // // Admin: oru task delete (staff list la irundhu pogum). stopFuture=1 → indha staff ku indha variant la adutha trip la um varaadhu
// // // // Admin — Completed task ah Reopen (staff Completed tab la clear pannirundhaalum). Staff ku Pending la thirumba varum.
// // // export const adminReopenTask = async (req, res) => {
// // //   try {
// // //     if (!isId(req.params.id)) return fail(res, "Task not found.", 404);
// // //     const task = await taskModel.findById(req.params.id);
// // //     if (!task) return fail(res, "Task not found.", 404);
// // //     if (task.status !== "completed") return fail(res, "Only completed tasks can be reopened.");
// // //     task.status = "pending";
// // //     task.completedAt = null;
// // //     task.completedBy = null;
// // //     task.staffClearedAt = null; // staff clear pannirundhaalum thirumba theriyanum
// // //     task.history.push(hist(req, "Reopened", { note: clip(req.body?.note, 300) })); // by = login name (Admin / staff)
// // //     await task.save();
// // //     return ok(res, { message: "Task reopened. It is back in the employee's Pending list." });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // export const deleteTask = async (req, res) => {
// // //   try {
// // //     if (!isId(req.params.id)) return fail(res, "Task not found.", 404);
// // //     const task = await taskModel.findById(req.params.id);
// // //     if (!task || task.status === "cancelled") return fail(res, "Task not found.", 404);
// // //     task.status = "cancelled";
// // //     task.cancelReason = "admin";
// // //     task.history.push(hist(req, "Deleted by admin"));
// // //     await task.save();
// // //     await requestModel.updateMany({ task: task._id, status: "pending" }, { $set: { status: "rejected", decidedBy: actorOf(req), decidedAt: new Date(), decisionNote: "Task was deleted by admin." } });
// // //     let stopped = false;
// // //     if (req.query.stopFuture === "1" && task.assignment) {
// // //       const r = await assignmentModel.updateOne({ _id: task.assignment, active: true }, { $set: { active: false } });
// // //       stopped = !!r.modifiedCount;
// // //     }
// // //     return ok(res, { message: stopped ? "Task deleted. It won't be given for future trips." : "Task deleted." });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // // ════════════════════════════════════════════════════════════════
// // // //  4. MY TASKS (staff login — stoken)
// // // // ════════════════════════════════════════════════════════════════
// // // const myTaskOr404 = async (req, res) => {
// // //   if (!isId(req.params.id)) {
// // //     fail(res, "Task not found.", 404);
// // //     return null;
// // //   }
// // //   const task = await taskModel.findOne({ _id: req.params.id, assignedTo: req.staff._id });
// // //   if (!task) {
// // //     fail(res, "Task not found.", 404);
// // //     return null;
// // //   }
// // //   return task;
// // // };

// // // export const myTasks = async (req, res) => {
// // //   try {
// // //     await syncTasks({ staffId: req.staff._id });
// // //     const tasks = await taskModel
// // //       // Staff clear panna completed tasks inga varaadhu (admin pages la varum)
// // //       .find({ assignedTo: req.staff._id, $or: [{ status: "pending" }, { status: "completed", staffClearedAt: null }] })
// // //       .sort({ dueDate: 1, tripStartDate: 1 })
// // //       .lean()
// // //       .then((list) => {
// // //         // Occurrence: admin munnaadiye edit panna future date tasks irundhaalum — staff ku adutha onnu mattum
// // //         const today = todayIST();
// // //         const firstFuture = new Map();
// // //         list.forEach((t) => {
// // //           if (!t.occurrence || t.status !== "pending" || t.occurrence < today) return;
// // //           const k = String(t.assignment);
// // //           if (!firstFuture.has(k) || t.occurrence < firstFuture.get(k)) firstFuture.set(k, t.occurrence);
// // //         });
// // //         return list.filter((t) => !t.occurrence || t.status !== "pending" || t.occurrence < today || t.occurrence === firstFuture.get(String(t.assignment)));
// // //       });
// // //     const pendingReq = await requestModel
// // //       .find({ task: { $in: tasks.map((t) => t._id) }, status: "pending" })
// // //       .populate("toStaff", "fullName employeeId")
// // //       .populate("toStaffs", "fullName employeeId")
// // //       .lean();
// // //     const rMap = new Map(pendingReq.map((r) => [String(r.task), { _id: r._id, type: r.type, newDate: r.newDate, toStaff: staffLite(r.toStaff), toStaffs: (r.toStaffs || []).map(staffLite), reason: r.reason, createdAt: r.createdAt }]));
// // //     // Kadaisi reject aana request — staff ku theriyanum
// // //     const lastDecided = await requestModel
// // //       .find({ task: { $in: tasks.map((t) => t._id) }, requestedBy: req.staff._id, status: { $in: ["approved", "rejected"] } })
// // //       .sort({ decidedAt: -1 })
// // //       .lean();
// // //     const dMap = new Map();
// // //     lastDecided.forEach((r) => {
// // //       if (!dMap.has(String(r.task))) dMap.set(String(r.task), { type: r.type, status: r.status, note: r.decisionNote, at: r.decidedAt });
// // //     });
// // //     // Naan forward panni approve aana tasks — Forwarded tab la kaattanum (yaarukku, eppo, ippo status)
// // //     const outReq = await requestModel
// // //       .find({ type: "forward", requestedBy: req.staff._id, status: "approved" })
// // //       .populate("task", "title tripCode tripStartDate vendorStartDate baseOn variantName dueDate remindDates status completedAt assignedTo")
// // //       .populate("toStaff", "fullName employeeId")
// // //       .populate("toStaffs", "fullName employeeId")
// // //       .sort({ decidedAt: -1 })
// // //       .limit(200)
// // //       .lean();
// // //     const forwardedOut = outReq
// // //       .filter((r) => r.task)
// // //       .map((r) => ({
// // //         _id: r._id,
// // //         reason: r.reason,
// // //         askedAt: r.createdAt,
// // //         approvedAt: r.decidedAt,
// // //         approvedBy: r.decidedBy?.name || "",
// // //         toStaff: staffLite(r.toStaff),
// // //         toStaffs: (r.toStaffs || []).map(staffLite),
// // //         task: {
// // //           _id: r.task._id,
// // //           title: r.task.title,
// // //           tripCode: r.task.tripCode,
// // //           tripStartDate: r.task.tripStartDate,
// // //           vendorStartDate: r.task.vendorStartDate || "",
// // //           baseOn: r.task.baseOn || "trip",
// // //           variantName: r.task.variantName,
// // //           dueDate: r.task.dueDate,
// // //           remindDates: r.task.remindDates,
// // //           status: r.task.status,
// // //           completedAt: r.task.completedAt,
// // //           withThem: String(r.task.assignedTo) === String(r.toStaff?._id || r.toStaff), // innum avanga kitta dhaana
// // //         },
// // //       }));
// // //     return ok(res, {
// // //       today: todayIST(),
// // //       forwardedOut,
// // //       data: tasks.map(({ history = [], ...t }) => {
// // //         // Yaar kitta irundhu forward aagi vandhuchu (kadaisi forward)
// // //         const fwd = [...history].reverse().find((h) => h.action === "Forward approved" && h.note !== "Reassigned by admin"); // staff forward mattum
// // //         // ETA ku munnaadi irundha original date (day wise order maaraama irukka)
// // //         const eta = history.find((h) => h.action === "ETA approved");
// // //         // Completed la irundhu Reopen pannadhu → Pending tab
// // //         const reo = [...history].reverse().find((h) => h.action === "Reopened");
// // //         return {
// // //           ...t,
// // //           etaChanged: !!eta, // staff ETA approve mattum — admin Edit illa
// // //           reopenedAt: t.status === "pending" && reo ? reo.at : null,
// // //           reopenedBy: t.status === "pending" && reo ? reopenerName(reo, t.assignedTo) : "", // Self / admin / admin staff peyar
// // //           forwardedFrom: fwd ? { name: fwd.from || "", at: fwd.at } : null,
// // //           originalDueDate: eta?.from || t.dueDate,
// // //           pendingRequest: rMap.get(String(t._id)) || null,
// // //           lastDecision: dMap.get(String(t._id)) || null,
// // //         };
// // //       }),
// // //     });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // export const myTaskHistory = async (req, res) => {
// // //   try {
// // //     const task = await myTaskOr404(req, res);
// // //     if (!task) return null;
// // //     return ok(res, { data: task.history || [] });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // export const completeMyTask = async (req, res) => {
// // //   try {
// // //     const task = await myTaskOr404(req, res);
// // //     if (!task) return null;
// // //     if (task.status !== "pending") return fail(res, "This task is not pending.");
// // //     task.status = "completed";
// // //     task.completedAt = new Date();
// // //     task.completedBy = actorOf(req);
// // //     task.staffClearedAt = null; // reopen → thirumba complete aanaa, Completed tab la thirumba theriyanum
// // //     task.history.push(hist(req, "Marked complete", { note: clip(req.body.note, 300) }));
// // //     await task.save();
// // //     return ok(res, { message: "Task marked as complete." });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // // Staff — Completed tab clear (oru month / ellaam). Staff page la mattum maraiyum; data delete aagaadhu.
// // // // body: { month: "YYYY-MM" } (completed aana month, IST) or { month: "all" }
// // // export const clearMyCompleted = async (req, res) => {
// // //   try {
// // //     const month = String(req.body?.month || "").trim();
// // //     const q = { assignedTo: req.staff._id, status: "completed", staffClearedAt: null };
// // //     // Filter la theriyura completed tasks mattum (ids) — thannoda tasks mattum dhaan maarum
// // //     if (Array.isArray(req.body?.ids)) {
// // //       const ids = req.body.ids.filter(isId).slice(0, 2000);
// // //       if (!ids.length) return fail(res, "Nothing to clear.");
// // //       q._id = { $in: ids };
// // //     } else if (month !== "all") {
// // //       const m = /^(\d{4})-(\d{2})$/.exec(month);
// // //       if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return fail(res, "Pick a month to clear.");
// // //       const y = Number(m[1]), mo = Number(m[2]);
// // //       // IST month — UTC la 5:30 munnaadi
// // //       const start = new Date(Date.UTC(y, mo - 1, 1) - 330 * 60000);
// // //       const end = new Date(Date.UTC(mo === 12 ? y + 1 : y, mo === 12 ? 0 : mo, 1) - 330 * 60000);
// // //       q.completedAt = { $gte: start, $lt: end };
// // //     }
// // //     const r = await taskModel.updateMany(q, { $set: { staffClearedAt: new Date() } });
// // //     const n = r.modifiedCount || 0;
// // //     return ok(res, { cleared: n, message: n ? `${n} completed task${n === 1 ? "" : "s"} cleared from your list.` : "Nothing to clear." });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // export const reopenMyTask = async (req, res) => {
// // //   try {
// // //     const task = await myTaskOr404(req, res);
// // //     if (!task) return null;
// // //     if (task.status !== "completed") return fail(res, "Only completed tasks can be reopened.");
// // //     task.status = "pending";
// // //     task.completedAt = null;
// // //     task.completedBy = null;
// // //     task.history.push(hist(req, "Reopened", { note: clip(req.body.note, 300) }));
// // //     await task.save();
// // //     return ok(res, { message: "Task moved back to pending." });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // export const requestEta = async (req, res) => {
// // //   try {
// // //     const task = await myTaskOr404(req, res);
// // //     if (!task) return null;
// // //     if (task.status !== "pending") return fail(res, "Only pending tasks can be extended.");
// // //     const { newDate } = req.body;
// // //     const reason = clip(req.body.reason, 500);
// // //     if (!isDay(newDate)) return fail(res, "Please select the new date.");
// // //     if (newDate < todayIST()) return fail(res, "The new date cannot be in the past.");
// // //     if (newDate === task.dueDate) return fail(res, "The new date is the same as the current date.");
// // //     if (!reason) return fail(res, "Please enter the reason.");
// // //     if (await requestModel.exists({ task: task._id, status: "pending" })) return fail(res, "A request for this task is already waiting for approval.");
// // //     await requestModel.create({ task: task._id, type: "eta", requestedBy: req.staff._id, newDate, reason });
// // //     task.history.push(hist(req, "ETA requested", { from: task.dueDate, to: newDate, note: reason }));
// // //     await task.save();
// // //     return ok(res, { message: "ETA request sent for approval." });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // export const requestForward = async (req, res) => {
// // //   try {
// // //     const task = await myTaskOr404(req, res);
// // //     if (!task) return null;
// // //     if (task.status !== "pending") return fail(res, "Only pending tasks can be forwarded.");
// // //     // Pala per ku forward pannalaam: toStaffIds [..] (pazhaya toStaffId um work aagum)
// // //     const ids = [...new Set([...(Array.isArray(req.body.toStaffIds) ? req.body.toStaffIds : []), req.body.toStaffId].filter(Boolean).map(String))].slice(0, 20);
// // //     const reason = clip(req.body.reason, 500);
// // //     if (!ids.length || !ids.every(isId)) return fail(res, "Please select the employee.");
// // //     if (ids.includes(String(req.staff._id))) return fail(res, "You cannot forward a task to yourself.");
// // //     if (!reason) return fail(res, "Please enter the reason.");
// // //     const found = await staffModel.find({ _id: { $in: ids }, status: { $ne: "Inactive" } }).select("fullName employeeId").lean();
// // //     if (found.length !== ids.length) return fail(res, "One of the selected employees is not active.");
// // //     const tos = ids.map((id) => found.find((s) => String(s._id) === id)); // select panna order la
// // //     if (await requestModel.exists({ task: task._id, status: "pending" })) return fail(res, "A request for this task is already waiting for approval.");
// // //     await requestModel.create({ task: task._id, type: "forward", requestedBy: req.staff._id, toStaff: tos[0]._id, toStaffs: tos.map((s) => s._id), reason });
// // //     task.history.push(hist(req, "Forward requested", { to: tos.map((s) => `${s.fullName} (${s.employeeId || ""})`).join(", "), note: reason }));
// // //     await task.save();
// // //     return ok(res, { message: "Forward request sent for approval." });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // // Staff thaane pending request-a cancel pannalaam
// // // export const cancelMyRequest = async (req, res) => {
// // //   try {
// // //     if (!isId(req.params.requestId)) return fail(res, "Request not found.", 404);
// // //     const r = await requestModel.findOne({ _id: req.params.requestId, requestedBy: req.staff._id, status: "pending" });
// // //     if (!r) return fail(res, "Request not found.", 404);
// // //     // Delete pannaama "withdrawn" nu vechukkuvom — admin Task Requests la Revoked history la theriyum
// // //     await requestModel.updateOne({ _id: r._id }, { $set: { status: "withdrawn", decidedBy: actorOf(req), decidedAt: new Date() } });
// // //     await taskModel.updateOne({ _id: r.task }, { $push: { history: hist(req, r.type === "eta" ? "ETA request withdrawn" : "Forward request withdrawn") } });
// // //     return ok(res, { message: "Request withdrawn." });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // // ════════════════════════════════════════════════════════════════
// // // //  5. REQUESTS — admin team approve / reject
// // // // ════════════════════════════════════════════════════════════════
// // // export const listRequests = async (req, res) => {
// // //   try {
// // //     const q = {};
// // //     if (["pending", "approved", "rejected", "withdrawn"].includes(req.query.status)) q.status = req.query.status;
// // //     if (["eta", "forward"].includes(req.query.type)) q.type = req.query.type;
// // //     const list = await requestModel
// // //       .find(q)
// // //       .populate("task", "title tripCode tripStartDate vendorStartDate baseOn variantName dueDate remindDates status kind")
// // //       .populate("requestedBy", "fullName employeeId designation")
// // //       .populate("toStaff", "fullName employeeId designation")
// // //       .populate("toStaffs", "fullName employeeId designation")
// // //       .sort({ createdAt: -1 })
// // //       .limit(1000)
// // //       .lean();
// // //     const counts = await requestModel.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]);
// // //     return ok(res, {
// // //       counts: Object.fromEntries(counts.map((c) => [c._id, c.n])),
// // //       data: list.map((r) => ({ ...r, requestedBy: staffLite(r.requestedBy), toStaff: staffLite(r.toStaff), toStaffs: (r.toStaffs || []).map(staffLite) })),
// // //     });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // export const decideRequest = async (req, res) => {
// // //   try {
// // //     if (!isId(req.params.id)) return fail(res, "Request not found.", 404);
// // //     const decision = req.params.decision === "approve" ? "approved" : req.params.decision === "reject" ? "rejected" : "";
// // //     if (!decision) return fail(res, "Invalid action.");
// // //     const note = clip(req.body.note, 500);
// // //     // Ore request ah rendu per approve panna koodaadhu — pending ah irundha mattum
// // //     const r = await requestModel.findOneAndUpdate(
// // //       { _id: req.params.id, status: "pending" },
// // //       { $set: { status: decision, decidedBy: actorOf(req), decidedAt: new Date(), decisionNote: note } },
// // //       { new: true },
// // //     );
// // //     if (!r) return fail(res, "This request is already decided or not found.");
// // //     const task = await taskModel.findById(r.task);
// // //     if (!task) return ok(res, { message: `Request ${decision}.` });

// // //     if (decision === "rejected") {
// // //       task.history.push(hist(req, r.type === "eta" ? "ETA rejected" : "Forward rejected", { note }));
// // //       await task.save();
// // //       return ok(res, { message: "Request rejected." });
// // //     }
// // //     if (r.type === "eta") {
// // //       const from = task.dueDate;
// // //       task.dueDate = r.newDate;
// // //       task.remindDates = [r.newDate];
// // //       task.etaChanged = true;
// // //       task.history.push(hist(req, "ETA approved", { from, to: r.newDate, note }));
// // //     } else {
// // //       const toIds = (r.toStaffs?.length ? r.toStaffs : [r.toStaff]).map(String);
// // //       const tos = await staffModel.find({ _id: { $in: toIds } }).select("fullName employeeId status").lean();
// // //       const ordered = toIds.map((id) => tos.find((s) => String(s._id) === id));
// // //       if (ordered.some((s) => !s || s.status === "Inactive")) {
// // //         await requestModel.updateOne({ _id: r._id }, { $set: { status: "pending", decidedBy: null, decidedAt: null, decisionNote: "" } });
// // //         return fail(res, "One of the employees to forward to is no longer active. Please reject this request.");
// // //       }
// // //       const prev = await staffModel.findById(task.assignedTo).select("fullName employeeId").lean();
// // //       const fromText = prev ? `${prev.fullName} (${prev.employeeId || ""})` : "";
// // //       const label = (s) => `${s.fullName} (${s.employeeId || ""})`;
// // //       // Mudhal aal ku indha task ae pogum
// // //       task.assignedTo = ordered[0]._id;
// // //       task.history.push(hist(req, "Forward approved", { from: fromText, to: ordered.map(label).join(", "), note }));
// // //       await task.save();
// // //       // Matha per ku — adhe task oda copy (avangalukku thani assignment). Already irundhaa skip.
// // //       const skipped = [];
// // //       for (const s of ordered.slice(1)) {
// // //         // Occurrence task: indha oru thadavai mattum forward — avangalukku ovvoru vaaram / maasam varaadhu (assignment off la)
// // //         const occ = task.occurrence || null;
// // //         const asg = await assignmentModel.findOneAndUpdate(
// // //           { trip: task.trip || null, template: task.template, staff: s._id },
// // //           occ
// // //             ? { $setOnInsert: { trip: null, template: task.template, staff: s._id, variant: null, assignedBy: actorOf(req), active: false } }
// // //             : { $setOnInsert: { trip: task.trip || null, template: task.template, staff: s._id, variant: task.variant || null, assignedBy: actorOf(req) }, $set: { active: true } },
// // //           { upsert: true, new: true },
// // //         );
// // //         if (await taskModel.exists({ assignment: asg._id, trip: task.trip || null, occurrence: occ, status: { $ne: "cancelled" } })) {
// // //           skipped.push(s.fullName);
// // //           continue;
// // //         }
// // //         const base = task.toObject();
// // //         ["_id", "createdAt", "updatedAt", "__v", "completedAt", "completedBy"].forEach((k) => delete base[k]);
// // //         await taskModel.findOneAndUpdate(
// // //           { assignment: asg._id, trip: task.trip || null, occurrence: occ },
// // //           {
// // //             $set: {
// // //               ...base,
// // //               assignment: asg._id,
// // //               assignedTo: s._id,
// // //               status: "pending",
// // //               cancelReason: "",
// // //               history: [...(base.history || []), hist(req, "Forward approved", { from: fromText, to: label(s), note })],
// // //             },
// // //           },
// // //           { upsert: true },
// // //         );
// // //       }
// // //       return ok(res, { message: skipped.length ? `Request approved. ${skipped.join(", ")} already had this task.` : "Request approved." });
// // //     }
// // //     await task.save();
// // //     return ok(res, { message: "Request approved." });
// // //   } catch (error) {
// // //     return oops(res, error);
// // //   }
// // // };

// // // controllers/taskPlannerController.js
// // // 1. Variant (standard tour name)  2. Costing (trip start / vendor start / auto trip code)
// // // 3. Task Scheduler (manual / auto once / auto repeat → assign → My Tasks → ETA / Forward requests)
// // // Routes: routes/taskPlannerRoute.js  →  /api/task-planner/...
// // // PUDHU collections mattum. Staff READ mattum. Costing la irundhu create aana tour oda lastBookingDate (Trip Start Date) mattum update.
// // import mongoose from "mongoose";
// // import staffModel from "../models/staffProfileModel.js";
// // import tourModel from "../models/tourModel.js"; // linked tour oda status + trip start date sync
// // import { freeCostings } from "../utils/tourCostingLink.js";
// // import variantModel from "../models/tourVariantModel.js";
// // import tripModel from "../models/tourCostingModel.js"; // costing = ovvoru trip
// // import { taskTemplateModel, assignmentModel, taskModel, requestModel } from "../models/taskSchedulerModel.js";
// // import {
// //   todayIST,
// //   isDay,
// //   addDays,
// //   nextTripNumber,
// //   formatTripCode,
// //   tripTitle,
// //   remindDatesFor,
// //   ruleText,
// //   dayOf,
// //   isRepeat,
// //   occursOn,
// //   occurrencesBetween,
// //   nextOccurrence,
// // } from "../utils/taskPlannerLogic.js";

// // // ─── helpers ───
// // const ok = (res, body = {}) => res.status(200).json({ success: true, ...body });
// // const fail = (res, message, code = 400) => res.status(code).json({ success: false, message });
// // const oops = (res, error) => {
// //   console.error("[taskPlanner]", error);
// //   return res.status(500).json({ success: false, message: "Something went wrong. Please try again." });
// // };
// // const isId = (v) => mongoose.isValidObjectId(String(v || ""));
// // const clip = (v, n = 500) => String(v ?? "").trim().slice(0, n);

// // // Yaar pannaanga — Admin (atoken) / Tour Admin (ttoken) / staff (stoken)
// // const actorOf = (req) =>
// //   req.userType === "staff" && req.staff
// //     ? { type: "staff", id: String(req.staff._id), name: req.staff.fullName || "", employeeId: req.staff.employeeId || "" }
// //     : req.headers?.atoken
// //       ? { type: "admin", id: "", name: "Admin", employeeId: "" }
// //       : { type: "tourAdmin", id: "", name: "Tour Admin", employeeId: "" };

// // const hist = (req, action, extra = {}) => ({ action, at: new Date(), by: actorOf(req), ...extra });
// // // Reopen yaar pannadhu — andha staff thaane na "Self", illana login name (Admin / Tour Admin / admin staff peyar)
// // const reopenerName = (reo, assigneeId) =>
// //   !reo?.by ? "" : reo.by.type === "staff" && reo.by.id && String(reo.by.id) === String(assigneeId || "") ? "Self" : reo.by.name || "";

// // // ─── Linked tour status (tourModel: available / bookingClosed / tripCancelled) ───
// // const tourOf = (c) => c.tour || c.oldTour || null; // pazhaya tour link um
// // const toursFor = async (costings) => {
// //   const ids = [...new Set(costings.filter((c) => tourOf(c)).map((c) => String(tourOf(c))))];
// //   if (!ids.length) return new Map();
// //   const tours = await tourModel.find({ _id: { $in: ids } }).select("title available bookingClosed tripCancelled lastBookingDate").lean();
// //   return new Map(tours.map((t) => [String(t._id), t]));
// // };
// // //  Cancelled / Booking Closed / Available / Unavailable / Not linked (tour innum create aagala)
// // export const statusOf = (costing, tours) => {
// //   if (!tourOf(costing)) return "Not linked";
// //   const t = tours.get(String(tourOf(costing)));
// //   if (!t) return "Tour deleted";
// //   if (t.tripCancelled === true) return "Cancelled";
// //   if (t.bookingClosed === true) return "Booking Closed";
// //   return t.available === false ? "Unavailable" : "Available";
// // };

// // const staffLite = (s) => (s ? { _id: s._id, fullName: s.fullName || "", employeeId: s.employeeId || "", designation: s.designation || "" } : null);

// // // ════════════════════════════════════════════════════════════════
// // //  Auto task create: assignment + trip → staff ku task (illana mattum)
// // //  My Tasks open / assign / trip create aagum bodhu run aagum.
// // // ════════════════════════════════════════════════════════════════
// // const SYNC_PAST_DAYS = 60; // 60 naal munnaadi start aana trips varaikkum
// // const REPEAT_PAST_DAYS = 31; // Occurrence task: miss aana pazhaya thadavaigal — max 31 naal munnaadi varaikkum

// // // Pazhaya unique index {assignment, trip} → {assignment, trip, occurrence}. Data maaraadhu; index mattum.
// // // Mudhalla pudhusa create (pazhaya data ellaam unique dhaan), apram pazhaiyadha drop. Ore oru thadavai run aagum.
// // let taskIndexReady = null;
// // export const ensureTaskIndexes = () => {
// //   if (!taskIndexReady) {
// //     taskIndexReady = (async () => {
// //       const col = taskModel.collection;
// //       // Manual task marupadi pudhu date la (round) — pudhu index mudhalla, apram pazhaiyadhu drop (data thodaadhu)
// //       await col.createIndex({ assignment: 1, trip: 1, occurrence: 1, round: 1 }, { unique: true });
// //       const list = await col.indexes().catch(() => []);
// //       if (list.some((i) => i.name === "assignment_1_trip_1")) await col.dropIndex("assignment_1_trip_1");
// //       if (list.some((i) => i.name === "assignment_1_trip_1_occurrence_1")) await col.dropIndex("assignment_1_trip_1_occurrence_1");
// //     })().catch((e) => {
// //       taskIndexReady = null;
// //       console.error("Task index update failed:", e?.message || e);
// //     });
// //   }
// //   return taskIndexReady;
// // };

// // // Occurrence task — ore thadavai (date d) ku task document
// // const repeatDoc = (a, t, d) => ({
// //   template: t._id,
// //   variant: null,
// //   variantName: "",
// //   title: t.title,
// //   description: t.description || "",
// //   daysBefore: null,
// //   assignedTo: a.staff?._id || a.staff,
// //   status: "pending",
// //   history: [{ action: "Assigned", at: new Date(), by: a.assignedBy || {} }],
// //   tripCode: "",
// //   tripStartDate: "",
// //   vendorStartDate: "",
// //   baseOn: "trip",
// //   kind: "manual",
// //   repeatEvery: t.repeatEvery,
// //   remindDates: [d],
// //   dueDate: d,
// // });

// // // Occurrence task: indha assignment ku inniku varaikkum ulla thadavaigal + adutha oru thadavai (staff ku munnaadiye theriyum)
// // const repeatOps = (a) => {
// //   const t = a.template;
// //   const today = todayIST();
// //   let from = t.manualDate || today;
// //   const since = a.since || dayOf(a.createdAt || Date.now());
// //   if (since > from) from = since;
// //   if (t.resumedAt && dayOf(t.resumedAt) > from) from = dayOf(t.resumedAt);
// //   if (addDays(today, -REPEAT_PAST_DAYS) > from) from = addDays(today, -REPEAT_PAST_DAYS);
// //   const next = nextOccurrence(t, today); // inniku / apram vara mudhal thadavai (since adhukku apram na — innum onnum illa)
// //   let to = next || today;
// //   if (t.manualEndDate && to > t.manualEndDate) to = t.manualEndDate;
// //   return occurrencesBetween(t, from, to, 40).map((d) => ({
// //     updateOne: {
// //       filter: { assignment: a._id, trip: null, occurrence: d },
// //       update: { $setOnInsert: repeatDoc(a, t, d) },
// //       upsert: true,
// //     },
// //   }));
// // };

// // // Date (Mongo Date) → "YYYY-MM-DD" (IST)
// // const istDay = (d) => {
// //   if (!d) return "";
// //   const t = new Date(d).getTime();
// //   return Number.isNaN(t) ? "" : new Date(t + 330 * 60000).toISOString().slice(0, 10);
// // };

// // // Trip / vendor date maarina → adhu vechu count aagura pending tasks oda remind date um maarum (ETA approve / admin edit aanadhu thavira)
// // const redateTripTasks = async (trip, prevStart, prevVendor, by) => {
// //   const tripMoved = trip.tripStartDate !== prevStart;
// //   const vendorMoved = (trip.vendorStartDate || "") !== (prevVendor || "");
// //   if (!tripMoved && !vendorMoved) return;
// //   const tasks = await taskModel.find({ trip: trip._id, status: "pending", etaChanged: false }).populate("template");
// //   for (const t of tasks) {
// //     if (!t.template || t.template.type === "manual") continue;
// //     const onVendor = (t.baseOn || t.template.baseOn) === "vendor";
// //     if (onVendor ? !vendorMoved : !tripMoved) continue;
// //     const remind = remindDatesFor({ ...t.template.toObject(), baseOn: onVendor ? "vendor" : "trip" }, trip.tripStartDate, trip.vendorStartDate);
// //     if (!remind.length) continue;
// //     t.remindDates = remind;
// //     t.dueDate = remind[remind.length - 1];
// //     t.history.push(
// //       onVendor
// //         ? { ...by, action: "Vendor date changed", from: prevVendor || "", to: trip.vendorStartDate || "" }
// //         : { ...by, action: "Trip date changed", from: prevStart, to: trip.tripStartDate },
// //     );
// //     await t.save();
// //   }
// //   await taskModel.updateMany({ trip: trip._id }, { $set: { tripStartDate: trip.tripStartDate, vendorStartDate: trip.vendorStartDate || "" } });
// // };

// // export const syncTasks = async ({ staffId, variantId, tripId } = {}) => {
// //   await ensureTaskIndexes();
// //   // Assign ellaam TRIP wise — ovvoru assignment ku oru task
// //   const aQuery = { active: true };
// //   if (staffId) aQuery.staff = staffId;
// //   if (variantId) aQuery.variant = variantId;
// //   if (tripId) aQuery.trip = tripId;
// //   const assignments = await assignmentModel.find(aQuery).populate("template").lean();
// //   const live = assignments.filter((a) => a.template && a.template.active && (a.trip || a.template.type === "manual"));
// //   if (!live.length) return 0;

// //   const tripIds = [...new Set(live.filter((a) => a.trip).map((a) => String(a.trip)))];
// //   const allTrips = await tripModel
// //     .find({ _id: { $in: tripIds }, $or: [{ tripStartDate: { $gte: addDays(todayIST(), -SYNC_PAST_DAYS) } }, { fromOldTour: true }] })
// //     .lean();
// //   // Linked tour cancel aanaa → andha trip oda pending tasks maraiyum; marupadi reopen aanaa thirumba varum
// //   const tours = await toursFor(allTrips);
// //   // Pazhaya tour la Trip Start Date maathirundhaa — link record + tasks date um maarum
// //   for (const t of allTrips.filter((x) => x.fromOldTour)) {
// //     const day = istDay(tours.get(String(t.oldTour))?.lastBookingDate);
// //     if (day && day !== t.tripStartDate) {
// //       const prev = t.tripStartDate;
// //       await tripModel.updateOne({ _id: t._id }, { $set: { tripStartDate: day } });
// //       t.tripStartDate = day;
// //       await redateTripTasks(t, prev, t.vendorStartDate || "", { action: "", at: new Date(), by: { type: "system", name: "System" } });
// //     }
// //   }
// //   const cancelledIds = allTrips.filter((t) => statusOf(t, tours) === "Cancelled").map((t) => t._id);
// //   const liveIds = allTrips.filter((t) => statusOf(t, tours) !== "Cancelled").map((t) => t._id);
// //   const sys = { action: "", at: new Date(), by: { type: "system", name: "System" } };
// //   if (cancelledIds.length) {
// //     await taskModel.updateMany(
// //       { trip: { $in: cancelledIds }, status: "pending" },
// //       { $set: { status: "cancelled", cancelReason: "trip" }, $push: { history: { ...sys, action: "Trip cancelled" } } },
// //     );
// //   }
// //   if (liveIds.length) {
// //     await taskModel.updateMany(
// //       { trip: { $in: liveIds }, status: "cancelled", cancelReason: "trip" },
// //       { $set: { status: "pending", cancelReason: "" }, $push: { history: { ...sys, action: "Trip reopened" } } },
// //     );
// //   }
// //   const tripMap = new Map(allTrips.filter((t) => statusOf(t, tours) !== "Cancelled").map((t) => [String(t._id), t]));
// //   // Pazhaya tasks la vendor date illana / maarirundha — copy mattum (remind date thodaadhu)
// //   if (allTrips.length) {
// //     await taskModel.bulkWrite(
// //       allTrips.map((t) => ({
// //         updateMany: { filter: { trip: t._id, vendorStartDate: { $ne: t.vendorStartDate || "" } }, update: { $set: { vendorStartDate: t.vendorStartDate || "" } } },
// //       })),
// //       { ordered: false },
// //     );
// //   }

// //   // Occurrence task: Inactive aana staff ku (velaiya vittu poitaanga) pudhu thadavaigal varaadhu
// //   const repStaff = [...new Set(live.filter((a) => isRepeat(a.template)).map((a) => String(a.staff)))];
// //   const inactive = new Set(
// //     repStaff.length ? (await staffModel.find({ _id: { $in: repStaff }, status: "Inactive" }).select("_id").lean()).map((x) => String(x._id)) : [],
// //   );
// //   const ops = [];
// //   for (const a of live) {
// //     // Occurrence basis (ovvoru vaaram / maasam) — trip illa; ovvoru thadavaiyum thani task
// //     if (isRepeat(a.template)) {
// //       if (!a.trip && !inactive.has(String(a.staff))) ops.push(...repeatOps(a));
// //       continue;
// //     }
// //     // Trip illaadha manual task — trip details illaama
// //     const t = a.trip ? tripMap.get(String(a.trip)) : { _id: null, variantName: "", tripCode: "", tripStartDate: "", vendorStartDate: "" };
// //     if (!t) continue;
// //     const remind = remindDatesFor(a.template, t.tripStartDate, t.vendorStartDate);
// //     if (!remind.length) continue;
// //     ops.push({
// //       updateOne: {
// //         filter: { assignment: a._id, trip: t._id, occurrence: null },
// //         update: {
// //           $setOnInsert: {
// //             template: a.template._id,
// //             variant: a.variant,
// //             variantName: t.variantName || "",
// //             title: a.template.title,
// //             description: a.template.description || "",
// //             daysBefore: a.template.daysBefore,
// //             assignedTo: a.staff,
// //             status: "pending",
// //             history: [{ action: "Assigned", at: new Date(), by: a.assignedBy || {} }],
// //             tripCode: t.tripCode,
// //             tripStartDate: t.tripStartDate,
// //             vendorStartDate: t.vendorStartDate || "",
// //             baseOn: a.template.type === "manual" ? "trip" : a.template.baseOn || "trip",
// //             kind: a.template.type === "manual" ? "manual" : a.template.mode === "repeat" ? "repeat" : "once",
// //             remindDates: remind,
// //             dueDate: remind[remind.length - 1],
// //           },
// //         },
// //         upsert: true,
// //       },
// //     });
// //   }
// //   if (!ops.length) return 0;
// //   try {
// //     const r = await taskModel.bulkWrite(ops, { ordered: false });
// //     return r.upsertedCount || 0;
// //   } catch (e) {
// //     if (e?.code === 11000 || e?.writeErrors) return 0; // rendu request ore nerathula — duplicate skip
// //     throw e;
// //   }
// // };

// // // ════════════════════════════════════════════════════════════════
// // //  STAFF LIST (assign / forward dropdown) — Active staff mattum
// // // ════════════════════════════════════════════════════════════════
// // export const listStaffOptions = async (req, res) => {
// //   try {
// //     const staff = await staffModel
// //       .find({ status: { $ne: "Inactive" } })
// //       .select("fullName employeeId designation department loginEnabled")
// //       .sort({ fullName: 1 })
// //       .lean();
// //     return ok(res, { data: staff.map((s) => ({ ...staffLite(s), loginEnabled: !!s.loginEnabled })) });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // // ════════════════════════════════════════════════════════════════
// // //  1. VARIANTS
// // // ════════════════════════════════════════════════════════════════
// // export const listVariants = async (req, res) => {
// //   try {
// //     const variants = await variantModel.find({}).sort({ name: 1 }).lean();
// //     const counts = await tripModel.aggregate([{ $group: { _id: "$variant", n: { $sum: 1 }, last: { $max: "$tripStartDate" } } }]);
// //     const cMap = new Map(counts.map((c) => [String(c._id), c]));
// //     return ok(res, {
// //       data: variants.map((v) => ({ ...v, tripCount: cMap.get(String(v._id))?.n || 0, lastTripDate: cMap.get(String(v._id))?.last || "" })),
// //     });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // export const createVariant = async (req, res) => {
// //   try {
// //     const name = clip(req.body.name, 120).toUpperCase(); // tour name eppovum CAPITAL la save
// //     if (!name) return fail(res, "Please enter the tour name.");
// //     const dupName = await variantModel.findOne({ name }).collation({ locale: "en", strength: 2 }).lean();
// //     if (dupName) return fail(res, "A variant with this tour name already exists.");
// //     const v = await variantModel.create({ name, createdBy: actorOf(req) });
// //     return ok(res, { message: "Variant created.", data: v });
// //   } catch (error) {
// //     if (error?.code === 11000) return fail(res, "This tour name already exists.");
// //     return oops(res, error);
// //   }
// // };

// // export const updateVariant = async (req, res) => {
// //   try {
// //     if (!isId(req.params.id)) return fail(res, "Variant not found.", 404);
// //     const v = await variantModel.findById(req.params.id);
// //     if (!v) return fail(res, "Variant not found.", 404);
// //     if (req.body.name !== undefined) {
// //       const name = clip(req.body.name, 120).toUpperCase(); // rename um CAPITAL la
// //       if (!name) return fail(res, "Please enter the tour name.");
// //       const dup = await variantModel.findOne({ name, _id: { $ne: v._id } }).collation({ locale: "en", strength: 2 }).lean();
// //       if (dup) return fail(res, "A variant with this tour name already exists.");
// //       v.name = name;
// //     }
// //     if (req.body.active !== undefined) v.active = !!req.body.active;
// //     await v.save();
// //     if (req.body.name !== undefined) {
// //       await tripModel.updateMany({ variant: v._id }, { $set: { variantName: v.name } });
// //       await taskModel.updateMany({ variant: v._id }, { $set: { variantName: v.name } });
// //       // Link aana tours title um pudhu peyar la ("NEP03 - NEW NAME DEC 2026")
// //       const linked = await tripModel.find({ variant: v._id, tour: { $ne: null } }).select("tour tripStartDate tripCode").lean();
// //       if (linked.length) {
// //         await tourModel.bulkWrite(
// //           linked.map((t) => ({
// //             updateOne: { filter: { _id: t.tour, costing: t._id }, update: { $set: { title: tripTitle(v.name, t.tripStartDate, t.tripCode) } } },
// //           })),
// //           { ordered: false },
// //         );
// //         await tripModel.bulkWrite(
// //           linked.map((t) => ({ updateOne: { filter: { _id: t._id }, update: { $set: { tourTitle: tripTitle(v.name, t.tripStartDate, t.tripCode) } } } })),
// //           { ordered: false },
// //         );
// //       }
// //     }
// //     return ok(res, { message: "Variant updated.", data: v });
// //   } catch (error) {
// //     if (error?.code === 11000) return fail(res, "This tour name or code already exists.");
// //     return oops(res, error);
// //   }
// // };

// // // Thappa create panna variant ah delete — costing / task edhuvum illana mattum
// // export const deleteVariant = async (req, res) => {
// //   try {
// //     if (!isId(req.params.id)) return fail(res, "Variant not found.", 404);
// //     const v = await variantModel.findById(req.params.id).lean();
// //     if (!v) return fail(res, "Variant not found.", 404);
// //     const trips = await tripModel.countDocuments({ variant: v._id });
// //     if (trips) return fail(res, `"${v.name}" has ${trips} costing${trips === 1 ? "" : "s"}. It can't be deleted. Make it inactive instead.`);
// //     const tasks = await taskModel.countDocuments({ variant: v._id });
// //     if (tasks) return fail(res, `"${v.name}" has staff tasks. It can't be deleted. Make it inactive instead.`);
// //     await assignmentModel.deleteMany({ variant: v._id, trip: null }); // pazhaya variant-wise assignment irundhaa
// //     await variantModel.deleteOne({ _id: v._id });
// //     return ok(res, { message: `"${v.name}" deleted.` });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // // ════════════════════════════════════════════════════════════════
// // //  2. COSTING (ovvoru trip — auto trip code)
// // //     Mudhal costing: trip code manual (e.g. AV012). Apram ellaam auto.
// // //     Kadaisi trip oda linked tour:
// // //       Booking closed / Available / Unavailable / innum link aagala → adutha number (AV013)
// // //       Cancelled → adhe number + letter (AV012A, AV012B …)
// // //       "Skip serial" → eppovum adutha number
// // // ════════════════════════════════════════════════════════════════
// // const MANUAL_CODE = /^([A-Z]{1,6})(\d{1,4})?$/; // "AV012" / "NEP01" (type panna digits apdiye) or "AV" (→ 001)

// // const NO_TOUR = ["Not linked", "Tour deleted"];
// // const blockedMsg = (code) => `Create the tour for ${code} in Add Tour first. Then you can create the next costing.`;

// // const computeNextCode = async (variant, skip) => {
// //   if (!variant.code) return { needsManual: true };
// //   const trips = await tripModel.find({ variant: variant._id }).select("serial suffix tripCode tour manualCode codeDigits createdAt").sort({ createdAt: 1 }).lean();
// //   const tours = await toursFor(trips);
// //   const withStatus = trips.map((t) => ({ ...t, status: statusOf(t, tours) }));
// //   const n = nextTripNumber(withStatus, { skip });
// //   // Digits — mudhal (manual) costing la type pannadhu (NEP01 → 2). Pazhaya costing la field illana 3.
// //   const dg = (trips.find((t) => t.manualCode) || trips[0])?.codeDigits || 3;
// //   const normal = nextTripNumber(withStatus, { skip: false });
// //   const last = withStatus.length
// //     ? withStatus.slice().sort((a, b) => a.serial - b.serial || String(a.suffix).length - String(b.suffix).length || String(a.suffix).localeCompare(String(b.suffix))).pop()
// //     : null;
// //   return {
// //     needsManual: false,
// //     tripCode: formatTripCode(variant.code, n.serial, n.suffix, dg),
// //     serial: n.serial,
// //     suffix: n.suffix,
// //     digits: dg,
// //     normalCode: formatTripCode(variant.code, normal.serial, normal.suffix, dg),
// //     skipCode: formatTripCode(variant.code, nextTripNumber(withStatus, { skip: true }).serial, "", dg),
// //     lastTrip: last ? { tripCode: last.tripCode, status: last.status } : null,
// //     // Kadaisi trip ku innum tour create pannala → adutha code venaam
// //     blockedBy: last && NO_TOUR.includes(last.status) ? last.tripCode : "",
// //   };
// // };

// // export const nextTripCode = async (req, res) => {
// //   try {
// //     const { variantId } = req.query;
// //     if (!isId(variantId)) return fail(res, "Please select a variant.");
// //     const variant = await variantModel.findById(variantId).lean();
// //     if (!variant) return fail(res, "Variant not found.", 404);
// //     const out = await computeNextCode(variant, req.query.skip === "1");
// //     return ok(res, { data: out });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // export const listTrips = async (req, res) => {
// //   try {
// //     const q = req.query.withOld === "1" ? {} : { fromOldTour: { $ne: true } }; // Tour Costing page la pazhaya tour link varaadhu
// //     if (isId(req.query.variantId)) q.variant = req.query.variantId;
// //     if (isDay(req.query.from)) q.tripStartDate = { ...(q.tripStartDate || {}), $gte: req.query.from };
// //     if (isDay(req.query.to)) q.tripStartDate = { ...(q.tripStartDate || {}), $lte: req.query.to };
// //     const trips = await tripModel.find(q).select("-history").sort({ tripStartDate: 1, tripCode: 1 }).limit(2000).lean();
// //     const tours = await toursFor(trips);
// //     let data = trips.map((t) => ({ ...t, status: statusOf(t, tours) }));
// //     if (req.query.status) data = data.filter((t) => t.status === req.query.status);
// //     return ok(res, { data });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // // Add Tour page dropdown — innum tour create pannaadha costings
// // export const listCostingsForTour = async (req, res) => {
// //   try {
// //     return ok(res, { data: await freeCostings() });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // export const createTrip = async (req, res) => {
// //   try {
// //     const { variantId, tripStartDate, vendorStartDate } = req.body;
// //     const skip = !!req.body.skipSerial;
// //     if (!isId(variantId)) return fail(res, "Please select a variant.");
// //     if (!isDay(tripStartDate)) return fail(res, "Please select the trip start date.");
// //     if (vendorStartDate && !isDay(vendorStartDate)) return fail(res, "Please select a valid vendor start date.");
// //     let variant = await variantModel.findById(variantId).lean();
// //     if (!variant) return fail(res, "Variant not found.", 404);
// //     if (!variant.active) return fail(res, "This variant is inactive.");

// //     // ── Mudhal costing: trip code manual ──
// //     if (!variant.code) {
// //       const typed = clip(req.body.manualCode, 12).toUpperCase().replace(/\s+/g, "");
// //       const m = MANUAL_CODE.exec(typed);
// //       if (!m) return fail(res, "Please enter the first trip code, e.g. AV001 (letters, then the number).");
// //       const code = m[1];
// //       const serial = m[2] ? parseInt(m[2], 10) : 1;
// //       const digits = m[2] ? m[2].length : 3; // NEP01 → 2 digit, apram NEP02, NEP03…
// //       if (serial < 1) return fail(res, "The trip number must be 1 or more.");
// //       const used = await variantModel.findOne({ code, _id: { $ne: variant._id } }).lean();
// //       if (used) return fail(res, `Code ${code} is already used for "${used.name}".`);
// //       const tripCode = formatTripCode(code, serial, "", digits);
// //       if (await tripModel.exists({ tripCode })) return fail(res, `Trip code ${tripCode} already exists.`);
// //       try {
// //         const set = await variantModel.updateOne({ _id: variant._id, code: { $exists: false } }, { $set: { code } });
// //         if (!set.modifiedCount) return fail(res, "The trip code for this variant was just set by someone else. Please refresh.");
// //       } catch (e) {
// //         if (e?.code === 11000) return fail(res, `Code ${code} is already used.`);
// //         throw e;
// //       }
// //       const trip = await tripModel.create({
// //         variant: variant._id,
// //         variantName: variant.name,
// //         code,
// //         serial,
// //         suffix: "",
// //         tripCode,
// //         tripStartDate,
// //         vendorStartDate: vendorStartDate || undefined,
// //         manualCode: true,
// //         codeDigits: digits,
// //         createdBy: actorOf(req),
// //         history: [hist(req, "Created", { to: tripCode, note: "First trip code entered manually" })],
// //       });
// //       await syncTasks({ variantId: variant._id, tripId: trip._id });
// //       return ok(res, { message: `Costing ${trip.tripCode} created.`, data: trip });
// //     }

// //     // ── Apram: auto. Rendu per ore nerathula create pannaa duplicate code varaama — retry ──
// //     for (let attempt = 0; attempt < 3; attempt += 1) {
// //       const next = await computeNextCode(variant, skip);
// //       if (next.blockedBy) return fail(res, blockedMsg(next.blockedBy));
// //       try {
// //         const trip = await tripModel.create({
// //           variant: variant._id,
// //           variantName: variant.name,
// //           code: variant.code,
// //           serial: next.serial,
// //           suffix: next.suffix,
// //           tripCode: next.tripCode,
// //           tripStartDate,
// //           vendorStartDate: vendorStartDate || undefined,
// //           skippedSerial: skip && next.tripCode !== next.normalCode,
// //           codeDigits: next.digits,
// //           createdBy: actorOf(req),
// //           history: [hist(req, "Created", { to: next.tripCode, note: skip && next.tripCode !== next.normalCode ? `Serial skipped (instead of ${next.normalCode})` : "" })],
// //         });
// //         await syncTasks({ variantId: variant._id, tripId: trip._id });
// //         return ok(res, { message: `Costing ${trip.tripCode} created.`, data: trip });
// //       } catch (e) {
// //         if (e?.code !== 11000) throw e;
// //         variant = await variantModel.findById(variantId).lean();
// //       }
// //     }
// //     return fail(res, "Could not create the trip code. Please try again.");
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // // Dates maathradhu (tour link → Add Tour page la costing select pannum podhu thaanaa aagum)
// // export const updateTrip = async (req, res) => {
// //   try {
// //     if (!isId(req.params.id)) return fail(res, "Costing not found.", 404);
// //     const trip = await tripModel.findById(req.params.id);
// //     if (trip?.fromOldTour) return fail(res, "This is an old tour. Change its date in the tour itself.");
// //     if (!trip) return fail(res, "Costing not found.", 404);
// //     const { tripStartDate, vendorStartDate } = req.body;
// //     const prevStart = trip.tripStartDate;
// //     const prevVendor = trip.vendorStartDate || "";

// //     if (tripStartDate !== undefined) {
// //       if (!isDay(tripStartDate)) return fail(res, "Please select a valid trip start date.");
// //       if (tripStartDate !== prevStart) {
// //         trip.history.push(hist(req, "Start date changed", { from: prevStart, to: tripStartDate }));
// //         trip.tripStartDate = tripStartDate;
// //       }
// //     }
// //     if (vendorStartDate !== undefined) {
// //       if (vendorStartDate && !isDay(vendorStartDate)) return fail(res, "Please select a valid vendor start date.");
// //       if ((vendorStartDate || "") !== (trip.vendorStartDate || "")) {
// //         trip.history.push(hist(req, "Vendor start date changed", { from: trip.vendorStartDate || "", to: vendorStartDate || "" }));
// //         trip.vendorStartDate = vendorStartDate || undefined;
// //       }
// //     }
// //     await trip.save();

// //     // Trip / vendor date maarina → adhu vechu count aagura pending tasks oda remind date um maarum (ETA approve / admin edit aanadhu thavira)
// //     const tripMoved = trip.tripStartDate !== prevStart;
// //     const vendorMoved = (trip.vendorStartDate || "") !== prevVendor;
// //     if (tripMoved || vendorMoved) {
// //       const tasks = await taskModel.find({ trip: trip._id, status: "pending", etaChanged: false }).populate("template");
// //       for (const t of tasks) {
// //         if (!t.template || t.template.type === "manual") continue;
// //         const onVendor = (t.baseOn || t.template.baseOn) === "vendor";
// //         if (onVendor ? !vendorMoved : !tripMoved) continue;
// //         const remind = remindDatesFor({ ...t.template.toObject(), baseOn: onVendor ? "vendor" : "trip" }, trip.tripStartDate, trip.vendorStartDate);
// //         if (!remind.length) continue; // vendor date eduthutaa pazhaya date apdiye
// //         t.remindDates = remind;
// //         t.dueDate = remind[remind.length - 1];
// //         t.history.push(
// //           onVendor
// //             ? hist(req, "Vendor date changed", { from: prevVendor, to: trip.vendorStartDate || "" })
// //             : hist(req, "Trip date changed", { from: prevStart, to: trip.tripStartDate }),
// //         );
// //         await t.save();
// //       }
// //       await taskModel.updateMany({ trip: trip._id }, { $set: { tripStartDate: trip.tripStartDate, vendorStartDate: trip.vendorStartDate || "" } });
// //     }
// //     if (tripMoved) {
// //       // Link aana tour la um "Trip Start Date" (tourModel.lastBookingDate) update — adhu mattum
// //       // Title um ("AV012 - AGRA VARANASI FEB 2027") month maarinaa maarum
// //       if (trip.tour)
// //         await tourModel.updateOne(
// //           { _id: trip.tour, costing: trip._id },
// //           { $set: { lastBookingDate: new Date(trip.tripStartDate), title: tripTitle(trip.variantName, trip.tripStartDate, trip.tripCode) } },
// //         );
// //     }
// //     await syncTasks({ variantId: trip.variant, tripId: trip._id });
// //     const tours = await toursFor([trip]);
// //     return ok(res, { message: "Costing updated.", data: { ...trip.toObject(), status: statusOf(trip, tours) } });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // // ════════════════════════════════════════════════════════════════
// // //  3a. TASK TEMPLATES (manual / auto once / auto repeat)
// // // ════════════════════════════════════════════════════════════════
// // const readTemplateBody = (body) => {
// //   const title = clip(body.title, 150);
// //   const description = clip(body.description, 1000);
// //   // "occurrence" = Occurrence basis → DB la type "manual" + repeatEvery (matha manual task maadhiriye trip illaama assign)
// //   const occ = body.type === "occurrence" || (body.type === "manual" && ["week", "month"].includes(body.repeatEvery));
// //   const type = occ || body.type === "manual" ? "manual" : body.type === "auto" ? "auto" : "";
// //   if (!title) return { error: "Please enter the task title." };
// //   if (!type) return { error: "Please choose Manual or Auto." };
// //   const noRepeat = { repeatEvery: "", repeatWeekdays: [], repeatMonthDays: [] };
// //   // Default employees (automatic / manual) — occurrence ku Assign la dhaan employee select
// //   const defaultStaff = occ ? [] : [...new Set((Array.isArray(body.defaultStaff) ? body.defaultStaff : []).map((x) => String(x?._id || x)).filter(isId))].slice(0, 50);
// //   if (occ) {
// //     const every = body.repeatEvery === "month" ? "month" : body.repeatEvery === "week" ? "week" : "";
// //     if (!every) return { error: "Please choose every week or every month." };
// //     const pick = (list, lo, hi) => [...new Set((Array.isArray(list) ? list : []).map(Number).filter((n) => Number.isInteger(n) && n >= lo && n <= hi))].sort((a, b) => a - b);
// //     const repeatWeekdays = every === "week" ? pick(body.repeatWeekdays, 0, 6) : [];
// //     const repeatMonthDays = every === "month" ? pick(body.repeatMonthDays, 1, 31) : [];
// //     if (every === "week" && !repeatWeekdays.length) return { error: "Please pick at least one day of the week." };
// //     if (every === "month" && !repeatMonthDays.length) return { error: "Please pick at least one date of the month." };
// //     if (!isDay(body.manualDate)) return { error: "Please select the start date." };
// //     const end = body.manualEndDate ? String(body.manualEndDate) : "";
// //     if (end && !isDay(end)) return { error: "Please select a valid end date." };
// //     if (end && end < body.manualDate) return { error: "End date must be on or after the start date." };
// //     const data = { title, description, type, mode: "", daysBefore: null, manualDate: body.manualDate, manualEndDate: end, manualWeekdays: [], repeatEvery: every, repeatWeekdays, repeatMonthDays, defaultStaff };
// //     if (!nextOccurrence(data, body.manualDate)) return { error: "None of the picked days fall between the start and end dates." };
// //     return { data };
// //   }
// //   if (type === "manual") {
// //     if (!isDay(body.manualDate)) return { error: "Please select the from date." };
// //     const end = body.manualEndDate ? String(body.manualEndDate) : "";
// //     if (end && !isDay(end)) return { error: "Please select a valid to date." };
// //     if (end && end < body.manualDate) return { error: "To date must be on or after the from date." };
// //     const realEnd = end && end !== body.manualDate ? end : "";
// //     // Kizhamai (eg. ovvoru Friday) — from–to irundhaa mattum
// //     const weekdays = realEnd && Array.isArray(body.manualWeekdays)
// //       ? [...new Set(body.manualWeekdays.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))]
// //       : [];
// //     if (!weekdays.length && realEnd && addDays(body.manualDate, 61) < realEnd) return { error: "For every-day reminders, from and to dates can be at most 62 days apart. Pick days of the week for a longer range." };
// //     if (weekdays.length && addDays(body.manualDate, 366) < realEnd) return { error: "From and to dates can be at most 1 year apart." };
// //     const data = { title, description, type, mode: "", daysBefore: null, manualDate: body.manualDate, manualEndDate: realEnd, manualWeekdays: weekdays, ...noRepeat, defaultStaff };
// //     if (!remindDatesFor(data).length) return { error: "None of the selected days fall between the from and to dates." };
// //     return { data };
// //   }
// //   const mode = body.mode === "repeat" ? "repeat" : "once";
// //   const baseOn = body.baseOn === "vendor" ? "vendor" : "trip";
// //   const days = Number(body.daysBefore);
// //   if (!Number.isInteger(days) || days < 0 || days > 365) return { error: `Days before ${baseOn} start must be a whole number from 0 to 365.` };
// //   return { data: { title, description, type, mode, baseOn, daysBefore: days, manualDate: undefined, manualEndDate: undefined, manualWeekdays: [], ...noRepeat, defaultStaff } };
// // };

// // export const listTemplates = async (req, res) => {
// //   try {
// //     const q = req.query.all === "1" ? { deletedAt: null } : { active: true, deletedAt: null };
// //     const list = await taskTemplateModel.find(q).sort({ type: 1, daysBefore: -1, title: 1 }).lean();
// //     // Adutha remind date (inniku / apram) — endha trip ku
// //     const today = todayIST();
// //     const next = await taskModel.aggregate([
// //       { $match: { template: { $in: list.map((t) => t._id) }, status: "pending" } },
// //       { $unwind: "$remindDates" },
// //       { $match: { remindDates: { $gte: today } } },
// //       { $sort: { remindDates: 1 } },
// //       { $group: { _id: "$template", date: { $first: "$remindDates" }, tripCode: { $first: "$tripCode" } } },
// //     ]);
// //     const nMap = new Map(next.map((n) => [String(n._id), n]));
// //     // Default employees peyar + occurrence task ippo yaarukku pogudhu (trip illaadha active assignments)
// //     const occIds = list.filter((t) => isRepeat(t)).map((t) => t._id);
// //     const occAsg = occIds.length ? await assignmentModel.find({ template: { $in: occIds }, trip: null, active: true }).select("template staff").lean() : [];
// //     const staffIdsAll = [...new Set([...list.flatMap((t) => (t.defaultStaff || []).map(String)), ...occAsg.map((a) => String(a.staff))])];
// //     const people = staffIdsAll.length ? await staffModel.find({ _id: { $in: staffIdsAll } }).select("fullName employeeId designation status").lean() : [];
// //     const pMap = new Map(people.map((p) => [String(p._id), { ...staffLite(p), inactive: p.status === "Inactive" }]));
// //     return ok(res, {
// //       data: list.map((t) => {
// //         const n = nMap.get(String(t._id));
// //         const defaultStaff = (t.defaultStaff || []).map(String).filter((id) => pMap.has(id));
// //         return {
// //           ...t,
// //           rule: ruleText(t),
// //           nextDate: n?.date || "",
// //           nextTripCode: n?.tripCode || "",
// //           defaultStaff,
// //           defaultStaffList: defaultStaff.map((id) => pMap.get(id)),
// //           givenTo: isRepeat(t) ? [...new Set(occAsg.filter((a) => String(a.template) === String(t._id)).map((a) => String(a.staff)))].map((id) => pMap.get(id)).filter(Boolean) : [],
// //         };
// //       }),
// //     });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // export const createTemplate = async (req, res) => {
// //   try {
// //     const { error, data } = readTemplateBody(req.body);
// //     if (error) return fail(res, error);
// //     const t = await taskTemplateModel.create({ ...data, createdBy: actorOf(req) });
// //     return ok(res, { message: "Task created.", data: { ...t.toObject(), rule: ruleText(t) } });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // // Delete task type. GET /templates/:id/usage → counts mattum (confirm box ku).
// // //  • Staff task edhuvum illana → full ah delete (template + assignments)
// // //  • Irundhaa → list la irundhu maraiyum; innum mudikkaadha tasks staff list la irundhu pogum;
// // //    complete aanadhu history ku apdiye irukkum (Employee Performance la theriyum)
// // export const deleteTemplate = async (req, res) => {
// //   try {
// //     if (!isId(req.params.id)) return fail(res, "Task not found.", 404);
// //     const t = await taskTemplateModel.findOne({ _id: req.params.id, deletedAt: null });
// //     if (!t) return fail(res, "Task not found.", 404);
// //     const [pending, completed, trips] = await Promise.all([
// //       taskModel.countDocuments({ template: t._id, status: "pending" }),
// //       taskModel.countDocuments({ template: t._id, status: "completed" }),
// //       assignmentModel.distinct("trip", { template: t._id, active: true }),
// //     ]);
// //     if (req.method === "GET") return ok(res, { data: { title: t.title, pending, completed, trips: trips.filter(Boolean).length } });
// //     const any = await taskModel.exists({ template: t._id });
// //     if (!any) {
// //       await assignmentModel.deleteMany({ template: t._id });
// //       await taskTemplateModel.deleteOne({ _id: t._id });
// //       return ok(res, { message: `"${t.title}" deleted.` });
// //     }
// //     t.active = false;
// //     t.deletedAt = new Date();
// //     await t.save();
// //     await assignmentModel.updateMany({ template: t._id, active: true }, { $set: { active: false } });
// //     await taskModel.updateMany(
// //       { template: t._id, status: "pending" },
// //       { $set: { status: "cancelled", cancelReason: "admin" }, $push: { history: hist(req, "Task type deleted") } },
// //     );
// //     return ok(res, { message: `"${t.title}" deleted.${pending ? ` ${pending} task${pending === 1 ? "" : "s"} not yet completed by staff removed from their My Tasks.` : ""}` });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // // Edit: ini varra pudhu tasks ku mattum. Already create aana staff tasks maaraadhu.
// // export const updateTemplate = async (req, res) => {
// //   try {
// //     if (!isId(req.params.id)) return fail(res, "Task not found.", 404);
// //     const t = await taskTemplateModel.findById(req.params.id);
// //     if (!t || t.deletedAt) return fail(res, "Task not found.", 404);
// //     const wasOn = t.active;
// //     if (req.body.active !== undefined && Object.keys(req.body).length === 1) {
// //       t.active = !!req.body.active;
// //     } else {
// //       const { error, data } = readTemplateBody({ ...t.toObject(), ...req.body });
// //       if (error) return fail(res, error);
// //       Object.assign(t, data);
// //       if (req.body.active !== undefined) t.active = !!req.body.active;
// //     }
// //     // Occurrence task: off la irundhu on pannaa — off la irundha naatkalukku pazhaya task varaadhu
// //     if (!wasOn && t.active) t.resumedAt = new Date();
// //     await t.save();
// //     // Occurrence days maathunaa — inniku / apram ulla, pudhu rule la illaadha pending tasks pogum (pudhu rule padi thirumba varum)
// //     const future = await taskModel.find({ template: t._id, status: "pending", occurrence: { $gte: todayIST() } }).select("_id occurrence etaChanged").lean();
// //     const stale = future.filter((x) => !x.etaChanged && !occursOn(t, x.occurrence)).map((x) => x._id);
// //     if (stale.length) {
// //       await taskModel.updateMany({ _id: { $in: stale } }, { $set: { status: "cancelled", cancelReason: "admin" }, $push: { history: hist(req, "Task days changed") } });
// //     }
// //     // Title / description maarina → innum mudikkaadha tasks la um maathu
// //     await taskModel.updateMany({ template: t._id, status: "pending" }, { $set: { title: t.title, description: t.description } });
// //     return ok(res, { message: "Task updated.", data: { ...t.toObject(), rule: ruleText(t) } });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // // ════════════════════════════════════════════════════════════════
// // //  3b. ASSIGN — variant + tasks (checkbox) + staff (multiple)
// // // ════════════════════════════════════════════════════════════════
// // export const listAssignments = async (req, res) => {
// //   try {
// //     const q = { active: true };
// //     if (isId(req.query.variantId)) q.variant = req.query.variantId;
// //     if (isId(req.query.tripId)) q.trip = req.query.tripId;
// //     if (req.query.tripId === "none") q.trip = null;
// //     const list = await assignmentModel
// //       .find(q)
// //       .populate("template", "title type mode baseOn daysBefore manualDate manualEndDate manualWeekdays repeatEvery repeatWeekdays repeatMonthDays active")
// //       .populate("staff", "fullName employeeId designation status")
// //       .populate("variant", "name code")
// //       .sort({ createdAt: -1 })
// //       .lean();
// //     // Manual task: indha aal ku ennenna date la already kuduthirukku (Assign preview la — adhe date na "Already", pudhu date na pudhu task)
// //     const manIds = list.filter((a) => a.template && a.template.type === "manual" && !isRepeat(a.template)).map((a) => a._id);
// //     const startsOf = new Map();
// //     if (manIds.length) {
// //       const ts = await taskModel.find({ assignment: { $in: manIds }, occurrence: null, status: { $ne: "cancelled" } }).select("assignment remindDates").lean();
// //       ts.forEach((x) => {
// //         const k = String(x.assignment);
// //         if (!startsOf.has(k)) startsOf.set(k, []);
// //         if (x.remindDates?.[0]) startsOf.get(k).push(x.remindDates[0]);
// //       });
// //     }
// //     return ok(res, {
// //       data: list
// //         .filter((a) => a.template && a.staff)
// //         .map((a) => ({ ...a, template: { ...a.template, rule: ruleText(a.template) }, staff: staffLite(a.staff), ...(manIds.length && startsOf.has(String(a._id)) ? { starts: startsOf.get(String(a._id)) } : {}) })),
// //     });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // // Oru trip (illa trip illaama) ku assign — { error, code } illana { message, created }
// // const assignCore = async (req, body) => {
// //   {
// //     const { tripId } = body;
// //     const templateIds = [...new Set((body.templateIds || []).filter(isId).map(String))];
// //     const staffIds = [...new Set((body.staffIds || []).filter(isId).map(String))];
// //     if (tripId && !isId(tripId)) return { error: "Trip not found.", code: 404 };
// //     if (!templateIds.length) return { error: "Please tick at least one task." };
// //     const [trip, allTemplates] = await Promise.all([
// //       tripId ? tripModel.findById(tripId).lean() : null,
// //       taskTemplateModel.find({ _id: { $in: templateIds }, active: true }).select("_id title description type repeatEvery defaultStaff manualDate manualEndDate manualWeekdays").lean(),
// //     ]);
// //     if (tripId && !trip) return { error: "Trip not found.", code: 404 };
// //     // Trip illana manual tasks mattum (automatic ku trip date venum)
// //     // Occurrence tasks (ovvoru vaaram / maasam) trip illaama mattum
// //     const templates = trip ? allTemplates.filter((t) => !isRepeat(t)) : allTemplates.filter((t) => t.type === "manual");
// //     if (!trip && allTemplates.length && !templates.length) return { error: "Automatic tasks need a trip. Please select the trip, or tick only manual tasks." };
// //     if (trip && allTemplates.length && !templates.length) return { error: "Occurrence tasks are given without a trip. Choose \"No trip\" to give them." };
// //     if (!templates.length) return { error: "Selected tasks are not available." };

// //     // Yaarukku (ovvoru task um): perTask (Assign row la select pannadhu) → task la set panna default employees → Assign la select panna employees
// //     const perTask = body.perTask && typeof body.perTask === "object" ? body.perTask : {};
// //     const perOf = (t) => [...new Set((Array.isArray(perTask[String(t._id)]) ? perTask[String(t._id)] : []).map(String).filter(isId))];
// //     const wanted = [...new Set([...staffIds, ...templates.flatMap((t) => [...perOf(t), ...(t.defaultStaff || []).map(String)])])];
// //     const activeStaff = new Set(
// //       (await staffModel.find({ _id: { $in: wanted }, status: { $ne: "Inactive" } }).select("_id").lean()).map((s) => String(s._id)),
// //     );
// //     const picked = staffIds.filter((id) => activeStaff.has(id));
// //     const pairs = []; // [template, staffId]
// //     const noOne = [];
// //     templates.forEach((t) => {
// //       const per = perOf(t).filter((id) => activeStaff.has(id));
// //       const defs = (t.defaultStaff || []).map(String).filter((id) => activeStaff.has(id));
// //       const who = per.length ? per : defs.length ? defs : picked;
// //       if (!who.length) noOne.push(t.title);
// //       who.forEach((sid) => pairs.push([t, sid]));
// //     });
// //     if (noOne.length) {
// //       if (staffIds.length && !picked.length) return { error: "Selected employees are not active." };
// //       return { error: `Please select the employee for: ${noOne.join(", ")}.` };
// //     }
// //     const staffUsed = [...new Set(pairs.map((p) => p[1]))];

// //     const by = actorOf(req);
// //     const tripKey = trip ? trip._id : null;
// //     // Pudhusaa / marupadi assign aagura assignment ku "since" = inniku (occurrence task pazhaya thadavaigal varaama)
// //     const before = await assignmentModel
// //       .find({ trip: tripKey, template: { $in: templates.map((t) => t._id) }, staff: { $in: staffUsed } })
// //       .select("_id template staff active")
// //       .lean();
// //     const liveKey = new Set(before.filter((a) => a.active).map((a) => `${a.template}:${a.staff}`));
// //     const ops = pairs.map(([t, sid]) => ({
// //       updateOne: {
// //         filter: { trip: tripKey, template: t._id, staff: sid },
// //         update: { $set: { active: true, assignedBy: by, variant: trip ? trip.variant : null, ...(liveKey.has(`${t._id}:${sid}`) ? {} : { since: todayIST() }) } },
// //         upsert: true,
// //       },
// //     }));
// //     await assignmentModel.bulkWrite(ops, { ordered: false });
// //     // Munnaadi remove panni marupadi assign pannaa — andha pazhaya tasks thirumba varum
// //     const pairKey = new Set(pairs.map(([t, sid]) => `${t._id}:${sid}`));
// //     const asgIds = (
// //       await assignmentModel.find({ trip: tripKey, template: { $in: templates.map((t) => t._id) }, staff: { $in: staffUsed } }).select("_id template staff").lean()
// //     )
// //       .filter((a) => pairKey.has(`${a.template}:${a.staff}`))
// //       .map((a) => a._id);
// //     await taskModel.updateMany(
// //       { assignment: { $in: asgIds }, status: "cancelled", cancelReason: "assignment" },
// //       { $set: { status: "pending", cancelReason: "" }, $push: { history: hist(req, "Assigned again") } },
// //     );
// //     const created = await syncTasks(trip ? { tripId: trip._id } : { staffId: { $in: staffUsed } });
// //     const again = await manualAgain(req, trip, pairs, asgIds);
// //     const skipped = allTemplates.length - templates.length;
// //     return {
// //       message: `Assigned ${templates.length} task(s) to ${staffUsed.length} employee(s)${trip ? ` for ${trip.tripCode}` : ""}.${skipped ? (trip ? ` ${skipped} occurrence task(s) skipped (given without a trip).` : ` ${skipped} automatic task(s) skipped (need a trip).`) : ""}`,
// //       created: created + again,
// //     };
// //   }
// // };

// // // Manual task — adhe aal ku munnaadiye kuduthirundhaa (complete aanaalum) task la ippo ulla PUDHU date la innoru task.
// // // Adhe date la already irundhaa — thirumba varaadhu. Mudhal thadavai — syncTasks create pannum (idhu thodaadhu).
// // const manualAgain = async (req, trip, pairs, asgIds) => {
// //   const manual = pairs.filter(([t]) => t.type === "manual" && !isRepeat(t));
// //   if (!manual.length || !asgIds.length) return 0;
// //   if (trip && statusOf(trip, await toursFor([trip])) === "Cancelled") return 0;
// //   const asgs = await assignmentModel.find({ _id: { $in: asgIds } }).select("_id template staff variant assignedBy").lean();
// //   const asgOf = new Map(asgs.map((a) => [`${a.template}:${a.staff}`, a]));
// //   let made = 0;
// //   for (const [t, sid] of manual) {
// //     const a = asgOf.get(`${t._id}:${sid}`);
// //     if (!a) continue;
// //     const remind = remindDatesFor(t, trip?.tripStartDate, trip?.vendorStartDate);
// //     if (!remind.length) continue;
// //     const docs = await taskModel.find({ assignment: a._id, trip: trip ? trip._id : null, occurrence: null }).select("round status remindDates").lean();
// //     if (!docs.length) continue; // mudhal task — syncTasks
// //     if (docs.some((d) => d.status !== "cancelled" && (d.remindDates || [])[0] === remind[0])) continue; // adhe date already
// //     const round = Math.max(0, ...docs.map((d) => d.round || 0)) + 1;
// //     try {
// //       await taskModel.create({
// //         assignment: a._id,
// //         template: t._id,
// //         variant: a.variant || null,
// //         variantName: trip?.variantName || "",
// //         trip: trip ? trip._id : null,
// //         tripCode: trip?.tripCode || "",
// //         tripStartDate: trip?.tripStartDate || "",
// //         vendorStartDate: trip?.vendorStartDate || "",
// //         baseOn: "trip",
// //         title: t.title,
// //         description: t.description || "",
// //         kind: "manual",
// //         daysBefore: null,
// //         remindDates: remind,
// //         dueDate: remind[remind.length - 1],
// //         occurrence: null,
// //         round,
// //         assignedTo: sid,
// //         status: "pending",
// //         history: [hist(req, "Assigned", { note: "Given again for a new date" })],
// //       });
// //       made += 1;
// //     } catch (e) {
// //       if (e?.code !== 11000) throw e; // rendu click orey neram — onnu mattum
// //     }
// //   }
// //   return made;
// // };


// // // ════════════════════════════════════════════════════════════════
// // //  PAZHAYA TOURS — Tour Costing ku munnaadi Add Tour la create pannadhu (costing illa)
// // //  Available / Booking Closed mattum (Sold out, Cancelled illa). Assign pannumbodhu maraivaana link record.
// // // ════════════════════════════════════════════════════════════════
// // const oldTourQuery = async () => {
// //   const linkedReal = await tripModel.distinct("tour", { tour: { $ne: null } });
// //   return {
// //     _id: { $nin: linkedReal },
// //     $or: [{ costing: null }, { costing: { $exists: false } }],
// //     available: { $ne: false },
// //     tripCancelled: { $ne: true },
// //   };
// // };

// // // GET /old-tours — Assign tab trip list la
// // export const listOldTours = async (req, res) => {
// //   try {
// //     const tours = await tourModel.find(await oldTourQuery()).select("title batch lastBookingDate bookingClosed").sort({ lastBookingDate: -1 }).limit(1000).lean();
// //     const links = tours.length ? await tripModel.find({ fromOldTour: true, oldTour: { $in: tours.map((t) => t._id) } }).select("_id oldTour tripCode").lean() : [];
// //     const lMap = new Map(links.map((l) => [String(l.oldTour), l]));
// //     return ok(res, {
// //       data: tours
// //         .map((t) => ({
// //           _id: t._id,
// //           title: t.title || "",
// //           batch: t.batch || "",
// //           tripStartDate: istDay(t.lastBookingDate),
// //           bookingClosed: !!t.bookingClosed,
// //           linkId: lMap.get(String(t._id))?._id || null,
// //           tripCode: lMap.get(String(t._id))?.tripCode || "",
// //         }))
// //         .filter((t) => t.tripStartDate),
// //     });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // // Pazhaya tours ku link record (illana create) → costing ids
// // const ensureOldTourLinks = async (tourIds, req) => {
// //   const ids = [...new Set(tourIds.map(String))];
// //   if (ids.some((id) => !isId(id))) return { error: "Tour not found." };
// //   const tours = await tourModel.find({ ...(await oldTourQuery()), _id: { $in: ids } }).select("title lastBookingDate").lean();
// //   // linkedReal filter `_id: $nin` override aagidum — adhanaala thirumba check
// //   const realLinked = new Set((await tripModel.distinct("tour", { tour: { $in: ids } })).map(String));
// //   const ok2 = tours.filter((t) => !realLinked.has(String(t._id)) && istDay(t.lastBookingDate));
// //   if (ok2.length !== ids.length) return { error: "Some selected tours are sold out, cancelled or not found. Please refresh and select again." };
// //   const out = [];
// //   for (const t of ok2) {
// //     let link = await tripModel.findOne({ fromOldTour: true, oldTour: t._id }).select("_id").lean();
// //     if (!link) {
// //       const base = `OLD-${String(t._id).slice(-5).toUpperCase()}`;
// //       let code = base;
// //       for (let i = 6; await tripModel.exists({ tripCode: code }); i += 1) code = `OLD-${String(t._id).slice(-i).toUpperCase()}`;
// //       try {
// //         link = await tripModel.create({
// //           fromOldTour: true,
// //           oldTour: t._id,
// //           variant: null,
// //           variantName: t.title || "",
// //           tourTitle: t.title || "",
// //           tripCode: code,
// //           tripStartDate: istDay(t.lastBookingDate),
// //           createdBy: actorOf(req),
// //           history: [hist(req, "Old tour linked for tasks")],
// //         });
// //       } catch (e) {
// //         if (e?.code !== 11000) throw e;
// //         link = await tripModel.findOne({ fromOldTour: true, oldTour: t._id }).select("_id").lean(); // rendu per ore nerathula
// //       }
// //     }
// //     out.push(String(link._id));
// //   }
// //   return { ids: out };
// // };

// // // POST /assignments — tripId (oru trip) / tripIds (pala trips) / oldTourIds (pazhaya tours) — ovvonnukkum thani thani; illana trip illaama
// // export const assignTasks = async (req, res) => {
// //   try {
// //     let many = Array.isArray(req.body.tripIds) ? [...new Set(req.body.tripIds.map(String))] : req.body.tripId ? [String(req.body.tripId)] : [];
// //     const oldIds = Array.isArray(req.body.oldTourIds) ? req.body.oldTourIds : [];
// //     if (oldIds.length) {
// //       const r = await ensureOldTourLinks(oldIds, req);
// //       if (r.error) return fail(res, r.error);
// //       many = [...new Set([...many, ...r.ids])];
// //     }
// //     if (many.length <= 1) {
// //       const r = await assignCore(req, { ...req.body, tripId: many[0] || "" });
// //       return r.error ? fail(res, r.error, r.code || 400) : ok(res, r);
// //     }
// //     if (many.some((id) => !isId(id))) return fail(res, "Trip not found.", 404);
// //     const trips = await tripModel.find({ _id: { $in: many } }).select("_id tripCode").lean();
// //     if (trips.length !== many.length) return fail(res, "Trip not found.", 404);
// //     const done = [];
// //     const failed = [];
// //     const errs = new Set();
// //     let created = 0;
// //     for (const t of trips) {
// //       const r = await assignCore(req, { ...req.body, tripId: String(t._id) });
// //       if (r.error) {
// //         failed.push(`${t.tripCode}: ${r.error}`);
// //         errs.add(r.error);
// //       }
// //       else {
// //         done.push(t.tripCode);
// //         created += Number(r.created) || 0;
// //       }
// //     }
// //     if (!done.length) return fail(res, errs.size === 1 ? [...errs][0] : failed.join(" "));
// //     return ok(res, {
// //       message: `Assigned for ${done.length} trip${done.length === 1 ? "" : "s"} (${done.join(", ")}).${failed.length ? ` Not done: ${failed.join(" ")}` : ""}`,
// //       created,
// //     });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // export const removeAssignment = async (req, res) => {
// //   try {
// //     if (!isId(req.params.id)) return fail(res, "Assignment not found.", 404);
// //     const a = await assignmentModel.findById(req.params.id);
// //     if (!a) return fail(res, "Assignment not found.", 404);
// //     a.active = false;
// //     await a.save();
// //     const r = await taskModel.updateMany(
// //       { assignment: a._id, status: "pending" },
// //       { $set: { status: "cancelled", cancelReason: "assignment" }, $push: { history: hist(req, "Assignment removed") } },
// //     );
// //     return ok(res, { message: "Assignment removed.", removedTasks: r.modifiedCount || 0 });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // // Admin ku — occurrence task oda varappogum thadavaigal (staff ku innum create aagala; adutha thadavai mudinjadhum varum).
// // // End date irundhaa adhu varaikkum, illana 1 year varaikkum (oru assignment ku max 62).
// // const upcomingOccurrences = async (query = {}) => {
// //   const aq = { active: true, trip: null };
// //   if (isId(query.staffId)) aq.staff = query.staffId;
// //   const asgs = (await assignmentModel.find(aq).populate("template").populate("staff", "fullName employeeId status").lean()).filter(
// //     (a) => a.template && a.template.active && !a.template.deletedAt && isRepeat(a.template) && a.staff && a.staff.status !== "Inactive",
// //   );
// //   if (!asgs.length) return [];
// //   const have = await taskModel.find({ assignment: { $in: asgs.map((a) => a._id) }, occurrence: { $ne: null } }).select("assignment occurrence").lean();
// //   const haveKey = new Set(have.map((x) => `${x.assignment}:${x.occurrence}`));
// //   // Matha aal ku move / forward aana thadavaigal um — adhe template + date already irundhaa kaattaadhe
// //   const tplHave = await taskModel.find({ template: { $in: asgs.map((a) => a.template._id) }, occurrence: { $ne: null }, status: { $ne: "cancelled" } }).select("template occurrence assignedTo").lean();
// //   const tplKey = new Set(tplHave.map((x) => `${x.template}:${x.assignedTo}:${x.occurrence}`));
// //   const today = todayIST();
// //   const out = [];
// //   for (const a of asgs) {
// //     const t = a.template;
// //     let from = addDays(today, 1);
// //     if (t.manualDate && t.manualDate > from) from = t.manualDate;
// //     if (a.since && a.since > from) from = a.since;
// //     const end = t.manualEndDate || addDays(today, 365);
// //     occurrencesBetween(t, from, end, 62).forEach((d) => {
// //       if (haveKey.has(`${a._id}:${d}`) || tplKey.has(`${t._id}:${a.staff._id}:${d}`)) return;
// //       out.push({ _id: `up:${a._id}:${d}`, assignment: a._id, upcoming: true, occurrence: d, remindDates: [d], dueDate: d, title: t.title, repeatEvery: t.repeatEvery, kind: "manual", template: t._id, hasEnd: !!t.manualEndDate, assignedTo: staffLite(a.staff), status: "upcoming" });
// //     });
// //   }
// //   return out;
// // };

// // // Admin: "Upcoming" date ah Edit / Delete panna — andha date ku task ippove create (staff ku andha date vara varaikkum theriyaadhu)
// // export const openUpcomingTask = async (req, res) => {
// //   try {
// //     const { assignmentId, occurrence } = req.body || {};
// //     if (!isId(assignmentId) || !isDay(occurrence)) return fail(res, "Task not found.", 404);
// //     const a = await assignmentModel.findById(assignmentId).populate("template").lean();
// //     if (!a || !a.active || !a.template || !isRepeat(a.template) || !occursOn(a.template, occurrence)) return fail(res, "This date is not part of the task.", 404);
// //     await ensureTaskIndexes();
// //     const task = await taskModel
// //       .findOneAndUpdate({ assignment: a._id, trip: null, occurrence }, { $setOnInsert: repeatDoc(a, a.template, occurrence) }, { upsert: true, new: true })
// //       .populate("assignedTo", "fullName employeeId")
// //       .lean();
// //     const { history, ...t } = task;
// //     return ok(res, { data: { ...t, assignedTo: staffLite(t.assignedTo) } });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // // Admin view: ellaa staff tasks (filter: variant / staff / status / date)
// // export const listAllTasks = async (req, res) => {
// //   try {
// //     await syncTasks({});
// //     const q = {};
// //     if (isId(req.query.variantId)) q.variant = req.query.variantId;
// //     if (isId(req.query.staffId)) q.assignedTo = req.query.staffId;
// //     if (["pending", "completed"].includes(req.query.status)) q.status = req.query.status;
// //     // Trip cancel aanaa andha tasks um kaattanum ("Trip cancelled" nu) — admin delete pannadhu illa
// //     else q.$or = [{ status: { $in: ["pending", "completed"] } }, { status: "cancelled", cancelReason: "trip" }];
// //     if (isDay(req.query.from)) q.dueDate = { ...(q.dueDate || {}), $gte: req.query.from };
// //     if (isDay(req.query.to)) q.dueDate = { ...(q.dueDate || {}), $lte: req.query.to };
// //     const list = await taskModel.find(q).populate("assignedTo", "fullName employeeId").sort({ dueDate: 1 }).limit(3000).lean();
// //     const upcoming = await upcomingOccurrences(req.query);
// //     return ok(res, {
// //       upcoming,
// //       data: list.map(({ history = [], ...t }) => {
// //         // Completed la irundhu Reopen pannadhu — admin ku "Reopened" + yaar (login name)
// //         const reo = t.status === "pending" ? [...history].reverse().find((h) => h.action === "Reopened") : null;
// //         return {
// //           ...t,
// //           assignedTo: staffLite(t.assignedTo),
// //           // "ETA changed" — staff ETA request approve aanaa mattum (admin Edit la date maathunaa illa)
// //           etaChanged: history.some((h) => h.action === "ETA approved"),
// //           // Admin All staff tasks la date maathunadhu (eg. Sunday vilundhaa) — "Date changed" nu thani (ETA illa)
// //           dateChanged: !!t.etaChanged && !history.some((h) => h.action === "ETA approved"),
// //           reopenedAt: reo?.at || null,
// //           reopenedBy: reopenerName(reo, t.assignedTo?._id || t.assignedTo),
// //         };
// //       }),
// //       today: todayIST(),
// //     });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // // ════════════════════════════════════════════════════════════════
// // //  TASK ANALYTICS — Employee Performance page "Tasks" tab
// // //  GET /analytics?staffId=&from=&to=
// // //    tasks    : assign aana ellaa task (pending / completed / trip cancel) + state (uncompleted / pending / completed)
// // //    requests : ETA / Forward requests (pending / approved / rejected / withdrawn)
// // //    templates: create panna task types (yaar, eppo)
// // //  Date (from–to): task → remind date (first remind date / due date range la irundhaa); request → ketta naal
// // // ════════════════════════════════════════════════════════════════
// // export const taskAnalytics = async (req, res) => {
// //   try {
// //     await syncTasks({});
// //     const today = todayIST();
// //     const from = isDay(req.query.from) ? req.query.from : "";
// //     const to = isDay(req.query.to) ? req.query.to : "";
// //     const sid = isId(req.query.staffId) ? new mongoose.Types.ObjectId(String(req.query.staffId)) : null;

// //     // ── Tasks ──
// //     const tq = { $or: [{ status: { $in: ["pending", "completed"] } }, { status: "cancelled", cancelReason: "trip" }] };
// //     if (sid) tq.assignedTo = sid;
// //     if (from || to) {
// //       // remind dates la edhaavadhu range kulla
// //       tq.remindDates = { $elemMatch: { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) } };
// //     }
// //     const tasks = await taskModel
// //       .find(tq)
// //       .populate("assignedTo", "fullName employeeId designation")
// //       .populate("assignment", "assignedBy createdAt")
// //       .sort({ dueDate: 1 })
// //       .limit(5000)
// //       .lean();
// //     const outTasks = tasks.map(({ history = [], ...t }) => {
// //       const remind = [...(t.remindDates || [])].sort();
// //       const late = t.status !== "completed" && t.dueDate && t.dueDate < today && !remind.includes(today);
// //       const reo = t.status === "pending" ? [...history].reverse().find((h) => h.action === "Reopened") : null;
// //       const fwd = [...history].reverse().find((h) => h.action === "Forward approved" && h.note !== "Reassigned by admin");
// //       const eta = [...history].reverse().find((h) => h.action === "ETA approved");
// //       return {
// //         _id: t._id,
// //         template: t.template,
// //         title: t.title,
// //         kind: t.occurrence ? "occurrence" : t.kind, // Employee Performance la Occurrence basis thani
// //         repeatEvery: t.repeatEvery || "",
// //         baseOn: t.baseOn || "trip",
// //         daysBefore: t.daysBefore,
// //         trip: t.trip,
// //         tripCode: t.tripCode,
// //         variantName: t.variantName,
// //         tripStartDate: t.tripStartDate,
// //         remindDates: remind,
// //         dueDate: t.dueDate,
// //         status: t.status,
// //         tripCancelled: t.status === "cancelled",
// //         state: t.status === "completed" ? "completed" : late || reo ? "pending" : "uncompleted",
// //         overdue: !!late,
// //         reopened: !!reo,
// //         etaApproved: eta ? { from: eta.from || "", to: eta.to || "", at: eta.at } : null,
// //         forwardedFrom: fwd ? { name: fwd.from || "", at: fwd.at } : null,
// //         assignedTo: staffLite(t.assignedTo),
// //         assignedBy: t.assignment?.assignedBy?.name || "",
// //         assignedAt: t.assignment?.createdAt || t.createdAt,
// //         completedAt: t.completedAt,
// //         completedBy: t.completedBy?.name || "",
// //         completedLate: t.status === "completed" && t.completedAt ? new Date(t.completedAt).toISOString().slice(0, 10) > t.dueDate : false,
// //       };
// //     });

// //     // ── Requests ──
// //     const rq = {};
// //     if (sid) rq.$or = [{ requestedBy: sid }, { toStaff: sid }, { toStaffs: sid }];
// //     if (from || to) {
// //       rq.createdAt = {};
// //       if (from) rq.createdAt.$gte = new Date(`${from}T00:00:00+05:30`);
// //       if (to) rq.createdAt.$lte = new Date(`${to}T23:59:59.999+05:30`);
// //     }
// //     const reqs = await requestModel
// //       .find(rq)
// //       .populate("requestedBy", "fullName employeeId designation")
// //       .populate("toStaff", "fullName employeeId")
// //       .populate("toStaffs", "fullName employeeId")
// //       .populate("task", "title tripCode variantName tripStartDate dueDate kind occurrence")
// //       .sort({ createdAt: -1 })
// //       .limit(5000)
// //       .lean();
// //     const outReqs = reqs.map((r) => {
// //       const tos = (r.toStaffs?.length ? r.toStaffs : r.toStaff ? [r.toStaff] : []).map(staffLite).filter(Boolean);
// //       return {
// //         _id: r._id,
// //         type: r.type,
// //         status: r.status,
// //         reason: r.reason,
// //         newDate: r.newDate || "",
// //         oldDate: r.task?.dueDate || "",
// //         createdAt: r.createdAt,
// //         decidedAt: r.decidedAt,
// //         decidedBy: r.decidedBy?.name || "",
// //         decisionNote: r.decisionNote || "",
// //         requestedBy: staffLite(r.requestedBy),
// //         toStaffs: tos,
// //         // Indha employee ku edhu: avanga kettadhu / avangalukku forward aanadhu
// //         mine: sid ? String(r.requestedBy?._id || r.requestedBy) === String(sid) : true,
// //         task: r.task ? { _id: r.task._id, title: r.task.title, tripCode: r.task.tripCode, variantName: r.task.variantName, tripStartDate: r.task.tripStartDate, kind: r.task.occurrence ? "occurrence" : r.task.kind } : null,
// //       };
// //     });

// //     // ── Task types (templates) ──
// //     const tplQ = { deletedAt: null };
// //     if (from || to) {
// //       tplQ.createdAt = {};
// //       if (from) tplQ.createdAt.$gte = new Date(`${from}T00:00:00+05:30`);
// //       if (to) tplQ.createdAt.$lte = new Date(`${to}T23:59:59.999+05:30`);
// //     }
// //     const tpls = await taskTemplateModel.find(tplQ).sort({ createdAt: -1 }).lean();
// //     const outTpls = tpls.map((t) => ({
// //       _id: t._id,
// //       title: t.title,
// //       type: t.type,
// //       mode: t.mode,
// //       kind: isRepeat(t) ? "occurrence" : t.type === "manual" ? "manual" : t.mode === "repeat" ? "repeat" : "once",
// //       repeatEvery: t.repeatEvery || "",
// //       baseOn: t.baseOn || "trip",
// //       rule: ruleText(t),
// //       active: t.active,
// //       createdAt: t.createdAt,
// //       createdBy: t.createdBy?.name || "",
// //       assignedCount: outTasks.filter((x) => String(x.template) === String(t._id)).length,
// //       staffCount: new Set(outTasks.filter((x) => String(x.template) === String(t._id)).map((x) => String(x.assignedTo?._id || ""))).size,
// //     }));

// //     return ok(res, { today, tasks: outTasks, requests: outReqs, templates: outTpls });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // // Occurrence velai — pazhaya staff assignment off; pudhu staff ku assignment (adutha thadavaigal avangalukku).
// // // Pazhaya staff kitta innum mudikkaadha thadavaigal um pudhu aal ku pogum (pudhu aal kitta adhe date already irundhaa — adhu pogum).
// // const moveOccurrenceWork = async (req, task, prevId, prev, to) => {
// //   // Pazhaya aal oda assignment (thirumba thirumba maathunaalum sari — task.assignment mudhal aal oda dhaan irukkum)
// //   const oldAsg = (await assignmentModel.findOne({ trip: null, template: task.template, staff: prevId })) || (await assignmentModel.findById(task.assignment));
// //   if (!oldAsg) return null;
// //   const others = await taskModel.find({ template: task.template, assignedTo: prevId, occurrence: { $ne: null }, status: "pending", _id: { $ne: task._id } });
// //   const lastOcc = [task.occurrence, ...others.map((x) => x.occurrence)].filter(Boolean).sort().pop() || todayIST();
// //   const existing = await assignmentModel.findOne({ trip: null, template: task.template, staff: to._id });
// //   const wasLive = !!existing?.active;
// //   // Pudhu aal ku already irundha thadavaigal ku duplicate venaam → since = kadaisi moved date apram
// //   const newAsg = await assignmentModel.findOneAndUpdate(
// //     { trip: null, template: task.template, staff: to._id },
// //     { $set: { active: true, assignedBy: actorOf(req), variant: null, ...(wasLive ? {} : { since: addDays(lastOcc, 1) }) } },
// //     { upsert: true, new: true },
// //   );
// //   if (String(newAsg._id) !== String(oldAsg._id)) {
// //     oldAsg.active = false;
// //     await oldAsg.save();
// //   }
// //   const theirs = new Set((await taskModel.find({ template: task.template, assignedTo: to._id, occurrence: { $ne: null }, status: { $ne: "cancelled" }, _id: { $ne: task._id } }).select("occurrence").lean()).map((x) => x.occurrence));
// //   const label = (s) => (s ? `${s.fullName} (${s.employeeId || ""})` : "");
// //   let count = 0;
// //   for (const x of others) {
// //     if (theirs.has(x.occurrence)) {
// //       x.status = "cancelled";
// //       x.cancelReason = "assignment";
// //       x.history.push(hist(req, "Moved to another employee", { note: `${to.fullName} already has this date` }));
// //     } else {
// //       x.assignedTo = to._id;
// //       x.history.push(hist(req, "Reassigned", { from: label(prev), to: label(to), note: "Reassigned by admin" }));
// //       count += 1;
// //     }
// //     await x.save();
// //   }
// //   return { name: to.fullName, count };
// // };

// // // Admin: oru task edit — remind date(s) / employee maathalaam
// // export const editTask = async (req, res) => {
// //   try {
// //     if (!isId(req.params.id)) return fail(res, "Task not found.", 404);
// //     const task = await taskModel.findById(req.params.id);
// //     if (!task || task.status === "cancelled") return fail(res, "Task not found.", 404);
// //     const { remindDates, assignedTo } = req.body;
// //     const notes = [];
// //     let moved = null;
// //     if (remindDates !== undefined) {
// //       const dates = [...new Set((Array.isArray(remindDates) ? remindDates : [remindDates]).filter(Boolean))].sort();
// //       if (!dates.length || dates.length > 62 || !dates.every(isDay)) return fail(res, "Please select valid remind date(s).");
// //       if (dates.join(",") !== (task.remindDates || []).join(",")) {
// //         notes.push(`Remind ${(task.remindDates || []).join(", ")} → ${dates.join(", ")}`);
// //         task.remindDates = dates;
// //         task.dueDate = dates[dates.length - 1];
// //         task.etaChanged = true; // DB la "date lock" — trip date maarinaalum admin kudutha date apdiye. (Screen la "ETA changed" staff ETA approve ku mattum)
// //       }
// //     }
// //     if (assignedTo !== undefined && String(assignedTo) !== String(task.assignedTo)) {
// //       if (!isId(assignedTo)) return fail(res, "Please select the employee.");
// //       const to = await staffModel.findById(assignedTo).select("fullName employeeId status").lean();
// //       if (!to || to.status === "Inactive") return fail(res, "This employee is not active.");
// //       const prevId = task.assignedTo;
// //       const prev = await staffModel.findById(task.assignedTo).select("fullName employeeId").lean();
// //       // Pending request irundhaa (pazhaya staff oda) — cancel
// //       await requestModel.updateMany({ task: task._id, status: "pending" }, { $set: { status: "rejected", decidedBy: actorOf(req), decidedAt: new Date(), decisionNote: "Task was reassigned by admin." } });
// //       task.assignedTo = to._id;
// //       task.history.push(
// //         hist(req, "Reassigned", { from: prev ? `${prev.fullName} (${prev.employeeId || ""})` : "", to: `${to.fullName} (${to.employeeId || ""})`, note: "Reassigned by admin" }),
// //       );
// //       // Occurrence task + "This and every time after" → indha velaiye pudhu aal ku (eg. pazhaya staff velaiya vittu poitaar)
// //       if (req.body.moveFuture === true && task.occurrence && task.assignment) moved = await moveOccurrenceWork(req, task, prevId, prev, to);
// //     }
// //     if (notes.length) task.history.push(hist(req, "Edited", { note: notes.join("; ") }));
// //     await task.save();
// //     if (moved) return ok(res, { message: `Task updated. From now on ${moved.name} gets this task every time.${moved.count ? ` ${moved.count} more upcoming task${moved.count === 1 ? "" : "s"} moved too.` : ""}` });
// //     return ok(res, { message: "Task updated." });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // // Admin: oru task delete (staff list la irundhu pogum). stopFuture=1 → indha staff ku indha variant la adutha trip la um varaadhu
// // // Admin — Completed task ah Reopen (staff Completed tab la clear pannirundhaalum). Staff ku Pending la thirumba varum.
// // export const adminReopenTask = async (req, res) => {
// //   try {
// //     if (!isId(req.params.id)) return fail(res, "Task not found.", 404);
// //     const task = await taskModel.findById(req.params.id);
// //     if (!task) return fail(res, "Task not found.", 404);
// //     if (task.status !== "completed") return fail(res, "Only completed tasks can be reopened.");
// //     task.status = "pending";
// //     task.completedAt = null;
// //     task.completedBy = null;
// //     task.staffClearedAt = null; // staff clear pannirundhaalum thirumba theriyanum
// //     task.history.push(hist(req, "Reopened", { note: clip(req.body?.note, 300) })); // by = login name (Admin / staff)
// //     await task.save();
// //     return ok(res, { message: "Task reopened. It is back in the employee's Pending list." });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // export const deleteTask = async (req, res) => {
// //   try {
// //     if (!isId(req.params.id)) return fail(res, "Task not found.", 404);
// //     const task = await taskModel.findById(req.params.id);
// //     if (!task || task.status === "cancelled") return fail(res, "Task not found.", 404);
// //     task.status = "cancelled";
// //     task.cancelReason = "admin";
// //     task.history.push(hist(req, "Deleted by admin"));
// //     await task.save();
// //     await requestModel.updateMany({ task: task._id, status: "pending" }, { $set: { status: "rejected", decidedBy: actorOf(req), decidedAt: new Date(), decisionNote: "Task was deleted by admin." } });
// //     let stopped = false;
// //     if (req.query.stopFuture === "1" && task.assignment) {
// //       const r = await assignmentModel.updateOne({ _id: task.assignment, active: true }, { $set: { active: false } });
// //       stopped = !!r.modifiedCount;
// //     }
// //     return ok(res, { message: stopped ? "Task deleted. It won't be given for future trips." : "Task deleted." });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // // ════════════════════════════════════════════════════════════════
// // //  4. MY TASKS (staff login — stoken)
// // // ════════════════════════════════════════════════════════════════
// // const myTaskOr404 = async (req, res) => {
// //   if (!isId(req.params.id)) {
// //     fail(res, "Task not found.", 404);
// //     return null;
// //   }
// //   const task = await taskModel.findOne({ _id: req.params.id, assignedTo: req.staff._id });
// //   if (!task) {
// //     fail(res, "Task not found.", 404);
// //     return null;
// //   }
// //   return task;
// // };

// // export const myTasks = async (req, res) => {
// //   try {
// //     await syncTasks({ staffId: req.staff._id });
// //     const tasks = await taskModel
// //       // Staff clear panna completed tasks inga varaadhu (admin pages la varum)
// //       .find({ assignedTo: req.staff._id, $or: [{ status: "pending" }, { status: "completed", staffClearedAt: null }] })
// //       .sort({ dueDate: 1, tripStartDate: 1 })
// //       .lean()
// //       .then((list) => {
// //         // Occurrence: admin munnaadiye edit panna future date tasks irundhaalum — staff ku adutha onnu mattum
// //         const today = todayIST();
// //         const firstFuture = new Map();
// //         list.forEach((t) => {
// //           if (!t.occurrence || t.status !== "pending" || t.occurrence < today) return;
// //           const k = String(t.assignment);
// //           if (!firstFuture.has(k) || t.occurrence < firstFuture.get(k)) firstFuture.set(k, t.occurrence);
// //         });
// //         return list.filter((t) => !t.occurrence || t.status !== "pending" || t.occurrence < today || t.occurrence === firstFuture.get(String(t.assignment)));
// //       });
// //     const pendingReq = await requestModel
// //       .find({ task: { $in: tasks.map((t) => t._id) }, status: "pending" })
// //       .populate("toStaff", "fullName employeeId")
// //       .populate("toStaffs", "fullName employeeId")
// //       .lean();
// //     const rMap = new Map(pendingReq.map((r) => [String(r.task), { _id: r._id, type: r.type, newDate: r.newDate, toStaff: staffLite(r.toStaff), toStaffs: (r.toStaffs || []).map(staffLite), reason: r.reason, createdAt: r.createdAt }]));
// //     // Kadaisi reject aana request — staff ku theriyanum
// //     const lastDecided = await requestModel
// //       .find({ task: { $in: tasks.map((t) => t._id) }, requestedBy: req.staff._id, status: { $in: ["approved", "rejected"] } })
// //       .sort({ decidedAt: -1 })
// //       .lean();
// //     const dMap = new Map();
// //     lastDecided.forEach((r) => {
// //       if (!dMap.has(String(r.task))) dMap.set(String(r.task), { type: r.type, status: r.status, note: r.decisionNote, at: r.decidedAt });
// //     });
// //     // Naan forward panni approve aana tasks — Forwarded tab la kaattanum (yaarukku, eppo, ippo status)
// //     const outReq = await requestModel
// //       .find({ type: "forward", requestedBy: req.staff._id, status: "approved" })
// //       .populate("task", "title tripCode tripStartDate vendorStartDate baseOn variantName dueDate remindDates status completedAt assignedTo")
// //       .populate("toStaff", "fullName employeeId")
// //       .populate("toStaffs", "fullName employeeId")
// //       .sort({ decidedAt: -1 })
// //       .limit(200)
// //       .lean();
// //     const forwardedOut = outReq
// //       .filter((r) => r.task)
// //       .map((r) => ({
// //         _id: r._id,
// //         reason: r.reason,
// //         askedAt: r.createdAt,
// //         approvedAt: r.decidedAt,
// //         approvedBy: r.decidedBy?.name || "",
// //         toStaff: staffLite(r.toStaff),
// //         toStaffs: (r.toStaffs || []).map(staffLite),
// //         task: {
// //           _id: r.task._id,
// //           title: r.task.title,
// //           tripCode: r.task.tripCode,
// //           tripStartDate: r.task.tripStartDate,
// //           vendorStartDate: r.task.vendorStartDate || "",
// //           baseOn: r.task.baseOn || "trip",
// //           variantName: r.task.variantName,
// //           dueDate: r.task.dueDate,
// //           remindDates: r.task.remindDates,
// //           status: r.task.status,
// //           completedAt: r.task.completedAt,
// //           withThem: String(r.task.assignedTo) === String(r.toStaff?._id || r.toStaff), // innum avanga kitta dhaana
// //         },
// //       }));
// //     return ok(res, {
// //       today: todayIST(),
// //       forwardedOut,
// //       data: tasks.map(({ history = [], ...t }) => {
// //         // Yaar kitta irundhu forward aagi vandhuchu (kadaisi forward)
// //         const fwd = [...history].reverse().find((h) => h.action === "Forward approved" && h.note !== "Reassigned by admin"); // staff forward mattum
// //         // ETA ku munnaadi irundha original date (day wise order maaraama irukka)
// //         const eta = history.find((h) => h.action === "ETA approved");
// //         // Completed la irundhu Reopen pannadhu → Pending tab
// //         const reo = [...history].reverse().find((h) => h.action === "Reopened");
// //         return {
// //           ...t,
// //           etaChanged: !!eta, // staff ETA approve mattum — admin Edit illa
// //           reopenedAt: t.status === "pending" && reo ? reo.at : null,
// //           reopenedBy: t.status === "pending" && reo ? reopenerName(reo, t.assignedTo) : "", // Self / admin / admin staff peyar
// //           forwardedFrom: fwd ? { name: fwd.from || "", at: fwd.at } : null,
// //           originalDueDate: eta?.from || t.dueDate,
// //           pendingRequest: rMap.get(String(t._id)) || null,
// //           lastDecision: dMap.get(String(t._id)) || null,
// //         };
// //       }),
// //     });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // export const myTaskHistory = async (req, res) => {
// //   try {
// //     const task = await myTaskOr404(req, res);
// //     if (!task) return null;
// //     return ok(res, { data: task.history || [] });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // export const completeMyTask = async (req, res) => {
// //   try {
// //     const task = await myTaskOr404(req, res);
// //     if (!task) return null;
// //     if (task.status !== "pending") return fail(res, "This task is not pending.");
// //     task.status = "completed";
// //     task.completedAt = new Date();
// //     task.completedBy = actorOf(req);
// //     task.staffClearedAt = null; // reopen → thirumba complete aanaa, Completed tab la thirumba theriyanum
// //     task.history.push(hist(req, "Marked complete", { note: clip(req.body.note, 300) }));
// //     await task.save();
// //     return ok(res, { message: "Task marked as complete." });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // // Staff — Completed tab clear (oru month / ellaam). Staff page la mattum maraiyum; data delete aagaadhu.
// // // body: { month: "YYYY-MM" } (completed aana month, IST) or { month: "all" }
// // export const clearMyCompleted = async (req, res) => {
// //   try {
// //     const month = String(req.body?.month || "").trim();
// //     const q = { assignedTo: req.staff._id, status: "completed", staffClearedAt: null };
// //     // Filter la theriyura completed tasks mattum (ids) — thannoda tasks mattum dhaan maarum
// //     if (Array.isArray(req.body?.ids)) {
// //       const ids = req.body.ids.filter(isId).slice(0, 2000);
// //       if (!ids.length) return fail(res, "Nothing to clear.");
// //       q._id = { $in: ids };
// //     } else if (month !== "all") {
// //       const m = /^(\d{4})-(\d{2})$/.exec(month);
// //       if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return fail(res, "Pick a month to clear.");
// //       const y = Number(m[1]), mo = Number(m[2]);
// //       // IST month — UTC la 5:30 munnaadi
// //       const start = new Date(Date.UTC(y, mo - 1, 1) - 330 * 60000);
// //       const end = new Date(Date.UTC(mo === 12 ? y + 1 : y, mo === 12 ? 0 : mo, 1) - 330 * 60000);
// //       q.completedAt = { $gte: start, $lt: end };
// //     }
// //     const r = await taskModel.updateMany(q, { $set: { staffClearedAt: new Date() } });
// //     const n = r.modifiedCount || 0;
// //     return ok(res, { cleared: n, message: n ? `${n} completed task${n === 1 ? "" : "s"} cleared from your list.` : "Nothing to clear." });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // export const reopenMyTask = async (req, res) => {
// //   try {
// //     const task = await myTaskOr404(req, res);
// //     if (!task) return null;
// //     if (task.status !== "completed") return fail(res, "Only completed tasks can be reopened.");
// //     task.status = "pending";
// //     task.completedAt = null;
// //     task.completedBy = null;
// //     task.history.push(hist(req, "Reopened", { note: clip(req.body.note, 300) }));
// //     await task.save();
// //     return ok(res, { message: "Task moved back to pending." });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // export const requestEta = async (req, res) => {
// //   try {
// //     const task = await myTaskOr404(req, res);
// //     if (!task) return null;
// //     if (task.status !== "pending") return fail(res, "Only pending tasks can be extended.");
// //     const { newDate } = req.body;
// //     const reason = clip(req.body.reason, 500);
// //     if (!isDay(newDate)) return fail(res, "Please select the new date.");
// //     if (newDate < todayIST()) return fail(res, "The new date cannot be in the past.");
// //     if (newDate === task.dueDate) return fail(res, "The new date is the same as the current date.");
// //     if (!reason) return fail(res, "Please enter the reason.");
// //     if (await requestModel.exists({ task: task._id, status: "pending" })) return fail(res, "A request for this task is already waiting for approval.");
// //     await requestModel.create({ task: task._id, type: "eta", requestedBy: req.staff._id, newDate, reason });
// //     task.history.push(hist(req, "ETA requested", { from: task.dueDate, to: newDate, note: reason }));
// //     await task.save();
// //     return ok(res, { message: "ETA request sent for approval." });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // export const requestForward = async (req, res) => {
// //   try {
// //     const task = await myTaskOr404(req, res);
// //     if (!task) return null;
// //     if (task.status !== "pending") return fail(res, "Only pending tasks can be forwarded.");
// //     // Pala per ku forward pannalaam: toStaffIds [..] (pazhaya toStaffId um work aagum)
// //     const ids = [...new Set([...(Array.isArray(req.body.toStaffIds) ? req.body.toStaffIds : []), req.body.toStaffId].filter(Boolean).map(String))].slice(0, 20);
// //     const reason = clip(req.body.reason, 500);
// //     if (!ids.length || !ids.every(isId)) return fail(res, "Please select the employee.");
// //     if (ids.includes(String(req.staff._id))) return fail(res, "You cannot forward a task to yourself.");
// //     if (!reason) return fail(res, "Please enter the reason.");
// //     const found = await staffModel.find({ _id: { $in: ids }, status: { $ne: "Inactive" } }).select("fullName employeeId").lean();
// //     if (found.length !== ids.length) return fail(res, "One of the selected employees is not active.");
// //     const tos = ids.map((id) => found.find((s) => String(s._id) === id)); // select panna order la
// //     if (await requestModel.exists({ task: task._id, status: "pending" })) return fail(res, "A request for this task is already waiting for approval.");
// //     await requestModel.create({ task: task._id, type: "forward", requestedBy: req.staff._id, toStaff: tos[0]._id, toStaffs: tos.map((s) => s._id), reason });
// //     task.history.push(hist(req, "Forward requested", { to: tos.map((s) => `${s.fullName} (${s.employeeId || ""})`).join(", "), note: reason }));
// //     await task.save();
// //     return ok(res, { message: "Forward request sent for approval." });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // // Staff thaane pending request-a cancel pannalaam
// // export const cancelMyRequest = async (req, res) => {
// //   try {
// //     if (!isId(req.params.requestId)) return fail(res, "Request not found.", 404);
// //     const r = await requestModel.findOne({ _id: req.params.requestId, requestedBy: req.staff._id, status: "pending" });
// //     if (!r) return fail(res, "Request not found.", 404);
// //     // Delete pannaama "withdrawn" nu vechukkuvom — admin Task Requests la Revoked history la theriyum
// //     await requestModel.updateOne({ _id: r._id }, { $set: { status: "withdrawn", decidedBy: actorOf(req), decidedAt: new Date() } });
// //     await taskModel.updateOne({ _id: r.task }, { $push: { history: hist(req, r.type === "eta" ? "ETA request withdrawn" : "Forward request withdrawn") } });
// //     return ok(res, { message: "Request withdrawn." });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // // ════════════════════════════════════════════════════════════════
// // //  5. REQUESTS — admin team approve / reject
// // // ════════════════════════════════════════════════════════════════
// // export const listRequests = async (req, res) => {
// //   try {
// //     const q = {};
// //     if (["pending", "approved", "rejected", "withdrawn"].includes(req.query.status)) q.status = req.query.status;
// //     if (["eta", "forward"].includes(req.query.type)) q.type = req.query.type;
// //     const list = await requestModel
// //       .find(q)
// //       .populate("task", "title tripCode tripStartDate vendorStartDate baseOn variantName dueDate remindDates status kind")
// //       .populate("requestedBy", "fullName employeeId designation")
// //       .populate("toStaff", "fullName employeeId designation")
// //       .populate("toStaffs", "fullName employeeId designation")
// //       .sort({ createdAt: -1 })
// //       .limit(1000)
// //       .lean();
// //     const counts = await requestModel.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]);
// //     return ok(res, {
// //       counts: Object.fromEntries(counts.map((c) => [c._id, c.n])),
// //       data: list.map((r) => ({ ...r, requestedBy: staffLite(r.requestedBy), toStaff: staffLite(r.toStaff), toStaffs: (r.toStaffs || []).map(staffLite) })),
// //     });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };

// // export const decideRequest = async (req, res) => {
// //   try {
// //     if (!isId(req.params.id)) return fail(res, "Request not found.", 404);
// //     const decision = req.params.decision === "approve" ? "approved" : req.params.decision === "reject" ? "rejected" : "";
// //     if (!decision) return fail(res, "Invalid action.");
// //     const note = clip(req.body.note, 500);
// //     // Ore request ah rendu per approve panna koodaadhu — pending ah irundha mattum
// //     const r = await requestModel.findOneAndUpdate(
// //       { _id: req.params.id, status: "pending" },
// //       { $set: { status: decision, decidedBy: actorOf(req), decidedAt: new Date(), decisionNote: note } },
// //       { new: true },
// //     );
// //     if (!r) return fail(res, "This request is already decided or not found.");
// //     const task = await taskModel.findById(r.task);
// //     if (!task) return ok(res, { message: `Request ${decision}.` });

// //     if (decision === "rejected") {
// //       task.history.push(hist(req, r.type === "eta" ? "ETA rejected" : "Forward rejected", { note }));
// //       await task.save();
// //       return ok(res, { message: "Request rejected." });
// //     }
// //     if (r.type === "eta") {
// //       const from = task.dueDate;
// //       task.dueDate = r.newDate;
// //       task.remindDates = [r.newDate];
// //       task.etaChanged = true;
// //       task.history.push(hist(req, "ETA approved", { from, to: r.newDate, note }));
// //     } else {
// //       const toIds = (r.toStaffs?.length ? r.toStaffs : [r.toStaff]).map(String);
// //       const tos = await staffModel.find({ _id: { $in: toIds } }).select("fullName employeeId status").lean();
// //       const ordered = toIds.map((id) => tos.find((s) => String(s._id) === id));
// //       if (ordered.some((s) => !s || s.status === "Inactive")) {
// //         await requestModel.updateOne({ _id: r._id }, { $set: { status: "pending", decidedBy: null, decidedAt: null, decisionNote: "" } });
// //         return fail(res, "One of the employees to forward to is no longer active. Please reject this request.");
// //       }
// //       const prev = await staffModel.findById(task.assignedTo).select("fullName employeeId").lean();
// //       const fromText = prev ? `${prev.fullName} (${prev.employeeId || ""})` : "";
// //       const label = (s) => `${s.fullName} (${s.employeeId || ""})`;
// //       // Mudhal aal ku indha task ae pogum
// //       task.assignedTo = ordered[0]._id;
// //       task.history.push(hist(req, "Forward approved", { from: fromText, to: ordered.map(label).join(", "), note }));
// //       await task.save();
// //       // Matha per ku — adhe task oda copy (avangalukku thani assignment). Already irundhaa skip.
// //       const skipped = [];
// //       for (const s of ordered.slice(1)) {
// //         // Occurrence task: indha oru thadavai mattum forward — avangalukku ovvoru vaaram / maasam varaadhu (assignment off la)
// //         const occ = task.occurrence || null;
// //         const asg = await assignmentModel.findOneAndUpdate(
// //           { trip: task.trip || null, template: task.template, staff: s._id },
// //           occ
// //             ? { $setOnInsert: { trip: null, template: task.template, staff: s._id, variant: null, assignedBy: actorOf(req), active: false } }
// //             : { $setOnInsert: { trip: task.trip || null, template: task.template, staff: s._id, variant: task.variant || null, assignedBy: actorOf(req) }, $set: { active: true } },
// //           { upsert: true, new: true },
// //         );
// //         // Manual task: avangalukku munnaadi vera date la kuduthirundhaa (complete aanaalum) — adhu skip illa, thani task (round)
// //         const theirs = await taskModel.find({ assignment: asg._id, trip: task.trip || null, occurrence: occ }).select("_id round status remindDates").lean();
// //         if (theirs.some((d) => d.status !== "cancelled" && (occ || task.kind !== "manual" || (d.remindDates || [])[0] === (task.remindDates || [])[0]))) {
// //           skipped.push(s.fullName);
// //           continue;
// //         }
// //         const base = task.toObject();
// //         ["_id", "createdAt", "updatedAt", "__v", "completedAt", "completedBy", "round"].forEach((k) => delete base[k]);
// //         const spare = theirs.find((d) => d.status === "cancelled"); // delete aana pazhaya task irundhaa adhaiye
// //         const roundNext = !occ && theirs.length && !spare ? { round: Math.max(0, ...theirs.map((d) => d.round || 0)) + 1 } : {};
// //         await taskModel.findOneAndUpdate(
// //           spare ? { _id: spare._id } : { assignment: asg._id, trip: task.trip || null, occurrence: occ, ...(roundNext.round ? roundNext : { round: { $exists: false } }) },
// //           {
// //             $set: {
// //               ...base,
// //               assignment: asg._id,
// //               assignedTo: s._id,
// //               status: "pending",
// //               cancelReason: "",
// //               history: [...(base.history || []), hist(req, "Forward approved", { from: fromText, to: label(s), note })],
// //             },
// //           },
// //           { upsert: true },
// //         );
// //       }
// //       return ok(res, { message: skipped.length ? `Request approved. ${skipped.join(", ")} already had this task.` : "Request approved." });
// //     }
// //     await task.save();
// //     return ok(res, { message: "Request approved." });
// //   } catch (error) {
// //     return oops(res, error);
// //   }
// // };


// // controllers/taskPlannerController.js
// // 1. Variant (standard tour name)  2. Costing (trip start / vendor start / auto trip code)
// // 3. Task Scheduler (manual / auto once / auto repeat → assign → My Tasks → ETA / Forward requests)
// // Routes: routes/taskPlannerRoute.js  →  /api/task-planner/...
// // PUDHU collections mattum. Staff READ mattum. Costing la irundhu create aana tour oda lastBookingDate (Trip Start Date) mattum update.
// import mongoose from "mongoose";
// import staffModel from "../models/staffProfileModel.js";
// import tourModel from "../models/tourModel.js"; // linked tour oda status + trip start date sync
// import { freeCostings } from "../utils/tourCostingLink.js";
// import variantModel from "../models/tourVariantModel.js";
// import tripModel from "../models/tourCostingModel.js"; // costing = ovvoru trip
// import { taskTemplateModel, assignmentModel, taskModel, requestModel } from "../models/taskSchedulerModel.js";
// import {
//   todayIST,
//   isDay,
//   addDays,
//   nextTripNumber,
//   formatTripCode,
//   tripTitle,
//   remindDatesFor,
//   ruleText,
//   dayOf,
//   isRepeat,
//   occursOn,
//   occurrencesBetween,
//   nextOccurrence,
//   rangeDays,
//   dayGap,
// } from "../utils/taskPlannerLogic.js";

// // ─── helpers ───
// const ok = (res, body = {}) => res.status(200).json({ success: true, ...body });
// const fail = (res, message, code = 400) => res.status(code).json({ success: false, message });
// const oops = (res, error) => {
//   console.error("[taskPlanner]", error);
//   return res.status(500).json({ success: false, message: "Something went wrong. Please try again." });
// };
// const isId = (v) => mongoose.isValidObjectId(String(v || ""));
// const clip = (v, n = 500) => String(v ?? "").trim().slice(0, n);

// // Yaar pannaanga — Admin (atoken) / Tour Admin (ttoken) / staff (stoken)
// const actorOf = (req) =>
//   req.userType === "staff" && req.staff
//     ? { type: "staff", id: String(req.staff._id), name: req.staff.fullName || "", employeeId: req.staff.employeeId || "" }
//     : req.headers?.atoken
//       ? { type: "admin", id: "", name: "Admin", employeeId: "" }
//       : { type: "tourAdmin", id: "", name: "Tour Admin", employeeId: "" };

// const hist = (req, action, extra = {}) => ({ action, at: new Date(), by: actorOf(req), ...extra });
// // Reopen yaar pannadhu — andha staff thaane na "Self", illana login name (Admin / Tour Admin / admin staff peyar)
// const reopenerName = (reo, assigneeId) =>
//   !reo?.by ? "" : reo.by.type === "staff" && reo.by.id && String(reo.by.id) === String(assigneeId || "") ? "Self" : reo.by.name || "";

// // ─── Linked tour status (tourModel: available / bookingClosed / tripCancelled) ───
// const tourOf = (c) => c.tour || c.oldTour || null; // pazhaya tour link um
// const toursFor = async (costings) => {
//   const ids = [...new Set(costings.filter((c) => tourOf(c)).map((c) => String(tourOf(c))))];
//   if (!ids.length) return new Map();
//   const tours = await tourModel.find({ _id: { $in: ids } }).select("title available bookingClosed tripCancelled lastBookingDate").lean();
//   return new Map(tours.map((t) => [String(t._id), t]));
// };
// //  Cancelled / Booking Closed / Available / Unavailable / Not linked (tour innum create aagala)
// export const statusOf = (costing, tours) => {
//   if (!tourOf(costing)) return "Not linked";
//   const t = tours.get(String(tourOf(costing)));
//   if (!t) return "Tour deleted";
//   if (t.tripCancelled === true) return "Cancelled";
//   if (t.bookingClosed === true) return "Booking Closed";
//   return t.available === false ? "Unavailable" : "Available";
// };

// const staffLite = (s) => (s ? { _id: s._id, fullName: s.fullName || "", employeeId: s.employeeId || "", designation: s.designation || "" } : null);

// // ════════════════════════════════════════════════════════════════
// //  Auto task create: assignment + trip → staff ku task (illana mattum)
// //  My Tasks open / assign / trip create aagum bodhu run aagum.
// // ════════════════════════════════════════════════════════════════
// const SYNC_PAST_DAYS = 60; // 60 naal munnaadi start aana trips varaikkum
// const REPEAT_PAST_DAYS = 31; // Occurrence task: miss aana pazhaya thadavaigal — max 31 naal munnaadi varaikkum

// // Pazhaya unique index {assignment, trip} → {assignment, trip, occurrence}. Data maaraadhu; index mattum.
// // Mudhalla pudhusa create (pazhaya data ellaam unique dhaan), apram pazhaiyadha drop. Ore oru thadavai run aagum.
// let taskIndexReady = null;
// export const ensureTaskIndexes = () => {
//   if (!taskIndexReady) {
//     taskIndexReady = (async () => {
//       const col = taskModel.collection;
//       // Manual task marupadi pudhu date la (round) — pudhu index mudhalla, apram pazhaiyadhu drop (data thodaadhu)
//       await col.createIndex({ assignment: 1, trip: 1, occurrence: 1, round: 1 }, { unique: true });
//       const list = await col.indexes().catch(() => []);
//       if (list.some((i) => i.name === "assignment_1_trip_1")) await col.dropIndex("assignment_1_trip_1");
//       if (list.some((i) => i.name === "assignment_1_trip_1_occurrence_1")) await col.dropIndex("assignment_1_trip_1_occurrence_1");
//     })().catch((e) => {
//       taskIndexReady = null;
//       console.error("Task index update failed:", e?.message || e);
//     });
//   }
//   return taskIndexReady;
// };

// // Occurrence task — ore thadavai (date d) ku task document
// const repeatDoc = (a, t, d) => ({
//   template: t._id,
//   variant: null,
//   variantName: "",
//   title: t.title,
//   description: t.description || "",
//   daysBefore: null,
//   assignedTo: a.staff?._id || a.staff,
//   status: "pending",
//   history: [{ action: "Assigned", at: new Date(), by: a.assignedBy || {} }],
//   tripCode: "",
//   tripStartDate: "",
//   vendorStartDate: "",
//   baseOn: "trip",
//   kind: "manual",
//   repeatEvery: t.repeatEvery,
//   remindDates: [d],
//   dueDate: d,
// });

// // Occurrence task: indha assignment ku inniku varaikkum ulla thadavaigal + adutha oru thadavai (staff ku munnaadiye theriyum)
// const repeatOps = (a) => {
//   const t = a.template;
//   const today = todayIST();
//   let from = t.manualDate || today;
//   const since = a.since || dayOf(a.createdAt || Date.now());
//   if (since > from) from = since;
//   if (t.resumedAt && dayOf(t.resumedAt) > from) from = dayOf(t.resumedAt);
//   if (addDays(today, -REPEAT_PAST_DAYS) > from) from = addDays(today, -REPEAT_PAST_DAYS);
//   const next = nextOccurrence(t, today); // inniku / apram vara mudhal thadavai (since adhukku apram na — innum onnum illa)
//   let to = next || today;
//   if (t.manualEndDate && to > t.manualEndDate) to = t.manualEndDate;
//   return occurrencesBetween(t, from, to, 40).map((d) => ({
//     updateOne: {
//       filter: { assignment: a._id, trip: null, occurrence: d },
//       update: { $setOnInsert: repeatDoc(a, t, d) },
//       upsert: true,
//     },
//   }));
// };

// // Date (Mongo Date) → "YYYY-MM-DD" (IST)
// const istDay = (d) => {
//   if (!d) return "";
//   const t = new Date(d).getTime();
//   return Number.isNaN(t) ? "" : new Date(t + 330 * 60000).toISOString().slice(0, 10);
// };

// // Dynamic task: trip start date evvalavu nagarudho adhe alavu remind date um nagarum (admin edit / ETA approve aanadhu thavira)
// const shiftDynamic = (t, prevStart, newStart, entry) => {
//   const gap = prevStart && newStart ? dayGap(prevStart, newStart) : 0;
//   if (!gap) return false;
//   t.remindDates = (t.remindDates || []).map((d) => addDays(d, gap));
//   t.dueDate = t.remindDates[t.remindDates.length - 1];
//   t.history.push(entry);
//   return true;
// };

// // Trip / vendor date maarina → adhu vechu count aagura pending tasks oda remind date um maarum (ETA approve / admin edit aanadhu thavira)
// const redateTripTasks = async (trip, prevStart, prevVendor, by) => {
//   const tripMoved = trip.tripStartDate !== prevStart;
//   const vendorMoved = (trip.vendorStartDate || "") !== (prevVendor || "");
//   if (!tripMoved && !vendorMoved) return;
//   const tasks = await taskModel.find({ trip: trip._id, status: "pending", etaChanged: false }).populate("template");
//   for (const t of tasks) {
//     if (t.kind === "dynamic") {
//       if (tripMoved && shiftDynamic(t, prevStart, trip.tripStartDate, { ...by, action: "Trip date changed", from: prevStart, to: trip.tripStartDate })) await t.save();
//       continue;
//     }
//     if (!t.template || t.template.type === "manual") continue;
//     const onVendor = (t.baseOn || t.template.baseOn) === "vendor";
//     if (onVendor ? !vendorMoved : !tripMoved) continue;
//     const remind = remindDatesFor({ ...t.template.toObject(), baseOn: onVendor ? "vendor" : "trip" }, trip.tripStartDate, trip.vendorStartDate);
//     if (!remind.length) continue;
//     t.remindDates = remind;
//     t.dueDate = remind[remind.length - 1];
//     t.history.push(
//       onVendor
//         ? { ...by, action: "Vendor date changed", from: prevVendor || "", to: trip.vendorStartDate || "" }
//         : { ...by, action: "Trip date changed", from: prevStart, to: trip.tripStartDate },
//     );
//     await t.save();
//   }
//   await taskModel.updateMany({ trip: trip._id }, { $set: { tripStartDate: trip.tripStartDate, vendorStartDate: trip.vendorStartDate || "" } });
// };

// export const syncTasks = async ({ staffId, variantId, tripId } = {}) => {
//   await ensureTaskIndexes();
//   // Assign ellaam TRIP wise — ovvoru assignment ku oru task
//   const aQuery = { active: true };
//   if (staffId) aQuery.staff = staffId;
//   if (variantId) aQuery.variant = variantId;
//   if (tripId) aQuery.trip = tripId;
//   const assignments = await assignmentModel.find(aQuery).populate("template").lean();
//   const live = assignments.filter((a) => a.template && a.template.active && (a.trip || a.template.type === "manual"));
//   if (!live.length) return 0;

//   const tripIds = [...new Set(live.filter((a) => a.trip).map((a) => String(a.trip)))];
//   const allTrips = await tripModel
//     .find({ _id: { $in: tripIds }, $or: [{ tripStartDate: { $gte: addDays(todayIST(), -SYNC_PAST_DAYS) } }, { fromOldTour: true }] })
//     .lean();
//   // Linked tour cancel aanaa → andha trip oda pending tasks maraiyum; marupadi reopen aanaa thirumba varum
//   const tours = await toursFor(allTrips);
//   // Pazhaya tour la Trip Start Date maathirundhaa — link record + tasks date um maarum
//   for (const t of allTrips.filter((x) => x.fromOldTour)) {
//     const day = istDay(tours.get(String(t.oldTour))?.lastBookingDate);
//     if (day && day !== t.tripStartDate) {
//       const prev = t.tripStartDate;
//       await tripModel.updateOne({ _id: t._id }, { $set: { tripStartDate: day } });
//       t.tripStartDate = day;
//       await redateTripTasks(t, prev, t.vendorStartDate || "", { action: "", at: new Date(), by: { type: "system", name: "System" } });
//     }
//   }
//   const cancelledIds = allTrips.filter((t) => statusOf(t, tours) === "Cancelled").map((t) => t._id);
//   const liveIds = allTrips.filter((t) => statusOf(t, tours) !== "Cancelled").map((t) => t._id);
//   const sys = { action: "", at: new Date(), by: { type: "system", name: "System" } };
//   if (cancelledIds.length) {
//     await taskModel.updateMany(
//       { trip: { $in: cancelledIds }, status: "pending" },
//       { $set: { status: "cancelled", cancelReason: "trip" }, $push: { history: { ...sys, action: "Trip cancelled" } } },
//     );
//   }
//   if (liveIds.length) {
//     await taskModel.updateMany(
//       { trip: { $in: liveIds }, status: "cancelled", cancelReason: "trip" },
//       { $set: { status: "pending", cancelReason: "" }, $push: { history: { ...sys, action: "Trip reopened" } } },
//     );
//   }
//   const tripMap = new Map(allTrips.filter((t) => statusOf(t, tours) !== "Cancelled").map((t) => [String(t._id), t]));
//   // Pazhaya tasks la vendor date illana / maarirundha — copy mattum (remind date thodaadhu)
//   if (allTrips.length) {
//     await taskModel.bulkWrite(
//       allTrips.map((t) => ({
//         updateMany: { filter: { trip: t._id, vendorStartDate: { $ne: t.vendorStartDate || "" } }, update: { $set: { vendorStartDate: t.vendorStartDate || "" } } },
//       })),
//       { ordered: false },
//     );
//   }

//   // Occurrence task: Inactive aana staff ku (velaiya vittu poitaanga) pudhu thadavaigal varaadhu
//   const repStaff = [...new Set(live.filter((a) => isRepeat(a.template)).map((a) => String(a.staff)))];
//   const inactive = new Set(
//     repStaff.length ? (await staffModel.find({ _id: { $in: repStaff }, status: "Inactive" }).select("_id").lean()).map((x) => String(x._id)) : [],
//   );
//   const ops = [];
//   for (const a of live) {
//     // Occurrence basis (ovvoru vaaram / maasam) — trip illa; ovvoru thadavaiyum thani task
//     if (isRepeat(a.template)) {
//       if (!a.trip && !inactive.has(String(a.staff))) ops.push(...repeatOps(a));
//       continue;
//     }
//     // Trip illaadha manual task — trip details illaama
//     const t = a.trip ? tripMap.get(String(a.trip)) : { _id: null, variantName: "", tripCode: "", tripStartDate: "", vendorStartDate: "" };
//     if (!t) continue;
//     const remind = remindDatesFor(a.template, t.tripStartDate, t.vendorStartDate);
//     if (!remind.length) continue;
//     ops.push({
//       updateOne: {
//         filter: { assignment: a._id, trip: t._id, occurrence: null },
//         update: {
//           $setOnInsert: {
//             template: a.template._id,
//             variant: a.variant,
//             variantName: t.variantName || "",
//             title: a.template.title,
//             description: a.template.description || "",
//             daysBefore: a.template.daysBefore,
//             assignedTo: a.staff,
//             status: "pending",
//             history: [{ action: "Assigned", at: new Date(), by: a.assignedBy || {} }],
//             tripCode: t.tripCode,
//             tripStartDate: t.tripStartDate,
//             vendorStartDate: t.vendorStartDate || "",
//             baseOn: a.template.type === "manual" ? "trip" : a.template.baseOn || "trip",
//             kind: a.template.type === "manual" ? "manual" : a.template.mode === "repeat" ? "repeat" : "once",
//             remindDates: remind,
//             dueDate: remind[remind.length - 1],
//           },
//         },
//         upsert: true,
//       },
//     });
//   }
//   if (!ops.length) return 0;
//   try {
//     const r = await taskModel.bulkWrite(ops, { ordered: false });
//     return r.upsertedCount || 0;
//   } catch (e) {
//     if (e?.code === 11000 || e?.writeErrors) return 0; // rendu request ore nerathula — duplicate skip
//     throw e;
//   }
// };

// // ════════════════════════════════════════════════════════════════
// //  STAFF LIST (assign / forward dropdown) — Active staff mattum
// // ════════════════════════════════════════════════════════════════
// export const listStaffOptions = async (req, res) => {
//   try {
//     const staff = await staffModel
//       .find({ status: { $ne: "Inactive" } })
//       .select("fullName employeeId designation department loginEnabled")
//       .sort({ fullName: 1 })
//       .lean();
//     return ok(res, { data: staff.map((s) => ({ ...staffLite(s), loginEnabled: !!s.loginEnabled })) });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// // ════════════════════════════════════════════════════════════════
// //  1. VARIANTS
// // ════════════════════════════════════════════════════════════════
// export const listVariants = async (req, res) => {
//   try {
//     const variants = await variantModel.find({}).sort({ name: 1 }).lean();
//     const counts = await tripModel.aggregate([{ $group: { _id: "$variant", n: { $sum: 1 }, last: { $max: "$tripStartDate" } } }]);
//     const cMap = new Map(counts.map((c) => [String(c._id), c]));
//     return ok(res, {
//       data: variants.map((v) => ({ ...v, tripCount: cMap.get(String(v._id))?.n || 0, lastTripDate: cMap.get(String(v._id))?.last || "" })),
//     });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// export const createVariant = async (req, res) => {
//   try {
//     const name = clip(req.body.name, 120).toUpperCase(); // tour name eppovum CAPITAL la save
//     if (!name) return fail(res, "Please enter the tour name.");
//     const dupName = await variantModel.findOne({ name }).collation({ locale: "en", strength: 2 }).lean();
//     if (dupName) return fail(res, "A variant with this tour name already exists.");
//     const v = await variantModel.create({ name, createdBy: actorOf(req) });
//     return ok(res, { message: "Variant created.", data: v });
//   } catch (error) {
//     if (error?.code === 11000) return fail(res, "This tour name already exists.");
//     return oops(res, error);
//   }
// };

// export const updateVariant = async (req, res) => {
//   try {
//     if (!isId(req.params.id)) return fail(res, "Variant not found.", 404);
//     const v = await variantModel.findById(req.params.id);
//     if (!v) return fail(res, "Variant not found.", 404);
//     if (req.body.name !== undefined) {
//       const name = clip(req.body.name, 120).toUpperCase(); // rename um CAPITAL la
//       if (!name) return fail(res, "Please enter the tour name.");
//       const dup = await variantModel.findOne({ name, _id: { $ne: v._id } }).collation({ locale: "en", strength: 2 }).lean();
//       if (dup) return fail(res, "A variant with this tour name already exists.");
//       v.name = name;
//     }
//     if (req.body.active !== undefined) v.active = !!req.body.active;
//     await v.save();
//     if (req.body.name !== undefined) {
//       await tripModel.updateMany({ variant: v._id }, { $set: { variantName: v.name } });
//       await taskModel.updateMany({ variant: v._id }, { $set: { variantName: v.name } });
//       // Link aana tours title um pudhu peyar la ("NEP03 - NEW NAME DEC 2026")
//       const linked = await tripModel.find({ variant: v._id, tour: { $ne: null } }).select("tour tripStartDate tripCode").lean();
//       if (linked.length) {
//         await tourModel.bulkWrite(
//           linked.map((t) => ({
//             updateOne: { filter: { _id: t.tour, costing: t._id }, update: { $set: { title: tripTitle(v.name, t.tripStartDate, t.tripCode) } } },
//           })),
//           { ordered: false },
//         );
//         await tripModel.bulkWrite(
//           linked.map((t) => ({ updateOne: { filter: { _id: t._id }, update: { $set: { tourTitle: tripTitle(v.name, t.tripStartDate, t.tripCode) } } } })),
//           { ordered: false },
//         );
//       }
//     }
//     return ok(res, { message: "Variant updated.", data: v });
//   } catch (error) {
//     if (error?.code === 11000) return fail(res, "This tour name or code already exists.");
//     return oops(res, error);
//   }
// };

// // Thappa create panna variant ah delete — costing / task edhuvum illana mattum
// export const deleteVariant = async (req, res) => {
//   try {
//     if (!isId(req.params.id)) return fail(res, "Variant not found.", 404);
//     const v = await variantModel.findById(req.params.id).lean();
//     if (!v) return fail(res, "Variant not found.", 404);
//     const trips = await tripModel.countDocuments({ variant: v._id });
//     if (trips) return fail(res, `"${v.name}" has ${trips} costing${trips === 1 ? "" : "s"}. It can't be deleted. Make it inactive instead.`);
//     const tasks = await taskModel.countDocuments({ variant: v._id });
//     if (tasks) return fail(res, `"${v.name}" has staff tasks. It can't be deleted. Make it inactive instead.`);
//     await assignmentModel.deleteMany({ variant: v._id, trip: null }); // pazhaya variant-wise assignment irundhaa
//     await variantModel.deleteOne({ _id: v._id });
//     return ok(res, { message: `"${v.name}" deleted.` });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// // ════════════════════════════════════════════════════════════════
// //  2. COSTING (ovvoru trip — auto trip code)
// //     Mudhal costing: trip code manual (e.g. AV012). Apram ellaam auto.
// //     Kadaisi trip oda linked tour:
// //       Booking closed / Available / Unavailable / innum link aagala → adutha number (AV013)
// //       Cancelled → adhe number + letter (AV012A, AV012B …)
// //       "Skip serial" → eppovum adutha number
// // ════════════════════════════════════════════════════════════════
// const MANUAL_CODE = /^([A-Z]{1,6})(\d{1,4})?$/; // "AV012" / "NEP01" (type panna digits apdiye) or "AV" (→ 001)

// const NO_TOUR = ["Not linked", "Tour deleted"];
// const blockedMsg = (code) => `Create the tour for ${code} in Add Tour first. Then you can create the next costing.`;

// const computeNextCode = async (variant, skip) => {
//   if (!variant.code) return { needsManual: true };
//   const trips = await tripModel.find({ variant: variant._id }).select("serial suffix tripCode tour manualCode codeDigits createdAt").sort({ createdAt: 1 }).lean();
//   const tours = await toursFor(trips);
//   const withStatus = trips.map((t) => ({ ...t, status: statusOf(t, tours) }));
//   const n = nextTripNumber(withStatus, { skip });
//   // Digits — mudhal (manual) costing la type pannadhu (NEP01 → 2). Pazhaya costing la field illana 3.
//   const dg = (trips.find((t) => t.manualCode) || trips[0])?.codeDigits || 3;
//   const normal = nextTripNumber(withStatus, { skip: false });
//   const last = withStatus.length
//     ? withStatus.slice().sort((a, b) => a.serial - b.serial || String(a.suffix).length - String(b.suffix).length || String(a.suffix).localeCompare(String(b.suffix))).pop()
//     : null;
//   return {
//     needsManual: false,
//     tripCode: formatTripCode(variant.code, n.serial, n.suffix, dg),
//     serial: n.serial,
//     suffix: n.suffix,
//     digits: dg,
//     normalCode: formatTripCode(variant.code, normal.serial, normal.suffix, dg),
//     skipCode: formatTripCode(variant.code, nextTripNumber(withStatus, { skip: true }).serial, "", dg),
//     lastTrip: last ? { tripCode: last.tripCode, status: last.status } : null,
//     // Kadaisi trip ku innum tour create pannala → adutha code venaam
//     blockedBy: last && NO_TOUR.includes(last.status) ? last.tripCode : "",
//   };
// };

// export const nextTripCode = async (req, res) => {
//   try {
//     const { variantId } = req.query;
//     if (!isId(variantId)) return fail(res, "Please select a variant.");
//     const variant = await variantModel.findById(variantId).lean();
//     if (!variant) return fail(res, "Variant not found.", 404);
//     const out = await computeNextCode(variant, req.query.skip === "1");
//     return ok(res, { data: out });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// export const listTrips = async (req, res) => {
//   try {
//     const q = req.query.withOld === "1" ? {} : { fromOldTour: { $ne: true } }; // Tour Costing page la pazhaya tour link varaadhu
//     if (isId(req.query.variantId)) q.variant = req.query.variantId;
//     if (isDay(req.query.from)) q.tripStartDate = { ...(q.tripStartDate || {}), $gte: req.query.from };
//     if (isDay(req.query.to)) q.tripStartDate = { ...(q.tripStartDate || {}), $lte: req.query.to };
//     const trips = await tripModel.find(q).select("-history").sort({ tripStartDate: 1, tripCode: 1 }).limit(2000).lean();
//     const tours = await toursFor(trips);
//     let data = trips.map((t) => ({ ...t, status: statusOf(t, tours) }));
//     if (req.query.status) data = data.filter((t) => t.status === req.query.status);
//     return ok(res, { data });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// // Add Tour page dropdown — innum tour create pannaadha costings
// export const listCostingsForTour = async (req, res) => {
//   try {
//     return ok(res, { data: await freeCostings() });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// export const createTrip = async (req, res) => {
//   try {
//     const { variantId, tripStartDate, vendorStartDate } = req.body;
//     const skip = !!req.body.skipSerial;
//     if (!isId(variantId)) return fail(res, "Please select a variant.");
//     if (!isDay(tripStartDate)) return fail(res, "Please select the trip start date.");
//     if (vendorStartDate && !isDay(vendorStartDate)) return fail(res, "Please select a valid vendor start date.");
//     let variant = await variantModel.findById(variantId).lean();
//     if (!variant) return fail(res, "Variant not found.", 404);
//     if (!variant.active) return fail(res, "This variant is inactive.");

//     // ── Mudhal costing: trip code manual ──
//     if (!variant.code) {
//       const typed = clip(req.body.manualCode, 12).toUpperCase().replace(/\s+/g, "");
//       const m = MANUAL_CODE.exec(typed);
//       if (!m) return fail(res, "Please enter the first trip code, e.g. AV001 (letters, then the number).");
//       const code = m[1];
//       const serial = m[2] ? parseInt(m[2], 10) : 1;
//       const digits = m[2] ? m[2].length : 3; // NEP01 → 2 digit, apram NEP02, NEP03…
//       if (serial < 1) return fail(res, "The trip number must be 1 or more.");
//       const used = await variantModel.findOne({ code, _id: { $ne: variant._id } }).lean();
//       if (used) return fail(res, `Code ${code} is already used for "${used.name}".`);
//       const tripCode = formatTripCode(code, serial, "", digits);
//       if (await tripModel.exists({ tripCode })) return fail(res, `Trip code ${tripCode} already exists.`);
//       try {
//         const set = await variantModel.updateOne({ _id: variant._id, code: { $exists: false } }, { $set: { code } });
//         if (!set.modifiedCount) return fail(res, "The trip code for this variant was just set by someone else. Please refresh.");
//       } catch (e) {
//         if (e?.code === 11000) return fail(res, `Code ${code} is already used.`);
//         throw e;
//       }
//       const trip = await tripModel.create({
//         variant: variant._id,
//         variantName: variant.name,
//         code,
//         serial,
//         suffix: "",
//         tripCode,
//         tripStartDate,
//         vendorStartDate: vendorStartDate || undefined,
//         manualCode: true,
//         codeDigits: digits,
//         createdBy: actorOf(req),
//         history: [hist(req, "Created", { to: tripCode, note: "First trip code entered manually" })],
//       });
//       await syncTasks({ variantId: variant._id, tripId: trip._id });
//       return ok(res, { message: `Costing ${trip.tripCode} created.`, data: trip });
//     }

//     // ── Apram: auto. Rendu per ore nerathula create pannaa duplicate code varaama — retry ──
//     for (let attempt = 0; attempt < 3; attempt += 1) {
//       const next = await computeNextCode(variant, skip);
//       if (next.blockedBy) return fail(res, blockedMsg(next.blockedBy));
//       try {
//         const trip = await tripModel.create({
//           variant: variant._id,
//           variantName: variant.name,
//           code: variant.code,
//           serial: next.serial,
//           suffix: next.suffix,
//           tripCode: next.tripCode,
//           tripStartDate,
//           vendorStartDate: vendorStartDate || undefined,
//           skippedSerial: skip && next.tripCode !== next.normalCode,
//           codeDigits: next.digits,
//           createdBy: actorOf(req),
//           history: [hist(req, "Created", { to: next.tripCode, note: skip && next.tripCode !== next.normalCode ? `Serial skipped (instead of ${next.normalCode})` : "" })],
//         });
//         await syncTasks({ variantId: variant._id, tripId: trip._id });
//         return ok(res, { message: `Costing ${trip.tripCode} created.`, data: trip });
//       } catch (e) {
//         if (e?.code !== 11000) throw e;
//         variant = await variantModel.findById(variantId).lean();
//       }
//     }
//     return fail(res, "Could not create the trip code. Please try again.");
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// // Dates maathradhu (tour link → Add Tour page la costing select pannum podhu thaanaa aagum)
// export const updateTrip = async (req, res) => {
//   try {
//     if (!isId(req.params.id)) return fail(res, "Costing not found.", 404);
//     const trip = await tripModel.findById(req.params.id);
//     if (trip?.fromOldTour) return fail(res, "This is an old tour. Change its date in the tour itself.");
//     if (!trip) return fail(res, "Costing not found.", 404);
//     const { tripStartDate, vendorStartDate } = req.body;
//     const prevStart = trip.tripStartDate;
//     const prevVendor = trip.vendorStartDate || "";

//     if (tripStartDate !== undefined) {
//       if (!isDay(tripStartDate)) return fail(res, "Please select a valid trip start date.");
//       if (tripStartDate !== prevStart) {
//         trip.history.push(hist(req, "Start date changed", { from: prevStart, to: tripStartDate }));
//         trip.tripStartDate = tripStartDate;
//       }
//     }
//     if (vendorStartDate !== undefined) {
//       if (vendorStartDate && !isDay(vendorStartDate)) return fail(res, "Please select a valid vendor start date.");
//       if ((vendorStartDate || "") !== (trip.vendorStartDate || "")) {
//         trip.history.push(hist(req, "Vendor start date changed", { from: trip.vendorStartDate || "", to: vendorStartDate || "" }));
//         trip.vendorStartDate = vendorStartDate || undefined;
//       }
//     }
//     await trip.save();

//     // Trip / vendor date maarina → adhu vechu count aagura pending tasks oda remind date um maarum (ETA approve / admin edit aanadhu thavira)
//     const tripMoved = trip.tripStartDate !== prevStart;
//     const vendorMoved = (trip.vendorStartDate || "") !== prevVendor;
//     if (tripMoved || vendorMoved) {
//       const tasks = await taskModel.find({ trip: trip._id, status: "pending", etaChanged: false }).populate("template");
//       for (const t of tasks) {
//         if (t.kind === "dynamic") {
//           if (tripMoved && shiftDynamic(t, prevStart, trip.tripStartDate, hist(req, "Trip date changed", { from: prevStart, to: trip.tripStartDate }))) await t.save();
//           continue;
//         }
//         if (!t.template || t.template.type === "manual") continue;
//         const onVendor = (t.baseOn || t.template.baseOn) === "vendor";
//         if (onVendor ? !vendorMoved : !tripMoved) continue;
//         const remind = remindDatesFor({ ...t.template.toObject(), baseOn: onVendor ? "vendor" : "trip" }, trip.tripStartDate, trip.vendorStartDate);
//         if (!remind.length) continue; // vendor date eduthutaa pazhaya date apdiye
//         t.remindDates = remind;
//         t.dueDate = remind[remind.length - 1];
//         t.history.push(
//           onVendor
//             ? hist(req, "Vendor date changed", { from: prevVendor, to: trip.vendorStartDate || "" })
//             : hist(req, "Trip date changed", { from: prevStart, to: trip.tripStartDate }),
//         );
//         await t.save();
//       }
//       await taskModel.updateMany({ trip: trip._id }, { $set: { tripStartDate: trip.tripStartDate, vendorStartDate: trip.vendorStartDate || "" } });
//     }
//     if (tripMoved) {
//       // Link aana tour la um "Trip Start Date" (tourModel.lastBookingDate) update — adhu mattum
//       // Title um ("AV012 - AGRA VARANASI FEB 2027") month maarinaa maarum
//       if (trip.tour)
//         await tourModel.updateOne(
//           { _id: trip.tour, costing: trip._id },
//           { $set: { lastBookingDate: new Date(trip.tripStartDate), title: tripTitle(trip.variantName, trip.tripStartDate, trip.tripCode) } },
//         );
//     }
//     await syncTasks({ variantId: trip.variant, tripId: trip._id });
//     const tours = await toursFor([trip]);
//     return ok(res, { message: "Costing updated.", data: { ...trip.toObject(), status: statusOf(trip, tours) } });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// // ════════════════════════════════════════════════════════════════
// //  3a. TASK TEMPLATES (manual / auto once / auto repeat)
// // ════════════════════════════════════════════════════════════════
// const readTemplateBody = (body) => {
//   const title = clip(body.title, 150);
//   const description = clip(body.description, 1000);
//   // "occurrence" = Occurrence basis → DB la type "manual" + repeatEvery (matha manual task maadhiriye trip illaama assign)
//   const occ = body.type === "occurrence" || (body.type === "manual" && ["week", "month"].includes(body.repeatEvery));
//   const type = occ || body.type === "manual" ? "manual" : body.type === "auto" ? "auto" : body.type === "dynamic" ? "dynamic" : "";
//   if (!title) return { error: "Please enter the task title." };
//   if (!type) return { error: "Please choose the task type." };
//   const noRepeat = { repeatEvery: "", repeatWeekdays: [], repeatMonthDays: [] };
//   // Default employees (automatic / manual / dynamic) — occurrence ku Assign la dhaan employee select
//   const defaultStaff = occ ? [] : [...new Set((Array.isArray(body.defaultStaff) ? body.defaultStaff : []).map((x) => String(x?._id || x)).filter(isId))].slice(0, 50);
//   // Dynamic — title + employees mattum. Date Assign la (ovvoru trip ku thani from – to).
//   if (type === "dynamic") return { data: { title, description, type, mode: "", baseOn: "trip", daysBefore: null, manualDate: undefined, manualEndDate: undefined, manualWeekdays: [], ...noRepeat, defaultStaff } };
//   if (occ) {
//     const every = body.repeatEvery === "month" ? "month" : body.repeatEvery === "week" ? "week" : "";
//     if (!every) return { error: "Please choose every week or every month." };
//     const pick = (list, lo, hi) => [...new Set((Array.isArray(list) ? list : []).map(Number).filter((n) => Number.isInteger(n) && n >= lo && n <= hi))].sort((a, b) => a - b);
//     const repeatWeekdays = every === "week" ? pick(body.repeatWeekdays, 0, 6) : [];
//     const repeatMonthDays = every === "month" ? pick(body.repeatMonthDays, 1, 31) : [];
//     if (every === "week" && !repeatWeekdays.length) return { error: "Please pick at least one day of the week." };
//     if (every === "month" && !repeatMonthDays.length) return { error: "Please pick at least one date of the month." };
//     if (!isDay(body.manualDate)) return { error: "Please select the start date." };
//     const end = body.manualEndDate ? String(body.manualEndDate) : "";
//     if (end && !isDay(end)) return { error: "Please select a valid end date." };
//     if (end && end < body.manualDate) return { error: "End date must be on or after the start date." };
//     const data = { title, description, type, mode: "", daysBefore: null, manualDate: body.manualDate, manualEndDate: end, manualWeekdays: [], repeatEvery: every, repeatWeekdays, repeatMonthDays, defaultStaff };
//     if (!nextOccurrence(data, body.manualDate)) return { error: "None of the picked days fall between the start and end dates." };
//     return { data };
//   }
//   if (type === "manual") {
//     if (!isDay(body.manualDate)) return { error: "Please select the from date." };
//     const end = body.manualEndDate ? String(body.manualEndDate) : "";
//     if (end && !isDay(end)) return { error: "Please select a valid to date." };
//     if (end && end < body.manualDate) return { error: "To date must be on or after the from date." };
//     const realEnd = end && end !== body.manualDate ? end : "";
//     // Kizhamai (eg. ovvoru Friday) — from–to irundhaa mattum
//     const weekdays = realEnd && Array.isArray(body.manualWeekdays)
//       ? [...new Set(body.manualWeekdays.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))]
//       : [];
//     if (!weekdays.length && realEnd && addDays(body.manualDate, 61) < realEnd) return { error: "For every-day reminders, from and to dates can be at most 62 days apart. Pick days of the week for a longer range." };
//     if (weekdays.length && addDays(body.manualDate, 366) < realEnd) return { error: "From and to dates can be at most 1 year apart." };
//     const data = { title, description, type, mode: "", daysBefore: null, manualDate: body.manualDate, manualEndDate: realEnd, manualWeekdays: weekdays, ...noRepeat, defaultStaff };
//     if (!remindDatesFor(data).length) return { error: "None of the selected days fall between the from and to dates." };
//     return { data };
//   }
//   const mode = body.mode === "repeat" ? "repeat" : "once";
//   const baseOn = body.baseOn === "vendor" ? "vendor" : "trip";
//   const days = Number(body.daysBefore);
//   if (!Number.isInteger(days) || days < 0 || days > 365) return { error: `Days before ${baseOn} start must be a whole number from 0 to 365.` };
//   return { data: { title, description, type, mode, baseOn, daysBefore: days, manualDate: undefined, manualEndDate: undefined, manualWeekdays: [], ...noRepeat, defaultStaff } };
// };

// export const listTemplates = async (req, res) => {
//   try {
//     const q = req.query.all === "1" ? { deletedAt: null } : { active: true, deletedAt: null };
//     const list = await taskTemplateModel.find(q).sort({ type: 1, daysBefore: -1, title: 1 }).lean();
//     // Adutha remind date (inniku / apram) — endha trip ku
//     const today = todayIST();
//     const next = await taskModel.aggregate([
//       { $match: { template: { $in: list.map((t) => t._id) }, status: "pending" } },
//       { $unwind: "$remindDates" },
//       { $match: { remindDates: { $gte: today } } },
//       { $sort: { remindDates: 1 } },
//       { $group: { _id: "$template", date: { $first: "$remindDates" }, tripCode: { $first: "$tripCode" } } },
//     ]);
//     const nMap = new Map(next.map((n) => [String(n._id), n]));
//     // Default employees peyar + occurrence task ippo yaarukku pogudhu (trip illaadha active assignments)
//     const occIds = list.filter((t) => isRepeat(t)).map((t) => t._id);
//     const occAsg = occIds.length ? await assignmentModel.find({ template: { $in: occIds }, trip: null, active: true }).select("template staff").lean() : [];
//     const staffIdsAll = [...new Set([...list.flatMap((t) => (t.defaultStaff || []).map(String)), ...occAsg.map((a) => String(a.staff))])];
//     const people = staffIdsAll.length ? await staffModel.find({ _id: { $in: staffIdsAll } }).select("fullName employeeId designation status").lean() : [];
//     const pMap = new Map(people.map((p) => [String(p._id), { ...staffLite(p), inactive: p.status === "Inactive" }]));
//     return ok(res, {
//       data: list.map((t) => {
//         const n = nMap.get(String(t._id));
//         const defaultStaff = (t.defaultStaff || []).map(String).filter((id) => pMap.has(id));
//         return {
//           ...t,
//           rule: ruleText(t),
//           nextDate: n?.date || "",
//           nextTripCode: n?.tripCode || "",
//           defaultStaff,
//           defaultStaffList: defaultStaff.map((id) => pMap.get(id)),
//           givenTo: isRepeat(t) ? [...new Set(occAsg.filter((a) => String(a.template) === String(t._id)).map((a) => String(a.staff)))].map((id) => pMap.get(id)).filter(Boolean) : [],
//         };
//       }),
//     });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// export const createTemplate = async (req, res) => {
//   try {
//     const { error, data } = readTemplateBody(req.body);
//     if (error) return fail(res, error);
//     const t = await taskTemplateModel.create({ ...data, createdBy: actorOf(req) });
//     return ok(res, { message: "Task created.", data: { ...t.toObject(), rule: ruleText(t) } });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// // Delete task type. GET /templates/:id/usage → counts mattum (confirm box ku).
// //  • Staff task edhuvum illana → full ah delete (template + assignments)
// //  • Irundhaa → list la irundhu maraiyum; innum mudikkaadha tasks staff list la irundhu pogum;
// //    complete aanadhu history ku apdiye irukkum (Employee Performance la theriyum)
// export const deleteTemplate = async (req, res) => {
//   try {
//     if (!isId(req.params.id)) return fail(res, "Task not found.", 404);
//     const t = await taskTemplateModel.findOne({ _id: req.params.id, deletedAt: null });
//     if (!t) return fail(res, "Task not found.", 404);
//     const [pending, completed, trips] = await Promise.all([
//       taskModel.countDocuments({ template: t._id, status: "pending" }),
//       taskModel.countDocuments({ template: t._id, status: "completed" }),
//       assignmentModel.distinct("trip", { template: t._id, active: true }),
//     ]);
//     if (req.method === "GET") return ok(res, { data: { title: t.title, pending, completed, trips: trips.filter(Boolean).length } });
//     const any = await taskModel.exists({ template: t._id });
//     if (!any) {
//       await assignmentModel.deleteMany({ template: t._id });
//       await taskTemplateModel.deleteOne({ _id: t._id });
//       return ok(res, { message: `"${t.title}" deleted.` });
//     }
//     t.active = false;
//     t.deletedAt = new Date();
//     await t.save();
//     await assignmentModel.updateMany({ template: t._id, active: true }, { $set: { active: false } });
//     await taskModel.updateMany(
//       { template: t._id, status: "pending" },
//       { $set: { status: "cancelled", cancelReason: "admin" }, $push: { history: hist(req, "Task type deleted") } },
//     );
//     return ok(res, { message: `"${t.title}" deleted.${pending ? ` ${pending} task${pending === 1 ? "" : "s"} not yet completed by staff removed from their My Tasks.` : ""}` });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// // Edit: ini varra pudhu tasks ku mattum. Already create aana staff tasks maaraadhu.
// export const updateTemplate = async (req, res) => {
//   try {
//     if (!isId(req.params.id)) return fail(res, "Task not found.", 404);
//     const t = await taskTemplateModel.findById(req.params.id);
//     if (!t || t.deletedAt) return fail(res, "Task not found.", 404);
//     const wasOn = t.active;
//     if (req.body.active !== undefined && Object.keys(req.body).length === 1) {
//       t.active = !!req.body.active;
//     } else {
//       const { error, data } = readTemplateBody({ ...t.toObject(), ...req.body });
//       if (error) return fail(res, error);
//       Object.assign(t, data);
//       if (req.body.active !== undefined) t.active = !!req.body.active;
//     }
//     // Occurrence task: off la irundhu on pannaa — off la irundha naatkalukku pazhaya task varaadhu
//     if (!wasOn && t.active) t.resumedAt = new Date();
//     await t.save();
//     // Occurrence days maathunaa — inniku / apram ulla, pudhu rule la illaadha pending tasks pogum (pudhu rule padi thirumba varum)
//     const future = await taskModel.find({ template: t._id, status: "pending", occurrence: { $gte: todayIST() } }).select("_id occurrence etaChanged").lean();
//     const stale = future.filter((x) => !x.etaChanged && !occursOn(t, x.occurrence)).map((x) => x._id);
//     if (stale.length) {
//       await taskModel.updateMany({ _id: { $in: stale } }, { $set: { status: "cancelled", cancelReason: "admin" }, $push: { history: hist(req, "Task days changed") } });
//     }
//     // Title / description maarina → innum mudikkaadha tasks la um maathu
//     await taskModel.updateMany({ template: t._id, status: "pending" }, { $set: { title: t.title, description: t.description } });
//     return ok(res, { message: "Task updated.", data: { ...t.toObject(), rule: ruleText(t) } });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// // ════════════════════════════════════════════════════════════════
// //  3b. ASSIGN — variant + tasks (checkbox) + staff (multiple)
// // ════════════════════════════════════════════════════════════════
// export const listAssignments = async (req, res) => {
//   try {
//     const q = { active: true };
//     if (isId(req.query.variantId)) q.variant = req.query.variantId;
//     if (isId(req.query.tripId)) q.trip = req.query.tripId;
//     if (req.query.tripId === "none") q.trip = null;
//     const list = await assignmentModel
//       .find(q)
//       .populate("template", "title type mode baseOn daysBefore manualDate manualEndDate manualWeekdays repeatEvery repeatWeekdays repeatMonthDays active")
//       .populate("staff", "fullName employeeId designation status")
//       .populate("variant", "name code")
//       .sort({ createdAt: -1 })
//       .lean();
//     // Manual task: indha aal ku ennenna date la already kuduthirukku (Assign preview la — adhe date na "Already", pudhu date na pudhu task)
//     const manIds = list.filter((a) => a.template && ((a.template.type === "manual" && !isRepeat(a.template)) || a.template.type === "dynamic")).map((a) => a._id);
//     const startsOf = new Map();
//     if (manIds.length) {
//       const ts = await taskModel.find({ assignment: { $in: manIds }, occurrence: null, status: { $ne: "cancelled" } }).select("assignment remindDates").lean();
//       ts.forEach((x) => {
//         const k = String(x.assignment);
//         if (!startsOf.has(k)) startsOf.set(k, []);
//         if (x.remindDates?.[0]) startsOf.get(k).push(x.remindDates[0]);
//       });
//     }
//     return ok(res, {
//       data: list
//         .filter((a) => a.template && a.staff)
//         .map((a) => ({ ...a, template: { ...a.template, rule: ruleText(a.template) }, staff: staffLite(a.staff), ...(manIds.length && startsOf.has(String(a._id)) ? { starts: startsOf.get(String(a._id)) } : {}) })),
//     });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// // Oru trip (illa trip illaama) ku assign — { error, code } illana { message, created }
// const assignCore = async (req, body) => {
//   {
//     const { tripId } = body;
//     const templateIds = [...new Set((body.templateIds || []).filter(isId).map(String))];
//     const staffIds = [...new Set((body.staffIds || []).filter(isId).map(String))];
//     if (tripId && !isId(tripId)) return { error: "Trip not found.", code: 404 };
//     if (!templateIds.length) return { error: "Please tick at least one task." };
//     const [trip, allTemplates] = await Promise.all([
//       tripId ? tripModel.findById(tripId).lean() : null,
//       taskTemplateModel.find({ _id: { $in: templateIds }, active: true }).select("_id title description type repeatEvery defaultStaff manualDate manualEndDate manualWeekdays").lean(),
//     ]);
//     if (tripId && !trip) return { error: "Trip not found.", code: 404 };
//     // Trip illana manual tasks mattum (automatic ku trip date venum)
//     // Occurrence tasks (ovvoru vaaram / maasam) trip illaama mattum
//     const templates = trip ? allTemplates.filter((t) => !isRepeat(t)) : allTemplates.filter((t) => t.type === "manual");
//     if (!trip && allTemplates.length && !templates.length) return { error: "Automatic and dynamic tasks need a trip. Please select the trip, or tick only manual tasks." };
//     if (trip && allTemplates.length && !templates.length) return { error: "Occurrence tasks are given without a trip. Choose \"No trip\" to give them." };
//     if (!templates.length) return { error: "Selected tasks are not available." };

//     // Yaarukku (ovvoru task um): perTask (Assign row la select pannadhu) → task la set panna default employees → Assign la select panna employees
//     const perTask = body.perTask && typeof body.perTask === "object" ? body.perTask : {};
//     const perOf = (t) => [...new Set((Array.isArray(perTask[String(t._id)]) ? perTask[String(t._id)] : []).map(String).filter(isId))];
//     const wanted = [...new Set([...staffIds, ...templates.flatMap((t) => [...perOf(t), ...(t.defaultStaff || []).map(String)])])];
//     const activeStaff = new Set(
//       (await staffModel.find({ _id: { $in: wanted }, status: { $ne: "Inactive" } }).select("_id").lean()).map((s) => String(s._id)),
//     );
//     const picked = staffIds.filter((id) => activeStaff.has(id));
//     const pairs = []; // [template, staffId]
//     const noOne = [];
//     templates.forEach((t) => {
//       const per = perOf(t).filter((id) => activeStaff.has(id));
//       const defs = (t.defaultStaff || []).map(String).filter((id) => activeStaff.has(id));
//       const who = per.length ? per : defs.length ? defs : picked;
//       if (!who.length) noOne.push(t.title);
//       who.forEach((sid) => pairs.push([t, sid]));
//     });
//     if (noOne.length) {
//       if (staffIds.length && !picked.length) return { error: "Selected employees are not active." };
//       return { error: `Please select the employee for: ${noOne.join(", ")}.` };
//     }
//     const staffUsed = [...new Set(pairs.map((p) => p[1]))];

//     // Dynamic: indha trip ku from – to (Assign la kuduthadhu). Key = trip id, pazhaya tour na "old:<tourId>" um.
//     const dynRange = {};
//     const dynT = templates.filter((t) => t.type === "dynamic");
//     if (dynT.length) {
//       const all = body.dynDates && typeof body.dynDates === "object" ? body.dynDates : {};
//       const keys = [String(trip._id), trip.fromOldTour && trip.oldTour ? `old:${trip.oldTour}` : ""].filter(Boolean);
//       for (const t of dynT) {
//         const per = all[String(t._id)] || {};
//         const got = keys.map((k) => per[k]).find(Boolean) || {};
//         const from = String(got.from || "");
//         const to = got.to && got.to !== from ? String(got.to) : "";
//         if (!isDay(from)) return { error: `Please select the from date for ${t.title} (${trip.tripCode}).` };
//         if (to && !isDay(to)) return { error: `Please select a valid to date for ${t.title} (${trip.tripCode}).` };
//         if (to && to < from) return { error: `To date must be on or after the from date for ${t.title} (${trip.tripCode}).` };
//         if (to && addDays(from, 61) < to) return { error: `From and to dates can be at most 62 days apart for ${t.title} (${trip.tripCode}).` };
//         dynRange[String(t._id)] = rangeDays(from, to);
//       }
//     }

//     const by = actorOf(req);
//     const tripKey = trip ? trip._id : null;
//     // Pudhusaa / marupadi assign aagura assignment ku "since" = inniku (occurrence task pazhaya thadavaigal varaama)
//     const before = await assignmentModel
//       .find({ trip: tripKey, template: { $in: templates.map((t) => t._id) }, staff: { $in: staffUsed } })
//       .select("_id template staff active")
//       .lean();
//     const liveKey = new Set(before.filter((a) => a.active).map((a) => `${a.template}:${a.staff}`));
//     const ops = pairs.map(([t, sid]) => ({
//       updateOne: {
//         filter: { trip: tripKey, template: t._id, staff: sid },
//         update: { $set: { active: true, assignedBy: by, variant: trip ? trip.variant : null, ...(liveKey.has(`${t._id}:${sid}`) ? {} : { since: todayIST() }) } },
//         upsert: true,
//       },
//     }));
//     await assignmentModel.bulkWrite(ops, { ordered: false });
//     // Munnaadi remove panni marupadi assign pannaa — andha pazhaya tasks thirumba varum
//     const pairKey = new Set(pairs.map(([t, sid]) => `${t._id}:${sid}`));
//     const asgIds = (
//       await assignmentModel.find({ trip: tripKey, template: { $in: templates.map((t) => t._id) }, staff: { $in: staffUsed } }).select("_id template staff").lean()
//     )
//       .filter((a) => pairKey.has(`${a.template}:${a.staff}`))
//       .map((a) => a._id);
//     await taskModel.updateMany(
//       { assignment: { $in: asgIds }, status: "cancelled", cancelReason: "assignment" },
//       { $set: { status: "pending", cancelReason: "" }, $push: { history: hist(req, "Assigned again") } },
//     );
//     const created = await syncTasks(trip ? { tripId: trip._id } : { staffId: { $in: staffUsed } });
//     const again = await manualAgain(req, trip, pairs, asgIds, dynRange);
//     const skipped = allTemplates.length - templates.length;
//     return {
//       message: `Assigned ${templates.length} task(s) to ${staffUsed.length} employee(s)${trip ? ` for ${trip.tripCode}` : ""}.${skipped ? (trip ? ` ${skipped} occurrence task(s) skipped (given without a trip).` : ` ${skipped} automatic or dynamic task(s) skipped (need a trip).`) : ""}`,
//       created: created + again,
//     };
//   }
// };

// // Manual task — adhe aal ku munnaadiye kuduthirundhaa (complete aanaalum) task la ippo ulla PUDHU date la innoru task.
// // Dynamic task — Assign la kudutha date la (mudhal thadavai um ingae dhaan create; syncTasks ku date theriyaadhu).
// // Adhe date la already irundhaa — thirumba varaadhu. Manual mudhal thadavai — syncTasks create pannum (idhu thodaadhu).
// const manualAgain = async (req, trip, pairs, asgIds, dynRange = {}) => {
//   const manual = pairs.filter(([t]) => (t.type === "manual" && !isRepeat(t)) || (t.type === "dynamic" && trip));
//   if (!manual.length || !asgIds.length) return 0;
//   if (trip && statusOf(trip, await toursFor([trip])) === "Cancelled") return 0;
//   const asgs = await assignmentModel.find({ _id: { $in: asgIds } }).select("_id template staff variant assignedBy").lean();
//   const asgOf = new Map(asgs.map((a) => [`${a.template}:${a.staff}`, a]));
//   let made = 0;
//   for (const [t, sid] of manual) {
//     const a = asgOf.get(`${t._id}:${sid}`);
//     if (!a) continue;
//     const dyn = t.type === "dynamic";
//     const remind = dyn ? dynRange[String(t._id)] || [] : remindDatesFor(t, trip?.tripStartDate, trip?.vendorStartDate);
//     if (!remind.length) continue;
//     const docs = await taskModel.find({ assignment: a._id, trip: trip ? trip._id : null, occurrence: null }).select("round status remindDates").lean();
//     if (!docs.length && !dyn) continue; // manual mudhal task — syncTasks
//     if (docs.some((d) => d.status !== "cancelled" && (d.remindDates || [])[0] === remind[0])) continue; // adhe date already
//     const round = docs.length ? Math.max(0, ...docs.map((d) => d.round || 0)) + 1 : undefined;
//     try {
//       await taskModel.create({
//         assignment: a._id,
//         template: t._id,
//         variant: a.variant || null,
//         variantName: trip?.variantName || "",
//         trip: trip ? trip._id : null,
//         tripCode: trip?.tripCode || "",
//         tripStartDate: trip?.tripStartDate || "",
//         vendorStartDate: trip?.vendorStartDate || "",
//         baseOn: "trip",
//         title: t.title,
//         description: t.description || "",
//         kind: dyn ? "dynamic" : "manual",
//         daysBefore: null,
//         remindDates: remind,
//         dueDate: remind[remind.length - 1],
//         occurrence: null,
//         ...(round ? { round } : {}),
//         assignedTo: sid,
//         status: "pending",
//         history: [round ? hist(req, "Assigned", { note: "Given again for a new date" }) : { action: "Assigned", at: new Date(), by: a.assignedBy || {} }],
//       });
//       made += 1;
//     } catch (e) {
//       if (e?.code !== 11000) throw e; // rendu click orey neram — onnu mattum
//     }
//   }
//   return made;
// };


// // ════════════════════════════════════════════════════════════════
// //  PAZHAYA TOURS — Tour Costing ku munnaadi Add Tour la create pannadhu (costing illa)
// //  Available / Booking Closed / Sold out (Cancelled illa — review ku sold out um venum). Assign pannumbodhu maraivaana link record.
// // ════════════════════════════════════════════════════════════════
// const oldTourQuery = async () => {
//   const linkedReal = await tripModel.distinct("tour", { tour: { $ne: null } });
//   return {
//     _id: { $nin: linkedReal },
//     $or: [{ costing: null }, { costing: { $exists: false } }],
//     tripCancelled: { $ne: true },
//   };
// };

// // GET /old-tours — Assign tab trip list la
// export const listOldTours = async (req, res) => {
//   try {
//     const tours = await tourModel.find(await oldTourQuery()).select("title batch lastBookingDate bookingClosed available").sort({ lastBookingDate: -1 }).limit(1000).lean();
//     const links = tours.length ? await tripModel.find({ fromOldTour: true, oldTour: { $in: tours.map((t) => t._id) } }).select("_id oldTour tripCode").lean() : [];
//     const lMap = new Map(links.map((l) => [String(l.oldTour), l]));
//     return ok(res, {
//       data: tours
//         .map((t) => ({
//           _id: t._id,
//           title: t.title || "",
//           batch: t.batch || "",
//           tripStartDate: istDay(t.lastBookingDate),
//           bookingClosed: !!t.bookingClosed,
//           soldOut: t.available === false,
//           linkId: lMap.get(String(t._id))?._id || null,
//           tripCode: lMap.get(String(t._id))?.tripCode || "",
//         }))
//         .filter((t) => t.tripStartDate),
//     });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// // Pazhaya tours ku link record (illana create) → costing ids
// const ensureOldTourLinks = async (tourIds, req) => {
//   const ids = [...new Set(tourIds.map(String))];
//   if (ids.some((id) => !isId(id))) return { error: "Tour not found." };
//   const tours = await tourModel.find({ ...(await oldTourQuery()), _id: { $in: ids } }).select("title lastBookingDate").lean();
//   // linkedReal filter `_id: $nin` override aagidum — adhanaala thirumba check
//   const realLinked = new Set((await tripModel.distinct("tour", { tour: { $in: ids } })).map(String));
//   const ok2 = tours.filter((t) => !realLinked.has(String(t._id)) && istDay(t.lastBookingDate));
//   if (ok2.length !== ids.length) return { error: "Some selected tours are cancelled or not found. Please refresh and select again." };
//   const out = [];
//   for (const t of ok2) {
//     let link = await tripModel.findOne({ fromOldTour: true, oldTour: t._id }).select("_id").lean();
//     if (!link) {
//       const base = `OLD-${String(t._id).slice(-5).toUpperCase()}`;
//       let code = base;
//       for (let i = 6; await tripModel.exists({ tripCode: code }); i += 1) code = `OLD-${String(t._id).slice(-i).toUpperCase()}`;
//       try {
//         link = await tripModel.create({
//           fromOldTour: true,
//           oldTour: t._id,
//           variant: null,
//           variantName: t.title || "",
//           tourTitle: t.title || "",
//           tripCode: code,
//           tripStartDate: istDay(t.lastBookingDate),
//           createdBy: actorOf(req),
//           history: [hist(req, "Old tour linked for tasks")],
//         });
//       } catch (e) {
//         if (e?.code !== 11000) throw e;
//         link = await tripModel.findOne({ fromOldTour: true, oldTour: t._id }).select("_id").lean(); // rendu per ore nerathula
//       }
//     }
//     out.push(String(link._id));
//   }
//   return { ids: out };
// };

// // POST /assignments — tripId (oru trip) / tripIds (pala trips) / oldTourIds (pazhaya tours) — ovvonnukkum thani thani; illana trip illaama
// export const assignTasks = async (req, res) => {
//   try {
//     let many = Array.isArray(req.body.tripIds) ? [...new Set(req.body.tripIds.map(String))] : req.body.tripId ? [String(req.body.tripId)] : [];
//     const oldIds = Array.isArray(req.body.oldTourIds) ? req.body.oldTourIds : [];
//     if (oldIds.length) {
//       const r = await ensureOldTourLinks(oldIds, req);
//       if (r.error) return fail(res, r.error);
//       many = [...new Set([...many, ...r.ids])];
//     }
//     if (many.length <= 1) {
//       const r = await assignCore(req, { ...req.body, tripId: many[0] || "" });
//       return r.error ? fail(res, r.error, r.code || 400) : ok(res, r);
//     }
//     if (many.some((id) => !isId(id))) return fail(res, "Trip not found.", 404);
//     const trips = await tripModel.find({ _id: { $in: many } }).select("_id tripCode").lean();
//     if (trips.length !== many.length) return fail(res, "Trip not found.", 404);
//     const done = [];
//     const failed = [];
//     const errs = new Set();
//     let created = 0;
//     for (const t of trips) {
//       const r = await assignCore(req, { ...req.body, tripId: String(t._id) });
//       if (r.error) {
//         failed.push(`${t.tripCode}: ${r.error}`);
//         errs.add(r.error);
//       }
//       else {
//         done.push(t.tripCode);
//         created += Number(r.created) || 0;
//       }
//     }
//     if (!done.length) return fail(res, errs.size === 1 ? [...errs][0] : failed.join(" "));
//     return ok(res, {
//       message: `Assigned for ${done.length} trip${done.length === 1 ? "" : "s"} (${done.join(", ")}).${failed.length ? ` Not done: ${failed.join(" ")}` : ""}`,
//       created,
//     });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// export const removeAssignment = async (req, res) => {
//   try {
//     if (!isId(req.params.id)) return fail(res, "Assignment not found.", 404);
//     const a = await assignmentModel.findById(req.params.id);
//     if (!a) return fail(res, "Assignment not found.", 404);
//     a.active = false;
//     await a.save();
//     const r = await taskModel.updateMany(
//       { assignment: a._id, status: "pending" },
//       { $set: { status: "cancelled", cancelReason: "assignment" }, $push: { history: hist(req, "Assignment removed") } },
//     );
//     return ok(res, { message: "Assignment removed.", removedTasks: r.modifiedCount || 0 });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// // Admin ku — occurrence task oda varappogum thadavaigal (staff ku innum create aagala; adutha thadavai mudinjadhum varum).
// // End date irundhaa adhu varaikkum, illana 1 year varaikkum (oru assignment ku max 62).
// const upcomingOccurrences = async (query = {}) => {
//   const aq = { active: true, trip: null };
//   if (isId(query.staffId)) aq.staff = query.staffId;
//   const asgs = (await assignmentModel.find(aq).populate("template").populate("staff", "fullName employeeId status").lean()).filter(
//     (a) => a.template && a.template.active && !a.template.deletedAt && isRepeat(a.template) && a.staff && a.staff.status !== "Inactive",
//   );
//   if (!asgs.length) return [];
//   const have = await taskModel.find({ assignment: { $in: asgs.map((a) => a._id) }, occurrence: { $ne: null } }).select("assignment occurrence").lean();
//   const haveKey = new Set(have.map((x) => `${x.assignment}:${x.occurrence}`));
//   // Matha aal ku move / forward aana thadavaigal um — adhe template + date already irundhaa kaattaadhe
//   const tplHave = await taskModel.find({ template: { $in: asgs.map((a) => a.template._id) }, occurrence: { $ne: null }, status: { $ne: "cancelled" } }).select("template occurrence assignedTo").lean();
//   const tplKey = new Set(tplHave.map((x) => `${x.template}:${x.assignedTo}:${x.occurrence}`));
//   const today = todayIST();
//   const out = [];
//   for (const a of asgs) {
//     const t = a.template;
//     let from = addDays(today, 1);
//     if (t.manualDate && t.manualDate > from) from = t.manualDate;
//     if (a.since && a.since > from) from = a.since;
//     const end = t.manualEndDate || addDays(today, 365);
//     occurrencesBetween(t, from, end, 62).forEach((d) => {
//       if (haveKey.has(`${a._id}:${d}`) || tplKey.has(`${t._id}:${a.staff._id}:${d}`)) return;
//       out.push({ _id: `up:${a._id}:${d}`, assignment: a._id, upcoming: true, occurrence: d, remindDates: [d], dueDate: d, title: t.title, repeatEvery: t.repeatEvery, kind: "manual", template: t._id, hasEnd: !!t.manualEndDate, assignedTo: staffLite(a.staff), status: "upcoming" });
//     });
//   }
//   return out;
// };

// // Admin: "Upcoming" date ah Edit / Delete panna — andha date ku task ippove create (staff ku andha date vara varaikkum theriyaadhu)
// export const openUpcomingTask = async (req, res) => {
//   try {
//     const { assignmentId, occurrence } = req.body || {};
//     if (!isId(assignmentId) || !isDay(occurrence)) return fail(res, "Task not found.", 404);
//     const a = await assignmentModel.findById(assignmentId).populate("template").lean();
//     if (!a || !a.active || !a.template || !isRepeat(a.template) || !occursOn(a.template, occurrence)) return fail(res, "This date is not part of the task.", 404);
//     await ensureTaskIndexes();
//     const task = await taskModel
//       .findOneAndUpdate({ assignment: a._id, trip: null, occurrence }, { $setOnInsert: repeatDoc(a, a.template, occurrence) }, { upsert: true, new: true })
//       .populate("assignedTo", "fullName employeeId")
//       .lean();
//     const { history, ...t } = task;
//     return ok(res, { data: { ...t, assignedTo: staffLite(t.assignedTo) } });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// // Admin view: ellaa staff tasks (filter: variant / staff / status / date)
// export const listAllTasks = async (req, res) => {
//   try {
//     await syncTasks({});
//     const q = {};
//     if (isId(req.query.variantId)) q.variant = req.query.variantId;
//     if (isId(req.query.staffId)) q.assignedTo = req.query.staffId;
//     if (["pending", "completed"].includes(req.query.status)) q.status = req.query.status;
//     // Trip cancel aanaa andha tasks um kaattanum ("Trip cancelled" nu) — admin delete pannadhu illa
//     else q.$or = [{ status: { $in: ["pending", "completed"] } }, { status: "cancelled", cancelReason: "trip" }];
//     if (isDay(req.query.from)) q.dueDate = { ...(q.dueDate || {}), $gte: req.query.from };
//     if (isDay(req.query.to)) q.dueDate = { ...(q.dueDate || {}), $lte: req.query.to };
//     const list = await taskModel.find(q).populate("assignedTo", "fullName employeeId").sort({ dueDate: 1 }).limit(3000).lean();
//     const upcoming = await upcomingOccurrences(req.query);
//     return ok(res, {
//       upcoming,
//       data: list.map(({ history = [], ...t }) => {
//         // Completed la irundhu Reopen pannadhu — admin ku "Reopened" + yaar (login name)
//         const reo = t.status === "pending" ? [...history].reverse().find((h) => h.action === "Reopened") : null;
//         return {
//           ...t,
//           assignedTo: staffLite(t.assignedTo),
//           // "ETA changed" — staff ETA request approve aanaa mattum (admin Edit la date maathunaa illa)
//           etaChanged: history.some((h) => h.action === "ETA approved"),
//           // Admin All staff tasks la date maathunadhu (eg. Sunday vilundhaa) — "Date changed" nu thani (ETA illa)
//           dateChanged: !!t.etaChanged && !history.some((h) => h.action === "ETA approved"),
//           reopenedAt: reo?.at || null,
//           reopenedBy: reopenerName(reo, t.assignedTo?._id || t.assignedTo),
//         };
//       }),
//       today: todayIST(),
//     });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// // ════════════════════════════════════════════════════════════════
// //  TASK ANALYTICS — Employee Performance page "Tasks" tab
// //  GET /analytics?staffId=&from=&to=
// //    tasks    : assign aana ellaa task (pending / completed / trip cancel) + state (uncompleted / pending / completed)
// //    requests : ETA / Forward requests (pending / approved / rejected / withdrawn)
// //    templates: create panna task types (yaar, eppo)
// //  Date (from–to): task → remind date (first remind date / due date range la irundhaa); request → ketta naal
// // ════════════════════════════════════════════════════════════════
// export const taskAnalytics = async (req, res) => {
//   try {
//     await syncTasks({});
//     const today = todayIST();
//     const from = isDay(req.query.from) ? req.query.from : "";
//     const to = isDay(req.query.to) ? req.query.to : "";
//     const sid = isId(req.query.staffId) ? new mongoose.Types.ObjectId(String(req.query.staffId)) : null;

//     // ── Tasks ──
//     const tq = { $or: [{ status: { $in: ["pending", "completed"] } }, { status: "cancelled", cancelReason: "trip" }] };
//     if (sid) tq.assignedTo = sid;
//     if (from || to) {
//       // remind dates la edhaavadhu range kulla
//       tq.remindDates = { $elemMatch: { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) } };
//     }
//     const tasks = await taskModel
//       .find(tq)
//       .populate("assignedTo", "fullName employeeId designation")
//       .populate("assignment", "assignedBy createdAt")
//       .sort({ dueDate: 1 })
//       .limit(5000)
//       .lean();
//     const outTasks = tasks.map(({ history = [], ...t }) => {
//       const remind = [...(t.remindDates || [])].sort();
//       const late = t.status !== "completed" && t.dueDate && t.dueDate < today && !remind.includes(today);
//       const reo = t.status === "pending" ? [...history].reverse().find((h) => h.action === "Reopened") : null;
//       const fwd = [...history].reverse().find((h) => h.action === "Forward approved" && h.note !== "Reassigned by admin");
//       const eta = [...history].reverse().find((h) => h.action === "ETA approved");
//       return {
//         _id: t._id,
//         template: t.template,
//         title: t.title,
//         kind: t.occurrence ? "occurrence" : t.kind, // Employee Performance la Occurrence basis thani
//         repeatEvery: t.repeatEvery || "",
//         baseOn: t.baseOn || "trip",
//         daysBefore: t.daysBefore,
//         trip: t.trip,
//         tripCode: t.tripCode,
//         variantName: t.variantName,
//         tripStartDate: t.tripStartDate,
//         remindDates: remind,
//         dueDate: t.dueDate,
//         status: t.status,
//         tripCancelled: t.status === "cancelled",
//         state: t.status === "completed" ? "completed" : late || reo ? "pending" : "uncompleted",
//         overdue: !!late,
//         reopened: !!reo,
//         etaApproved: eta ? { from: eta.from || "", to: eta.to || "", at: eta.at } : null,
//         forwardedFrom: fwd ? { name: fwd.from || "", at: fwd.at } : null,
//         assignedTo: staffLite(t.assignedTo),
//         assignedBy: t.assignment?.assignedBy?.name || "",
//         assignedAt: t.assignment?.createdAt || t.createdAt,
//         completedAt: t.completedAt,
//         completedBy: t.completedBy?.name || "",
//         completedLate: t.status === "completed" && t.completedAt ? new Date(t.completedAt).toISOString().slice(0, 10) > t.dueDate : false,
//       };
//     });

//     // ── Requests ──
//     const rq = {};
//     if (sid) rq.$or = [{ requestedBy: sid }, { toStaff: sid }, { toStaffs: sid }];
//     if (from || to) {
//       rq.createdAt = {};
//       if (from) rq.createdAt.$gte = new Date(`${from}T00:00:00+05:30`);
//       if (to) rq.createdAt.$lte = new Date(`${to}T23:59:59.999+05:30`);
//     }
//     const reqs = await requestModel
//       .find(rq)
//       .populate("requestedBy", "fullName employeeId designation")
//       .populate("toStaff", "fullName employeeId")
//       .populate("toStaffs", "fullName employeeId")
//       .populate("task", "title tripCode variantName tripStartDate dueDate kind occurrence")
//       .sort({ createdAt: -1 })
//       .limit(5000)
//       .lean();
//     const outReqs = reqs.map((r) => {
//       const tos = (r.toStaffs?.length ? r.toStaffs : r.toStaff ? [r.toStaff] : []).map(staffLite).filter(Boolean);
//       return {
//         _id: r._id,
//         type: r.type,
//         status: r.status,
//         reason: r.reason,
//         newDate: r.newDate || "",
//         oldDate: r.task?.dueDate || "",
//         createdAt: r.createdAt,
//         decidedAt: r.decidedAt,
//         decidedBy: r.decidedBy?.name || "",
//         decisionNote: r.decisionNote || "",
//         requestedBy: staffLite(r.requestedBy),
//         toStaffs: tos,
//         // Indha employee ku edhu: avanga kettadhu / avangalukku forward aanadhu
//         mine: sid ? String(r.requestedBy?._id || r.requestedBy) === String(sid) : true,
//         task: r.task ? { _id: r.task._id, title: r.task.title, tripCode: r.task.tripCode, variantName: r.task.variantName, tripStartDate: r.task.tripStartDate, kind: r.task.occurrence ? "occurrence" : r.task.kind } : null,
//       };
//     });

//     // ── Task types (templates) ──
//     const tplQ = { deletedAt: null };
//     if (from || to) {
//       tplQ.createdAt = {};
//       if (from) tplQ.createdAt.$gte = new Date(`${from}T00:00:00+05:30`);
//       if (to) tplQ.createdAt.$lte = new Date(`${to}T23:59:59.999+05:30`);
//     }
//     const tpls = await taskTemplateModel.find(tplQ).sort({ createdAt: -1 }).lean();
//     const outTpls = tpls.map((t) => ({
//       _id: t._id,
//       title: t.title,
//       type: t.type,
//       mode: t.mode,
//       kind: isRepeat(t) ? "occurrence" : t.type === "dynamic" ? "dynamic" : t.type === "manual" ? "manual" : t.mode === "repeat" ? "repeat" : "once",
//       repeatEvery: t.repeatEvery || "",
//       baseOn: t.baseOn || "trip",
//       rule: ruleText(t),
//       active: t.active,
//       createdAt: t.createdAt,
//       createdBy: t.createdBy?.name || "",
//       assignedCount: outTasks.filter((x) => String(x.template) === String(t._id)).length,
//       staffCount: new Set(outTasks.filter((x) => String(x.template) === String(t._id)).map((x) => String(x.assignedTo?._id || ""))).size,
//     }));

//     return ok(res, { today, tasks: outTasks, requests: outReqs, templates: outTpls });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// // Occurrence velai — pazhaya staff assignment off; pudhu staff ku assignment (adutha thadavaigal avangalukku).
// // Pazhaya staff kitta innum mudikkaadha thadavaigal um pudhu aal ku pogum (pudhu aal kitta adhe date already irundhaa — adhu pogum).
// const moveOccurrenceWork = async (req, task, prevId, prev, to) => {
//   // Pazhaya aal oda assignment (thirumba thirumba maathunaalum sari — task.assignment mudhal aal oda dhaan irukkum)
//   const oldAsg = (await assignmentModel.findOne({ trip: null, template: task.template, staff: prevId })) || (await assignmentModel.findById(task.assignment));
//   if (!oldAsg) return null;
//   const others = await taskModel.find({ template: task.template, assignedTo: prevId, occurrence: { $ne: null }, status: "pending", _id: { $ne: task._id } });
//   const lastOcc = [task.occurrence, ...others.map((x) => x.occurrence)].filter(Boolean).sort().pop() || todayIST();
//   const existing = await assignmentModel.findOne({ trip: null, template: task.template, staff: to._id });
//   const wasLive = !!existing?.active;
//   // Pudhu aal ku already irundha thadavaigal ku duplicate venaam → since = kadaisi moved date apram
//   const newAsg = await assignmentModel.findOneAndUpdate(
//     { trip: null, template: task.template, staff: to._id },
//     { $set: { active: true, assignedBy: actorOf(req), variant: null, ...(wasLive ? {} : { since: addDays(lastOcc, 1) }) } },
//     { upsert: true, new: true },
//   );
//   if (String(newAsg._id) !== String(oldAsg._id)) {
//     oldAsg.active = false;
//     await oldAsg.save();
//   }
//   const theirs = new Set((await taskModel.find({ template: task.template, assignedTo: to._id, occurrence: { $ne: null }, status: { $ne: "cancelled" }, _id: { $ne: task._id } }).select("occurrence").lean()).map((x) => x.occurrence));
//   const label = (s) => (s ? `${s.fullName} (${s.employeeId || ""})` : "");
//   let count = 0;
//   for (const x of others) {
//     if (theirs.has(x.occurrence)) {
//       x.status = "cancelled";
//       x.cancelReason = "assignment";
//       x.history.push(hist(req, "Moved to another employee", { note: `${to.fullName} already has this date` }));
//     } else {
//       x.assignedTo = to._id;
//       x.history.push(hist(req, "Reassigned", { from: label(prev), to: label(to), note: "Reassigned by admin" }));
//       count += 1;
//     }
//     await x.save();
//   }
//   return { name: to.fullName, count };
// };

// // Admin: oru task edit — remind date(s) / employee maathalaam
// export const editTask = async (req, res) => {
//   try {
//     if (!isId(req.params.id)) return fail(res, "Task not found.", 404);
//     const task = await taskModel.findById(req.params.id);
//     if (!task || task.status === "cancelled") return fail(res, "Task not found.", 404);
//     const { remindDates, assignedTo } = req.body;
//     const notes = [];
//     let moved = null;
//     if (remindDates !== undefined) {
//       const dates = [...new Set((Array.isArray(remindDates) ? remindDates : [remindDates]).filter(Boolean))].sort();
//       if (!dates.length || dates.length > 62 || !dates.every(isDay)) return fail(res, "Please select valid remind date(s).");
//       if (dates.join(",") !== (task.remindDates || []).join(",")) {
//         notes.push(`Remind ${(task.remindDates || []).join(", ")} → ${dates.join(", ")}`);
//         task.remindDates = dates;
//         task.dueDate = dates[dates.length - 1];
//         task.etaChanged = true; // DB la "date lock" — trip date maarinaalum admin kudutha date apdiye. (Screen la "ETA changed" staff ETA approve ku mattum)
//       }
//     }
//     if (assignedTo !== undefined && String(assignedTo) !== String(task.assignedTo)) {
//       if (!isId(assignedTo)) return fail(res, "Please select the employee.");
//       const to = await staffModel.findById(assignedTo).select("fullName employeeId status").lean();
//       if (!to || to.status === "Inactive") return fail(res, "This employee is not active.");
//       const prevId = task.assignedTo;
//       const prev = await staffModel.findById(task.assignedTo).select("fullName employeeId").lean();
//       // Pending request irundhaa (pazhaya staff oda) — cancel
//       await requestModel.updateMany({ task: task._id, status: "pending" }, { $set: { status: "rejected", decidedBy: actorOf(req), decidedAt: new Date(), decisionNote: "Task was reassigned by admin." } });
//       task.assignedTo = to._id;
//       task.history.push(
//         hist(req, "Reassigned", { from: prev ? `${prev.fullName} (${prev.employeeId || ""})` : "", to: `${to.fullName} (${to.employeeId || ""})`, note: "Reassigned by admin" }),
//       );
//       // Occurrence task + "This and every time after" → indha velaiye pudhu aal ku (eg. pazhaya staff velaiya vittu poitaar)
//       if (req.body.moveFuture === true && task.occurrence && task.assignment) moved = await moveOccurrenceWork(req, task, prevId, prev, to);
//     }
//     if (notes.length) task.history.push(hist(req, "Edited", { note: notes.join("; ") }));
//     await task.save();
//     if (moved) return ok(res, { message: `Task updated. From now on ${moved.name} gets this task every time.${moved.count ? ` ${moved.count} more upcoming task${moved.count === 1 ? "" : "s"} moved too.` : ""}` });
//     return ok(res, { message: "Task updated." });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// // Admin: oru task delete (staff list la irundhu pogum). stopFuture=1 → indha staff ku indha variant la adutha trip la um varaadhu
// // Admin — Completed task ah Reopen (staff Completed tab la clear pannirundhaalum). Staff ku Pending la thirumba varum.
// export const adminReopenTask = async (req, res) => {
//   try {
//     if (!isId(req.params.id)) return fail(res, "Task not found.", 404);
//     const task = await taskModel.findById(req.params.id);
//     if (!task) return fail(res, "Task not found.", 404);
//     if (task.status !== "completed") return fail(res, "Only completed tasks can be reopened.");
//     task.status = "pending";
//     task.completedAt = null;
//     task.completedBy = null;
//     task.staffClearedAt = null; // staff clear pannirundhaalum thirumba theriyanum
//     task.history.push(hist(req, "Reopened", { note: clip(req.body?.note, 300) })); // by = login name (Admin / staff)
//     await task.save();
//     return ok(res, { message: "Task reopened. It is back in the employee's Pending list." });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// export const deleteTask = async (req, res) => {
//   try {
//     if (!isId(req.params.id)) return fail(res, "Task not found.", 404);
//     const task = await taskModel.findById(req.params.id);
//     if (!task || task.status === "cancelled") return fail(res, "Task not found.", 404);
//     task.status = "cancelled";
//     task.cancelReason = "admin";
//     task.history.push(hist(req, "Deleted by admin"));
//     await task.save();
//     await requestModel.updateMany({ task: task._id, status: "pending" }, { $set: { status: "rejected", decidedBy: actorOf(req), decidedAt: new Date(), decisionNote: "Task was deleted by admin." } });
//     let stopped = false;
//     if (req.query.stopFuture === "1" && task.assignment) {
//       const r = await assignmentModel.updateOne({ _id: task.assignment, active: true }, { $set: { active: false } });
//       stopped = !!r.modifiedCount;
//     }
//     return ok(res, { message: stopped ? "Task deleted. It won't be given for future trips." : "Task deleted." });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// // ════════════════════════════════════════════════════════════════
// //  4. MY TASKS (staff login — stoken)
// // ════════════════════════════════════════════════════════════════
// const myTaskOr404 = async (req, res) => {
//   if (!isId(req.params.id)) {
//     fail(res, "Task not found.", 404);
//     return null;
//   }
//   const task = await taskModel.findOne({ _id: req.params.id, assignedTo: req.staff._id });
//   if (!task) {
//     fail(res, "Task not found.", 404);
//     return null;
//   }
//   return task;
// };

// export const myTasks = async (req, res) => {
//   try {
//     await syncTasks({ staffId: req.staff._id });
//     const tasks = await taskModel
//       // Staff clear panna completed tasks inga varaadhu (admin pages la varum)
//       .find({ assignedTo: req.staff._id, $or: [{ status: "pending" }, { status: "completed", staffClearedAt: null }] })
//       .sort({ dueDate: 1, tripStartDate: 1 })
//       .lean()
//       .then((list) => {
//         // Occurrence: admin munnaadiye edit panna future date tasks irundhaalum — staff ku adutha onnu mattum
//         const today = todayIST();
//         const firstFuture = new Map();
//         list.forEach((t) => {
//           if (!t.occurrence || t.status !== "pending" || t.occurrence < today) return;
//           const k = String(t.assignment);
//           if (!firstFuture.has(k) || t.occurrence < firstFuture.get(k)) firstFuture.set(k, t.occurrence);
//         });
//         return list.filter((t) => !t.occurrence || t.status !== "pending" || t.occurrence < today || t.occurrence === firstFuture.get(String(t.assignment)));
//       });
//     const pendingReq = await requestModel
//       .find({ task: { $in: tasks.map((t) => t._id) }, status: "pending" })
//       .populate("toStaff", "fullName employeeId")
//       .populate("toStaffs", "fullName employeeId")
//       .lean();
//     const rMap = new Map(pendingReq.map((r) => [String(r.task), { _id: r._id, type: r.type, newDate: r.newDate, toStaff: staffLite(r.toStaff), toStaffs: (r.toStaffs || []).map(staffLite), reason: r.reason, createdAt: r.createdAt }]));
//     // Kadaisi reject aana request — staff ku theriyanum
//     const lastDecided = await requestModel
//       .find({ task: { $in: tasks.map((t) => t._id) }, requestedBy: req.staff._id, status: { $in: ["approved", "rejected"] } })
//       .sort({ decidedAt: -1 })
//       .lean();
//     const dMap = new Map();
//     lastDecided.forEach((r) => {
//       if (!dMap.has(String(r.task))) dMap.set(String(r.task), { type: r.type, status: r.status, note: r.decisionNote, at: r.decidedAt });
//     });
//     // Naan forward panni approve aana tasks — Forwarded tab la kaattanum (yaarukku, eppo, ippo status)
//     const outReq = await requestModel
//       .find({ type: "forward", requestedBy: req.staff._id, status: "approved" })
//       .populate("task", "title tripCode tripStartDate vendorStartDate baseOn variantName dueDate remindDates status completedAt assignedTo")
//       .populate("toStaff", "fullName employeeId")
//       .populate("toStaffs", "fullName employeeId")
//       .sort({ decidedAt: -1 })
//       .limit(200)
//       .lean();
//     const forwardedOut = outReq
//       .filter((r) => r.task)
//       .map((r) => ({
//         _id: r._id,
//         reason: r.reason,
//         askedAt: r.createdAt,
//         approvedAt: r.decidedAt,
//         approvedBy: r.decidedBy?.name || "",
//         toStaff: staffLite(r.toStaff),
//         toStaffs: (r.toStaffs || []).map(staffLite),
//         task: {
//           _id: r.task._id,
//           title: r.task.title,
//           tripCode: r.task.tripCode,
//           tripStartDate: r.task.tripStartDate,
//           vendorStartDate: r.task.vendorStartDate || "",
//           baseOn: r.task.baseOn || "trip",
//           variantName: r.task.variantName,
//           dueDate: r.task.dueDate,
//           remindDates: r.task.remindDates,
//           status: r.task.status,
//           completedAt: r.task.completedAt,
//           withThem: String(r.task.assignedTo) === String(r.toStaff?._id || r.toStaff), // innum avanga kitta dhaana
//         },
//       }));
//     return ok(res, {
//       today: todayIST(),
//       forwardedOut,
//       data: tasks.map(({ history = [], ...t }) => {
//         // Yaar kitta irundhu forward aagi vandhuchu (kadaisi forward)
//         const fwd = [...history].reverse().find((h) => h.action === "Forward approved" && h.note !== "Reassigned by admin"); // staff forward mattum
//         // ETA ku munnaadi irundha original date (day wise order maaraama irukka)
//         const eta = history.find((h) => h.action === "ETA approved");
//         // Completed la irundhu Reopen pannadhu → Pending tab
//         const reo = [...history].reverse().find((h) => h.action === "Reopened");
//         return {
//           ...t,
//           etaChanged: !!eta, // staff ETA approve mattum — admin Edit illa
//           reopenedAt: t.status === "pending" && reo ? reo.at : null,
//           reopenedBy: t.status === "pending" && reo ? reopenerName(reo, t.assignedTo) : "", // Self / admin / admin staff peyar
//           forwardedFrom: fwd ? { name: fwd.from || "", at: fwd.at } : null,
//           originalDueDate: eta?.from || t.dueDate,
//           pendingRequest: rMap.get(String(t._id)) || null,
//           lastDecision: dMap.get(String(t._id)) || null,
//         };
//       }),
//     });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// export const myTaskHistory = async (req, res) => {
//   try {
//     const task = await myTaskOr404(req, res);
//     if (!task) return null;
//     return ok(res, { data: task.history || [] });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// export const completeMyTask = async (req, res) => {
//   try {
//     const task = await myTaskOr404(req, res);
//     if (!task) return null;
//     if (task.status !== "pending") return fail(res, "This task is not pending.");
//     task.status = "completed";
//     task.completedAt = new Date();
//     task.completedBy = actorOf(req);
//     task.staffClearedAt = null; // reopen → thirumba complete aanaa, Completed tab la thirumba theriyanum
//     task.history.push(hist(req, "Marked complete", { note: clip(req.body.note, 300) }));
//     await task.save();
//     return ok(res, { message: "Task marked as complete." });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// // Staff — Completed tab clear (oru month / ellaam). Staff page la mattum maraiyum; data delete aagaadhu.
// // body: { month: "YYYY-MM" } (completed aana month, IST) or { month: "all" }
// export const clearMyCompleted = async (req, res) => {
//   try {
//     const month = String(req.body?.month || "").trim();
//     const q = { assignedTo: req.staff._id, status: "completed", staffClearedAt: null };
//     // Filter la theriyura completed tasks mattum (ids) — thannoda tasks mattum dhaan maarum
//     if (Array.isArray(req.body?.ids)) {
//       const ids = req.body.ids.filter(isId).slice(0, 2000);
//       if (!ids.length) return fail(res, "Nothing to clear.");
//       q._id = { $in: ids };
//     } else if (month !== "all") {
//       const m = /^(\d{4})-(\d{2})$/.exec(month);
//       if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return fail(res, "Pick a month to clear.");
//       const y = Number(m[1]), mo = Number(m[2]);
//       // IST month — UTC la 5:30 munnaadi
//       const start = new Date(Date.UTC(y, mo - 1, 1) - 330 * 60000);
//       const end = new Date(Date.UTC(mo === 12 ? y + 1 : y, mo === 12 ? 0 : mo, 1) - 330 * 60000);
//       q.completedAt = { $gte: start, $lt: end };
//     }
//     const r = await taskModel.updateMany(q, { $set: { staffClearedAt: new Date() } });
//     const n = r.modifiedCount || 0;
//     return ok(res, { cleared: n, message: n ? `${n} completed task${n === 1 ? "" : "s"} cleared from your list.` : "Nothing to clear." });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// export const reopenMyTask = async (req, res) => {
//   try {
//     const task = await myTaskOr404(req, res);
//     if (!task) return null;
//     if (task.status !== "completed") return fail(res, "Only completed tasks can be reopened.");
//     task.status = "pending";
//     task.completedAt = null;
//     task.completedBy = null;
//     task.history.push(hist(req, "Reopened", { note: clip(req.body.note, 300) }));
//     await task.save();
//     return ok(res, { message: "Task moved back to pending." });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// export const requestEta = async (req, res) => {
//   try {
//     const task = await myTaskOr404(req, res);
//     if (!task) return null;
//     if (task.status !== "pending") return fail(res, "Only pending tasks can be extended.");
//     const { newDate } = req.body;
//     const reason = clip(req.body.reason, 500);
//     if (!isDay(newDate)) return fail(res, "Please select the new date.");
//     if (newDate < todayIST()) return fail(res, "The new date cannot be in the past.");
//     if (newDate === task.dueDate) return fail(res, "The new date is the same as the current date.");
//     if (!reason) return fail(res, "Please enter the reason.");
//     if (await requestModel.exists({ task: task._id, status: "pending" })) return fail(res, "A request for this task is already waiting for approval.");
//     await requestModel.create({ task: task._id, type: "eta", requestedBy: req.staff._id, newDate, reason });
//     task.history.push(hist(req, "ETA requested", { from: task.dueDate, to: newDate, note: reason }));
//     await task.save();
//     return ok(res, { message: "ETA request sent for approval." });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// export const requestForward = async (req, res) => {
//   try {
//     const task = await myTaskOr404(req, res);
//     if (!task) return null;
//     if (task.status !== "pending") return fail(res, "Only pending tasks can be forwarded.");
//     // Pala per ku forward pannalaam: toStaffIds [..] (pazhaya toStaffId um work aagum)
//     const ids = [...new Set([...(Array.isArray(req.body.toStaffIds) ? req.body.toStaffIds : []), req.body.toStaffId].filter(Boolean).map(String))].slice(0, 20);
//     const reason = clip(req.body.reason, 500);
//     if (!ids.length || !ids.every(isId)) return fail(res, "Please select the employee.");
//     if (ids.includes(String(req.staff._id))) return fail(res, "You cannot forward a task to yourself.");
//     if (!reason) return fail(res, "Please enter the reason.");
//     const found = await staffModel.find({ _id: { $in: ids }, status: { $ne: "Inactive" } }).select("fullName employeeId").lean();
//     if (found.length !== ids.length) return fail(res, "One of the selected employees is not active.");
//     const tos = ids.map((id) => found.find((s) => String(s._id) === id)); // select panna order la
//     if (await requestModel.exists({ task: task._id, status: "pending" })) return fail(res, "A request for this task is already waiting for approval.");
//     await requestModel.create({ task: task._id, type: "forward", requestedBy: req.staff._id, toStaff: tos[0]._id, toStaffs: tos.map((s) => s._id), reason });
//     task.history.push(hist(req, "Forward requested", { to: tos.map((s) => `${s.fullName} (${s.employeeId || ""})`).join(", "), note: reason }));
//     await task.save();
//     return ok(res, { message: "Forward request sent for approval." });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// // Staff thaane pending request-a cancel pannalaam
// export const cancelMyRequest = async (req, res) => {
//   try {
//     if (!isId(req.params.requestId)) return fail(res, "Request not found.", 404);
//     const r = await requestModel.findOne({ _id: req.params.requestId, requestedBy: req.staff._id, status: "pending" });
//     if (!r) return fail(res, "Request not found.", 404);
//     // Delete pannaama "withdrawn" nu vechukkuvom — admin Task Requests la Revoked history la theriyum
//     await requestModel.updateOne({ _id: r._id }, { $set: { status: "withdrawn", decidedBy: actorOf(req), decidedAt: new Date() } });
//     await taskModel.updateOne({ _id: r.task }, { $push: { history: hist(req, r.type === "eta" ? "ETA request withdrawn" : "Forward request withdrawn") } });
//     return ok(res, { message: "Request withdrawn." });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// // ════════════════════════════════════════════════════════════════
// //  5. REQUESTS — admin team approve / reject
// // ════════════════════════════════════════════════════════════════
// export const listRequests = async (req, res) => {
//   try {
//     const q = {};
//     if (["pending", "approved", "rejected", "withdrawn"].includes(req.query.status)) q.status = req.query.status;
//     if (["eta", "forward"].includes(req.query.type)) q.type = req.query.type;
//     const list = await requestModel
//       .find(q)
//       .populate("task", "title tripCode tripStartDate vendorStartDate baseOn variantName dueDate remindDates status kind")
//       .populate("requestedBy", "fullName employeeId designation")
//       .populate("toStaff", "fullName employeeId designation")
//       .populate("toStaffs", "fullName employeeId designation")
//       .sort({ createdAt: -1 })
//       .limit(1000)
//       .lean();
//     const counts = await requestModel.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]);
//     return ok(res, {
//       counts: Object.fromEntries(counts.map((c) => [c._id, c.n])),
//       data: list.map((r) => ({ ...r, requestedBy: staffLite(r.requestedBy), toStaff: staffLite(r.toStaff), toStaffs: (r.toStaffs || []).map(staffLite) })),
//     });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// export const decideRequest = async (req, res) => {
//   try {
//     if (!isId(req.params.id)) return fail(res, "Request not found.", 404);
//     const decision = req.params.decision === "approve" ? "approved" : req.params.decision === "reject" ? "rejected" : "";
//     if (!decision) return fail(res, "Invalid action.");
//     const note = clip(req.body.note, 500);
//     // Ore request ah rendu per approve panna koodaadhu — pending ah irundha mattum
//     const r = await requestModel.findOneAndUpdate(
//       { _id: req.params.id, status: "pending" },
//       { $set: { status: decision, decidedBy: actorOf(req), decidedAt: new Date(), decisionNote: note } },
//       { new: true },
//     );
//     if (!r) return fail(res, "This request is already decided or not found.");
//     const task = await taskModel.findById(r.task);
//     if (!task) return ok(res, { message: `Request ${decision}.` });

//     if (decision === "rejected") {
//       task.history.push(hist(req, r.type === "eta" ? "ETA rejected" : "Forward rejected", { note }));
//       await task.save();
//       return ok(res, { message: "Request rejected." });
//     }
//     if (r.type === "eta") {
//       const from = task.dueDate;
//       task.dueDate = r.newDate;
//       task.remindDates = [r.newDate];
//       task.etaChanged = true;
//       task.history.push(hist(req, "ETA approved", { from, to: r.newDate, note }));
//     } else {
//       const toIds = (r.toStaffs?.length ? r.toStaffs : [r.toStaff]).map(String);
//       const tos = await staffModel.find({ _id: { $in: toIds } }).select("fullName employeeId status").lean();
//       const ordered = toIds.map((id) => tos.find((s) => String(s._id) === id));
//       if (ordered.some((s) => !s || s.status === "Inactive")) {
//         await requestModel.updateOne({ _id: r._id }, { $set: { status: "pending", decidedBy: null, decidedAt: null, decisionNote: "" } });
//         return fail(res, "One of the employees to forward to is no longer active. Please reject this request.");
//       }
//       const prev = await staffModel.findById(task.assignedTo).select("fullName employeeId").lean();
//       const fromText = prev ? `${prev.fullName} (${prev.employeeId || ""})` : "";
//       const label = (s) => `${s.fullName} (${s.employeeId || ""})`;
//       // Mudhal aal ku indha task ae pogum
//       task.assignedTo = ordered[0]._id;
//       task.history.push(hist(req, "Forward approved", { from: fromText, to: ordered.map(label).join(", "), note }));
//       await task.save();
//       // Matha per ku — adhe task oda copy (avangalukku thani assignment). Already irundhaa skip.
//       const skipped = [];
//       for (const s of ordered.slice(1)) {
//         // Occurrence task: indha oru thadavai mattum forward — avangalukku ovvoru vaaram / maasam varaadhu (assignment off la)
//         const occ = task.occurrence || null;
//         const asg = await assignmentModel.findOneAndUpdate(
//           { trip: task.trip || null, template: task.template, staff: s._id },
//           occ
//             ? { $setOnInsert: { trip: null, template: task.template, staff: s._id, variant: null, assignedBy: actorOf(req), active: false } }
//             : { $setOnInsert: { trip: task.trip || null, template: task.template, staff: s._id, variant: task.variant || null, assignedBy: actorOf(req) }, $set: { active: true } },
//           { upsert: true, new: true },
//         );
//         // Manual task: avangalukku munnaadi vera date la kuduthirundhaa (complete aanaalum) — adhu skip illa, thani task (round)
//         const theirs = await taskModel.find({ assignment: asg._id, trip: task.trip || null, occurrence: occ }).select("_id round status remindDates").lean();
//         if (theirs.some((d) => d.status !== "cancelled" && (occ || !["manual", "dynamic"].includes(task.kind) || (d.remindDates || [])[0] === (task.remindDates || [])[0]))) {
//           skipped.push(s.fullName);
//           continue;
//         }
//         const base = task.toObject();
//         ["_id", "createdAt", "updatedAt", "__v", "completedAt", "completedBy", "round"].forEach((k) => delete base[k]);
//         const spare = theirs.find((d) => d.status === "cancelled"); // delete aana pazhaya task irundhaa adhaiye
//         const roundNext = !occ && theirs.length && !spare ? { round: Math.max(0, ...theirs.map((d) => d.round || 0)) + 1 } : {};
//         await taskModel.findOneAndUpdate(
//           spare ? { _id: spare._id } : { assignment: asg._id, trip: task.trip || null, occurrence: occ, ...(roundNext.round ? roundNext : { round: { $exists: false } }) },
//           {
//             $set: {
//               ...base,
//               assignment: asg._id,
//               assignedTo: s._id,
//               status: "pending",
//               cancelReason: "",
//               history: [...(base.history || []), hist(req, "Forward approved", { from: fromText, to: label(s), note })],
//             },
//           },
//           { upsert: true },
//         );
//       }
//       return ok(res, { message: skipped.length ? `Request approved. ${skipped.join(", ")} already had this task.` : "Request approved." });
//     }
//     await task.save();
//     return ok(res, { message: "Request approved." });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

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
  tripTitle,
  remindDatesFor,
  ruleText,
  dayOf,
  isRepeat,
  occursOn,
  occurrencesBetween,
  nextOccurrence,
  rangeDays,
  dayGap,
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
// Reopen yaar pannadhu — andha staff thaane na "Self", illana login name (Admin / Tour Admin / admin staff peyar)
const reopenerName = (reo, assigneeId) =>
  !reo?.by ? "" : reo.by.type === "staff" && reo.by.id && String(reo.by.id) === String(assigneeId || "") ? "Self" : reo.by.name || "";

// ─── Linked tour status (tourModel: available / bookingClosed / tripCancelled) ───
const tourOf = (c) => c.tour || c.oldTour || null; // pazhaya tour link um
const toursFor = async (costings) => {
  const ids = [...new Set(costings.filter((c) => tourOf(c)).map((c) => String(tourOf(c))))];
  if (!ids.length) return new Map();
  const tours = await tourModel.find({ _id: { $in: ids } }).select("title available bookingClosed tripCancelled lastBookingDate").lean();
  return new Map(tours.map((t) => [String(t._id), t]));
};
//  Cancelled / Booking Closed / Available / Unavailable / Not linked (tour innum create aagala)
export const statusOf = (costing, tours) => {
  if (!tourOf(costing)) return "Not linked";
  const t = tours.get(String(tourOf(costing)));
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
const REPEAT_PAST_DAYS = 31; // Occurrence task: miss aana pazhaya thadavaigal — max 31 naal munnaadi varaikkum

// Pazhaya unique index {assignment, trip} → {assignment, trip, occurrence}. Data maaraadhu; index mattum.
// Mudhalla pudhusa create (pazhaya data ellaam unique dhaan), apram pazhaiyadha drop. Ore oru thadavai run aagum.
let taskIndexReady = null;
export const ensureTaskIndexes = () => {
  if (!taskIndexReady) {
    taskIndexReady = (async () => {
      const col = taskModel.collection;
      // Manual task marupadi pudhu date la (round) — pudhu index mudhalla, apram pazhaiyadhu drop (data thodaadhu)
      await col.createIndex({ assignment: 1, trip: 1, occurrence: 1, round: 1 }, { unique: true });
      const list = await col.indexes().catch(() => []);
      if (list.some((i) => i.name === "assignment_1_trip_1")) await col.dropIndex("assignment_1_trip_1");
      if (list.some((i) => i.name === "assignment_1_trip_1_occurrence_1")) await col.dropIndex("assignment_1_trip_1_occurrence_1");
    })().catch((e) => {
      taskIndexReady = null;
      console.error("Task index update failed:", e?.message || e);
    });
  }
  return taskIndexReady;
};

// Occurrence task — ore thadavai (date d) ku task document
const repeatDoc = (a, t, d) => ({
  template: t._id,
  variant: null,
  variantName: "",
  title: t.title,
  description: t.description || "",
  daysBefore: null,
  assignedTo: a.staff?._id || a.staff,
  status: "pending",
  history: [{ action: "Assigned", at: new Date(), by: a.assignedBy || {} }],
  tripCode: "",
  tripStartDate: "",
  vendorStartDate: "",
  baseOn: "trip",
  kind: "manual",
  repeatEvery: t.repeatEvery,
  remindDates: [d],
  dueDate: d,
});

// Occurrence task: indha aal oda from – to (assignment la) — illana task oda date (pazhaya data)
const effTpl = (a, t = a.template) => {
  const plain = t && typeof t.toObject === "function" ? t.toObject() : t;
  return a?.ownRange && plain ? { ...plain, manualDate: a.rangeFrom || plain.manualDate, manualEndDate: a.rangeTo || "" } : plain;
};
// Assign pannumbodhu task oda ippo ulla from – to va indha aal ku vechukko
const rangeSnap = (t) => ({ ownRange: true, rangeFrom: t.manualDate || "", rangeTo: t.manualEndDate || "" });

// Occurrence task: indha assignment ku inniku varaikkum ulla thadavaigal + adutha oru thadavai (staff ku munnaadiye theriyum)
const repeatOps = (a) => {
  const t = effTpl(a);
  const today = todayIST();
  let from = t.manualDate || today;
  const since = a.since || dayOf(a.createdAt || Date.now());
  if (since > from) from = since;
  if (t.resumedAt && dayOf(t.resumedAt) > from) from = dayOf(t.resumedAt);
  if (addDays(today, -REPEAT_PAST_DAYS) > from) from = addDays(today, -REPEAT_PAST_DAYS);
  const next = nextOccurrence(t, today); // inniku / apram vara mudhal thadavai (since adhukku apram na — innum onnum illa)
  let to = next || today;
  if (t.manualEndDate && to > t.manualEndDate) to = t.manualEndDate;
  return occurrencesBetween(t, from, to, 40).map((d) => ({
    updateOne: {
      filter: { assignment: a._id, trip: null, occurrence: d },
      update: { $setOnInsert: repeatDoc(a, t, d) },
      upsert: true,
    },
  }));
};

// Date (Mongo Date) → "YYYY-MM-DD" (IST)
const istDay = (d) => {
  if (!d) return "";
  const t = new Date(d).getTime();
  return Number.isNaN(t) ? "" : new Date(t + 330 * 60000).toISOString().slice(0, 10);
};

// Dynamic task: trip start date evvalavu nagarudho adhe alavu remind date um nagarum (admin edit / ETA approve aanadhu thavira)
const shiftDynamic = (t, prevStart, newStart, entry) => {
  const gap = prevStart && newStart ? dayGap(prevStart, newStart) : 0;
  if (!gap) return false;
  t.remindDates = (t.remindDates || []).map((d) => addDays(d, gap));
  t.dueDate = t.remindDates[t.remindDates.length - 1];
  t.history.push(entry);
  return true;
};

// Trip / vendor date maarina → adhu vechu count aagura pending tasks oda remind date um maarum (ETA approve / admin edit aanadhu thavira)
const redateTripTasks = async (trip, prevStart, prevVendor, by) => {
  const tripMoved = trip.tripStartDate !== prevStart;
  const vendorMoved = (trip.vendorStartDate || "") !== (prevVendor || "");
  if (!tripMoved && !vendorMoved) return;
  const tasks = await taskModel.find({ trip: trip._id, status: "pending", etaChanged: false }).populate("template");
  for (const t of tasks) {
    if (t.kind === "dynamic") {
      if (tripMoved && shiftDynamic(t, prevStart, trip.tripStartDate, { ...by, action: "Trip date changed", from: prevStart, to: trip.tripStartDate })) await t.save();
      continue;
    }
    if (!t.template || t.template.type === "manual") continue;
    const onVendor = (t.baseOn || t.template.baseOn) === "vendor";
    if (onVendor ? !vendorMoved : !tripMoved) continue;
    const remind = remindDatesFor({ ...t.template.toObject(), baseOn: onVendor ? "vendor" : "trip" }, trip.tripStartDate, trip.vendorStartDate);
    if (!remind.length) continue;
    t.remindDates = remind;
    t.dueDate = remind[remind.length - 1];
    t.history.push(
      onVendor
        ? { ...by, action: "Vendor date changed", from: prevVendor || "", to: trip.vendorStartDate || "" }
        : { ...by, action: "Trip date changed", from: prevStart, to: trip.tripStartDate },
    );
    await t.save();
  }
  await taskModel.updateMany({ trip: trip._id }, { $set: { tripStartDate: trip.tripStartDate, vendorStartDate: trip.vendorStartDate || "" } });
};

export const syncTasks = async ({ staffId, variantId, tripId } = {}) => {
  await ensureTaskIndexes();
  // Assign ellaam TRIP wise — ovvoru assignment ku oru task
  const aQuery = { active: true };
  if (staffId) aQuery.staff = staffId;
  if (variantId) aQuery.variant = variantId;
  if (tripId) aQuery.trip = tripId;
  const assignments = await assignmentModel.find(aQuery).populate("template").lean();
  const live = assignments.filter((a) => a.template && a.template.active && (a.trip || a.template.type === "manual"));
  if (!live.length) return 0;

  const tripIds = [...new Set(live.filter((a) => a.trip).map((a) => String(a.trip)))];
  const allTrips = await tripModel
    .find({ _id: { $in: tripIds }, $or: [{ tripStartDate: { $gte: addDays(todayIST(), -SYNC_PAST_DAYS) } }, { fromOldTour: true }] })
    .lean();
  // Linked tour cancel aanaa → andha trip oda pending tasks maraiyum; marupadi reopen aanaa thirumba varum
  const tours = await toursFor(allTrips);
  // Pazhaya tour la Trip Start Date maathirundhaa — link record + tasks date um maarum
  for (const t of allTrips.filter((x) => x.fromOldTour)) {
    const day = istDay(tours.get(String(t.oldTour))?.lastBookingDate);
    if (day && day !== t.tripStartDate) {
      const prev = t.tripStartDate;
      await tripModel.updateOne({ _id: t._id }, { $set: { tripStartDate: day } });
      t.tripStartDate = day;
      await redateTripTasks(t, prev, t.vendorStartDate || "", { action: "", at: new Date(), by: { type: "system", name: "System" } });
    }
  }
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
  const tripMap = new Map(allTrips.filter((t) => statusOf(t, tours) !== "Cancelled").map((t) => [String(t._id), t]));
  // Pazhaya tasks la vendor date illana / maarirundha — copy mattum (remind date thodaadhu)
  if (allTrips.length) {
    await taskModel.bulkWrite(
      allTrips.map((t) => ({
        updateMany: { filter: { trip: t._id, vendorStartDate: { $ne: t.vendorStartDate || "" } }, update: { $set: { vendorStartDate: t.vendorStartDate || "" } } },
      })),
      { ordered: false },
    );
  }

  // Occurrence task: Inactive aana staff ku (velaiya vittu poitaanga) pudhu thadavaigal varaadhu
  const repStaff = [...new Set(live.filter((a) => isRepeat(a.template)).map((a) => String(a.staff)))];
  const inactive = new Set(
    repStaff.length ? (await staffModel.find({ _id: { $in: repStaff }, status: "Inactive" }).select("_id").lean()).map((x) => String(x._id)) : [],
  );
  const ops = [];
  for (const a of live) {
    // Occurrence basis (ovvoru vaaram / maasam) — trip illa; ovvoru thadavaiyum thani task
    if (isRepeat(a.template)) {
      if (!a.trip && !inactive.has(String(a.staff))) ops.push(...repeatOps(a));
      continue;
    }
    // Trip illaadha manual task — trip details illaama
    const t = a.trip ? tripMap.get(String(a.trip)) : { _id: null, variantName: "", tripCode: "", tripStartDate: "", vendorStartDate: "" };
    if (!t) continue;
    const remind = remindDatesFor(a.template, t.tripStartDate, t.vendorStartDate);
    if (!remind.length) continue;
    ops.push({
      updateOne: {
        filter: { assignment: a._id, trip: t._id, occurrence: null },
        update: {
          $setOnInsert: {
            template: a.template._id,
            variant: a.variant,
            variantName: t.variantName || "",
            title: a.template.title,
            description: a.template.description || "",
            daysBefore: a.template.daysBefore,
            assignedTo: a.staff,
            status: "pending",
            history: [{ action: "Assigned", at: new Date(), by: a.assignedBy || {} }],
            tripCode: t.tripCode,
            tripStartDate: t.tripStartDate,
            vendorStartDate: t.vendorStartDate || "",
            baseOn: a.template.type === "manual" ? "trip" : a.template.baseOn || "trip",
            kind: a.template.type === "manual" ? "manual" : a.template.mode === "repeat" ? "repeat" : "once",
            remindDates: remind,
            dueDate: remind[remind.length - 1],
          },
        },
        upsert: true,
      },
    });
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
    const name = clip(req.body.name, 120).toUpperCase(); // tour name eppovum CAPITAL la save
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
      const name = clip(req.body.name, 120).toUpperCase(); // rename um CAPITAL la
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
      // Link aana tours title um pudhu peyar la ("NEP03 - NEW NAME DEC 2026")
      const linked = await tripModel.find({ variant: v._id, tour: { $ne: null } }).select("tour tripStartDate tripCode").lean();
      if (linked.length) {
        await tourModel.bulkWrite(
          linked.map((t) => ({
            updateOne: { filter: { _id: t.tour, costing: t._id }, update: { $set: { title: tripTitle(v.name, t.tripStartDate, t.tripCode) } } },
          })),
          { ordered: false },
        );
        await tripModel.bulkWrite(
          linked.map((t) => ({ updateOne: { filter: { _id: t._id }, update: { $set: { tourTitle: tripTitle(v.name, t.tripStartDate, t.tripCode) } } } })),
          { ordered: false },
        );
      }
    }
    return ok(res, { message: "Variant updated.", data: v });
  } catch (error) {
    if (error?.code === 11000) return fail(res, "This tour name or code already exists.");
    return oops(res, error);
  }
};

// Thappa create panna variant ah delete — costing / task edhuvum illana mattum
export const deleteVariant = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, "Variant not found.", 404);
    const v = await variantModel.findById(req.params.id).lean();
    if (!v) return fail(res, "Variant not found.", 404);
    const trips = await tripModel.countDocuments({ variant: v._id });
    if (trips) return fail(res, `"${v.name}" has ${trips} costing${trips === 1 ? "" : "s"}. It can't be deleted. Make it inactive instead.`);
    const tasks = await taskModel.countDocuments({ variant: v._id });
    if (tasks) return fail(res, `"${v.name}" has staff tasks. It can't be deleted. Make it inactive instead.`);
    await assignmentModel.deleteMany({ variant: v._id, trip: null }); // pazhaya variant-wise assignment irundhaa
    await variantModel.deleteOne({ _id: v._id });
    return ok(res, { message: `"${v.name}" deleted.` });
  } catch (error) {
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
const MANUAL_CODE = /^([A-Z]{1,6})(\d{1,4})?$/; // "AV012" / "NEP01" (type panna digits apdiye) or "AV" (→ 001)

const NO_TOUR = ["Not linked", "Tour deleted"];
const blockedMsg = (code) => `Create the tour for ${code} in Add Tour first. Then you can create the next costing.`;

const computeNextCode = async (variant, skip) => {
  if (!variant.code) return { needsManual: true };
  const trips = await tripModel.find({ variant: variant._id }).select("serial suffix tripCode tour manualCode codeDigits createdAt").sort({ createdAt: 1 }).lean();
  const tours = await toursFor(trips);
  const withStatus = trips.map((t) => ({ ...t, status: statusOf(t, tours) }));
  const n = nextTripNumber(withStatus, { skip });
  // Digits — mudhal (manual) costing la type pannadhu (NEP01 → 2). Pazhaya costing la field illana 3.
  const dg = (trips.find((t) => t.manualCode) || trips[0])?.codeDigits || 3;
  const normal = nextTripNumber(withStatus, { skip: false });
  const last = withStatus.length
    ? withStatus.slice().sort((a, b) => a.serial - b.serial || String(a.suffix).length - String(b.suffix).length || String(a.suffix).localeCompare(String(b.suffix))).pop()
    : null;
  return {
    needsManual: false,
    tripCode: formatTripCode(variant.code, n.serial, n.suffix, dg),
    serial: n.serial,
    suffix: n.suffix,
    digits: dg,
    normalCode: formatTripCode(variant.code, normal.serial, normal.suffix, dg),
    skipCode: formatTripCode(variant.code, nextTripNumber(withStatus, { skip: true }).serial, "", dg),
    lastTrip: last ? { tripCode: last.tripCode, status: last.status } : null,
    // Kadaisi trip ku innum tour create pannala → adutha code venaam
    blockedBy: last && NO_TOUR.includes(last.status) ? last.tripCode : "",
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
    const q = req.query.withOld === "1" ? {} : { fromOldTour: { $ne: true } }; // Tour Costing page la pazhaya tour link varaadhu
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
      const digits = m[2] ? m[2].length : 3; // NEP01 → 2 digit, apram NEP02, NEP03…
      if (serial < 1) return fail(res, "The trip number must be 1 or more.");
      const used = await variantModel.findOne({ code, _id: { $ne: variant._id } }).lean();
      if (used) return fail(res, `Code ${code} is already used for "${used.name}".`);
      const tripCode = formatTripCode(code, serial, "", digits);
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
        codeDigits: digits,
        createdBy: actorOf(req),
        history: [hist(req, "Created", { to: tripCode, note: "First trip code entered manually" })],
      });
      await syncTasks({ variantId: variant._id, tripId: trip._id });
      return ok(res, { message: `Costing ${trip.tripCode} created.`, data: trip });
    }

    // ── Apram: auto. Rendu per ore nerathula create pannaa duplicate code varaama — retry ──
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const next = await computeNextCode(variant, skip);
      if (next.blockedBy) return fail(res, blockedMsg(next.blockedBy));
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
          codeDigits: next.digits,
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
    if (trip?.fromOldTour) return fail(res, "This is an old tour. Change its date in the tour itself.");
    if (!trip) return fail(res, "Costing not found.", 404);
    const { tripStartDate, vendorStartDate } = req.body;
    const prevStart = trip.tripStartDate;
    const prevVendor = trip.vendorStartDate || "";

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

    // Trip / vendor date maarina → adhu vechu count aagura pending tasks oda remind date um maarum (ETA approve / admin edit aanadhu thavira)
    const tripMoved = trip.tripStartDate !== prevStart;
    const vendorMoved = (trip.vendorStartDate || "") !== prevVendor;
    if (tripMoved || vendorMoved) {
      const tasks = await taskModel.find({ trip: trip._id, status: "pending", etaChanged: false }).populate("template");
      for (const t of tasks) {
        if (t.kind === "dynamic") {
          if (tripMoved && shiftDynamic(t, prevStart, trip.tripStartDate, hist(req, "Trip date changed", { from: prevStart, to: trip.tripStartDate }))) await t.save();
          continue;
        }
        if (!t.template || t.template.type === "manual") continue;
        const onVendor = (t.baseOn || t.template.baseOn) === "vendor";
        if (onVendor ? !vendorMoved : !tripMoved) continue;
        const remind = remindDatesFor({ ...t.template.toObject(), baseOn: onVendor ? "vendor" : "trip" }, trip.tripStartDate, trip.vendorStartDate);
        if (!remind.length) continue; // vendor date eduthutaa pazhaya date apdiye
        t.remindDates = remind;
        t.dueDate = remind[remind.length - 1];
        t.history.push(
          onVendor
            ? hist(req, "Vendor date changed", { from: prevVendor, to: trip.vendorStartDate || "" })
            : hist(req, "Trip date changed", { from: prevStart, to: trip.tripStartDate }),
        );
        await t.save();
      }
      await taskModel.updateMany({ trip: trip._id }, { $set: { tripStartDate: trip.tripStartDate, vendorStartDate: trip.vendorStartDate || "" } });
    }
    if (tripMoved) {
      // Link aana tour la um "Trip Start Date" (tourModel.lastBookingDate) update — adhu mattum
      // Title um ("AV012 - AGRA VARANASI FEB 2027") month maarinaa maarum
      if (trip.tour)
        await tourModel.updateOne(
          { _id: trip.tour, costing: trip._id },
          { $set: { lastBookingDate: new Date(trip.tripStartDate), title: tripTitle(trip.variantName, trip.tripStartDate, trip.tripCode) } },
        );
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
  // "occurrence" = Occurrence basis → DB la type "manual" + repeatEvery (matha manual task maadhiriye trip illaama assign)
  const occ = body.type === "occurrence" || (body.type === "manual" && ["week", "month"].includes(body.repeatEvery));
  const type = occ || body.type === "manual" ? "manual" : body.type === "auto" ? "auto" : body.type === "dynamic" ? "dynamic" : "";
  if (!title) return { error: "Please enter the task title." };
  if (!type) return { error: "Please choose the task type." };
  const noRepeat = { repeatEvery: "", repeatWeekdays: [], repeatMonthDays: [] };
  // Default employees (automatic / manual / dynamic) — occurrence ku Assign la dhaan employee select
  const defaultStaff = occ ? [] : [...new Set((Array.isArray(body.defaultStaff) ? body.defaultStaff : []).map((x) => String(x?._id || x)).filter(isId))].slice(0, 50);
  // Dynamic — title + employees mattum. Date Assign la (ovvoru trip ku thani from – to).
  if (type === "dynamic") return { data: { title, description, type, mode: "", baseOn: "trip", daysBefore: null, manualDate: undefined, manualEndDate: undefined, manualWeekdays: [], ...noRepeat, defaultStaff } };
  if (occ) {
    const every = body.repeatEvery === "month" ? "month" : body.repeatEvery === "week" ? "week" : "";
    if (!every) return { error: "Please choose every week or every month." };
    const pick = (list, lo, hi) => [...new Set((Array.isArray(list) ? list : []).map(Number).filter((n) => Number.isInteger(n) && n >= lo && n <= hi))].sort((a, b) => a - b);
    const repeatWeekdays = every === "week" ? pick(body.repeatWeekdays, 0, 6) : [];
    const repeatMonthDays = every === "month" ? pick(body.repeatMonthDays, 1, 31) : [];
    if (every === "week" && !repeatWeekdays.length) return { error: "Please pick at least one day of the week." };
    if (every === "month" && !repeatMonthDays.length) return { error: "Please pick at least one date of the month." };
    if (!isDay(body.manualDate)) return { error: "Please select the start date." };
    const end = body.manualEndDate ? String(body.manualEndDate) : "";
    if (end && !isDay(end)) return { error: "Please select a valid end date." };
    if (end && end < body.manualDate) return { error: "End date must be on or after the start date." };
    const data = { title, description, type, mode: "", daysBefore: null, manualDate: body.manualDate, manualEndDate: end, manualWeekdays: [], repeatEvery: every, repeatWeekdays, repeatMonthDays, defaultStaff };
    if (!nextOccurrence(data, body.manualDate)) return { error: "None of the picked days fall between the start and end dates." };
    return { data };
  }
  if (type === "manual") {
    if (!isDay(body.manualDate)) return { error: "Please select the from date." };
    const end = body.manualEndDate ? String(body.manualEndDate) : "";
    if (end && !isDay(end)) return { error: "Please select a valid to date." };
    if (end && end < body.manualDate) return { error: "To date must be on or after the from date." };
    const realEnd = end && end !== body.manualDate ? end : "";
    // Kizhamai (eg. ovvoru Friday) — from–to irundhaa mattum
    const weekdays = realEnd && Array.isArray(body.manualWeekdays)
      ? [...new Set(body.manualWeekdays.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))]
      : [];
    if (!weekdays.length && realEnd && addDays(body.manualDate, 61) < realEnd) return { error: "For every-day reminders, from and to dates can be at most 62 days apart. Pick days of the week for a longer range." };
    if (weekdays.length && addDays(body.manualDate, 366) < realEnd) return { error: "From and to dates can be at most 1 year apart." };
    const data = { title, description, type, mode: "", daysBefore: null, manualDate: body.manualDate, manualEndDate: realEnd, manualWeekdays: weekdays, ...noRepeat, defaultStaff };
    if (!remindDatesFor(data).length) return { error: "None of the selected days fall between the from and to dates." };
    return { data };
  }
  const mode = body.mode === "repeat" ? "repeat" : "once";
  const baseOn = body.baseOn === "vendor" ? "vendor" : "trip";
  const days = Number(body.daysBefore);
  if (!Number.isInteger(days) || days < 0 || days > 365) return { error: `Days before ${baseOn} start must be a whole number from 0 to 365.` };
  return { data: { title, description, type, mode, baseOn, daysBefore: days, manualDate: undefined, manualEndDate: undefined, manualWeekdays: [], ...noRepeat, defaultStaff } };
};

export const listTemplates = async (req, res) => {
  try {
    const q = req.query.all === "1" ? { deletedAt: null } : { active: true, deletedAt: null };
    const list = await taskTemplateModel.find(q).sort({ type: 1, daysBefore: -1, title: 1 }).lean();
    // Adutha remind date (inniku / apram) — endha trip ku
    const today = todayIST();
    const next = await taskModel.aggregate([
      { $match: { template: { $in: list.map((t) => t._id) }, status: "pending" } },
      { $unwind: "$remindDates" },
      { $match: { remindDates: { $gte: today } } },
      { $sort: { remindDates: 1 } },
      { $group: { _id: "$template", date: { $first: "$remindDates" }, tripCode: { $first: "$tripCode" } } },
    ]);
    const nMap = new Map(next.map((n) => [String(n._id), n]));
    // Default employees peyar + occurrence task ippo yaarukku pogudhu (trip illaadha active assignments)
    const occIds = list.filter((t) => isRepeat(t)).map((t) => t._id);
    const occAsg = occIds.length ? await assignmentModel.find({ template: { $in: occIds }, trip: null, active: true }).select("template staff ownRange rangeFrom rangeTo").lean() : [];
    const staffIdsAll = [...new Set([...list.flatMap((t) => (t.defaultStaff || []).map(String)), ...occAsg.map((a) => String(a.staff))])];
    const people = staffIdsAll.length ? await staffModel.find({ _id: { $in: staffIdsAll } }).select("fullName employeeId designation status").lean() : [];
    const pMap = new Map(people.map((p) => [String(p._id), { ...staffLite(p), inactive: p.status === "Inactive" }]));
    return ok(res, {
      data: list.map((t) => {
        const n = nMap.get(String(t._id));
        const defaultStaff = (t.defaultStaff || []).map(String).filter((id) => pMap.has(id));
        return {
          ...t,
          rule: ruleText(t),
          nextDate: n?.date || "",
          nextTripCode: n?.tripCode || "",
          defaultStaff,
          defaultStaffList: defaultStaff.map((id) => pMap.get(id)),
          // Occurrence — yaarukku + avanga from – to (task la ulla date la irundhu vera na)
          givenTo: isRepeat(t)
            ? occAsg
                .filter((a) => String(a.template) === String(t._id) && pMap.has(String(a.staff)))
                .map((a) => ({ ...pMap.get(String(a.staff)), from: a.ownRange ? a.rangeFrom : t.manualDate || "", to: a.ownRange ? a.rangeTo : t.manualEndDate || "" }))
            : [],
        };
      }),
    });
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

// Delete task type. GET /templates/:id/usage → counts mattum (confirm box ku).
//  • Staff task edhuvum illana → full ah delete (template + assignments)
//  • Irundhaa → list la irundhu maraiyum; innum mudikkaadha tasks staff list la irundhu pogum;
//    complete aanadhu history ku apdiye irukkum (Employee Performance la theriyum)
export const deleteTemplate = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, "Task not found.", 404);
    const t = await taskTemplateModel.findOne({ _id: req.params.id, deletedAt: null });
    if (!t) return fail(res, "Task not found.", 404);
    const [pending, completed, trips] = await Promise.all([
      taskModel.countDocuments({ template: t._id, status: "pending" }),
      taskModel.countDocuments({ template: t._id, status: "completed" }),
      assignmentModel.distinct("trip", { template: t._id, active: true }),
    ]);
    if (req.method === "GET") return ok(res, { data: { title: t.title, pending, completed, trips: trips.filter(Boolean).length } });
    const any = await taskModel.exists({ template: t._id });
    if (!any) {
      await assignmentModel.deleteMany({ template: t._id });
      await taskTemplateModel.deleteOne({ _id: t._id });
      return ok(res, { message: `"${t.title}" deleted.` });
    }
    t.active = false;
    t.deletedAt = new Date();
    await t.save();
    await assignmentModel.updateMany({ template: t._id, active: true }, { $set: { active: false } });
    await taskModel.updateMany(
      { template: t._id, status: "pending" },
      { $set: { status: "cancelled", cancelReason: "admin" }, $push: { history: hist(req, "Task type deleted") } },
    );
    return ok(res, { message: `"${t.title}" deleted.${pending ? ` ${pending} task${pending === 1 ? "" : "s"} not yet completed by staff removed from their My Tasks.` : ""}` });
  } catch (error) {
    return oops(res, error);
  }
};

// Edit: ini varra pudhu tasks ku mattum. Already create aana staff tasks maaraadhu.
export const updateTemplate = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, "Task not found.", 404);
    const t = await taskTemplateModel.findById(req.params.id);
    if (!t || t.deletedAt) return fail(res, "Task not found.", 404);
    const wasOn = t.active;
    if (req.body.active !== undefined && Object.keys(req.body).length === 1) {
      t.active = !!req.body.active;
    } else {
      const { error, data } = readTemplateBody({ ...t.toObject(), ...req.body });
      if (error) return fail(res, error);
      // Occurrence from – to maarudhu na — already assign aanavangalukku pazhaya date ah avanga assignment la vechudu (avangalukku maaraadhu)
      if (isRepeat(t) && ((t.manualDate || "") !== (data.manualDate || "") || (t.manualEndDate || "") !== (data.manualEndDate || ""))) {
        await assignmentModel.updateMany({ template: t._id, ownRange: { $ne: true } }, { $set: rangeSnap(t) });
      }
      Object.assign(t, data);
      if (req.body.active !== undefined) t.active = !!req.body.active;
    }
    // Occurrence task: off la irundhu on pannaa — off la irundha naatkalukku pazhaya task varaadhu
    if (!wasOn && t.active) t.resumedAt = new Date();
    await t.save();
    // Occurrence days maathunaa — inniku / apram ulla, pudhu rule la illaadha pending tasks pogum (pudhu rule padi thirumba varum)
    const future = await taskModel.find({ template: t._id, status: "pending", occurrence: { $gte: todayIST() } }).select("_id occurrence etaChanged assignment").lean();
    const futAsg = future.length ? new Map((await assignmentModel.find({ _id: { $in: [...new Set(future.map((x) => String(x.assignment)))] } }).lean()).map((a) => [String(a._id), a])) : new Map();
    const stale = future.filter((x) => !x.etaChanged && !occursOn(effTpl(futAsg.get(String(x.assignment)), t), x.occurrence)).map((x) => x._id);
    if (stale.length) {
      await taskModel.updateMany({ _id: { $in: stale } }, { $set: { status: "cancelled", cancelReason: "admin" }, $push: { history: hist(req, "Task days changed") } });
    }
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
    if (isId(req.query.tripId)) q.trip = req.query.tripId;
    if (req.query.tripId === "none") q.trip = null;
    const list = await assignmentModel
      .find(q)
      .populate("template", "title type mode baseOn daysBefore manualDate manualEndDate manualWeekdays repeatEvery repeatWeekdays repeatMonthDays active")
      .populate("staff", "fullName employeeId designation status")
      .populate("variant", "name code")
      .sort({ createdAt: -1 })
      .lean();
    // Manual task: indha aal ku ennenna date la already kuduthirukku (Assign preview la — adhe date na "Already", pudhu date na pudhu task)
    const manIds = list.filter((a) => a.template && ((a.template.type === "manual" && !isRepeat(a.template)) || a.template.type === "dynamic")).map((a) => a._id);
    const startsOf = new Map();
    if (manIds.length) {
      const ts = await taskModel.find({ assignment: { $in: manIds }, occurrence: null, status: { $ne: "cancelled" } }).select("assignment remindDates").lean();
      ts.forEach((x) => {
        const k = String(x.assignment);
        if (!startsOf.has(k)) startsOf.set(k, []);
        if (x.remindDates?.[0]) startsOf.get(k).push(x.remindDates[0]);
      });
    }
    return ok(res, {
      data: list
        .filter((a) => a.template && a.staff)
        .map((a) => ({ ...a, template: { ...a.template, rule: ruleText(a.template) }, staff: staffLite(a.staff), ...(manIds.length && startsOf.has(String(a._id)) ? { starts: startsOf.get(String(a._id)) } : {}) })),
    });
  } catch (error) {
    return oops(res, error);
  }
};

// Oru trip (illa trip illaama) ku assign — { error, code } illana { message, created }
const assignCore = async (req, body) => {
  {
    const { tripId } = body;
    const templateIds = [...new Set((body.templateIds || []).filter(isId).map(String))];
    const staffIds = [...new Set((body.staffIds || []).filter(isId).map(String))];
    if (tripId && !isId(tripId)) return { error: "Trip not found.", code: 404 };
    if (!templateIds.length) return { error: "Please tick at least one task." };
    const [trip, allTemplates] = await Promise.all([
      tripId ? tripModel.findById(tripId).lean() : null,
      taskTemplateModel.find({ _id: { $in: templateIds }, active: true }).select("_id title description type repeatEvery defaultStaff manualDate manualEndDate manualWeekdays").lean(),
    ]);
    if (tripId && !trip) return { error: "Trip not found.", code: 404 };
    // Trip illana manual tasks mattum (automatic ku trip date venum)
    // Occurrence tasks (ovvoru vaaram / maasam) trip illaama mattum
    const templates = trip ? allTemplates.filter((t) => !isRepeat(t)) : allTemplates.filter((t) => t.type === "manual");
    if (!trip && allTemplates.length && !templates.length) return { error: "Automatic and dynamic tasks need a trip. Please select the trip, or tick only manual tasks." };
    if (trip && allTemplates.length && !templates.length) return { error: "Occurrence tasks are given without a trip. Choose \"No trip\" to give them." };
    if (!templates.length) return { error: "Selected tasks are not available." };

    // Yaarukku (ovvoru task um): perTask (Assign row la select pannadhu) → task la set panna default employees → Assign la select panna employees
    const perTask = body.perTask && typeof body.perTask === "object" ? body.perTask : {};
    const perOf = (t) => [...new Set((Array.isArray(perTask[String(t._id)]) ? perTask[String(t._id)] : []).map(String).filter(isId))];
    const wanted = [...new Set([...staffIds, ...templates.flatMap((t) => [...perOf(t), ...(t.defaultStaff || []).map(String)])])];
    const activeStaff = new Set(
      (await staffModel.find({ _id: { $in: wanted }, status: { $ne: "Inactive" } }).select("_id").lean()).map((s) => String(s._id)),
    );
    const picked = staffIds.filter((id) => activeStaff.has(id));
    const pairs = []; // [template, staffId]
    const noOne = [];
    templates.forEach((t) => {
      const per = perOf(t).filter((id) => activeStaff.has(id));
      const defs = (t.defaultStaff || []).map(String).filter((id) => activeStaff.has(id));
      const who = per.length ? per : defs.length ? defs : picked;
      if (!who.length) noOne.push(t.title);
      who.forEach((sid) => pairs.push([t, sid]));
    });
    if (noOne.length) {
      if (staffIds.length && !picked.length) return { error: "Selected employees are not active." };
      return { error: `Please select the employee for: ${noOne.join(", ")}.` };
    }
    const staffUsed = [...new Set(pairs.map((p) => p[1]))];

    // Dynamic: indha trip ku from – to (Assign la kuduthadhu). Key = trip id, pazhaya tour na "old:<tourId>" um.
    const dynRange = {};
    const dynT = templates.filter((t) => t.type === "dynamic");
    if (dynT.length) {
      const all = body.dynDates && typeof body.dynDates === "object" ? body.dynDates : {};
      const keys = [String(trip._id), trip.fromOldTour && trip.oldTour ? `old:${trip.oldTour}` : ""].filter(Boolean);
      for (const t of dynT) {
        const per = all[String(t._id)] || {};
        const got = keys.map((k) => per[k]).find(Boolean) || {};
        const from = String(got.from || "");
        const to = got.to && got.to !== from ? String(got.to) : "";
        if (!isDay(from)) return { error: `Please select the from date for ${t.title} (${trip.tripCode}).` };
        if (to && !isDay(to)) return { error: `Please select a valid to date for ${t.title} (${trip.tripCode}).` };
        if (to && to < from) return { error: `To date must be on or after the from date for ${t.title} (${trip.tripCode}).` };
        if (to && addDays(from, 61) < to) return { error: `From and to dates can be at most 62 days apart for ${t.title} (${trip.tripCode}).` };
        dynRange[String(t._id)] = rangeDays(from, to);
      }
    }

    const by = actorOf(req);
    const tripKey = trip ? trip._id : null;
    // Pudhusaa / marupadi assign aagura assignment ku "since" = inniku (occurrence task pazhaya thadavaigal varaama)
    const before = await assignmentModel
      .find({ trip: tripKey, template: { $in: templates.map((t) => t._id) }, staff: { $in: staffUsed } })
      .select("_id template staff active")
      .lean();
    const liveKey = new Set(before.filter((a) => a.active).map((a) => `${a.template}:${a.staff}`));
    const ops = pairs.map(([t, sid]) => ({
      updateOne: {
        filter: { trip: tripKey, template: t._id, staff: sid },
        update: { $set: { active: true, assignedBy: by, variant: trip ? trip.variant : null, ...(liveKey.has(`${t._id}:${sid}`) ? {} : { since: todayIST(), ...(isRepeat(t) ? rangeSnap(t) : {}) }) } },
        upsert: true,
      },
    }));
    await assignmentModel.bulkWrite(ops, { ordered: false });
    // Munnaadi remove panni marupadi assign pannaa — andha pazhaya tasks thirumba varum
    const pairKey = new Set(pairs.map(([t, sid]) => `${t._id}:${sid}`));
    const asgIds = (
      await assignmentModel.find({ trip: tripKey, template: { $in: templates.map((t) => t._id) }, staff: { $in: staffUsed } }).select("_id template staff").lean()
    )
      .filter((a) => pairKey.has(`${a.template}:${a.staff}`))
      .map((a) => a._id);
    await taskModel.updateMany(
      { assignment: { $in: asgIds }, status: "cancelled", cancelReason: "assignment" },
      { $set: { status: "pending", cancelReason: "" }, $push: { history: hist(req, "Assigned again") } },
    );
    const created = await syncTasks(trip ? { tripId: trip._id } : { staffId: { $in: staffUsed } });
    const again = await manualAgain(req, trip, pairs, asgIds, dynRange);
    const skipped = allTemplates.length - templates.length;
    return {
      message: `Assigned ${templates.length} task(s) to ${staffUsed.length} employee(s)${trip ? ` for ${trip.tripCode}` : ""}.${skipped ? (trip ? ` ${skipped} occurrence task(s) skipped (given without a trip).` : ` ${skipped} automatic or dynamic task(s) skipped (need a trip).`) : ""}`,
      created: created + again,
    };
  }
};

// Manual task — adhe aal ku munnaadiye kuduthirundhaa (complete aanaalum) task la ippo ulla PUDHU date la innoru task.
// Dynamic task — Assign la kudutha date la (mudhal thadavai um ingae dhaan create; syncTasks ku date theriyaadhu).
// Adhe date la already irundhaa — thirumba varaadhu. Manual mudhal thadavai — syncTasks create pannum (idhu thodaadhu).
const manualAgain = async (req, trip, pairs, asgIds, dynRange = {}) => {
  const manual = pairs.filter(([t]) => (t.type === "manual" && !isRepeat(t)) || (t.type === "dynamic" && trip));
  if (!manual.length || !asgIds.length) return 0;
  if (trip && statusOf(trip, await toursFor([trip])) === "Cancelled") return 0;
  const asgs = await assignmentModel.find({ _id: { $in: asgIds } }).select("_id template staff variant assignedBy").lean();
  const asgOf = new Map(asgs.map((a) => [`${a.template}:${a.staff}`, a]));
  let made = 0;
  for (const [t, sid] of manual) {
    const a = asgOf.get(`${t._id}:${sid}`);
    if (!a) continue;
    const dyn = t.type === "dynamic";
    const remind = dyn ? dynRange[String(t._id)] || [] : remindDatesFor(t, trip?.tripStartDate, trip?.vendorStartDate);
    if (!remind.length) continue;
    const docs = await taskModel.find({ assignment: a._id, trip: trip ? trip._id : null, occurrence: null }).select("round status remindDates").lean();
    if (!docs.length && !dyn) continue; // manual mudhal task — syncTasks
    if (docs.some((d) => d.status !== "cancelled" && (d.remindDates || [])[0] === remind[0])) continue; // adhe date already
    const round = docs.length ? Math.max(0, ...docs.map((d) => d.round || 0)) + 1 : undefined;
    try {
      await taskModel.create({
        assignment: a._id,
        template: t._id,
        variant: a.variant || null,
        variantName: trip?.variantName || "",
        trip: trip ? trip._id : null,
        tripCode: trip?.tripCode || "",
        tripStartDate: trip?.tripStartDate || "",
        vendorStartDate: trip?.vendorStartDate || "",
        baseOn: "trip",
        title: t.title,
        description: t.description || "",
        kind: dyn ? "dynamic" : "manual",
        daysBefore: null,
        remindDates: remind,
        dueDate: remind[remind.length - 1],
        occurrence: null,
        ...(round ? { round } : {}),
        assignedTo: sid,
        status: "pending",
        history: [round ? hist(req, "Assigned", { note: "Given again for a new date" }) : { action: "Assigned", at: new Date(), by: a.assignedBy || {} }],
      });
      made += 1;
    } catch (e) {
      if (e?.code !== 11000) throw e; // rendu click orey neram — onnu mattum
    }
  }
  return made;
};


// ════════════════════════════════════════════════════════════════
//  PAZHAYA TOURS — Tour Costing ku munnaadi Add Tour la create pannadhu (costing illa)
//  Available / Booking Closed / Sold out (Cancelled illa — review ku sold out um venum). Assign pannumbodhu maraivaana link record.
// ════════════════════════════════════════════════════════════════
const oldTourQuery = async () => {
  const linkedReal = await tripModel.distinct("tour", { tour: { $ne: null } });
  return {
    _id: { $nin: linkedReal },
    $or: [{ costing: null }, { costing: { $exists: false } }],
    tripCancelled: { $ne: true },
  };
};

// GET /old-tours — Assign tab trip list la
export const listOldTours = async (req, res) => {
  try {
    const tours = await tourModel.find(await oldTourQuery()).select("title batch lastBookingDate bookingClosed available").sort({ lastBookingDate: -1 }).limit(1000).lean();
    const links = tours.length ? await tripModel.find({ fromOldTour: true, oldTour: { $in: tours.map((t) => t._id) } }).select("_id oldTour tripCode").lean() : [];
    const lMap = new Map(links.map((l) => [String(l.oldTour), l]));
    return ok(res, {
      data: tours
        .map((t) => ({
          _id: t._id,
          title: t.title || "",
          batch: t.batch || "",
          tripStartDate: istDay(t.lastBookingDate),
          bookingClosed: !!t.bookingClosed,
          soldOut: t.available === false,
          linkId: lMap.get(String(t._id))?._id || null,
          tripCode: lMap.get(String(t._id))?.tripCode || "",
        }))
        .filter((t) => t.tripStartDate),
    });
  } catch (error) {
    return oops(res, error);
  }
};

// Pazhaya tours ku link record (illana create) → costing ids
const ensureOldTourLinks = async (tourIds, req) => {
  const ids = [...new Set(tourIds.map(String))];
  if (ids.some((id) => !isId(id))) return { error: "Tour not found." };
  const tours = await tourModel.find({ ...(await oldTourQuery()), _id: { $in: ids } }).select("title lastBookingDate").lean();
  // linkedReal filter `_id: $nin` override aagidum — adhanaala thirumba check
  const realLinked = new Set((await tripModel.distinct("tour", { tour: { $in: ids } })).map(String));
  const ok2 = tours.filter((t) => !realLinked.has(String(t._id)) && istDay(t.lastBookingDate));
  if (ok2.length !== ids.length) return { error: "Some selected tours are cancelled or not found. Please refresh and select again." };
  const out = [];
  for (const t of ok2) {
    let link = await tripModel.findOne({ fromOldTour: true, oldTour: t._id }).select("_id").lean();
    if (!link) {
      const base = `OLD-${String(t._id).slice(-5).toUpperCase()}`;
      let code = base;
      for (let i = 6; await tripModel.exists({ tripCode: code }); i += 1) code = `OLD-${String(t._id).slice(-i).toUpperCase()}`;
      try {
        link = await tripModel.create({
          fromOldTour: true,
          oldTour: t._id,
          variant: null,
          variantName: t.title || "",
          tourTitle: t.title || "",
          tripCode: code,
          tripStartDate: istDay(t.lastBookingDate),
          createdBy: actorOf(req),
          history: [hist(req, "Old tour linked for tasks")],
        });
      } catch (e) {
        if (e?.code !== 11000) throw e;
        link = await tripModel.findOne({ fromOldTour: true, oldTour: t._id }).select("_id").lean(); // rendu per ore nerathula
      }
    }
    out.push(String(link._id));
  }
  return { ids: out };
};

// POST /assignments — tripId (oru trip) / tripIds (pala trips) / oldTourIds (pazhaya tours) — ovvonnukkum thani thani; illana trip illaama
export const assignTasks = async (req, res) => {
  try {
    let many = Array.isArray(req.body.tripIds) ? [...new Set(req.body.tripIds.map(String))] : req.body.tripId ? [String(req.body.tripId)] : [];
    const oldIds = Array.isArray(req.body.oldTourIds) ? req.body.oldTourIds : [];
    if (oldIds.length) {
      const r = await ensureOldTourLinks(oldIds, req);
      if (r.error) return fail(res, r.error);
      many = [...new Set([...many, ...r.ids])];
    }
    if (many.length <= 1) {
      const r = await assignCore(req, { ...req.body, tripId: many[0] || "" });
      return r.error ? fail(res, r.error, r.code || 400) : ok(res, r);
    }
    if (many.some((id) => !isId(id))) return fail(res, "Trip not found.", 404);
    const trips = await tripModel.find({ _id: { $in: many } }).select("_id tripCode").lean();
    if (trips.length !== many.length) return fail(res, "Trip not found.", 404);
    const done = [];
    const failed = [];
    const errs = new Set();
    let created = 0;
    for (const t of trips) {
      const r = await assignCore(req, { ...req.body, tripId: String(t._id) });
      if (r.error) {
        failed.push(`${t.tripCode}: ${r.error}`);
        errs.add(r.error);
      }
      else {
        done.push(t.tripCode);
        created += Number(r.created) || 0;
      }
    }
    if (!done.length) return fail(res, errs.size === 1 ? [...errs][0] : failed.join(" "));
    return ok(res, {
      message: `Assigned for ${done.length} trip${done.length === 1 ? "" : "s"} (${done.join(", ")}).${failed.length ? ` Not done: ${failed.join(" ")}` : ""}`,
      created,
    });
  } catch (error) {
    return oops(res, error);
  }
};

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

// Admin ku — occurrence task oda varappogum thadavaigal (staff ku innum create aagala; adutha thadavai mudinjadhum varum).
// End date irundhaa adhu varaikkum, illana 1 year varaikkum (oru assignment ku max 62).
const upcomingOccurrences = async (query = {}) => {
  const aq = { active: true, trip: null };
  if (isId(query.staffId)) aq.staff = query.staffId;
  const asgs = (await assignmentModel.find(aq).populate("template").populate("staff", "fullName employeeId status").lean()).filter(
    (a) => a.template && a.template.active && !a.template.deletedAt && isRepeat(a.template) && a.staff && a.staff.status !== "Inactive",
  );
  if (!asgs.length) return [];
  const have = await taskModel.find({ assignment: { $in: asgs.map((a) => a._id) }, occurrence: { $ne: null } }).select("assignment occurrence").lean();
  const haveKey = new Set(have.map((x) => `${x.assignment}:${x.occurrence}`));
  // Matha aal ku move / forward aana thadavaigal um — adhe template + date already irundhaa kaattaadhe
  const tplHave = await taskModel.find({ template: { $in: asgs.map((a) => a.template._id) }, occurrence: { $ne: null }, status: { $ne: "cancelled" } }).select("template occurrence assignedTo").lean();
  const tplKey = new Set(tplHave.map((x) => `${x.template}:${x.assignedTo}:${x.occurrence}`));
  const today = todayIST();
  const out = [];
  for (const a of asgs) {
    const t = effTpl(a); // indha aal oda from – to
    let from = addDays(today, 1);
    if (t.manualDate && t.manualDate > from) from = t.manualDate;
    if (a.since && a.since > from) from = a.since;
    const end = t.manualEndDate || addDays(today, 365);
    occurrencesBetween(t, from, end, 62).forEach((d) => {
      if (haveKey.has(`${a._id}:${d}`) || tplKey.has(`${t._id}:${a.staff._id}:${d}`)) return;
      out.push({ _id: `up:${a._id}:${d}`, assignment: a._id, upcoming: true, occurrence: d, remindDates: [d], dueDate: d, title: t.title, repeatEvery: t.repeatEvery, kind: "manual", template: t._id, hasEnd: !!t.manualEndDate, assignedTo: staffLite(a.staff), status: "upcoming" });
    });
  }
  return out;
};

// Admin: "Upcoming" date ah Edit / Delete panna — andha date ku task ippove create (staff ku andha date vara varaikkum theriyaadhu)
export const openUpcomingTask = async (req, res) => {
  try {
    const { assignmentId, occurrence } = req.body || {};
    if (!isId(assignmentId) || !isDay(occurrence)) return fail(res, "Task not found.", 404);
    const a = await assignmentModel.findById(assignmentId).populate("template").lean();
    if (!a || !a.active || !a.template || !isRepeat(a.template) || !occursOn(effTpl(a), occurrence)) return fail(res, "This date is not part of the task.", 404);
    await ensureTaskIndexes();
    const task = await taskModel
      .findOneAndUpdate({ assignment: a._id, trip: null, occurrence }, { $setOnInsert: repeatDoc(a, a.template, occurrence) }, { upsert: true, new: true })
      .populate("assignedTo", "fullName employeeId")
      .lean();
    const { history, ...t } = task;
    return ok(res, { data: { ...t, assignedTo: staffLite(t.assignedTo) } });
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
    // Trip cancel aanaa andha tasks um kaattanum ("Trip cancelled" nu) — admin delete pannadhu illa
    else q.$or = [{ status: { $in: ["pending", "completed"] } }, { status: "cancelled", cancelReason: "trip" }];
    if (isDay(req.query.from)) q.dueDate = { ...(q.dueDate || {}), $gte: req.query.from };
    if (isDay(req.query.to)) q.dueDate = { ...(q.dueDate || {}), $lte: req.query.to };
    const list = await taskModel.find(q).populate("assignedTo", "fullName employeeId").sort({ dueDate: 1 }).limit(3000).lean();
    const upcoming = await upcomingOccurrences(req.query);
    return ok(res, {
      upcoming,
      data: list.map(({ history = [], ...t }) => {
        // Completed la irundhu Reopen pannadhu — admin ku "Reopened" + yaar (login name)
        const reo = t.status === "pending" ? [...history].reverse().find((h) => h.action === "Reopened") : null;
        return {
          ...t,
          assignedTo: staffLite(t.assignedTo),
          // "ETA changed" — staff ETA request approve aanaa mattum (admin Edit la date maathunaa illa)
          etaChanged: history.some((h) => h.action === "ETA approved"),
          // Admin All staff tasks la date maathunadhu (eg. Sunday vilundhaa) — "Date changed" nu thani (ETA illa)
          dateChanged: !!t.etaChanged && !history.some((h) => h.action === "ETA approved"),
          reopenedAt: reo?.at || null,
          reopenedBy: reopenerName(reo, t.assignedTo?._id || t.assignedTo),
        };
      }),
      today: todayIST(),
    });
  } catch (error) {
    return oops(res, error);
  }
};

// ════════════════════════════════════════════════════════════════
//  TASK ANALYTICS — Employee Performance page "Tasks" tab
//  GET /analytics?staffId=&from=&to=
//    tasks    : assign aana ellaa task (pending / completed / trip cancel) + state (uncompleted / pending / completed)
//    requests : ETA / Forward requests (pending / approved / rejected / withdrawn)
//    templates: create panna task types (yaar, eppo)
//  Date (from–to): task → remind date (first remind date / due date range la irundhaa); request → ketta naal
// ════════════════════════════════════════════════════════════════
export const taskAnalytics = async (req, res) => {
  try {
    await syncTasks({});
    const today = todayIST();
    const from = isDay(req.query.from) ? req.query.from : "";
    const to = isDay(req.query.to) ? req.query.to : "";
    const sid = isId(req.query.staffId) ? new mongoose.Types.ObjectId(String(req.query.staffId)) : null;

    // ── Tasks ──
    const tq = { $or: [{ status: { $in: ["pending", "completed"] } }, { status: "cancelled", cancelReason: "trip" }] };
    if (sid) tq.assignedTo = sid;
    if (from || to) {
      // remind dates la edhaavadhu range kulla
      tq.remindDates = { $elemMatch: { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) } };
    }
    const tasks = await taskModel
      .find(tq)
      .populate("assignedTo", "fullName employeeId designation")
      .populate("assignment", "assignedBy createdAt")
      .sort({ dueDate: 1 })
      .limit(5000)
      .lean();
    const outTasks = tasks.map(({ history = [], ...t }) => {
      const remind = [...(t.remindDates || [])].sort();
      const late = t.status !== "completed" && t.dueDate && t.dueDate < today && !remind.includes(today);
      const reo = t.status === "pending" ? [...history].reverse().find((h) => h.action === "Reopened") : null;
      const fwd = [...history].reverse().find((h) => h.action === "Forward approved" && h.note !== "Reassigned by admin");
      const eta = [...history].reverse().find((h) => h.action === "ETA approved");
      return {
        _id: t._id,
        template: t.template,
        title: t.title,
        kind: t.occurrence ? "occurrence" : t.kind, // Employee Performance la Occurrence basis thani
        repeatEvery: t.repeatEvery || "",
        baseOn: t.baseOn || "trip",
        daysBefore: t.daysBefore,
        trip: t.trip,
        tripCode: t.tripCode,
        variantName: t.variantName,
        tripStartDate: t.tripStartDate,
        remindDates: remind,
        dueDate: t.dueDate,
        status: t.status,
        tripCancelled: t.status === "cancelled",
        state: t.status === "completed" ? "completed" : late || reo ? "pending" : "uncompleted",
        overdue: !!late,
        reopened: !!reo,
        etaApproved: eta ? { from: eta.from || "", to: eta.to || "", at: eta.at } : null,
        forwardedFrom: fwd ? { name: fwd.from || "", at: fwd.at } : null,
        assignedTo: staffLite(t.assignedTo),
        assignedBy: t.assignment?.assignedBy?.name || "",
        assignedAt: t.assignment?.createdAt || t.createdAt,
        completedAt: t.completedAt,
        completedBy: t.completedBy?.name || "",
        completedLate: t.status === "completed" && t.completedAt ? new Date(t.completedAt).toISOString().slice(0, 10) > t.dueDate : false,
      };
    });

    // ── Requests ──
    const rq = {};
    if (sid) rq.$or = [{ requestedBy: sid }, { toStaff: sid }, { toStaffs: sid }];
    if (from || to) {
      rq.createdAt = {};
      if (from) rq.createdAt.$gte = new Date(`${from}T00:00:00+05:30`);
      if (to) rq.createdAt.$lte = new Date(`${to}T23:59:59.999+05:30`);
    }
    const reqs = await requestModel
      .find(rq)
      .populate("requestedBy", "fullName employeeId designation")
      .populate("toStaff", "fullName employeeId")
      .populate("toStaffs", "fullName employeeId")
      .populate("task", "title tripCode variantName tripStartDate dueDate kind occurrence")
      .sort({ createdAt: -1 })
      .limit(5000)
      .lean();
    const outReqs = reqs.map((r) => {
      const tos = (r.toStaffs?.length ? r.toStaffs : r.toStaff ? [r.toStaff] : []).map(staffLite).filter(Boolean);
      return {
        _id: r._id,
        type: r.type,
        status: r.status,
        reason: r.reason,
        newDate: r.newDate || "",
        oldDate: r.task?.dueDate || "",
        createdAt: r.createdAt,
        decidedAt: r.decidedAt,
        decidedBy: r.decidedBy?.name || "",
        decisionNote: r.decisionNote || "",
        requestedBy: staffLite(r.requestedBy),
        toStaffs: tos,
        // Indha employee ku edhu: avanga kettadhu / avangalukku forward aanadhu
        mine: sid ? String(r.requestedBy?._id || r.requestedBy) === String(sid) : true,
        task: r.task ? { _id: r.task._id, title: r.task.title, tripCode: r.task.tripCode, variantName: r.task.variantName, tripStartDate: r.task.tripStartDate, kind: r.task.occurrence ? "occurrence" : r.task.kind } : null,
      };
    });

    // ── Task types (templates) ──
    const tplQ = { deletedAt: null };
    if (from || to) {
      tplQ.createdAt = {};
      if (from) tplQ.createdAt.$gte = new Date(`${from}T00:00:00+05:30`);
      if (to) tplQ.createdAt.$lte = new Date(`${to}T23:59:59.999+05:30`);
    }
    const tpls = await taskTemplateModel.find(tplQ).sort({ createdAt: -1 }).lean();
    const outTpls = tpls.map((t) => ({
      _id: t._id,
      title: t.title,
      type: t.type,
      mode: t.mode,
      kind: isRepeat(t) ? "occurrence" : t.type === "dynamic" ? "dynamic" : t.type === "manual" ? "manual" : t.mode === "repeat" ? "repeat" : "once",
      repeatEvery: t.repeatEvery || "",
      baseOn: t.baseOn || "trip",
      rule: ruleText(t),
      active: t.active,
      createdAt: t.createdAt,
      createdBy: t.createdBy?.name || "",
      assignedCount: outTasks.filter((x) => String(x.template) === String(t._id)).length,
      staffCount: new Set(outTasks.filter((x) => String(x.template) === String(t._id)).map((x) => String(x.assignedTo?._id || ""))).size,
    }));

    return ok(res, { today, tasks: outTasks, requests: outReqs, templates: outTpls });
  } catch (error) {
    return oops(res, error);
  }
};

// Occurrence velai — pazhaya staff assignment off; pudhu staff ku assignment (adutha thadavaigal avangalukku).
// Pazhaya staff kitta innum mudikkaadha thadavaigal um pudhu aal ku pogum (pudhu aal kitta adhe date already irundhaa — adhu pogum).
const moveOccurrenceWork = async (req, task, prevId, prev, to) => {
  // Pazhaya aal oda assignment (thirumba thirumba maathunaalum sari — task.assignment mudhal aal oda dhaan irukkum)
  const oldAsg = (await assignmentModel.findOne({ trip: null, template: task.template, staff: prevId })) || (await assignmentModel.findById(task.assignment));
  if (!oldAsg) return null;
  const others = await taskModel.find({ template: task.template, assignedTo: prevId, occurrence: { $ne: null }, status: "pending", _id: { $ne: task._id } });
  const lastOcc = [task.occurrence, ...others.map((x) => x.occurrence)].filter(Boolean).sort().pop() || todayIST();
  const existing = await assignmentModel.findOne({ trip: null, template: task.template, staff: to._id });
  const wasLive = !!existing?.active;
  // Pudhu aal ku already irundha thadavaigal ku duplicate venaam → since = kadaisi moved date apram
  const newAsg = await assignmentModel.findOneAndUpdate(
    { trip: null, template: task.template, staff: to._id },
    // Pudhu aal ku pazhaya aal oda from – to ve (task oda pudhu date illa)
    { $set: { active: true, assignedBy: actorOf(req), variant: null, ...(wasLive ? {} : { since: addDays(lastOcc, 1), ...(oldAsg.ownRange ? { ownRange: true, rangeFrom: oldAsg.rangeFrom, rangeTo: oldAsg.rangeTo } : {}) }) } },
    { upsert: true, new: true },
  );
  if (String(newAsg._id) !== String(oldAsg._id)) {
    oldAsg.active = false;
    await oldAsg.save();
  }
  const theirs = new Set((await taskModel.find({ template: task.template, assignedTo: to._id, occurrence: { $ne: null }, status: { $ne: "cancelled" }, _id: { $ne: task._id } }).select("occurrence").lean()).map((x) => x.occurrence));
  const label = (s) => (s ? `${s.fullName} (${s.employeeId || ""})` : "");
  let count = 0;
  for (const x of others) {
    if (theirs.has(x.occurrence)) {
      x.status = "cancelled";
      x.cancelReason = "assignment";
      x.history.push(hist(req, "Moved to another employee", { note: `${to.fullName} already has this date` }));
    } else {
      x.assignedTo = to._id;
      x.history.push(hist(req, "Reassigned", { from: label(prev), to: label(to), note: "Reassigned by admin" }));
      count += 1;
    }
    await x.save();
  }
  return { name: to.fullName, count };
};

// Admin: oru task edit — remind date(s) / employee maathalaam
export const editTask = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, "Task not found.", 404);
    const task = await taskModel.findById(req.params.id);
    if (!task || task.status === "cancelled") return fail(res, "Task not found.", 404);
    const { remindDates, assignedTo } = req.body;
    const notes = [];
    let moved = null;
    if (remindDates !== undefined) {
      const dates = [...new Set((Array.isArray(remindDates) ? remindDates : [remindDates]).filter(Boolean))].sort();
      if (!dates.length || dates.length > 62 || !dates.every(isDay)) return fail(res, "Please select valid remind date(s).");
      if (dates.join(",") !== (task.remindDates || []).join(",")) {
        notes.push(`Remind ${(task.remindDates || []).join(", ")} → ${dates.join(", ")}`);
        task.remindDates = dates;
        task.dueDate = dates[dates.length - 1];
        task.etaChanged = true; // DB la "date lock" — trip date maarinaalum admin kudutha date apdiye. (Screen la "ETA changed" staff ETA approve ku mattum)
      }
    }
    if (assignedTo !== undefined && String(assignedTo) !== String(task.assignedTo)) {
      if (!isId(assignedTo)) return fail(res, "Please select the employee.");
      const to = await staffModel.findById(assignedTo).select("fullName employeeId status").lean();
      if (!to || to.status === "Inactive") return fail(res, "This employee is not active.");
      const prevId = task.assignedTo;
      const prev = await staffModel.findById(task.assignedTo).select("fullName employeeId").lean();
      // Pending request irundhaa (pazhaya staff oda) — cancel
      await requestModel.updateMany({ task: task._id, status: "pending" }, { $set: { status: "rejected", decidedBy: actorOf(req), decidedAt: new Date(), decisionNote: "Task was reassigned by admin." } });
      task.assignedTo = to._id;
      task.history.push(
        hist(req, "Reassigned", { from: prev ? `${prev.fullName} (${prev.employeeId || ""})` : "", to: `${to.fullName} (${to.employeeId || ""})`, note: "Reassigned by admin" }),
      );
      // Occurrence task + "This and every time after" → indha velaiye pudhu aal ku (eg. pazhaya staff velaiya vittu poitaar)
      if (req.body.moveFuture === true && task.occurrence && task.assignment) moved = await moveOccurrenceWork(req, task, prevId, prev, to);
    }
    if (notes.length) task.history.push(hist(req, "Edited", { note: notes.join("; ") }));
    await task.save();
    if (moved) return ok(res, { message: `Task updated. From now on ${moved.name} gets this task every time.${moved.count ? ` ${moved.count} more upcoming task${moved.count === 1 ? "" : "s"} moved too.` : ""}` });
    return ok(res, { message: "Task updated." });
  } catch (error) {
    return oops(res, error);
  }
};

// Admin: oru task delete (staff list la irundhu pogum). stopFuture=1 → indha staff ku indha variant la adutha trip la um varaadhu
// Admin — Completed task ah Reopen (staff Completed tab la clear pannirundhaalum). Staff ku Pending la thirumba varum.
export const adminReopenTask = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, "Task not found.", 404);
    const task = await taskModel.findById(req.params.id);
    if (!task) return fail(res, "Task not found.", 404);
    if (task.status !== "completed") return fail(res, "Only completed tasks can be reopened.");
    task.status = "pending";
    task.completedAt = null;
    task.completedBy = null;
    task.staffClearedAt = null; // staff clear pannirundhaalum thirumba theriyanum
    task.history.push(hist(req, "Reopened", { note: clip(req.body?.note, 300) })); // by = login name (Admin / staff)
    await task.save();
    return ok(res, { message: "Task reopened. It is back in the employee's Pending list." });
  } catch (error) {
    return oops(res, error);
  }
};

export const deleteTask = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, "Task not found.", 404);
    const task = await taskModel.findById(req.params.id);
    if (!task || task.status === "cancelled") return fail(res, "Task not found.", 404);
    task.status = "cancelled";
    task.cancelReason = "admin";
    task.history.push(hist(req, "Deleted by admin"));
    await task.save();
    await requestModel.updateMany({ task: task._id, status: "pending" }, { $set: { status: "rejected", decidedBy: actorOf(req), decidedAt: new Date(), decisionNote: "Task was deleted by admin." } });
    let stopped = false;
    if (req.query.stopFuture === "1" && task.assignment) {
      const r = await assignmentModel.updateOne({ _id: task.assignment, active: true }, { $set: { active: false } });
      stopped = !!r.modifiedCount;
    }
    return ok(res, { message: stopped ? "Task deleted. It won't be given for future trips." : "Task deleted." });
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
      // Staff clear panna completed tasks inga varaadhu (admin pages la varum)
      .find({ assignedTo: req.staff._id, $or: [{ status: "pending" }, { status: "completed", staffClearedAt: null }] })
      .sort({ dueDate: 1, tripStartDate: 1 })
      .lean()
      .then((list) => {
        // Occurrence: admin munnaadiye edit panna future date tasks irundhaalum — staff ku adutha onnu mattum
        const today = todayIST();
        const firstFuture = new Map();
        list.forEach((t) => {
          if (!t.occurrence || t.status !== "pending" || t.occurrence < today) return;
          const k = String(t.assignment);
          if (!firstFuture.has(k) || t.occurrence < firstFuture.get(k)) firstFuture.set(k, t.occurrence);
        });
        return list.filter((t) => !t.occurrence || t.status !== "pending" || t.occurrence < today || t.occurrence === firstFuture.get(String(t.assignment)));
      });
    const pendingReq = await requestModel
      .find({ task: { $in: tasks.map((t) => t._id) }, status: "pending" })
      .populate("toStaff", "fullName employeeId")
      .populate("toStaffs", "fullName employeeId")
      .lean();
    const rMap = new Map(pendingReq.map((r) => [String(r.task), { _id: r._id, type: r.type, newDate: r.newDate, toStaff: staffLite(r.toStaff), toStaffs: (r.toStaffs || []).map(staffLite), reason: r.reason, createdAt: r.createdAt }]));
    // Kadaisi reject aana request — staff ku theriyanum
    const lastDecided = await requestModel
      .find({ task: { $in: tasks.map((t) => t._id) }, requestedBy: req.staff._id, status: { $in: ["approved", "rejected"] } })
      .sort({ decidedAt: -1 })
      .lean();
    const dMap = new Map();
    lastDecided.forEach((r) => {
      if (!dMap.has(String(r.task))) dMap.set(String(r.task), { type: r.type, status: r.status, note: r.decisionNote, at: r.decidedAt });
    });
    // Naan forward panni approve aana tasks — Forwarded tab la kaattanum (yaarukku, eppo, ippo status)
    const outReq = await requestModel
      .find({ type: "forward", requestedBy: req.staff._id, status: "approved" })
      .populate("task", "title tripCode tripStartDate vendorStartDate baseOn variantName dueDate remindDates status completedAt assignedTo")
      .populate("toStaff", "fullName employeeId")
      .populate("toStaffs", "fullName employeeId")
      .sort({ decidedAt: -1 })
      .limit(200)
      .lean();
    const forwardedOut = outReq
      .filter((r) => r.task)
      .map((r) => ({
        _id: r._id,
        reason: r.reason,
        askedAt: r.createdAt,
        approvedAt: r.decidedAt,
        approvedBy: r.decidedBy?.name || "",
        toStaff: staffLite(r.toStaff),
        toStaffs: (r.toStaffs || []).map(staffLite),
        task: {
          _id: r.task._id,
          title: r.task.title,
          tripCode: r.task.tripCode,
          tripStartDate: r.task.tripStartDate,
          vendorStartDate: r.task.vendorStartDate || "",
          baseOn: r.task.baseOn || "trip",
          variantName: r.task.variantName,
          dueDate: r.task.dueDate,
          remindDates: r.task.remindDates,
          status: r.task.status,
          completedAt: r.task.completedAt,
          withThem: String(r.task.assignedTo) === String(r.toStaff?._id || r.toStaff), // innum avanga kitta dhaana
        },
      }));
    return ok(res, {
      today: todayIST(),
      forwardedOut,
      data: tasks.map(({ history = [], ...t }) => {
        // Yaar kitta irundhu forward aagi vandhuchu (kadaisi forward)
        const fwd = [...history].reverse().find((h) => h.action === "Forward approved" && h.note !== "Reassigned by admin"); // staff forward mattum
        // ETA ku munnaadi irundha original date (day wise order maaraama irukka)
        const eta = history.find((h) => h.action === "ETA approved");
        // Completed la irundhu Reopen pannadhu → Pending tab
        const reo = [...history].reverse().find((h) => h.action === "Reopened");
        return {
          ...t,
          etaChanged: !!eta, // staff ETA approve mattum — admin Edit illa
          reopenedAt: t.status === "pending" && reo ? reo.at : null,
          reopenedBy: t.status === "pending" && reo ? reopenerName(reo, t.assignedTo) : "", // Self / admin / admin staff peyar
          forwardedFrom: fwd ? { name: fwd.from || "", at: fwd.at } : null,
          originalDueDate: eta?.from || t.dueDate,
          pendingRequest: rMap.get(String(t._id)) || null,
          lastDecision: dMap.get(String(t._id)) || null,
        };
      }),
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
    task.staffClearedAt = null; // reopen → thirumba complete aanaa, Completed tab la thirumba theriyanum
    task.history.push(hist(req, "Marked complete", { note: clip(req.body.note, 300) }));
    await task.save();
    return ok(res, { message: "Task marked as complete." });
  } catch (error) {
    return oops(res, error);
  }
};

// Staff — Completed tab clear (oru month / ellaam). Staff page la mattum maraiyum; data delete aagaadhu.
// body: { month: "YYYY-MM" } (completed aana month, IST) or { month: "all" }
export const clearMyCompleted = async (req, res) => {
  try {
    const month = String(req.body?.month || "").trim();
    const q = { assignedTo: req.staff._id, status: "completed", staffClearedAt: null };
    // Filter la theriyura completed tasks mattum (ids) — thannoda tasks mattum dhaan maarum
    if (Array.isArray(req.body?.ids)) {
      const ids = req.body.ids.filter(isId).slice(0, 2000);
      if (!ids.length) return fail(res, "Nothing to clear.");
      q._id = { $in: ids };
    } else if (month !== "all") {
      const m = /^(\d{4})-(\d{2})$/.exec(month);
      if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return fail(res, "Pick a month to clear.");
      const y = Number(m[1]), mo = Number(m[2]);
      // IST month — UTC la 5:30 munnaadi
      const start = new Date(Date.UTC(y, mo - 1, 1) - 330 * 60000);
      const end = new Date(Date.UTC(mo === 12 ? y + 1 : y, mo === 12 ? 0 : mo, 1) - 330 * 60000);
      q.completedAt = { $gte: start, $lt: end };
    }
    const r = await taskModel.updateMany(q, { $set: { staffClearedAt: new Date() } });
    const n = r.modifiedCount || 0;
    return ok(res, { cleared: n, message: n ? `${n} completed task${n === 1 ? "" : "s"} cleared from your list.` : "Nothing to clear." });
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
    // Pala per ku forward pannalaam: toStaffIds [..] (pazhaya toStaffId um work aagum)
    const ids = [...new Set([...(Array.isArray(req.body.toStaffIds) ? req.body.toStaffIds : []), req.body.toStaffId].filter(Boolean).map(String))].slice(0, 20);
    const reason = clip(req.body.reason, 500);
    if (!ids.length || !ids.every(isId)) return fail(res, "Please select the employee.");
    if (ids.includes(String(req.staff._id))) return fail(res, "You cannot forward a task to yourself.");
    if (!reason) return fail(res, "Please enter the reason.");
    const found = await staffModel.find({ _id: { $in: ids }, status: { $ne: "Inactive" } }).select("fullName employeeId").lean();
    if (found.length !== ids.length) return fail(res, "One of the selected employees is not active.");
    const tos = ids.map((id) => found.find((s) => String(s._id) === id)); // select panna order la
    if (await requestModel.exists({ task: task._id, status: "pending" })) return fail(res, "A request for this task is already waiting for approval.");
    await requestModel.create({ task: task._id, type: "forward", requestedBy: req.staff._id, toStaff: tos[0]._id, toStaffs: tos.map((s) => s._id), reason });
    task.history.push(hist(req, "Forward requested", { to: tos.map((s) => `${s.fullName} (${s.employeeId || ""})`).join(", "), note: reason }));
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
    // Delete pannaama "withdrawn" nu vechukkuvom — admin Task Requests la Revoked history la theriyum
    await requestModel.updateOne({ _id: r._id }, { $set: { status: "withdrawn", decidedBy: actorOf(req), decidedAt: new Date() } });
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
    if (["pending", "approved", "rejected", "withdrawn"].includes(req.query.status)) q.status = req.query.status;
    if (["eta", "forward"].includes(req.query.type)) q.type = req.query.type;
    const list = await requestModel
      .find(q)
      .populate("task", "title tripCode tripStartDate vendorStartDate baseOn variantName dueDate remindDates status kind")
      .populate("requestedBy", "fullName employeeId designation")
      .populate("toStaff", "fullName employeeId designation")
      .populate("toStaffs", "fullName employeeId designation")
      .sort({ createdAt: -1 })
      .limit(1000)
      .lean();
    const counts = await requestModel.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]);
    return ok(res, {
      counts: Object.fromEntries(counts.map((c) => [c._id, c.n])),
      data: list.map((r) => ({ ...r, requestedBy: staffLite(r.requestedBy), toStaff: staffLite(r.toStaff), toStaffs: (r.toStaffs || []).map(staffLite) })),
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
      const toIds = (r.toStaffs?.length ? r.toStaffs : [r.toStaff]).map(String);
      const tos = await staffModel.find({ _id: { $in: toIds } }).select("fullName employeeId status").lean();
      const ordered = toIds.map((id) => tos.find((s) => String(s._id) === id));
      if (ordered.some((s) => !s || s.status === "Inactive")) {
        await requestModel.updateOne({ _id: r._id }, { $set: { status: "pending", decidedBy: null, decidedAt: null, decisionNote: "" } });
        return fail(res, "One of the employees to forward to is no longer active. Please reject this request.");
      }
      const prev = await staffModel.findById(task.assignedTo).select("fullName employeeId").lean();
      const fromText = prev ? `${prev.fullName} (${prev.employeeId || ""})` : "";
      const label = (s) => `${s.fullName} (${s.employeeId || ""})`;
      // Mudhal aal ku indha task ae pogum
      task.assignedTo = ordered[0]._id;
      task.history.push(hist(req, "Forward approved", { from: fromText, to: ordered.map(label).join(", "), note }));
      await task.save();
      // Matha per ku — adhe task oda copy (avangalukku thani assignment). Already irundhaa skip.
      const skipped = [];
      for (const s of ordered.slice(1)) {
        // Occurrence task: indha oru thadavai mattum forward — avangalukku ovvoru vaaram / maasam varaadhu (assignment off la)
        const occ = task.occurrence || null;
        const asg = await assignmentModel.findOneAndUpdate(
          { trip: task.trip || null, template: task.template, staff: s._id },
          occ
            ? { $setOnInsert: { trip: null, template: task.template, staff: s._id, variant: null, assignedBy: actorOf(req), active: false } }
            : { $setOnInsert: { trip: task.trip || null, template: task.template, staff: s._id, variant: task.variant || null, assignedBy: actorOf(req) }, $set: { active: true } },
          { upsert: true, new: true },
        );
        // Manual task: avangalukku munnaadi vera date la kuduthirundhaa (complete aanaalum) — adhu skip illa, thani task (round)
        const theirs = await taskModel.find({ assignment: asg._id, trip: task.trip || null, occurrence: occ }).select("_id round status remindDates").lean();
        if (theirs.some((d) => d.status !== "cancelled" && (occ || !["manual", "dynamic"].includes(task.kind) || (d.remindDates || [])[0] === (task.remindDates || [])[0]))) {
          skipped.push(s.fullName);
          continue;
        }
        const base = task.toObject();
        ["_id", "createdAt", "updatedAt", "__v", "completedAt", "completedBy", "round"].forEach((k) => delete base[k]);
        const spare = theirs.find((d) => d.status === "cancelled"); // delete aana pazhaya task irundhaa adhaiye
        const roundNext = !occ && theirs.length && !spare ? { round: Math.max(0, ...theirs.map((d) => d.round || 0)) + 1 } : {};
        await taskModel.findOneAndUpdate(
          spare ? { _id: spare._id } : { assignment: asg._id, trip: task.trip || null, occurrence: occ, ...(roundNext.round ? roundNext : { round: { $exists: false } }) },
          {
            $set: {
              ...base,
              assignment: asg._id,
              assignedTo: s._id,
              status: "pending",
              cancelReason: "",
              history: [...(base.history || []), hist(req, "Forward approved", { from: fromText, to: label(s), note })],
            },
          },
          { upsert: true },
        );
      }
      return ok(res, { message: skipped.length ? `Request approved. ${skipped.join(", ")} already had this task.` : "Request approved." });
    }
    await task.save();
    return ok(res, { message: "Request approved." });
  } catch (error) {
    return oops(res, error);
  }
};