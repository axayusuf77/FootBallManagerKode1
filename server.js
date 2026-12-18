"use strict";
/**
 * Server pengembangan lokal & host OTA Update (100% Node.js bawaan, tanpa dependensi eksternal).
 * Jalankan:
 *   node server.js          -> http://localhost:8000
 *   node server.js --hp     -> bisa dibuka dari HP / APK Capacitor via Wi-Fi yang sama
 *   node server.js --port 8123
 */
const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");

const ROOT = __dirname;
const WWW = path.join(ROOT, "www");
const OTA_DIR = path.join(ROOT, "ota-releases");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".zip": "application/zip",
  ".wasm": "application/wasm",
};

function parseArgs(argv) {
  const out = { host: "127.0.0.1", port: 8000, hp: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--hp") out.hp = true;
    else if (a === "--host" && argv[i + 1]) out.host = argv[++i];
    else if (a === "--port" && argv[i + 1]) out.port = parseInt(argv[++i], 10) || 8000;
  }
  if (out.hp) out.host = "0.0.0.0";
  return out;
}

function getLanIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === "IPv4" && !net.internal) return net.address;
    }
  }
  return null;
}

function sendFile(res, filePath, cacheControl = "no-store") {
  fs.readFile(filePath, (err, buf) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: "tidak ditemukan" }));
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Content-Length": buf.length,
      "Cache-Control": cacheControl,
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    res.end(buf);
  });
}

function createServer() {
  return http.createServer((req, res) => {
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      });
      res.end();
      return;
    }
    const rawPath = (req.url || "/").split("?")[0];
    let clean = decodeURIComponent(rawPath);

    // Endpoint OTA manifest & bundle (.zip / file patch)
    if (clean.startsWith("/ota/")) {
      const rel = clean.slice("/ota/".length);
      const target = path.resolve(OTA_DIR, rel);
      if (!target.startsWith(OTA_DIR + path.sep) && target !== OTA_DIR) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }
      if (fs.existsSync(target) && fs.statSync(target).isFile()) {
        sendFile(res, target);
        return;
      }
      // Fallback manifest.json dinamis dari www/version.json jika ota-releases/manifest.json belum dibuat
      if (rel === "manifest.json") {
        const verPath = path.join(WWW, "version.json");
        try {
          const ver = JSON.parse(fs.readFileSync(verPath, "utf-8"));
          const manifest = {
            latest: ver.version,
            build: ver.build,
            releasedAt: ver.releasedAt,
            notes: ver.notes || [],
            mandatory: false,
            zipUrl: "/ota/bundle-latest.zip",
            files: [],
          };
          const body = Buffer.from(JSON.stringify(manifest, null, 2));
          res.writeHead(200, {
            "Content-Type": "application/json; charset=utf-8",
            "Content-Length": body.length,
            "Cache-Control": "no-store",
            "Access-Control-Allow-Origin": "*",
          });
          res.end(body);
          return;
        } catch (e) { /* lanjut 404 */ }
      }
      res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: "OTA resource tidak ditemukan. Jalankan 'npm run ota:build' dulu." }));
      return;
    }

    // manifest.json menunjuk file web lewat "../www/" (struktur repo GitHub)
    if (clean.startsWith("/www/")) clean = clean.slice("/www".length);
    if (clean === "/") clean = "/index.html";
    const filePath = path.resolve(WWW, clean.replace(/^\/+/, ""));
    if (!filePath.startsWith(WWW + path.sep) && filePath !== WWW) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      sendFile(res, filePath);
      return;
    }
    res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: "tidak ditemukan" }));
  });
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  const server = createServer();
  server.listen(args.port, args.host, () => {
    console.log(`Pixel Pitch Manager (JS) jalan di http://localhost:${args.port}`);
    if (args.host === "0.0.0.0") {
      const ip = getLanIp() || "<IP-laptop>";
      console.log(`Dari HP (Wi-Fi sama): http://${ip}:${args.port}`);
      console.log(`URL OTA Server untuk APK Capacitor: http://${ip}:${args.port}/ota/manifest.json`);
    }
  });
}

module.exports = { createServer };
