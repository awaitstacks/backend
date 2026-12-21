// // utils/tourCostingLink.js — Tour create pannum podhu Costing la irundhu tour name + trip start date.
// //   Add Tour page la "Trip (from costing)" dropdown → adhula select panna costing ku andha tour link aagum.
// //   Ore costing ku ore tour dhaan. Tour delete aanaa andha costing thirumba dropdown la varum.
// import mongoose from "mongoose";
// import tripModel from "../models/tourCostingModel.js";
// import tourModel from "../models/tourModel.js";
// import { todayIST, addDays, tripTitle } from "./taskPlannerLogic.js";

// const isId = (v) => mongoose.isValidObjectId(String(v || ""));

// const actorOf = (req) =>
//   req?.userType === "staff" && req.staff
//     ? { type: "staff", id: String(req.staff._id), name: req.staff.fullName || "", employeeId: req.staff.employeeId || "" }
//     : req?.headers?.atoken
//       ? { type: "admin", id: "", name: "Admin", employeeId: "" }
//       : { type: "tourAdmin", id: "", name: "Tour Admin", employeeId: "" };

// // Costing la link aana tour innum irukka? Tour delete aagirundhaa free.
// // (Ippo dhaan select pannirundhaa — tour save aagittu irukkum — 10 nimisham varaikkum busy nu edukkurom)
// const HOLD_MS = 10 * 60 * 1000;
// const justClaimed = (c) => c.tourLinkedAt && Date.now() - new Date(c.tourLinkedAt).getTime() < HOLD_MS;
// const tourAlive = async (c) => (c.tour ? justClaimed(c) || !!(await tourModel.exists({ _id: c.tour })) : false);

// // Dropdown: innum tour create pannaadha costings (kadandha 60 naal la irundhu)
// export const freeCostings = async () => {
//   const from = addDays(todayIST(), -60);
//   const rows = await tripModel
//     .find({ tripStartDate: { $gte: from } })
//     .select("variantName tripCode tripStartDate vendorStartDate tour tourLinkedAt")
//     .sort({ tripStartDate: 1, tripCode: 1 })
//     .limit(1000)
//     .lean();
//   const linked = rows.filter((c) => c.tour).map((c) => c.tour);
//   const alive = new Set(
//     linked.length ? (await tourModel.find({ _id: { $in: linked } }).select("_id").lean()).map((t) => String(t._id)) : [],
//   );
//   return rows
//     .filter((c) => !c.tour || (!alive.has(String(c.tour)) && !justClaimed(c)))
//     .map(({ tour, tourLinkedAt, ...c }) => c);
// };

// // Ore read la check (claim kum adhe read dhaan use pannum — illana race)
// const readAndCheck = async (costingId) => {
//   if (!isId(costingId)) return { error: "Please select the trip from costing." };
//   const c = await tripModel.findById(costingId).select("variantName tripCode tripStartDate tour tourLinkedAt").lean();
//   if (!c) return { error: "The selected trip was not found. Please refresh and select again." };
//   if (await tourAlive(c)) return { error: `A tour is already created for ${c.tripCode}. Please select another trip.` };
//   return { c };
// };

// // Tour save pannradhuku munnaadi check (image upload ku munnaadi). "" = sari
// export const costingProblem = async (costingId) => (await readAndCheck(costingId)).error || "";

// // Costing a indha tour ku eduthukko (atomic — rendu per ore nerathula eduthaa oruthar ku mattum)
// export const claimCosting = async (costingId, tourId, req) => {
//   const { c, error } = await readAndCheck(costingId);
//   if (error) return { error };
//   const claimed = await tripModel
//     .findOneAndUpdate(
//       { _id: c._id, tour: c.tour ?? null, tourLinkedAt: c.tourLinkedAt ?? null },
//       {
//         $set: { tour: tourId, tourTitle: tripTitle(c.variantName, c.tripStartDate, c.tripCode), tourLinkedAt: new Date() },
//         $push: { history: { action: "Tour created", at: new Date(), by: actorOf(req), to: String(tourId) } },
//       },
//       { new: true },
//     )
//     .lean();
//   if (!claimed) return { error: `A tour was just created for ${c.tripCode}. Please select another trip.` };
//   // tripTitle → tour title ("AV012 - AGRA VARANASI FEB 2027")
//   return { costing: { ...claimed, tripTitle: tripTitle(claimed.variantName, claimed.tripStartDate, claimed.tripCode) } };
// };

// // Tour save fail aanaa costing a thirumba free pannu
// export const releaseCosting = (costingId, tourId) =>
//   tripModel.updateOne({ _id: costingId, tour: tourId }, { $set: { tour: null, tourTitle: "", tourLinkedAt: null } });


// utils/tourCostingLink.js — Tour create pannum podhu Costing la irundhu tour name + trip start date.
//   Add Tour page la "Trip (from costing)" dropdown → adhula select panna costing ku andha tour link aagum.
//   Ore costing ku ore tour dhaan. Tour delete aanaa andha costing thirumba dropdown la varum.
import mongoose from "mongoose";
import tripModel from "../models/tourCostingModel.js";
import tourModel from "../models/tourModel.js";
import { todayIST, addDays, tripTitle } from "./taskPlannerLogic.js";

const isId = (v) => mongoose.isValidObjectId(String(v || ""));

const actorOf = (req) =>
  req?.userType === "staff" && req.staff
    ? { type: "staff", id: String(req.staff._id), name: req.staff.fullName || "", employeeId: req.staff.employeeId || "" }
    : req?.headers?.atoken
      ? { type: "admin", id: "", name: "Admin", employeeId: "" }
      : { type: "tourAdmin", id: "", name: "Tour Admin", employeeId: "" };

// Costing la link aana tour innum irukka? Tour delete aagirundhaa free.
// (Ippo dhaan select pannirundhaa — tour save aagittu irukkum — 10 nimisham varaikkum busy nu edukkurom)
const HOLD_MS = 10 * 60 * 1000;
const justClaimed = (c) => c.tourLinkedAt && Date.now() - new Date(c.tourLinkedAt).getTime() < HOLD_MS;
const tourAlive = async (c) => (c.tour ? justClaimed(c) || !!(await tourModel.exists({ _id: c.tour })) : false);

// Dropdown: innum tour create pannaadha costings (kadandha 60 naal la irundhu)
export const freeCostings = async () => {
  const from = addDays(todayIST(), -60);
  const rows = await tripModel
    .find({ tripStartDate: { $gte: from }, fromOldTour: { $ne: true } })
    .select("variant variantName tripCode tripStartDate tripEndDate vendorStartDate tour tourLinkedAt")
    .sort({ tripStartDate: 1, tripCode: 1 })
    .limit(1000)
    .lean();
  const linked = rows.filter((c) => c.tour).map((c) => c.tour);
  const alive = new Set(
    linked.length ? (await tourModel.find({ _id: { $in: linked } }).select("_id").lean()).map((t) => String(t._id)) : [],
  );
  return rows
    .filter((c) => !c.tour || (!alive.has(String(c.tour)) && !justClaimed(c)))
    .map(({ tour, tourLinkedAt, ...c }) => c);
};

// Ore read la check (claim kum adhe read dhaan use pannum — illana race)
const readAndCheck = async (costingId) => {
  if (!isId(costingId)) return { error: "Please select the trip from costing." };
  const c = await tripModel.findById(costingId).select("variantName tripCode tripStartDate tour tourLinkedAt").lean();
  if (!c) return { error: "The selected trip was not found. Please refresh and select again." };
  if (await tourAlive(c)) return { error: `A tour is already created for ${c.tripCode}. Please select another trip.` };
  return { c };
};

// Tour save pannradhuku munnaadi check (image upload ku munnaadi). "" = sari
export const costingProblem = async (costingId) => (await readAndCheck(costingId)).error || "";

// Costing a indha tour ku eduthukko (atomic — rendu per ore nerathula eduthaa oruthar ku mattum)
export const claimCosting = async (costingId, tourId, req) => {
  const { c, error } = await readAndCheck(costingId);
  if (error) return { error };
  const claimed = await tripModel
    .findOneAndUpdate(
      { _id: c._id, tour: c.tour ?? null, tourLinkedAt: c.tourLinkedAt ?? null },
      {
        $set: { tour: tourId, tourTitle: tripTitle(c.variantName, c.tripStartDate, c.tripCode), tourLinkedAt: new Date() },
        $push: { history: { action: "Tour created", at: new Date(), by: actorOf(req), to: String(tourId) } },
      },
      { new: true },
    )
    .lean();
  if (!claimed) return { error: `A tour was just created for ${c.tripCode}. Please select another trip.` };
  // tripTitle → tour title ("AV012 - AGRA VARANASI FEB 2027")
  return { costing: { ...claimed, tripTitle: tripTitle(claimed.variantName, claimed.tripStartDate, claimed.tripCode) } };
};

// Tour save fail aanaa costing a thirumba free pannu
export const releaseCosting = (costingId, tourId) =>
  tripModel.updateOne({ _id: costingId, tour: tourId }, { $set: { tour: null, tourTitle: "", tourLinkedAt: null } });