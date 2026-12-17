"use strict";
/**
 * Impor pemain nyata dari CSV EA SPORTS FC ke www/data/dunia_pemain.json dan www/dunia.js (Node.js).
 * Pakai: node scripts/impor_fc.js path/ke/players.csv
 */
const fs = require("fs");
const path = require("path");
const MS = require("../www/js/engine/match_sim.js");
const SK = require("../www/js/engine/skuad.js");
const { SeededRNG } = require("../www/js/engine/prng.js");

const ROOT = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT, "www", "data");

MS.initData({
  posisi: JSON.parse(fs.readFileSync(path.join(DATA_DIR, "posisi.json"), "utf8")),
  formasi: JSON.parse(fs.readFileSync(path.join(DATA_DIR, "formasi.json"), "utf8")),
  skill: JSON.parse(fs.readFileSync(path.join(DATA_DIR, "skill.json"), "utf8")),
  peran: JSON.parse(fs.readFileSync(path.join(DATA_DIR, "peran.json"), "utf8")),
});

const LIGA = { "Premier League": "epl", "LALIGA EA SPORTS": "laliga", "Serie A Enilive": "seriea", Bundesliga: "bundes", "Ligue 1 McDonald's": "ligue1" };
const NAMA_LIGA = { epl: ["Premier League", "Inggris", "EN"], laliga: ["La Liga", "Spanyol", "ES"], seriea: ["Serie A", "Italia", "IT"], bundes: ["Bundesliga", "Jerman", "DE"], ligue1: ["Ligue 1", "Prancis", "FR"] };
const KODE = {
  Arsenal: "ARS", "Manchester City": "MCI", Liverpool: "LIV", Chelsea: "CHE", "Manchester United": "MUN", "Tottenham Hotspur": "TOT", "Newcastle United": "NEW", "Aston Villa": "AVL",
  "Real Madrid": "RMA", Barcelona: "FCB", "Atlético de Madrid": "ATM", Inter: "INT", "AC Milan": "MIL", Juventus: "JUV", Napoli: "NAP", Roma: "ROM", Lazio: "LAZ", Atalanta: "ATA",
  "Bayern München": "BAY", "Borussia Dortmund": "BVB", "RB Leipzig": "RBL", "Bayer Leverkusen": "LEV", "Paris Saint-Germain": "PSG", Marseille: "MAR", "Olympique Lyonnais": "LYO", "AS Monaco": "MON",
};
const NEG = {
  England: "EN", Spain: "ES", France: "FR", Germany: "DE", Italy: "IT", Brazil: "BR", Holland: "NL", Argentina: "AR", Belgium: "NL", Portugal: "ES", Morocco: "SN", "Côte d'Ivoire": "SN",
  Senegal: "SN", Denmark: "NL", Switzerland: "DE", Sweden: "NL", Austria: "DE", Croatia: "IT", Nigeria: "NG", Japan: "JP", "United States": "EN", Norway: "NL", Ghana: "GH", Poland: "DE",
  Algeria: "SN", Serbia: "IT", Scotland: "EN", Turkey: "IT", Uruguay: "AR", Mali: "SN", Cameroon: "NG", "Republic of Ireland": "EN", Colombia: "AR", Canada: "EN", Wales: "EN",
  "Korea Republic": "KR", Australia: "AU", Indonesia: "ID", Mexico: "AR", Egypt: "SN", Paraguay: "AR", Chile: "AR", "Congo DR": "NG", Guinea: "SN", "Northern Ireland": "EN",
};
const SKILL_MAP = {
  "Finesse Shot": "finesse_shot", "Power Shot": "power_shot", "Low Driven Shot": "low_driven_shot", "Chip Shot": "chip_shot", Acrobatic: "acrobatic", "Precision Header": "precision_header",
  "Dead Ball": "dead_ball", "Long Ball Pass": "long_ball_pass", "Pinged Pass": "pinged_pass", "Incisive Pass": "incisive_pass", "Whipped Pass": "whipped_pass", "Tiki Taka": "tiki_taka",
  Inventive: "inventive", "First Touch": "first_touch", Technical: "technical", Trickster: "trickster", Rapid: "rapid", "Quick Step": "quick_step", Gamechanger: "gamechanger",
  Intercept: "intercept", Anticipate: "anticipate", Jockey: "jockey", "Press Proven": "press_proven", Block: "block", "Slide Tackle": "slide_tackle", Bruiser: "bruiser", Enforcer: "enforcer",
  "Aerial Fortress": "aerial_fortress", Relentless: "relentless", "Long Throw": "long_throw", "Far Reach": "far_reach", Deflector: "deflector", "Cross Claimer": "cross_claimer",
  "Rush Out": "rush_out", "Far Throw": "far_throw", Footwork: "footwork",
};

function parseCsvLine(line) {
  const res = [];
  let cur = "", inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
      else inQ = !inQ;
    } else if (ch === "," && !inQ) {
      res.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  res.push(cur);
  return res;
}

function f(r, k) {
  const n = parseFloat(r[k]);
  return Number.isFinite(n) ? n : 40.0;
}

function main(csvPath) {
  if (!csvPath) {
    console.error("Pakai: node scripts/impor_fc.js path/ke/players.csv");
    process.exit(1);
  }
  const lines = fs.readFileSync(csvPath, "utf8").split(/\r?\n/).filter(Boolean);
  const headers = parseCsvLine(lines[0]);
  const per = new Map();
  for (let i = 1; i < lines.length; i++) {
    const vals = parseCsvLine(lines[i]);
    const r = Object.fromEntries(headers.map((h, idx) => [h, vals[idx] || ""]));
    if (r.gender !== "Men's Football" || !LIGA[r.league]) continue;
    const key = `${LIGA[r.league]}|${r.club}`;
    if (!per.has(key)) per.set(key, []);
    per.get(key).push(r);
  }
  const dunia = { epl: [], laliga: [], seriea: [], bundes: [], ligue1: [] };
  const out = {};
  for (const [key, lst] of per.entries()) {
    const [lg, club] = key.split("|");
    lst.sort((a, b) => f(b, "overall_rating") - f(a, "overall_rating"));
    const pilih = [];
    let gks = 0;
    for (const r of lst) {
      if (r.position === "GK") { if (gks >= 3) continue; gks++; }
      pilih.push(r);
      if (pilih.length >= 24) break;
    }
    const recs = pilih.map((r) => {
      const pos = r.position, gk = pos === "GK";
      const g = (k) => f(r, k);
      const stat = {
        kecepatan: Math.round(0.6 * g("movement_sprint_speed") + 0.4 * g("movement_acceleration")),
        stamina: Math.round(g("power_stamina")), kekuatan: Math.round(g("power_strength")), lompatan: Math.round(g("power_jumping")),
        dribel: Math.round(0.6 * g("skill_dribbling") + 0.4 * g("movement_agility")),
        umpan: Math.round(0.5 * g("attacking_short_passing") + 0.3 * g("skill_long_passing") + 0.2 * g("attacking_crossing")),
        tendangan: Math.round(0.5 * g("attacking_finishing") + 0.25 * g("power_shot_power") + 0.25 * g("power_long_shots")),
        kontrol_bola: Math.round(g("skill_ball_control")), sundulan: Math.round(g("attacking_heading_accuracy")),
        bertahan: Math.round((g("defending_awareness") + g("defending_standing_tackle") + g("mentality_interceptions")) / 3),
        visi: Math.round(g("mentality_vision")), penempatan: Math.round(g("mentality_positioning")), ketenangan: Math.round(g("mentality_composure")),
        refleks: gk ? Math.round(g("goalkeeping_reflexes")) : 20,
        penjaga_gawang: gk ? Math.round((g("goalkeeping_diving") + g("goalkeeping_handling") + g("goalkeeping_positioning")) / 3) : 20,
      };
      const nama = (r.common_name || `${r.first_name} ${r.last_name}`).trim();
      const skill = {};
      for (const t of (r.playstyles || "").split(",").map((x) => x.trim()).filter(Boolean)) {
        const plus = t.endsWith("+");
        const sid = SKILL_MAP[t.replace(/\+$/, "")];
        if (!sid || !MS.STORE.SKILL[sid] || MS.STORE.SKILL[sid].gk !== gk) continue;
        const ac = MS.STORE.SKILL[sid].stat_acuan;
        const nilai = ac.reduce((s, a) => s + stat[a], 0) / ac.length;
        const b = MS.AMBANG_BINTANG.filter((th) => nilai >= th).length;
        skill[sid] = plus ? (b <= 4 ? 4 : 5) : Math.max(2, Math.min(3, b));
      }
      const akrab = { [pos]: 100 };
      for (const a of (r.alternate_positions || "").split(/\s+/)) if (MS.STORE.POSISI[a]) akrab[a] = 94;
      const p = new MS.Pemain(nama, 25, pos, stat, skill, akrab);
      const d = SK._rekam(p);
      d.negara = NEG[r.nationality] || "EN";
      d.ea = Math.round(f(r, "overall_rating"));
      return [d, p];
    });
    const rata = recs.map((x) => x[1].rating(x[1].pos)).sort((a, b) => b - a).slice(0, 14).reduce((s, x) => s + x, 0) / 14;
    const base = KODE[club] || club.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3);
    dunia[lg].push({ nama: club, kode: base, rt: rata, ea: lst.slice(0, 14).reduce((s, r) => s + f(r, "overall_rating"), 0) / 14, recs: recs.map((x) => x[0]) });
  }
  for (const [lg, kl] of Object.entries(dunia)) {
    const pakai = new Set();
    for (const k of kl) {
      let kode = k.kode, i = 1;
      while (pakai.has(kode)) kode = k.kode.slice(0, 2) + i++;
      pakai.add(kode);
      k.kode = kode;
      out[`${lg}-${k.kode}`] = { nama: k.nama, pemain: k.recs };
    }
  }
  fs.writeFileSync(path.join(DATA_DIR, "dunia_pemain.json"), JSON.stringify(out), "utf8");
  console.log(Object.keys(out).length, "klub diimpor ke www/data/dunia_pemain.json");
}

if (require.main === module) main(process.argv[2]);
