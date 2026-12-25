// utils/irctcTicket.js — IRCTC e-ticket (ERS) PDF la irundhu PNR, train, passengers + coach/seat edukkum.
//   PDF la text layer irukkum (scan illa) → mupdf vechu text eduthu regex la padikkirom. OCR theva illa.
//   Ovvoru passenger: { name, age, gender, bookingStatus, currentStatus, coach, seat, berth }
import mupdf from "mupdf";

// PDF ella pages text um (page by page)
export const pdfText = (buffer) => {
  let doc = null;
  try {
    doc = mupdf.Document.openDocument(buffer, "application/pdf");
    const out = [];
    const pages = Math.min(doc.countPages(), 6);
    for (let i = 0; i < pages; i += 1) {
      let page = null;
      let st = null;
      try {
        page = doc.loadPage(i);
        st = page.toStructuredText("preserve-whitespace");
        out.push(st.asText() || "");
      } finally {
        try { st?.destroy(); } catch { /* ignore */ }
        try { page?.destroy(); } catch { /* ignore */ }
      }
    }
    return out.join("\n");
  } finally {
    try { doc?.destroy(); } catch { /* ignore */ }
  }
};

const STATUS_WORD = "CNF|RAC|RLWL|PQWL|GNWL|TQWL|CKWL|RSWL|NPQWL|RQWL|DPWL|WL|NOSB|CAN|NR";
// "CNF/B1/49/LOWER", "RAC//6/", "RLWL/12", "WL/5" — kaali "//" um varum (B2B ERS)
const STATUS_TOKEN = new RegExp(`\\b(?:${STATUS_WORD})(?:\\s*\\/[A-Z0-9]*)*(?:\\s+(?:LOWER|UPPER|MIDDLE|WINDOW\\s+SIDE|AISLE))?`, "gi");
const CLASS_CODES = new Set(["SL", "1A", "2A", "3A", "3E", "CC", "EC", "2S", "FC", "EA", "EV", "VS", "GN", "TQ", "PT", "LD", "SS", "HP", "DF", "PH", "YU", "RE", "RAC", "CNF", "WL", "ERS", "HRS", "KM"]);

// "CNF/B1/49/LOWER" → { statusCode: "CNF", coach: "B1", seat: "49", berth: "LOWER", waitNo: "" }
// "RAC//6/" → { statusCode: "RAC", waitNo: "6" }   "WL/5" → { statusCode: "WL", waitNo: "5" }
export const seatFromStatus = (status = "") => {
  const s = String(status).toUpperCase().replace(/\s*\/\s*/g, "/").trim();
  const statusCode = (s.match(/^[A-Z]+/) || [""])[0];
  const m = s.match(/(?:^|\/)([A-Z]{1,3}\d{1,2})\/(\d{1,3})(?:\/([A-Z ]+))?/);
  if (m) return { statusCode, coach: m[1], seat: m[2], berth: (m[3] || "").trim(), waitNo: "" };
  const n = s.split("/").slice(1).find((x) => /^\d{1,4}$/.test(x)) || "";
  return { statusCode, coach: "", seat: "", berth: "", waitNo: n };
};

const cleanName = (n) =>
  String(n || "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();

const GENDER = { M: "Male", MALE: "Male", F: "Female", FEMALE: "Female", T: "Transgender", TRANSGENDER: "Transgender" };

// Passenger rows — table cells vera vera line la vandhaalum padikka ellaa text um oru line aakkurom
const passengersFrom = (text) => {
  const flat = ` ${text.replace(/\s+/g, " ")} `;
  const re = new RegExp(
    // "1." / "1"  NAME (1-7 words)  AGE  GENDER  status…
    String.raw`\s(\d{1,2})\.?\s+((?:[A-Za-z][A-Za-z.'-]*\s+){0,6}?[A-Za-z][A-Za-z.'-]*)\s+(\d{1,3})\s*(?:Yrs?\.?|Years)?\s+(Male|Female|Transgender|M|F|T)\s+(.{0,90}?)(?=\s\d{1,2}\.?\s+[A-Za-z]|\s(?:Transaction|Total|Ticket\s+Fare|Acronyms|IR\s+recovers|Please|Customer|Note|Agent|Insurance|Convenience|Base\s+Fare|Booked|Contact|Disclaimer|\*)|\s*$)`,
    "gi",
  );
  const rows = [];
  let m;
  while ((m = re.exec(flat))) {
    const statuses = (m[5].match(STATUS_TOKEN) || []).map((s) => s.toUpperCase().replace(/\s*\/\s*/g, "/").replace(/\s+/g, " "));
    if (!statuses.length) continue; // status illaadha line passenger illa
    const name = cleanName(m[2]);
    if (!name || /^(NAME|PASSENGER|ADULT|CHILD)$/.test(name)) continue;
    const bookingStatus = statuses[0];
    const currentStatus = statuses[statuses.length - 1];
    // Current status mudhal (chart aana apram); adhula coach illana booking status la coach irundhaa adhu
    let seat = seatFromStatus(currentStatus);
    if (!seat.coach) {
      const b = seatFromStatus(bookingStatus);
      if (b.coach && seat.statusCode === "CNF") seat = b;
    }
    rows.push({
      no: Number(m[1]),
      name,
      age: Number(m[3]),
      gender: GENDER[m[4].toUpperCase()] || m[4],
      bookingStatus,
      currentStatus,
      ...seat,
    });
  }
  // Same passenger rendu thadavai varaama (page header repeat)
  const seen = new Set();
  return rows.filter((r) => {
    const k = `${r.no}|${r.name}|${r.age}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

const TRAIN_NAME_END = /\s{2,}|\s+(?:SLEEPER|THIRD\s+AC|SECOND\s+AC|FIRST\s+AC|AC\s+(?:3|2|CHAIR|FIRST|THREE|TWO)|EXEC|CHAIR\s+CAR|SECOND\s+SITTING|GENERAL|TATKAL|PREMIUM|LADIES|Quota|Class|Distance|Booking|Departure|Arrival)\b|\s*\((?:SL|3A|2A|1A|CC|3E|2S|EC|FC)\)/i;

export const parseIrctcText = (text = "") => {
  const t = String(text);
  const pnr = (t.match(/PNR[^0-9]{0,160}?(\d{10})\b/i) || [])[1] || "";
  let trainNo = "";
  let trainName = "";
  // "12295/SANGHAMITRA EXP" — B2B ticket la "12295/" nu peyar illaama um varum
  const tm = t.match(/\b(\d{5})\s*\/(?!\d)\s*([A-Za-z][^\n]{0,80})?/);
  if (tm) {
    trainNo = tm[1];
    trainName = (tm[2] || "").split(TRAIN_NAME_END)[0].trim().toUpperCase();
    if (/^(?:AC|SLEEPER|SECOND|FIRST|THIRD|CHAIR|EXEC|GENERAL|CLASS)\b/.test(trainName)) trainName = ""; // peyar illa, class vandhudhu
  } else {
    const tn = t.match(/Train\s*(?:No\.?|Number)?[^0-9]{0,40}(\d{5})\b/i);
    if (tn) trainNo = tn[1];
  }
  const codes = (t.match(/\(([A-Z]{2,5})\)/g) || []).map((c) => c.slice(1, -1)).filter((c) => !CLASS_CODES.has(c));
  const dateM =
    t.match(/(?:Start\s*Date|Departure|Date\s*of\s*Journey|Journey\s*Date)[^0-9]{0,40}?(?:\d{1,2}:\d{2}\s+)?(\d{1,2}[-/ ](?:[A-Za-z]{3}|\d{1,2})[-/ ]\d{4})/i) ||
    t.match(/\b(\d{1,2}-[A-Za-z]{3}-\d{4})\b/);
  return {
    pnr,
    trainNo,
    trainName,
    from: codes[0] || "",
    to: codes.length > 1 ? codes[codes.length - 1] : "",
    journeyDate: dateM ? dateM[1] : "",
    passengers: passengersFrom(t),
  };
};

export const parseIrctcPdf = (buffer) => parseIrctcText(pdfText(buffer));
