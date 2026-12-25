// models/tnrTicketModel.js — ticket files (train / flight tickets, cancelled tickets) uploaded for one TNR.
// New collection only: booking documents are not touched. The file itself is saved on the server disk
// (backend/uploads/tnr-tickets/<TNR>/<storedName>), never served as a public static folder.
import mongoose from "mongoose";

const tnrTicketSchema = new mongoose.Schema(
  {
    tnr: { type: String, required: true, uppercase: true, trim: true, index: true },
    tourId: { type: String, default: "" },
    // "ticket" = travel ticket, "cancelled" = cancelled ticket / cancellation slip
    kind: { type: String, enum: ["ticket", "cancelled"], default: "ticket" },
    // which heading it shows under
    group: { type: String, enum: ["boarding", "middle", "deboarding", "flight", "other"], default: "other" },
    trainLabel: { type: String, default: "" }, // e.g. "PER TO PCOI (22354)"
    trainNo: { type: String, default: "" }, // read from the IRCTC PDF when possible
    route: { type: String, default: "" }, // from the PDF itself, e.g. "PER TO PCOI (22354)"
    pnr: { type: String, default: "" },
    fileName: { type: String, required: true }, // original file name
    storedName: { type: String, required: true }, // name on disk
    mime: { type: String, required: true },
    size: { type: Number, default: 0 },
  },
  { timestamps: true },
);

const tnrTicketModel = mongoose.models.tnrTicket || mongoose.model("tnrTicket", tnrTicketSchema);

export default tnrTicketModel;