"use strict";
/* Ikon tiap skill (SVG inline, dirancang sendiri). skillIcon(id, ukuran, level) → badge bulat; level 0 = terkunci/abu-abu. */
const SKILL_WARNA = { dribel_lincah: "#22d3ee", long_shoot: "#f97316", penalti_taker: "#ef4444", free_kick: "#a78bfa", playmaker: "#facc15", stamina_super: "#34d399" };
const SKILL_GLYPH = {
  // zig-zag lari + bola kecil
  dribel_lincah: '<path d="M5 19 L10 12 L13 16 L19 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="19" cy="6" r="2.4" fill="currentColor"/><path d="M3 21h6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" opacity=".6"/>',
  // bola + panah jauh
  long_shoot: '<circle cx="7" cy="17" r="3.4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 14 L20 5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M14 5h6v6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  // titik putih penalti + gawang
  penalti_taker: '<path d="M4 20V8h16v12" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M4 12h16M9 8v12M15 8v12" stroke="currentColor" stroke-width="1" opacity=".5"/><circle cx="12" cy="16" r="2.6" fill="currentColor"/><path d="M3 4h18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  // tendangan melengkung melewati tembok
  free_kick: '<rect x="9" y="12" width="2.2" height="8" rx="1" fill="currentColor"/><rect x="12.6" y="12" width="2.2" height="8" rx="1" fill="currentColor"/><path d="M4 20 C4 6 16 3 21 8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M17.5 4.6 L21.2 8 L16.6 9.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  // otak/visi: mata + garis umpan
  playmaker: '<path d="M2.5 12 C6 6 18 6 21.5 12 C18 18 6 18 2.5 12Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" fill="currentColor"/><path d="M12 3V1M5 5 3.6 3.6M19 5l1.4-1.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  // petir/baterai
  stamina_super: '<path d="M13.5 2 5 13.5h6L10 22l9-12h-6.2z" fill="currentColor"/>',
};
const SKILL_KEL = {"dribel_lincah": "Dribel", "long_shoot": "Tembakan", "penalti_taker": "Bola Mati", "free_kick": "Bola Mati", "playmaker": "Umpan", "stamina_super": "Fisik", "finesse_shot": "Tembakan", "power_shot": "Tembakan", "low_driven_shot": "Tembakan", "chip_shot": "Tembakan", "acrobatic": "Tembakan", "precision_header": "Tembakan", "dead_ball": "Bola Mati", "incisive_pass": "Umpan", "pinged_pass": "Umpan", "long_ball_pass": "Umpan", "whipped_pass": "Umpan", "tiki_taka": "Umpan", "inventive": "Umpan", "first_touch": "Dribel", "technical": "Dribel", "trickster": "Dribel", "rapid": "Dribel", "quick_step": "Dribel", "gamechanger": "Dribel", "intercept": "Bertahan", "anticipate": "Bertahan", "jockey": "Bertahan", "press_proven": "Bertahan", "block": "Bertahan", "slide_tackle": "Bertahan", "bruiser": "Fisik", "enforcer": "Fisik", "aerial_fortress": "Fisik", "relentless": "Fisik", "long_throw": "Bola Mati", "far_reach": "Kiper", "deflector": "Kiper", "cross_claimer": "Kiper", "rush_out": "Kiper", "far_throw": "Kiper", "footwork": "Kiper"};
const KEL_WARNA = { Tembakan: "#f97316", "Bola Mati": "#a78bfa", Umpan: "#facc15", Dribel: "#22d3ee", Bertahan: "#60a5fa", Fisik: "#34d399", Kiper: "#f472b6" };
const KEL_GLYPH = {
  Tembakan: '<circle cx="8" cy="16" r="3.4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M11 13 L20 5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M15 5h5v5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  "Bola Mati": '<path d="M4 20V8h16v12" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="15" r="2.6" fill="currentColor"/>',
  Umpan: '<circle cx="6" cy="17" r="2.4" fill="currentColor"/><circle cx="18" cy="7" r="2.4" fill="currentColor"/><path d="M8 15 L16 9" stroke="currentColor" stroke-width="2" stroke-dasharray="2 2"/>',
  Dribel: '<path d="M5 19 L10 12 L13 16 L19 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="19" cy="6" r="2.4" fill="currentColor"/>',
  Bertahan: '<path d="M12 3 L20 6 V12 C20 17 16 20 12 22 C8 20 4 17 4 12 V6Z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>',
  Fisik: '<path d="M6 8h12M5 12h14M7 16h10" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  Kiper: '<path d="M5 18 L5 10 C5 7 8 6 9 8 L9 6 C9 4 12 4 12 6 L12 5 C12 3 15 3 15 5 L15 7 C17 6 19 7 19 9 L19 14 C19 17 16 20 12 20 C8 20 5 18 5 18Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
};
// Tier badge: bintang 1 = perunggu, 2 = perak, 3 ke atas = emas (angka di pelat menunjukkan bintang aslinya)
const TIER = { 1: ["#cd7f45", "#8a4b1f"], 2: ["#cbd5e1", "#64748b"], 3: ["#f5c542", "#a16207"] };
function skillIcon(id, size, level) {
  const kel = SKILL_KEL[id], c = SKILL_WARNA[id] || KEL_WARNA[kel] || "#94a3b8", on = level !== 0, s = size || 28;
  const glyph = SKILL_GLYPH[id] || KEL_GLYPH[kel] || "";
  const [terang, gelap] = !on ? ["#64748b", "#475569"] : level ? TIER[Math.min(level, 3)] : [c, c];
  const pelat = level && s >= 22 ? `<rect x="9.5" y="24.5" width="13" height="9" rx="2.5" fill="${terang}" stroke="#0f172a" stroke-width="1"/><text x="16" y="31.6" font-size="7.6" font-weight="800" font-family="system-ui,sans-serif" text-anchor="middle" fill="#0f172a">${level}</text>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 34" width="${s}" height="${Math.round(s * 34 / 32)}" role="img" aria-label="${id}" style="flex:none">
  <path d="M16 1 29 6v12c0 7-5.500 11.500-13 14C8.500 29.500 3 25 3 18V6Z" fill="${terang}" stroke="${gelap}" stroke-width="1.2" stroke-linejoin="round"/>
  <path d="M16 4.600 25.800 8.400v9.600c0 5-3.900 8.500-9.800 10.600C10.100 26.500 6.200 23 6.200 18V8.400Z" fill="${on ? "#111a2e" : "#1e293b"}"/>
  <g transform="translate(7.400 6.400) scale(.72)" style="color:${on ? c : "#64748b"}">${glyph}</g>${pelat}</svg>`;
}
// Penjelasan singkat: [efek, syarat]. Angka diambil dari data/skill.json sesuai bintang.
const SKILL_INFO = {
  dribel_lincah: ["Daya dribel +"], long_shoot: ["Peluang gol jarak jauh "], penalti_taker: ["Peluang gol penalti "], free_kick: ["Peluang gol tendangan bebas "],
  playmaker: ["Umpan kunci +"], stamina_super: ["Hemat stamina ", "aktif ≤45%"], finesse_shot: ["Tembakan kotak penalti +"], power_shot: ["Tembakan jauh +"],
  low_driven_shot: ["Tembakan mendatar +"], chip_shot: ["Chip lewati kiper +"], acrobatic: ["Salto & voli +"], precision_header: ["Akurasi sundulan +"],
  dead_ball: ["Bola mati +"], incisive_pass: ["Serangan +", "umpan terobosan"], pinged_pass: ["Serangan +", "umpan cepat"], long_ball_pass: ["Serangan +", "bola panjang"],
  whipped_pass: ["Serangan +", "umpan silang"], tiki_taka: ["Serangan +", "umpan pendek"], inventive: ["Serangan +", "kreasi"], first_touch: ["Serangan +", "kontrol bola"],
  technical: ["Serangan +", "teknik"], trickster: ["Serangan +", "gocekan"], rapid: ["Serangan +", "lari cepat"], quick_step: ["Serangan +", "akselerasi"],
  gamechanger: ["Serangan +", "saat tertinggal / imbang 70'+"], intercept: ["Potong umpan +"], anticipate: ["Antisipasi +"], jockey: ["Bertahan +"],
  press_proven: ["Tahan tekanan +"], block: ["Blok tembakan +"], slide_tackle: ["Rebut bola +"], bruiser: ["Tahan bola +"], enforcer: ["Duel fisik +"],
  aerial_fortress: ["Duel udara +"], relentless: ["Hemat stamina ", "aktif ≤55%"], long_throw: ["Lemparan jauh +"], far_reach: ["Jangkauan kiper +"],
  deflector: ["Tepis bola +"], cross_claimer: ["Potong umpan silang +"], rush_out: ["Sergap bola +"], far_throw: ["Lemparan serang balik +"], footwork: ["Distribusi kiper +"],
};
const SKILL_EFEK = {};
function skillRingkas(id, level) {
  const info = SKILL_INFO[id], e = (SKILL_EFEK[id] || [])[(level || 1) - 1];
  if (!info || e == null) return "";
  return info[0] + Math.round(e * 1000) / 10 + "%" + (info[1] ? " • " + info[1] : "");
}
fetch("data/skill.json").then((r) => r.json()).then((d) => d.forEach((k) => (SKILL_EFEK[k.id] = k.efek))).catch(() => {});
window.skillRingkas = skillRingkas;
window.skillIcon = skillIcon;
