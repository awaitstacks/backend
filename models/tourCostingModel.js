// // models/tourCostingModel.js — Costing (ovvoru pudhu trip). PUDHU collection: tourcostings
// //   variant + trip start date + vendor start date + trip code (AV001 / AV002A)
// //   tour → indha costing la irundhu create aana tour (tourModel). Andha tour oda
// //          available / bookingClosed / tripCancelled vachu dhaan adutha serial number.
// //   Existing (pazhaya) tours ku idhu sambandham illa.
// import mongoose from "mongoose";

// const actorSchema = new mongoose.Schema(
//   {
//     type: { type: String, default: "" },
//     id: { type: String, default: "" },
//     name: { type: String, default: "" },
//     employeeId: { type: String, default: "" },
//   },
//   { _id: false },
// );
// const historySchema = new mongoose.Schema(
//   {
//     action: { type: String, default: "" },
//     at: { type: Date, default: Date.now },
//     by: { type: actorSchema, default: () => ({}) },
//     note: { type: String, default: "" },
//     from: { type: String, default: "" },
//     to: { type: String, default: "" },
//   },
//   { _id: false },
// );
// const DAY = { type: String, match: /^\d{4}-\d{2}-\d{2}$/ };

// const tourCostingSchema = new mongoose.Schema(
//   {
//     variant: { type: mongoose.Schema.Types.ObjectId, ref: "tourVariant", required: true, index: true },
//     variantName: { type: String, default: "" },
//     code: { type: String, required: true }, // "AV"
//     serial: { type: Number, required: true }, // 2
//     suffix: { type: String, default: "" }, // "" / "A" / "B"
//     tripCode: { type: String, required: true }, // "AV002A"
//     tripStartDate: { ...DAY, required: true },
//     vendorStartDate: { ...DAY },
//     manualCode: { type: Boolean, default: false }, // mudhal costing — code kaiyaala kuduthadhu
//     codeDigits: { type: Number, default: 3 }, // number la evlo digit — mudhal code la type pannadhu (NEP01 → 2, AV012 → 3)
//     skippedSerial: { type: Boolean, default: false }, // "Skip serial" button
//     tour: { type: mongoose.Schema.Types.ObjectId, default: null, index: true }, // tourModel _id (link)
//     tourTitle: { type: String, default: "" },
//     tourLinkedAt: { type: Date, default: null }, // Add Tour la select panna neram
//     createdBy: { type: actorSchema, default: () => ({}) },
//     history: { type: [historySchema], default: [] },
//   },
//   { timestamps: true },
// );
// tourCostingSchema.index({ tripCode: 1 }, { unique: true });
// tourCostingSchema.index({ variant: 1, serial: -1 });

// const tourCostingModel = mongoose.models.tourCosting || mongoose.model("tourCosting", tourCostingSchema);
// export default tourCostingModel;

// models/tourCostingModel.js — Costing (ovvoru pudhu trip). PUDHU collection: tourcostings
//   variant + trip start date + vendor start date + trip code (AV001 / AV002A)
//   tour → indha costing la irundhu create aana tour (tourModel). Andha tour oda
//          available / bookingClosed / tripCancelled vachu dhaan adutha serial number.
//   Existing (pazhaya) tours ku idhu sambandham illa.
import mongoose from "mongoose";

const actorSchema = new mongoose.Schema(
  {
    type: { type: String, default: "" },
    id: { type: String, default: "" },
    name: { type: String, default: "" },
    employeeId: { type: String, default: "" },
  },
  { _id: false },
);
const historySchema = new mongoose.Schema(
  {
    action: { type: String, default: "" },
    at: { type: Date, default: Date.now },
    by: { type: actorSchema, default: () => ({}) },
    note: { type: String, default: "" },
    from: { type: String, default: "" },
    to: { type: String, default: "" },
  },
  { _id: false },
);
const DAY = { type: String, match: /^\d{4}-\d{2}-\d{2}$/ };

const tourCostingSchema = new mongoose.Schema(
  {
    // Pazhaya tour (Tour Costing ku munnaadi Add Tour la create pannadhu) ku task assign panna — maraivaana link record.
    //   Tour Costing page / trip code serial / Add Tour dropdown la varaadhu. Pazhaya tour data thodaadhu.
    fromOldTour: { type: Boolean, default: false, index: true },
    oldTour: { type: mongoose.Schema.Types.ObjectId, default: null, index: true }, // tourModel _id (pazhaya tour)
    variant: { type: mongoose.Schema.Types.ObjectId, ref: "tourVariant", required: function () { return !this.fromOldTour; }, index: true },
    variantName: { type: String, default: "" },
    code: { type: String, required: function () { return !this.fromOldTour; } }, // "AV"
    serial: { type: Number, required: function () { return !this.fromOldTour; } }, // 2
    suffix: { type: String, default: "" }, // "" / "A" / "B"
    tripCode: { type: String, required: true }, // "AV002A"
    tripStartDate: { ...DAY, required: true },
    vendorStartDate: { ...DAY },
    manualCode: { type: Boolean, default: false }, // mudhal costing — code kaiyaala kuduthadhu
    codeDigits: { type: Number, default: 3 }, // number la evlo digit — mudhal code la type pannadhu (NEP01 → 2, AV012 → 3)
    skippedSerial: { type: Boolean, default: false }, // "Skip serial" button
    tour: { type: mongoose.Schema.Types.ObjectId, default: null, index: true }, // tourModel _id (link)
    tourTitle: { type: String, default: "" },
    tourLinkedAt: { type: Date, default: null }, // Add Tour la select panna neram
    createdBy: { type: actorSchema, default: () => ({}) },
    history: { type: [historySchema], default: [] },
  },
  { timestamps: true },
);
tourCostingSchema.index({ tripCode: 1 }, { unique: true });
tourCostingSchema.index({ variant: 1, serial: -1 });

const tourCostingModel = mongoose.models.tourCosting || mongoose.model("tourCosting", tourCostingSchema);
export default tourCostingModel;