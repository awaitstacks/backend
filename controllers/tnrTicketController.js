// controllers/tnrTicketController.js — ticket files for one TNR
//
// Tour admin (authTour):
//   POST   /api/tour/tnr-tickets/:tnr          upload (field "files", up to 20; body: kind, group, trainLabel, trains)
//   GET    /api/tour/tnr-tickets/:tnr          list
//   GET    /api/tour/tnr-ticket-file/:id       the file itself
//   PATCH  /api/tour/tnr-ticket/:id            change kind / group / train
//   DELETE /api/tour/tnr-ticket/:id            delete (file + record)
//
// Customer (same access as GET /api/user/tnr/:tnr):
//   GET    /api/user/tnr/:tnr/tickets          list
//   GET    /api/user/tnr/:tnr/tickets/:id/file the file itself
import fs from "fs";
import path from "path";
import crypto from "crypto";
import multer from "multer";
import mongoose from "mongoose";
import tnrTicketModel from "../models/tnrTicketModel.js";
import { parseIrctcPdf } from "../utils/irctcTicket.js";

const MAX_FILES = 20;
const MAX_SIZE = 10 * 1024 * 1024;
const ROOT = path.join(process.cwd(), "uploads", "tnr-tickets");
const GROUPS = ["boarding", "middle", "deboarding", "flight", "other"];
const TYPES = {
  "application/pdf": ".pdf",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

const cleanTnr = (v) => String(v || "").trim().toUpperCase();
const validTnr = (v) => /^[A-Z0-9]{6}$/.test(v);
const mimeOf = (file) => {
  if (TYPES[file.mimetype]) return file.mimetype;
  const ext = path.extname(file.originalname || "").toLowerCase();
  return { ".pdf": "application/pdf", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" }[ext] || "";
};
const filePath = (doc) => path.join(ROOT, doc.tnr, path.basename(doc.storedName));
const publicView = (d) => ({
  _id: d._id,
  tnr: d.tnr,
  kind: d.kind,
  group: d.group,
  trainLabel: d.trainLabel,
  trainNo: d.trainNo,
  route: d.route || "",
  pnr: d.pnr,
  fileName: d.fileName,
  mime: d.mime,
  size: d.size,
  createdAt: d.createdAt,
});

// Browsers send file names as UTF-8 but multer reads them as latin1: "1.50.10â€¯PM" → "1.50.10 PM"
const fixName = (name = "") => {
  const s = String(name);
  try {
    const d = Buffer.from(s, "latin1").toString("utf8");
    return d.includes("\uFFFD") ? s : d;
  } catch {
    return s;
  }
};

// ── upload middleware ──
export const tnrTicketUpload = (req, res, next) =>
  multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_SIZE, files: MAX_FILES },
    fileFilter: (r, file, cb) => {
      const ok = Boolean(mimeOf(file));
      cb(ok ? null : new Error("Upload PDF or photo (JPG / PNG / WEBP) tickets."), ok);
    },
  }).array("files", MAX_FILES)(req, res, (err) => {
    if (!err) return next();
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? "Each ticket must be under 10 MB."
        : err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE"
          ? `You can upload up to ${MAX_FILES} files at a time.`
          : err.message || "Could not upload the tickets.";
    return res.status(400).json({ success: false, message });
  });

// trains: [{ label, no, group }] sent by the admin page (the tour's trains)
const parseTrains = (raw) => {
  try {
    const list = JSON.parse(raw || "[]");
    return Array.isArray(list) ? list.filter((t) => t && t.label) : [];
  } catch {
    return [];
  }
};

// ── admin: upload ──
export const uploadTnrTickets = async (req, res) => {
  try {
    const tnr = cleanTnr(req.params.tnr);
    if (!validTnr(tnr)) return res.status(400).json({ success: false, message: "Invalid TNR." });
    const files = req.files || [];
    if (!files.length) return res.status(400).json({ success: false, message: "Choose at least one ticket file." });

    const kind = req.body.kind === "cancelled" ? "cancelled" : "ticket";
    const chosenGroup = GROUPS.includes(req.body.group) ? req.body.group : "";
    const chosenLabel = String(req.body.trainLabel || "").slice(0, 120);
    const trains = parseTrains(req.body.trains);
    const tourId = String(req.body.tourId || "").slice(0, 40);

    const dir = path.join(ROOT, tnr);
    await fs.promises.mkdir(dir, { recursive: true });

    const saved = [];
    for (const file of files) {
      file.originalname = fixName(file.originalname);
      const mime = mimeOf(file);
      let trainNo = "";
      let pnr = "";
      let route = "";
      if (mime === "application/pdf") {
        try {
          const t = await parseIrctcPdf(file.buffer);
          trainNo = t?.trainNo || "";
          pnr = t?.pnr || "";
          if (t?.from && t?.to) route = `${t.from} TO ${t.to}${trainNo ? ` (${trainNo})` : ""}`;
          else if (trainNo) route = `Train ${trainNo}`;
        } catch {
          /* not an IRCTC PDF: keep it, just without train details */
        }
      }
      // heading: what the admin picked, else the tour train with the same number, else "Not sorted"
      let group = chosenGroup;
      let trainLabel = chosenLabel;
      if (trainNo && !trainLabel) {
        // uploaded under a heading: only that heading's trains; else any tour train
        const match = trains.find((t) => String(t.no) === String(trainNo) && (!group || t.group === group));
        if (match) {
          group = group || (GROUPS.includes(match.group) ? match.group : "other");
          trainLabel = match.label;
        }
      }
      const storedName = `${Date.now()}-${crypto.randomBytes(8).toString("hex")}${TYPES[mime]}`;
      await fs.promises.writeFile(path.join(dir, storedName), file.buffer);
      const doc = await tnrTicketModel.create({
        tnr,
        tourId,
        kind,
        group: group || "other",
        trainLabel,
        trainNo,
        route,
        pnr,
        fileName: String(file.originalname || `ticket${TYPES[mime]}`).slice(0, 200),
        storedName,
        mime,
        size: file.size || file.buffer.length,
      });
      saved.push(publicView(doc));
    }
    return res.json({ success: true, message: `${saved.length} file(s) uploaded`, tickets: saved });
  } catch (error) {
    console.error("uploadTnrTickets:", error);
    return res.status(500).json({ success: false, message: "Could not save the tickets." });
  }
};

// ── list (admin + customer) ──
const listFor = async (tnr) =>
  (await tnrTicketModel.find({ tnr }).sort({ kind: 1, group: 1, createdAt: 1 }).lean()).map(publicView);

export const listTnrTickets = async (req, res) => {
  try {
    const tnr = cleanTnr(req.params.tnr);
    if (!validTnr(tnr)) return res.status(400).json({ success: false, message: "Invalid TNR." });
    return res.json({ success: true, tickets: await listFor(tnr) });
  } catch (error) {
    console.error("listTnrTickets:", error);
    return res.status(500).json({ success: false, message: "Could not load the tickets." });
  }
};

// ── send one file ──
const sendFile = async (res, doc) => {
  const p = filePath(doc);
  try {
    await fs.promises.access(p);
  } catch {
    return res.status(404).json({ success: false, message: "Ticket file is missing on the server." });
  }
  res.setHeader("Content-Type", doc.mime);
  res.setHeader("Content-Disposition", `inline; filename="${encodeURIComponent(doc.fileName)}"`);
  res.setHeader("Cache-Control", "private, no-store");
  return fs.createReadStream(p).pipe(res);
};

export const getTnrTicketFile = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid ticket." });
    const doc = await tnrTicketModel.findById(req.params.id).lean();
    if (!doc) return res.status(404).json({ success: false, message: "Ticket not found." });
    return sendFile(res, doc);
  } catch (error) {
    console.error("getTnrTicketFile:", error);
    return res.status(500).json({ success: false, message: "Could not open the ticket." });
  }
};

// ── admin: change heading / mark cancelled ──
export const updateTnrTicket = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid ticket." });
    const set = {};
    if (["ticket", "cancelled"].includes(req.body.kind)) set.kind = req.body.kind;
    if (GROUPS.includes(req.body.group)) set.group = req.body.group;
    if (typeof req.body.trainLabel === "string") set.trainLabel = req.body.trainLabel.slice(0, 120);
    const doc = await tnrTicketModel.findByIdAndUpdate(req.params.id, { $set: set }, { new: true }).lean();
    if (!doc) return res.status(404).json({ success: false, message: "Ticket not found." });
    return res.json({ success: true, ticket: publicView(doc) });
  } catch (error) {
    console.error("updateTnrTicket:", error);
    return res.status(500).json({ success: false, message: "Could not update the ticket." });
  }
};

// ── admin: delete ──
export const deleteTnrTicket = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid ticket." });
    const doc = await tnrTicketModel.findByIdAndDelete(req.params.id).lean();
    if (!doc) return res.status(404).json({ success: false, message: "Ticket not found." });
    await fs.promises.unlink(filePath(doc)).catch(() => {});
    return res.json({ success: true, message: "Ticket deleted" });
  } catch (error) {
    console.error("deleteTnrTicket:", error);
    return res.status(500).json({ success: false, message: "Could not delete the ticket." });
  }
};

// ── customer: file of a ticket that belongs to this TNR ──
export const getTnrTicketFileForTnr = async (req, res) => {
  try {
    const tnr = cleanTnr(req.params.tnr);
    if (!validTnr(tnr) || !mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid ticket." });
    }
    const doc = await tnrTicketModel.findOne({ _id: req.params.id, tnr }).lean();
    if (!doc) return res.status(404).json({ success: false, message: "Ticket not found." });
    return sendFile(res, doc);
  } catch (error) {
    console.error("getTnrTicketFileForTnr:", error);
    return res.status(500).json({ success: false, message: "Could not open the ticket." });
  }
};