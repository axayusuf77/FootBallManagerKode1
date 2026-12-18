#!/usr/bin/env node
"use strict";
/**
 * Pembuat Paket OTA Update (Zero-Dependency, pure Node.js).
 * Mengemas seluruh folder www/ menjadi arsip ZIP standar + manifest.json di folder ota-releases/.
 *
 * Contoh pemakaian:
 *   node scripts/build-ota.js
 *   node scripts/build-ota.js --bump patch --notes "Perbaikan AI kiper & UI baru"
 *   node scripts/build-ota.js --version 2.1.0 --notes "Update besar musim baru"
 */
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const crypto = require("crypto");

// ===== LOKASI RILIS (relatif terhadap manifest.json, jadi berlaku di GitHub Raw maupun server lokal) =====
// Repo & branch GitHub diatur di bagian atas www/js/engine/ota.js
const ZIP_BASE_URL = "";          // ZIP satu folder dengan manifest.json (ota-releases/)
const WWW_BASE_URL = "../www/";   // file lepas untuk update mode Web/PWA

const ROOT = path.resolve(__dirname, "..");
const WWW = path.join(ROOT, "www");
const OUT_DIR = path.join(ROOT, "ota-releases");
const VERSION_PATH = path.join(WWW, "version.json");
const PKG_PATH = path.join(ROOT, "package.json");

/* ------------------------------------------------ CRC32 & ZIP Builder */
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[n] = c >>> 0;
}
function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function dosTimeDate(date) {
  const yr = Math.max(1980, date.getFullYear());
  const time = ((date.getHours() & 0x1f) << 11) | ((date.getMinutes() & 0x3f) << 5) | ((date.getSeconds() >> 1) & 0x1f);
  const dt = (((yr - 1980) & 0x7f) << 9) | (((date.getMonth() + 1) & 0x0f) << 5) | (date.getDate() & 0x1f);
  return { time, dt };
}
function createZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  const now = new Date();
  const { time, dt } = dosTimeDate(now);

  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, "utf8");
    const raw = e.data;
    const crc = crc32(raw);
    const deflated = zlib.deflateRawSync(raw, { level: 6 });
    const useDeflate = deflated.length < raw.length;
    const compData = useDeflate ? deflated : raw;
    const method = useDeflate ? 8 : 0;

    // Local File Header (30 bytes + name)
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);        // version needed
    lh.writeUInt16LE(0x0800, 6);    // UTF-8 filename flag
    lh.writeUInt16LE(method, 8);
    lh.writeUInt16LE(time, 10);
    lh.writeUInt16LE(dt, 12);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(compData.length, 18);
    lh.writeUInt32LE(raw.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);

    localParts.push(lh, nameBuf, compData);

    // Central Directory Header (46 bytes + name)
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);        // version made by
    ch.writeUInt16LE(20, 6);        // version needed
    ch.writeUInt16LE(0x0800, 8);    // UTF-8
    ch.writeUInt16LE(method, 10);
    ch.writeUInt16LE(time, 12);
    ch.writeUInt16LE(dt, 14);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(compData.length, 20);
    ch.writeUInt32LE(raw.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt16LE(0, 30);
    ch.writeUInt16LE(0, 32);
    ch.writeUInt16LE(0, 34);
    ch.writeUInt16LE(0, 36);
    ch.writeUInt32LE(0, 38);
    ch.writeUInt32LE(offset, 42);

    centralParts.push(ch, nameBuf);
    offset += lh.length + nameBuf.length + compData.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

function walkFiles(dir, prefix = "") {
  const out = [];
  for (const name of fs.readdirSync(dir).sort()) {
    if (name === ".git" || name === "node_modules" || name === ".DS_Store") continue;
    const full = path.join(dir, name);
    const rel = prefix ? `${prefix}/${name}` : name;
    const st = fs.statSync(full);
    if (st.isDirectory()) out.push(...walkFiles(full, rel));
    else if (st.isFile()) out.push({ full, rel });
  }
  return out;
}

function bumpVersion(cur, kind) {
  const [maj, min, pat] = String(cur || "2.0.0").split(".").map((n) => parseInt(n, 10) || 0);
  if (kind === "major") return `${maj + 1}.0.0`;
  if (kind === "minor") return `${maj}.${min + 1}.0`;
  return `${maj}.${min}.${pat + 1}`;
}

function parseArgs(argv) {
  const res = { bump: null, version: null, notes: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--bump" && argv[i + 1]) res.bump = argv[++i];
    else if (a === "--version" && argv[i + 1]) res.version = argv[++i];
    else if (a === "--notes" && argv[i + 1]) res.notes.push(argv[++i]);
  }
  return res;
}

function buildOta(opts = {}) {
  const verObj = JSON.parse(fs.readFileSync(VERSION_PATH, "utf8"));
  let changedVer = false;
  if (opts.version) {
    verObj.version = String(opts.version);
    verObj.build = (Number(verObj.build) || 200) + 1;
    changedVer = true;
  } else if (opts.bump) {
    verObj.version = bumpVersion(verObj.version, opts.bump);
    verObj.build = (Number(verObj.build) || 200) + 1;
    changedVer = true;
  }
  if (opts.notes && opts.notes.length) {
    verObj.notes = opts.notes;
    changedVer = true;
  }
  if (changedVer) {
    verObj.releasedAt = new Date().toISOString().slice(0, 10);
    fs.writeFileSync(VERSION_PATH, JSON.stringify(verObj, null, 2) + "\n", "utf8");
    if (fs.existsSync(PKG_PATH)) {
      const pkg = JSON.parse(fs.readFileSync(PKG_PATH, "utf8"));
      pkg.version = verObj.version;
      fs.writeFileSync(PKG_PATH, JSON.stringify(pkg, null, 2) + "\n", "utf8");
    }
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const fileList = walkFiles(WWW);
  const entries = [];
  const manifestFiles = [];

  for (const f of fileList) {
    const data = fs.readFileSync(f.full);
    const sha256 = crypto.createHash("sha256").update(data).digest("hex");
    entries.push({ name: f.rel, data });
    manifestFiles.push({ path: f.rel, sha256, size: data.length });
  }

  const zipBuf = createZip(entries);
  const zipSha = crypto.createHash("sha256").update(zipBuf).digest("hex");
  const verZipName = `bundle-v${verObj.version}.zip`;
  const verZipPath = path.join(OUT_DIR, verZipName);
  const latestZipPath = path.join(OUT_DIR, "bundle-latest.zip");

  fs.writeFileSync(verZipPath, zipBuf);
  fs.writeFileSync(latestZipPath, zipBuf);

  const manifest = {
    latest: verObj.version,
    build: verObj.build,
    releasedAt: verObj.releasedAt,
    notes: verObj.notes || [],
    mandatory: false,
    zipUrl: `${ZIP_BASE_URL}${verZipName}`,
    latestZipUrl: `${ZIP_BASE_URL}bundle-latest.zip`,
    sha256: zipSha,
    sizeBytes: zipBuf.length,
    baseUrl: WWW_BASE_URL,
    files: manifestFiles,
  };
  const manifestPath = path.join(OUT_DIR, "manifest.json");
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");

  return { manifest, verZipPath, latestZipPath, manifestPath, fileCount: entries.length };
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  const out = buildOta(args);
  console.log(`OTA Bundle v${out.manifest.latest} (#${out.manifest.build}) berhasil dibuat!`);
  console.log(`- File dikemas : ${out.fileCount} aset dari www/`);
  console.log(`- Arsip ZIP    : ${out.verZipPath} (${(out.manifest.sizeBytes / 1024).toFixed(1)} KB)`);
  console.log(`- Manifest     : ${out.manifestPath}`);
}

module.exports = { buildOta, createZip, crc32 };
