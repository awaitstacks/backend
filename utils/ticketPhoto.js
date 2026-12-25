// utils/ticketPhoto.js — reads coach / seat / berth / sex / age from a counter (PRS) thermal ticket PHOTO.
//   Counter tickets don't print the passenger's name, so the name comes from the file name (matched in the frontend).
//   Same readers as the Aadhaar upload: PaddleOCR (runs on this server) + Tesseract.
//   Steps:
//     1. Read the whole photo with PaddleOCR → PNR / train no, and where the "COACH SEAT/BERTH SEX AGE"
//        header line sits.
//     2. Cut out just the passenger rows under that header, enlarge it and soften the dot-matrix dots
//        (blur + contrast) so the letters join up, then read that strip again with PaddleOCR and Tesseract.
//     3. Parse each reader's rows leniently (OCR turns "LB" into "L8", "M 63" into "M63" …) and merge them row by row.
//   Still best effort: every seat read from a photo is shown in amber for the admin to check.
import sharp from "sharp";
import { createWorker } from "tesseract.js";
import fs from "fs";
import os from "os";
import path from "path";

// ── readers ─────────────────────────────────────────────────────────────
let tWorker = null;
const getTesseract = () => {
  if (!tWorker) {
    tWorker = createWorker("eng")
      .then(async (w) => {
        await w.setParameters({ tessedit_pageseg_mode: "6" });
        return w;
      })
      .catch((e) => {
        console.error("[ticketPhoto] Tesseract not available:", String(e?.message || e).slice(0, 200));
        return null;
      });
  }
  return tWorker;
};

// Two PaddleOCR readers: the English model the Aadhaar reader uses (data/paddle, if there) and the package's
// own default model. On faint dot-matrix print they miss different letters, so both are read and merged.
let paddles = null;
const getPaddles = () => {
  if (!paddles) {
    paddles = (async () => {
      const mod = await import("@gutenye/ocr-node");
      const Ocr = mod.default || mod;
      const list = [];
      const rec = new URL("../data/paddle/en_PP-OCRv4_rec.onnx", import.meta.url);
      const dict = new URL("../data/paddle/en_dict.txt", import.meta.url);
      if (fs.existsSync(rec) && fs.existsSync(dict)) {
        list.push(
          await Ocr.create({
            models: { recognitionPath: decodeURIComponent(rec.pathname), dictionaryPath: decodeURIComponent(dict.pathname) },
          }).catch((e) => console.error("[ticketPhoto] PaddleOCR English model failed:", String(e?.message || e).slice(0, 200))),
        );
      }
      list.push(await Ocr.create().catch((e) => console.error("[ticketPhoto] PaddleOCR default model failed:", String(e?.message || e).slice(0, 200))));
      return list.filter(Boolean);
    })().catch((e) => {
      console.error("[ticketPhoto] PaddleOCR not available:", String(e?.message || e).slice(0, 200));
      return [];
    });
  }
  return paddles;
};

const tmpFile = () => path.join(os.tmpdir(), `ticket-${Date.now()}-${Math.random().toString(36).slice(2)}.png`);

// One PaddleOCR reader on a PNG buffer → [{ text, x, y, w, h }]
const paddleItems = async (p, png) => {
  if (!p) return [];
  const tmp = tmpFile();
  try {
    fs.writeFileSync(tmp, png);
    const res = await p.detect(tmp);
    return (Array.isArray(res) ? res : res?.texts || [])
      .filter((t) => t && t.text && Array.isArray(t.box))
      .map((t) => {
        const xs = t.box.map((b) => b[0]);
        const ys = t.box.map((b) => b[1]);
        const x = Math.min(...xs);
        const y = Math.min(...ys);
        return { text: String(t.text), x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
      });
  } catch (e) {
    console.error("[ticketPhoto] PaddleOCR read failed:", String(e?.message || e).slice(0, 200));
    return [];
  } finally {
    fs.unlink(tmp, () => {});
  }
};

// Boxes on the same height → one text line each, left to right
const toLines = (items) => {
  const lines = [];
  [...items]
    .sort((a, b) => a.y - b.y)
    .forEach((b) => {
      const line = lines.find((l) => Math.abs(l.y + l.h / 2 - (b.y + b.h / 2)) < Math.max(l.h, b.h) * 0.6);
      if (line) line.words.push(b);
      else lines.push({ y: b.y, h: b.h, words: [b] });
    });
  return lines.map((l) => l.words.sort((a, b) => a.x - b.x).map((w) => w.text).join(" ")).join("\n");
};

const tesseractText = async (png) => {
  const t = await getTesseract();
  if (!t) return "";
  try {
    const { data } = await t.recognize(png);
    return data.text || "";
  } catch (e) {
    console.error("[ticketPhoto] Tesseract read failed:", String(e?.message || e).slice(0, 200));
    return "";
  }
};

// ── finding the passenger rows ──────────────────────────────────────────
const HEADER_RE = /SEAT\s*\/?\s*BERTH|COACH|SEX\s*AGE|T\.?\s*AUTHORITY/i;
const BELOW_RE = /VALID\s*WITH|CHECK\s*TIM|BKD\s*ON|ORIGINAL\s*ID/i;

// Where the passenger rows are: under the header line, above "VALID WITH ORIGINAL ID", left of the fare columns.
const passengerBox = (items, width, height) => {
  const header = items.find((i) => HEADER_RE.test(i.text));
  if (!header) return null;
  const rowH = Math.max(header.h, 12);
  const top = Math.max(0, header.y + header.h - rowH * 0.2);
  const below = items.filter((i) => i.y > top + rowH && BELOW_RE.test(i.text)).sort((a, b) => a.y - b.y)[0];
  const bottom = Math.min(height, below ? below.y + rowH * 0.2 : top + rowH * 9); // up to 6 passengers
  // the header text runs "COACH SEAT/BERTH SEX AGE T.AUTHORITY …": cut just after AGE
  const m = header.text.toUpperCase().search(/T\.?\s*AUTH/);
  const right = Math.min(width, m > 0 ? header.x + (header.w * m) / header.text.length + rowH : header.x + header.w * 0.5);
  // the reader often misses "COACH" at the start of the header, so leave room for that column
  const left = Math.max(0, header.x - Math.max(rowH * 4, header.w * 0.2));
  return { left: Math.round(left), top: Math.round(top), width: Math.round(right - left), height: Math.round(bottom - top) };
};

// ── parsing ─────────────────────────────────────────────────────────────
const BERTH_RE = /^(?:SLB|SUB|SMB|LB|MB|UB|SL|SU|SM|WS|CB|NC|GN)$/;

// Common dot-matrix misreads → the real text
const cleanRow = (line) =>
  String(line)
    .toUpperCase()
    .replace(/[|]/g, " ")
    .replace(/川/g, "M")
    .replace(/\b(?:L8|LS|1B|IB|LE|L6)\b/g, "LB")
    .replace(/\b(?:U8|UE)\b/g, "UB")
    .replace(/\b(?:M8|ME)\b/g, "MB")
    .replace(/(\d)(LB|UB|MB|SL|SU|SM)\b/g, "$1 $2") // "31LB" → "31 LB"
    .replace(/\bN(\d{2})\b/g, "M$1") // "N63" → "M63"
    .replace(/\b([MF])(\d{1,3})\b/g, "$1 $2") // "M63" → "M 63"
    .replace(/\b([A-Z])Z\b/g, "$12") // coach "AZ" → "A2"
    .replace(/\b([A-Z])O\b/g, "$10")
    .replace(/\b0[0-9OG¢C]\b|\bO[0OG]\b/g, " 00 ") // T.AUTHORITY "00" read as "06", "OG", "0¢"
    .replace(/\s{2,}/g, " ")
    .trim();

const COACH_RE = /^[A-Z]{1,2}\d{1,2}$/;

// One reader's text → rows
const parseRows = (text) => {
  const rows = [];
  String(text)
    .split("\n")
    .map(cleanRow)
    // two passengers read as one line ("7 LB M 63 9 LB F 53") → split after each sex + age
    .flatMap((l) => l.replace(/\b([MF] \d{1,3})(?: 00)?\s+(?=(?:\S+\s+){0,3}(?:SLB|SUB|SMB|LB|MB|UB|SL|SU|SM)\b)/g, "$1\n").split("\n"))
    .filter(Boolean)
    .forEach((line) => {
      const tokens = line.split(" ");
      const berthIdx = tokens.findIndex((t) => BERTH_RE.test(t));
      // sex + age come after the berth ("A3 7 LB M 63")
      const from = berthIdx >= 0 ? berthIdx + 1 : 0;
      const sexIdx = tokens.findIndex((t, i) => i >= from && /^[MF]$/.test(t) && /^\d{1,3}$/.test(tokens[i + 1] || ""));
      // age: after M/F, else the number just before the "00" authority column, else the first number after the berth
      let age = sexIdx >= 0 ? Number(tokens[sexIdx + 1]) : 0;
      if (!age) {
        const zz = tokens.indexOf("00");
        if (zz > 0 && /^\d{1,3}$/.test(tokens[zz - 1])) age = Number(tokens[zz - 1]);
      }
      if (!age && berthIdx >= 0) age = Number(tokens.slice(berthIdx + 1).find((t) => /^\d{1,3}$/.test(t)) || 0);
      if (age > 110) age = 0;
      const gender = sexIdx >= 0 ? (tokens[sexIdx] === "F" ? "Female" : "Male") : "";
      const end = berthIdx >= 0 ? berthIdx : sexIdx >= 0 ? sexIdx : Math.max(0, tokens.indexOf(String(age)));
      let coach = "";
      let seat = "";
      tokens.slice(0, end).forEach((t) => {
        if (!coach && COACH_RE.test(t)) coach = t;
        else if (/^\d{1,2}$/.test(t) && Number(t) > 0 && Number(t) <= 90) seat = String(Number(t));
      });
      // a row needs an age, or else a clear coach + seat + berth ("A2 33 LB" with the age smudged)
      if (!age && !(coach && seat && berthIdx >= 0)) return;
      rows.push({ coach, seat, berth: berthIdx >= 0 ? tokens[berthIdx] : "", gender, age: age || "" });
    });
  return rows;
};

// Several readers' rows → one list, ticket order, each field from whichever reader has it
const FIELDS = ["coach", "seat", "berth", "gender"];
const mergeRows = (lists) => {
  const filled = (list) => list.reduce((s, r) => s + FIELDS.filter((k) => r[k]).length, 0);
  const base = [...lists].sort((a, b) => b.length - a.length || filled(b) - filled(a))[0] || [];
  const out = base.map((r, i) => {
    const row = { ...r };
    lists.forEach((list) => {
      const other =
        list.length === base.length
          ? list[i]
          : list.find((o) => (r.age && o.age === r.age) || (r.coach && r.seat && o.coach === r.coach && o.seat === r.seat));
      if (!other) return;
      [...FIELDS, "age"].forEach((k) => {
        if (!row[k] && other[k]) row[k] = other[k];
      });
    });
    return row;
  });
  // rows another reader found that the best reader missed (same seat = same row)
  lists.forEach((list) =>
    list.forEach((o) => {
      if (!o.seat || !o.coach) return;
      if (out.some((r) => r.seat === o.seat && (!r.coach || r.coach === o.coach))) return;
      if (o.age && out.some((r) => r.age === o.age && r.seat)) return;
      out.push({ ...o });
    }),
  );
  // one ticket = mostly one coach: a row without a coach takes the one the others have
  const coaches = out.map((r) => r.coach).filter(Boolean);
  const common = [...coaches].sort((a, b) => coaches.filter((c) => c === b).length - coaches.filter((c) => c === a).length)[0];
  out.forEach((r) => {
    if (!r.coach && common) r.coach = common;
  });
  // a seat without a coach is still useful: the admin types the coach from the photo
  return out.filter((r) => r.seat);
};

// PNR "300-9625496", then the train number right after it
const ticketIds = (text) => {
  const T = String(text).toUpperCase();
  const pm = T.match(/\b(\d{3})\s*[-–—]\s*(\d{7})/);
  const pnr = pm ? `${pm[1]}${pm[2]}` : "";
  let trainNo = "";
  if (pm) {
    const after = T.slice(pm.index + pm[0].length, pm.index + pm[0].length + 40);
    trainNo = (after.match(/(\d{5})/) || [])[1] || "";
  }
  if (!trainNo) {
    const nums = [...T.matchAll(/\b(\d{5})\b/g)].map((m) => m[1]).filter((n) => !pnr.includes(n));
    trainNo = nums[0] || "";
  }
  return { pnr, trainNo };
};

// Whole-text parse (kept for other callers)
export const parsePrsText = (text = "") => ({ ...ticketIds(text), passengers: mergeRows([parseRows(text)]) });

// ── main ────────────────────────────────────────────────────────────────
export const readTicketPhoto = async (buffer) => {
  const whole = await sharp(buffer).rotate().resize({ width: 2000, height: 2000, fit: "inside" }).png().toBuffer();
  const meta = await sharp(whole).metadata();
  const readers = await getPaddles();
  const texts = [];
  let box = null;
  for (const p of readers) {
    const items = await paddleItems(p, whole);
    texts.push(toLines(items));
    box = box || passengerBox(items, meta.width, meta.height);
  }

  if (box && box.width > 40 && box.height > 20) {
    const strip = () => sharp(whole).extract(box).grayscale().resize({ width: 1800 });
    // dot-matrix print: blur joins the dots into strokes; two strengths
    const soft = await strip().blur(2).normalize().png().toBuffer();
    const strong = await strip().blur(3).normalize().linear(2.2, -180).png().toBuffer();
    for (const img of [soft, strong]) {
      for (const p of readers) texts.push(toLines(await paddleItems(p, img)));
      texts.push(await tesseractText(img));
    }
  } else {
    // header not found (PaddleOCR missing or photo too poor): Tesseract on the whole photo
    const prepared = await sharp(whole).grayscale().resize({ width: 2200 }).normalize().sharpen().png().toBuffer();
    texts.push(await tesseractText(prepared));
  }

  const ids = texts.map(ticketIds);
  return {
    pnr: ids.find((i) => i.pnr)?.pnr || "",
    trainNo: ids.find((i) => i.trainNo)?.trainNo || "",
    passengers: mergeRows(texts.map(parseRows).filter((r) => r.length)),
  };
};

// A TNR in the file name ("SC94HC Dhanalakshmi.png"): 6 letters / digits with at least one of each
const TNR_IN_NAME = /(?:^|[^A-Z0-9])((?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{6})(?=[^A-Z0-9]|$)/i;
export const tnrFromFile = (file = "") => {
  const m = String(file).replace(/\.[a-z0-9]{2,5}$/i, "").match(TNR_IN_NAME);
  return m ? m[1].toUpperCase() : "";
};

// "K SHEEJA BAI.jpeg" → "K SHEEJA BAI", "SC94HC Dhanalakshmi.png" → "DHANALAKSHMI"
export const nameFromFile = (file = "") =>
  String(file)
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .replace(TNR_IN_NAME, " ")
    .replace(/[_\-.()[\]]+/g, " ")
    .replace(/\d+/g, " ")
    .replace(/\b(?:IMG|WA|PXL|DSC|SCAN|SCANNED|PHOTO|TICKET|IMAGE|WHATSAPP|SCREENSHOT|SCREEN SHOT|AT|AM|PM)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();