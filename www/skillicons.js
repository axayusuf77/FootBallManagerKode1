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
function skillIcon(id, size, level) {
  const kel = SKILL_KEL[id], c = SKILL_WARNA[id] || KEL_WARNA[kel] || "#94a3b8", on = level !== 0, s = size || 28;
  const glyph = SKILL_GLYPH[id] || KEL_GLYPH[kel] || "";
  const pips = level ? `<g>${[1, 2, 3, 4, 5].map((i) => `<circle cx="${8 + (i - 1) * 4}" cy="29.2" r="1.25" fill="${i <= level ? "#facc15" : "#475569"}"/>`).join("")}</g>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 ${level ? 32 : 28}" width="${s}" height="${Math.round(s * (level ? 1 : 0.875))}" role="img" aria-label="${id}" style="flex:none">
  <circle cx="16" cy="14" r="13" fill="${on ? c + "26" : "#1e293b"}" stroke="${on ? c : "#475569"}" stroke-width="1.6"/>
  <g transform="translate(6 4) scale(.83)" style="color:${on ? c : "#64748b"}">${glyph}</g>${pips}</svg>`;
}
window.skillIcon = skillIcon;
