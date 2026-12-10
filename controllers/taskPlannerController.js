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

// // ─── Linked tour status (tourModel: available / bookingClosed / tripCancelled) ───
// const toursFor = async (costings) => {
//   const ids = [...new Set(costings.filter((c) => c.tour).map((c) => String(c.tour)))];
//   if (!ids.length) return new Map();
//   const tours = await tourModel.find({ _id: { $in: ids } }).select("title available bookingClosed tripCancelled").lean();
//   return new Map(tours.map((t) => [String(t._id), t]));
// };
// //  Cancelled / Booking Closed / Available / Unavailable / Not linked (tour innum create aagala)
// export const statusOf = (costing, tours) => {
//   if (!costing.tour) return "Not linked";
//   const t = tours.get(String(costing.tour));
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
// export const syncTasks = async ({ staffId, variantId, tripId } = {}) => {
//   // Assign ellaam TRIP wise — ovvoru assignment ku oru task
//   const aQuery = { active: true };
//   if (staffId) aQuery.staff = staffId;
//   if (variantId) aQuery.variant = variantId;
//   if (tripId) aQuery.trip = tripId;
//   const assignments = await assignmentModel.find(aQuery).populate("template").lean();
//   const live = assignments.filter((a) => a.template && a.template.active && (a.trip || a.template.type === "manual"));
//   if (!live.length) return 0;

//   const tripIds = [...new Set(live.filter((a) => a.trip).map((a) => String(a.trip)))];
//   const allTrips = await tripModel.find({ _id: { $in: tripIds }, tripStartDate: { $gte: addDays(todayIST(), -SYNC_PAST_DAYS) } }).lean();
//   // Linked tour cancel aanaa → andha trip oda pending tasks maraiyum; marupadi reopen aanaa thirumba varum
//   const tours = await toursFor(allTrips);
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

//   const ops = [];
//   for (const a of live) {
//     // Trip illaadha manual task — trip details illaama
//     const t = a.trip ? tripMap.get(String(a.trip)) : { _id: null, variantName: "", tripCode: "", tripStartDate: "", vendorStartDate: "" };
//     if (!t) continue;
//     const remind = remindDatesFor(a.template, t.tripStartDate, t.vendorStartDate);
//     if (!remind.length) continue;
//     ops.push({
//       updateOne: {
//         filter: { assignment: a._id, trip: t._id },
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
//     const name = clip(req.body.name, 120);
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
//       const name = clip(req.body.name, 120);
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
//     const q = {};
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
//       // Title um ("AGRA VARANASI FEB 2027") month maarinaa maarum
//       if (trip.tour)
//         await tourModel.updateOne(
//           { _id: trip.tour, costing: trip._id },
//           { $set: { lastBookingDate: new Date(trip.tripStartDate), title: tripTitle(trip.variantName, trip.tripStartDate) } },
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
//   const type = body.type === "manual" ? "manual" : body.type === "auto" ? "auto" : "";
//   if (!title) return { error: "Please enter the task title." };
//   if (!type) return { error: "Please choose Manual or Auto." };
//   if (type === "manual") {
//     if (!isDay(body.manualDate)) return { error: "Please select the from date." };
//     const end = body.manualEndDate ? String(body.manualEndDate) : "";
//     if (end && !isDay(end)) return { error: "Please select a valid to date." };
//     if (end && end < body.manualDate) return { error: "To date must be on or after the from date." };
//     if (end && addDays(body.manualDate, 61) < end) return { error: "From and to dates can be at most 62 days apart." };
//     return { data: { title, description, type, mode: "", daysBefore: null, manualDate: body.manualDate, manualEndDate: end && end !== body.manualDate ? end : "" } };
//   }
//   const mode = body.mode === "repeat" ? "repeat" : "once";
//   const baseOn = body.baseOn === "vendor" ? "vendor" : "trip";
//   const days = Number(body.daysBefore);
//   if (!Number.isInteger(days) || days < 0 || days > 365) return { error: `Days before ${baseOn} start must be a whole number from 0 to 365.` };
//   return { data: { title, description, type, mode, baseOn, daysBefore: days, manualDate: undefined, manualEndDate: undefined } };
// };

// export const listTemplates = async (req, res) => {
//   try {
//     const q = req.query.all === "1" ? {} : { active: true };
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
//     return ok(res, {
//       data: list.map((t) => {
//         const n = nMap.get(String(t._id));
//         return { ...t, rule: ruleText(t), nextDate: n?.date || "", nextTripCode: n?.tripCode || "" };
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

// // Edit: ini varra pudhu tasks ku mattum. Already create aana staff tasks maaraadhu.
// export const updateTemplate = async (req, res) => {
//   try {
//     if (!isId(req.params.id)) return fail(res, "Task not found.", 404);
//     const t = await taskTemplateModel.findById(req.params.id);
//     if (!t) return fail(res, "Task not found.", 404);
//     if (req.body.active !== undefined && Object.keys(req.body).length === 1) {
//       t.active = !!req.body.active;
//     } else {
//       const { error, data } = readTemplateBody({ ...t.toObject(), ...req.body });
//       if (error) return fail(res, error);
//       Object.assign(t, data);
//       if (req.body.active !== undefined) t.active = !!req.body.active;
//     }
//     await t.save();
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
//       .populate("template", "title type mode baseOn daysBefore manualDate manualEndDate active")
//       .populate("staff", "fullName employeeId designation status")
//       .populate("variant", "name code")
//       .sort({ createdAt: -1 })
//       .lean();
//     return ok(res, {
//       data: list
//         .filter((a) => a.template && a.staff)
//         .map((a) => ({ ...a, template: { ...a.template, rule: ruleText(a.template) }, staff: staffLite(a.staff) })),
//     });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// export const assignTasks = async (req, res) => {
//   try {
//     const { tripId } = req.body;
//     const templateIds = [...new Set((req.body.templateIds || []).filter(isId).map(String))];
//     const staffIds = [...new Set((req.body.staffIds || []).filter(isId).map(String))];
//     if (tripId && !isId(tripId)) return fail(res, "Trip not found.", 404);
//     if (!templateIds.length) return fail(res, "Please tick at least one task.");
//     if (!staffIds.length) return fail(res, "Please select at least one employee.");
//     const [trip, allTemplates, staff] = await Promise.all([
//       tripId ? tripModel.findById(tripId).lean() : null,
//       taskTemplateModel.find({ _id: { $in: templateIds }, active: true }).select("_id type").lean(),
//       staffModel.find({ _id: { $in: staffIds }, status: { $ne: "Inactive" } }).select("_id").lean(),
//     ]);
//     if (tripId && !trip) return fail(res, "Trip not found.", 404);
//     // Trip illana manual tasks mattum (automatic ku trip date venum)
//     const templates = trip ? allTemplates : allTemplates.filter((t) => t.type === "manual");
//     if (!trip && allTemplates.length && !templates.length) return fail(res, "Automatic tasks need a trip. Please select the trip, or tick only manual tasks.");
//     if (!templates.length) return fail(res, "Selected tasks are not available.");
//     if (!staff.length) return fail(res, "Selected employees are not active.");

//     const by = actorOf(req);
//     const ops = [];
//     templates.forEach((t) =>
//       staff.forEach((s) =>
//         ops.push({
//           updateOne: {
//             filter: { trip: trip ? trip._id : null, template: t._id, staff: s._id },
//             update: { $set: { active: true, assignedBy: by, variant: trip ? trip.variant : null } },
//             upsert: true,
//           },
//         }),
//       ),
//     );
//     await assignmentModel.bulkWrite(ops, { ordered: false });
//     // Munnaadi remove panni marupadi assign pannaa — andha pazhaya tasks thirumba varum
//     const asgIds = await assignmentModel
//       .find({ trip: trip ? trip._id : null, template: { $in: templates.map((t) => t._id) }, staff: { $in: staff.map((s) => s._id) } })
//       .distinct("_id");
//     await taskModel.updateMany(
//       { assignment: { $in: asgIds }, status: "cancelled", cancelReason: "assignment" },
//       { $set: { status: "pending", cancelReason: "" }, $push: { history: hist(req, "Assigned again") } },
//     );
//     const created = await syncTasks(trip ? { tripId: trip._id } : { staffId: { $in: staff.map((s) => s._id) } });
//     const skipped = allTemplates.length - templates.length;
//     return ok(res, {
//       message: `Assigned ${templates.length} task(s) to ${staff.length} employee(s)${trip ? ` for ${trip.tripCode}` : ""}.${skipped ? ` ${skipped} automatic task(s) skipped (need a trip).` : ""}`,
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
//     return ok(res, {
//       data: list.map(({ history = [], ...t }) => ({
//         ...t,
//         assignedTo: staffLite(t.assignedTo),
//         // "ETA changed" — staff ETA request approve aanaa mattum (admin Edit la date maathunaa illa)
//         etaChanged: history.some((h) => h.action === "ETA approved"),
//         // Completed la irundhu Reopen pannadhu — admin ku "Reopened" nu kaattanum
//         reopenedAt: t.status === "pending" ? [...history].reverse().find((h) => h.action === "Reopened")?.at || null : null,
//       })),
//       today: todayIST(),
//     });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// // Admin: oru task edit — remind date(s) / employee maathalaam
// export const editTask = async (req, res) => {
//   try {
//     if (!isId(req.params.id)) return fail(res, "Task not found.", 404);
//     const task = await taskModel.findById(req.params.id);
//     if (!task || task.status === "cancelled") return fail(res, "Task not found.", 404);
//     const { remindDates, assignedTo } = req.body;
//     const notes = [];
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
//       const prev = await staffModel.findById(task.assignedTo).select("fullName employeeId").lean();
//       // Pending request irundhaa (pazhaya staff oda) — cancel
//       await requestModel.updateMany({ task: task._id, status: "pending" }, { $set: { status: "rejected", decidedBy: actorOf(req), decidedAt: new Date(), decisionNote: "Task was reassigned by admin." } });
//       task.assignedTo = to._id;
//       task.history.push(
//         hist(req, "Reassigned", { from: prev ? `${prev.fullName} (${prev.employeeId || ""})` : "", to: `${to.fullName} (${to.employeeId || ""})`, note: "Reassigned by admin" }),
//       );
//     }
//     if (notes.length) task.history.push(hist(req, "Edited", { note: notes.join("; ") }));
//     await task.save();
//     return ok(res, { message: "Task updated." });
//   } catch (error) {
//     return oops(res, error);
//   }
// };

// // Admin: oru task delete (staff list la irundhu pogum). stopFuture=1 → indha staff ku indha variant la adutha trip la um varaadhu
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
//       .find({ assignedTo: req.staff._id, status: { $in: ["pending", "completed"] } })
//       .sort({ dueDate: 1, tripStartDate: 1 })
//       .lean();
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
//     task.history.push(hist(req, "Marked complete", { note: clip(req.body.note, 300) }));
//     await task.save();
//     return ok(res, { message: "Task marked as complete." });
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
//         const asg = await assignmentModel.findOneAndUpdate(
//           { trip: task.trip || null, template: task.template, staff: s._id },
//           { $setOnInsert: { trip: task.trip || null, template: task.template, staff: s._id, variant: task.variant || null, assignedBy: actorOf(req) }, $set: { active: true } },
//           { upsert: true, new: true },
//         );
//         if (await taskModel.exists({ assignment: asg._id, trip: task.trip || null, status: { $ne: "cancelled" } })) {
//           skipped.push(s.fullName);
//           continue;
//         }
//         const base = task.toObject();
//         ["_id", "createdAt", "updatedAt", "__v", "completedAt", "completedBy"].forEach((k) => delete base[k]);
//         await taskModel.findOneAndUpdate(
//           { assignment: asg._id, trip: task.trip || null },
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
  // Assign ellaam TRIP wise — ovvoru assignment ku oru task
  const aQuery = { active: true };
  if (staffId) aQuery.staff = staffId;
  if (variantId) aQuery.variant = variantId;
  if (tripId) aQuery.trip = tripId;
  const assignments = await assignmentModel.find(aQuery).populate("template").lean();
  const live = assignments.filter((a) => a.template && a.template.active && (a.trip || a.template.type === "manual"));
  if (!live.length) return 0;

  const tripIds = [...new Set(live.filter((a) => a.trip).map((a) => String(a.trip)))];
  const allTrips = await tripModel.find({ _id: { $in: tripIds }, tripStartDate: { $gte: addDays(todayIST(), -SYNC_PAST_DAYS) } }).lean();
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

  const ops = [];
  for (const a of live) {
    // Trip illaadha manual task — trip details illaama
    const t = a.trip ? tripMap.get(String(a.trip)) : { _id: null, variantName: "", tripCode: "", tripStartDate: "", vendorStartDate: "" };
    if (!t) continue;
    const remind = remindDatesFor(a.template, t.tripStartDate, t.vendorStartDate);
    if (!remind.length) continue;
    ops.push({
      updateOne: {
        filter: { assignment: a._id, trip: t._id },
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
  const type = body.type === "manual" ? "manual" : body.type === "auto" ? "auto" : "";
  if (!title) return { error: "Please enter the task title." };
  if (!type) return { error: "Please choose Manual or Auto." };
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
    const data = { title, description, type, mode: "", daysBefore: null, manualDate: body.manualDate, manualEndDate: realEnd, manualWeekdays: weekdays };
    if (!remindDatesFor(data).length) return { error: "None of the selected days fall between the from and to dates." };
    return { data };
  }
  const mode = body.mode === "repeat" ? "repeat" : "once";
  const baseOn = body.baseOn === "vendor" ? "vendor" : "trip";
  const days = Number(body.daysBefore);
  if (!Number.isInteger(days) || days < 0 || days > 365) return { error: `Days before ${baseOn} start must be a whole number from 0 to 365.` };
  return { data: { title, description, type, mode, baseOn, daysBefore: days, manualDate: undefined, manualEndDate: undefined, manualWeekdays: [] } };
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
    return ok(res, {
      data: list.map((t) => {
        const n = nMap.get(String(t._id));
        return { ...t, rule: ruleText(t), nextDate: n?.date || "", nextTripCode: n?.tripCode || "" };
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
    if (isId(req.query.tripId)) q.trip = req.query.tripId;
    if (req.query.tripId === "none") q.trip = null;
    const list = await assignmentModel
      .find(q)
      .populate("template", "title type mode baseOn daysBefore manualDate manualEndDate manualWeekdays active")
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
    const { tripId } = req.body;
    const templateIds = [...new Set((req.body.templateIds || []).filter(isId).map(String))];
    const staffIds = [...new Set((req.body.staffIds || []).filter(isId).map(String))];
    if (tripId && !isId(tripId)) return fail(res, "Trip not found.", 404);
    if (!templateIds.length) return fail(res, "Please tick at least one task.");
    if (!staffIds.length) return fail(res, "Please select at least one employee.");
    const [trip, allTemplates, staff] = await Promise.all([
      tripId ? tripModel.findById(tripId).lean() : null,
      taskTemplateModel.find({ _id: { $in: templateIds }, active: true }).select("_id type").lean(),
      staffModel.find({ _id: { $in: staffIds }, status: { $ne: "Inactive" } }).select("_id").lean(),
    ]);
    if (tripId && !trip) return fail(res, "Trip not found.", 404);
    // Trip illana manual tasks mattum (automatic ku trip date venum)
    const templates = trip ? allTemplates : allTemplates.filter((t) => t.type === "manual");
    if (!trip && allTemplates.length && !templates.length) return fail(res, "Automatic tasks need a trip. Please select the trip, or tick only manual tasks.");
    if (!templates.length) return fail(res, "Selected tasks are not available.");
    if (!staff.length) return fail(res, "Selected employees are not active.");

    const by = actorOf(req);
    const ops = [];
    templates.forEach((t) =>
      staff.forEach((s) =>
        ops.push({
          updateOne: {
            filter: { trip: trip ? trip._id : null, template: t._id, staff: s._id },
            update: { $set: { active: true, assignedBy: by, variant: trip ? trip.variant : null } },
            upsert: true,
          },
        }),
      ),
    );
    await assignmentModel.bulkWrite(ops, { ordered: false });
    // Munnaadi remove panni marupadi assign pannaa — andha pazhaya tasks thirumba varum
    const asgIds = await assignmentModel
      .find({ trip: trip ? trip._id : null, template: { $in: templates.map((t) => t._id) }, staff: { $in: staff.map((s) => s._id) } })
      .distinct("_id");
    await taskModel.updateMany(
      { assignment: { $in: asgIds }, status: "cancelled", cancelReason: "assignment" },
      { $set: { status: "pending", cancelReason: "" }, $push: { history: hist(req, "Assigned again") } },
    );
    const created = await syncTasks(trip ? { tripId: trip._id } : { staffId: { $in: staff.map((s) => s._id) } });
    const skipped = allTemplates.length - templates.length;
    return ok(res, {
      message: `Assigned ${templates.length} task(s) to ${staff.length} employee(s)${trip ? ` for ${trip.tripCode}` : ""}.${skipped ? ` ${skipped} automatic task(s) skipped (need a trip).` : ""}`,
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
    return ok(res, {
      data: list.map(({ history = [], ...t }) => {
        // Completed la irundhu Reopen pannadhu — admin ku "Reopened" + yaar (login name)
        const reo = t.status === "pending" ? [...history].reverse().find((h) => h.action === "Reopened") : null;
        return {
          ...t,
          assignedTo: staffLite(t.assignedTo),
          // "ETA changed" — staff ETA request approve aanaa mattum (admin Edit la date maathunaa illa)
          etaChanged: history.some((h) => h.action === "ETA approved"),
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
        kind: t.kind,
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
      .populate("task", "title tripCode variantName tripStartDate dueDate kind")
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
        task: r.task ? { _id: r.task._id, title: r.task.title, tripCode: r.task.tripCode, variantName: r.task.variantName, tripStartDate: r.task.tripStartDate, kind: r.task.kind } : null,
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

// Admin: oru task edit — remind date(s) / employee maathalaam
export const editTask = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, "Task not found.", 404);
    const task = await taskModel.findById(req.params.id);
    if (!task || task.status === "cancelled") return fail(res, "Task not found.", 404);
    const { remindDates, assignedTo } = req.body;
    const notes = [];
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
      const prev = await staffModel.findById(task.assignedTo).select("fullName employeeId").lean();
      // Pending request irundhaa (pazhaya staff oda) — cancel
      await requestModel.updateMany({ task: task._id, status: "pending" }, { $set: { status: "rejected", decidedBy: actorOf(req), decidedAt: new Date(), decisionNote: "Task was reassigned by admin." } });
      task.assignedTo = to._id;
      task.history.push(
        hist(req, "Reassigned", { from: prev ? `${prev.fullName} (${prev.employeeId || ""})` : "", to: `${to.fullName} (${to.employeeId || ""})`, note: "Reassigned by admin" }),
      );
    }
    if (notes.length) task.history.push(hist(req, "Edited", { note: notes.join("; ") }));
    await task.save();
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
      .lean();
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
    if (month !== "all") {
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
        const asg = await assignmentModel.findOneAndUpdate(
          { trip: task.trip || null, template: task.template, staff: s._id },
          { $setOnInsert: { trip: task.trip || null, template: task.template, staff: s._id, variant: task.variant || null, assignedBy: actorOf(req) }, $set: { active: true } },
          { upsert: true, new: true },
        );
        if (await taskModel.exists({ assignment: asg._id, trip: task.trip || null, status: { $ne: "cancelled" } })) {
          skipped.push(s.fullName);
          continue;
        }
        const base = task.toObject();
        ["_id", "createdAt", "updatedAt", "__v", "completedAt", "completedBy"].forEach((k) => delete base[k]);
        await taskModel.findOneAndUpdate(
          { assignment: asg._id, trip: task.trip || null },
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