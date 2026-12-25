// controllers/nameListController.js — Name List: train tickets bulk upload → coach / seat
//   POST /api/tour/name-list/parse-tickets  (field "tickets", max 30 files)
//   • IRCTC e-ticket PDF  → PNR, train, passengers (peyar ticket la irukku)
//   • Counter ticket photo (JPG / PNG / WEBP) → OCR la coach / berth / sex / age; peyar = file name
//   Save panradhu illa — padichu frontend ku anuppum. Frontend la match panni preview, apram "Save All".
import multer from "multer";
import { parseIrctcPdf } from "../utils/irctcTicket.js";
import { readTicketPhoto, nameFromFile, tnrFromFile } from "../utils/ticketPhoto.js";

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

const MAX_FILES = 30;
const isPdf = (f) => f.mimetype === "application/pdf" || /\.pdf$/i.test(f.originalname || "");
const isPhoto = (f) => /^image\/(jpeg|png|webp)$/.test(f.mimetype) || /\.(jpe?g|png|webp)$/i.test(f.originalname || "");

export const ticketUpload = (req, res, next) =>
  multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024, files: MAX_FILES },
    fileFilter: (r, file, cb) => {
      const ok = isPdf(file) || isPhoto(file);
      cb(ok ? null : new Error("Upload IRCTC e-ticket PDFs or ticket photos (JPG / PNG)."), ok);
    },
  }).array("tickets", MAX_FILES)(req, res, (err) => {
    if (!err) return next();
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? "Each ticket must be under 10 MB."
        : err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE"
          ? `You can upload up to ${MAX_FILES} tickets at a time.`
          : err.message || "Could not upload the tickets.";
    return res.status(400).json({ success: false, message });
  });

const readPdf = (f) => {
  const t = parseIrctcPdf(f.buffer);
  if (!t.passengers.length) return { file: f.originalname, ok: false, error: "No passengers found. Is this an IRCTC e-ticket PDF?", ...t };
  if (!t.trainNo) return { file: f.originalname, ok: false, error: "Train number not found in this ticket.", ...t };
  return { file: f.originalname, ok: true, source: "pdf", ...t };
};

const readPhoto = async (f) => {
  const name = nameFromFile(f.originalname);
  const t = await readTicketPhoto(f.buffer);
  // Seat padikka mudiyalanaalum ok — peyar file name la irundhu; frontend la photo paathu type pannalaam
  return { file: f.originalname, ok: true, source: "photo", nameFromFile: name, tnrFromFile: tnrFromFile(f.originalname), trainName: "", journeyDate: "", ...t };
};

export const parseTrainTickets = async (req, res) => {
  try {
    const files = req.files || [];
    if (!files.length) return res.status(400).json({ success: false, message: "Choose at least one ticket." });
    const tickets = [];
    for (const f of files) {
      f.originalname = fixName(f.originalname);
      try {
        tickets.push(isPdf(f) ? readPdf(f) : await readPhoto(f));
      } catch (e) {
        console.error("[nameList] ticket read failed:", f.originalname, e.message);
        tickets.push({ file: f.originalname, ok: false, error: "This file could not be read.", passengers: [] });
      }
    }
    return res.json({ success: true, tickets });
  } catch (error) {
    console.error("[nameList] parseTrainTickets error:", error);
    return res.status(500).json({ success: false, message: "Could not read the tickets. Please try again." });
  }
};