// utils/ipLocationDb.js
// IP → { country_code, state1, city, latitude, longitude } for Website Traffic.
// Data: DB-IP "IP to City Lite" (free, CC BY 4.0 — "IP Geolocation by DB-IP" link is on the admin page).
//
// UPDATES ITSELF — nothing to do by hand:
//   • The backend checks once a day. When a new month starts it downloads the new DB-IP file
//     (https://download.db-ip.com/free/dbip-city-lite-YYYY-MM.mmdb.gz, ~60 MB) and switches to it.
//     If DB-IP is not reachable, it tries the same file on the jsDelivr CDN.
//   • File is kept OUTSIDE the git folder: <home>/.gv-traffic-geo/dbip-city-lite.mmdb (~125 MB)
//     (set TRAFFIC_GEO_DIR in .env to use another folder; TRAFFIC_GEO_AUTOUPDATE=off to stop updates).
//   • A broken / half download is never used — the new file is tested first, the old one stays until then.
//   • Until the first download finishes, it uses the npm package @ip-location-db/dbip-city-mmdb (if installed).
// Website visits are always saved — if location cannot be found it is just left empty.
import fs from "fs";
import os from "os";
import path from "path";
import https from "https";
import zlib from "zlib";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const DIR = process.env.TRAFFIC_GEO_DIR || path.join(os.homedir(), ".gv-traffic-geo");
const FILE = path.join(DIR, "dbip-city-lite.mmdb");
const STATE = path.join(DIR, "last-check.json");
const LOCK = path.join(DIR, "download.lock");
const AUTO = String(process.env.TRAFFIC_GEO_AUTOUPDATE || "on").toLowerCase() !== "off";
const DAY = 24 * 60 * 60 * 1000;
const log = (...a) => console.log("[traffic-geo]", ...a);

let maxmindLib;
const maxmind = async () => {
  if (maxmindLib === undefined) {
    try { maxmindLib = (await import("maxmind")).default; } catch { maxmindLib = null; }
  }
  return maxmindLib;
};

// ─── Readers ───
let mainDb = null; // { reader, mtime } — the downloaded DB-IP file (IPv4 + IPv6 in one file)
let pkgDb; // undefined = not tried, null = not installed — the old npm package (fallback)
let lastStat = 0;
const openMain = async () => {
  // Re-open when the file changed (another pm2 process may have downloaded it). Checked at most once a minute.
  if (mainDb && Date.now() - lastStat < 60000) return mainDb;
  lastStat = Date.now();
  let mtime = 0;
  try { mtime = fs.statSync(FILE).mtimeMs; } catch { mainDb = null; return null; }
  if (mainDb && mainDb.mtime === mtime) return mainDb;
  const mm = await maxmind();
  if (!mm) return null;
  try {
    mainDb = { reader: await mm.open(FILE), mtime };
    log("using", FILE, "built", buildMonth(mainDb.reader) || "?");
  } catch (e) {
    log("could not open", FILE, "-", e.message);
    mainDb = null;
  }
  return mainDb;
};
const openPkg = async () => {
  if (pkgDb !== undefined) return pkgDb;
  pkgDb = null;
  const mm = await maxmind();
  if (!mm) return null;
  try {
    const dir = require.resolve("@ip-location-db/dbip-city-mmdb/package.json").replace(/package\.json$/, "");
    const [v4, v6] = await Promise.all([mm.open(`${dir}dbip-city-ipv4.mmdb`), mm.open(`${dir}dbip-city-ipv6.mmdb`)]);
    pkgDb = { v4, v6 };
  } catch { pkgDb = null; }
  return pkgDb;
};

// Same shape from both file types
export const lookupIp = async (ip, ver) => {
  const main = await openMain();
  if (main) {
    const r = main.reader.get(ip);
    if (!r?.country?.iso_code) return null;
    return {
      country_code: r.country.iso_code,
      state1: r.subdivisions?.[0]?.names?.en || "",
      city: r.city?.names?.en || "",
      latitude: r.location?.latitude,
      longitude: r.location?.longitude,
    };
  }
  const pkg = await openPkg();
  if (pkg) {
    const r = (ver === 6 ? pkg.v6 : pkg.v4).get(ip);
    return r?.country_code ? r : null;
  }
  return null; // caller falls back to geoip-lite
};

// ─── Monthly self-update ───
const ym = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
const buildMonth = (reader) => {
  const e = reader?.metadata?.buildEpoch;
  return e ? ym(new Date(e)) : "";
};
const readState = () => { try { return JSON.parse(fs.readFileSync(STATE, "utf8")); } catch { return {}; } };
const writeState = (s) => { try { fs.writeFileSync(STATE, JSON.stringify(s)); } catch { /* */ } };

// Download url → gunzip → dest. Follows redirects. Resolves false on 404.
const download = (url, dest, hops = 0) => new Promise((resolve, reject) => {
  const req = https.get(url, { headers: { "User-Agent": "gv-website-traffic" }, timeout: 120000 }, (res) => {
    if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && hops < 5) {
      res.resume();
      return resolve(download(new URL(res.headers.location, url).toString(), dest, hops + 1));
    }
    if (res.statusCode === 404) { res.resume(); return resolve(false); }
    if (res.statusCode !== 200) { res.resume(); return reject(new Error(`HTTP ${res.statusCode}`)); }
    const out = fs.createWriteStream(dest);
    const gz = zlib.createGunzip();
    const fail = (e) => { out.destroy(); reject(e); };
    res.on("error", fail); gz.on("error", fail); out.on("error", fail);
    out.on("finish", () => resolve(true));
    res.pipe(gz).pipe(out);
  });
  req.on("timeout", () => req.destroy(new Error("timeout")));
  req.on("error", reject);
});

// Test a downloaded file before using it (must open and know a well-known IP)
const looksGood = async (file) => {
  const mm = await maxmind();
  if (!mm) return "";
  try {
    if (fs.statSync(file).size < 20 * 1024 * 1024) return "";
    const r = await mm.open(file);
    if (r.get("8.8.8.8")?.country?.iso_code !== "US") return "";
    return buildMonth(r) || "unknown";
  } catch { return ""; }
};

let running = false;
export const updateIfNeeded = async () => {
  if (running || !AUTO) return;
  running = true;
  const tmp = path.join(DIR, `download-${process.pid}.tmp`);
  let lockFd = null;
  try {
    fs.mkdirSync(DIR, { recursive: true });
    const now = new Date();
    const want = ym(now);
    const main = await openMain();
    const have = main ? buildMonth(main.reader) : "";
    if (have === want) return; // already this month's data
    const st = readState();
    if (st.at && Date.now() - st.at < DAY) return; // tried in the last 24 h
    // Only one process downloads (pm2 may run more than one); a lock older than 1 h is stale
    try {
      if (Date.now() - fs.statSync(LOCK).mtimeMs > 60 * 60 * 1000) fs.unlinkSync(LOCK);
    } catch { /* no lock */ }
    try { lockFd = fs.openSync(LOCK, "wx"); } catch { return; }
    writeState({ at: Date.now(), have });

    const prev = ym(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)));
    const urls = [`https://download.db-ip.com/free/dbip-city-lite-${want}.mmdb.gz`];
    // New month's file not out yet (first days of the month) → only fill in if we have nothing / very old data
    if (!have || have < prev) {
      urls.push(`https://download.db-ip.com/free/dbip-city-lite-${prev}.mmdb.gz`);
      urls.push("https://cdn.jsdelivr.net/npm/dbip-city-lite/dbip-city-lite.mmdb.gz");
    }
    for (const url of urls) {
      try {
        const ok = await download(url, tmp);
        if (!ok) { log("not published yet:", url); continue; }
        const month = await looksGood(tmp);
        if (!month) { log("downloaded file failed the check, not used:", url); continue; }
        if (have && month <= have) { log("no newer data at", url); continue; }
        fs.renameSync(tmp, FILE); // switch in one step — readers pick it up within a minute
        lastStat = 0;
        writeState({ at: Date.now(), have: month });
        log(`updated to DB-IP ${month}`);
        return;
      } catch (e) {
        log("download failed:", url, "-", e.message);
      }
    }
  } catch (e) {
    log("update check failed -", e.message);
  } finally {
    try { fs.unlinkSync(tmp); } catch { /* */ }
    if (lockFd !== null) { try { fs.closeSync(lockFd); fs.unlinkSync(LOCK); } catch { /* */ } }
    running = false;
  }
};

// Check 1 minute after the backend starts, then every 6 hours (the 24 h rule above stops repeat downloads)
if (AUTO) {
  setTimeout(() => { updateIfNeeded(); }, 60 * 1000).unref();
  setInterval(() => { updateIfNeeded(); }, 6 * 60 * 60 * 1000).unref();
}