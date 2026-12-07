// models/tourVariantModel.js — Variant (standard tour name). PUDHU collection: tourvariants
//   name → "Andhra Varanasi"
//   code → mudhal costing la manual-aa kudukkura trip code prefix ("AV"). Apram ellaa costing um idhe.
import mongoose from "mongoose";

const tourVariantSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, trim: true, uppercase: true, default: undefined }, // mudhal costing la set aagum
    active: { type: Boolean, default: true },
    createdBy: {
      type: { type: String, default: "" },
      id: { type: String, default: "" },
      name: { type: String, default: "" },
      employeeId: { type: String, default: "" },
    },
  },
  { timestamps: true },
);
tourVariantSchema.index({ name: 1 }, { unique: true, collation: { locale: "en", strength: 2 } });
tourVariantSchema.index({ code: 1 }, { unique: true, sparse: true });

const tourVariantModel = mongoose.models.tourVariant || mongoose.model("tourVariant", tourVariantSchema);
export default tourVariantModel;