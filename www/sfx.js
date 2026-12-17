"use strict";
/* Suara sederhana lewat WebAudio (tanpa berkas): tendangan, peluit, sorak penonton. Aktif setelah pengguna berinteraksi. */
try { var _v = parseFloat(localStorage.getItem("fm-vol")); } catch (e) { var _v = NaN; }
const SFX = {
  ctx: null, on: true, crowd: null, master: null, vol: isNaN(_v) ? 0.7 : _v,
  init() {
    if (this.ctx || !this.on) return;
    try {
      const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
      this.ctx = new A(); const c = this.ctx;
      this.master = c.createGain(); this.master.gain.value = this.vol; this.master.connect(c.destination);
      const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
      let last = 0; for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }   // derau merah = dengung penonton
      this.noise = buf;
      const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 900;
      const g = c.createGain(); g.gain.value = 0.05; src.connect(f); f.connect(g); g.connect(this.master); src.start();
      this.crowd = g;
    } catch (e) { this.ctx = null; }
  },
  setVol(v) { this.vol = Math.max(0, Math.min(1, v)); if (this.master) this.master.gain.value = this.vol; },
  set(on) { this.on = on; if (!on && this.ctx) { this.ctx.close(); this.ctx = null; this.crowd = null; } else if (on) this.init(); },
  tone(f0, f1, dur, vol, type) {
    const c = this.ctx; if (!c) return;
    const o = c.createOscillator(), g = c.createGain(); o.type = type || "sine"; o.frequency.setValueAtTime(f0, c.currentTime);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), c.currentTime + dur);
    g.gain.setValueAtTime(vol, c.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
    o.connect(g); g.connect(this.master); o.start(); o.stop(c.currentTime + dur + 0.02);
  },
  burst(dur, vol, freq) {
    const c = this.ctx; if (!c) return;
    const s = c.createBufferSource(); s.buffer = this.noise; const f = c.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = freq || 1200;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, c.currentTime); g.gain.linearRampToValueAtTime(vol, c.currentTime + dur * 0.25); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(); s.stop(c.currentTime + dur + 0.05);
  },
  /* Sorakan: beberapa suara "aaah" (gergaji lewat filter vokal) yang membesar lalu mereda + derau ramai. */
  roar(dur) {
    const c = this.ctx; if (!c) return; const t0 = c.currentTime;
    const out = c.createGain(); out.gain.setValueAtTime(0.0001, t0); out.gain.linearRampToValueAtTime(0.22, t0 + 0.5); out.gain.setValueAtTime(0.22, t0 + dur * 0.45); out.gain.exponentialRampToValueAtTime(0.0001, t0 + dur); out.connect(this.master);
    for (let i = 0; i < 7; i++) {
      const o = c.createOscillator(); o.type = "sawtooth"; const f = 150 + Math.random() * 220;
      o.frequency.setValueAtTime(f * 0.85, t0); o.frequency.linearRampToValueAtTime(f * 1.12, t0 + 0.8); o.frequency.linearRampToValueAtTime(f * 0.95, t0 + dur);
      const fm = c.createBiquadFilter(); fm.type = "bandpass"; fm.frequency.value = [700, 1100, 2600][i % 3] * (0.9 + Math.random() * 0.2); fm.Q.value = 2.2;
      const g = c.createGain(); g.gain.value = 0.16; o.connect(fm); fm.connect(g); g.connect(out); o.start(t0 + Math.random() * 0.2); o.stop(t0 + dur + 0.05);
    }
  },
  claps(dur) {
    const c = this.ctx; if (!c) return;
    for (let i = 0; i < dur * 7; i++) setTimeout(() => this.burst(0.07, 0.07 * (1 - i / (dur * 7)), 2500 + Math.random() * 1500), i * 140 + Math.random() * 60);
  },
  vibrate(kind) {
    try {
      if (localStorage.getItem("fm-haptics") === "0") return;
      const capH = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics;
      if (capH) {
        if (kind === "goal") capH.notification && capH.notification({ type: "SUCCESS" });
        else if (kind === "foul" || kind === "whistle3") capH.impact && capH.impact({ style: "MEDIUM" });
        else capH.impact && capH.impact({ style: "LIGHT" });
        return;
      }
      if (navigator.vibrate) {
        if (kind === "goal") navigator.vibrate([45, 40, 80]);
        else if (kind === "foul" || kind === "whistle3") navigator.vibrate(45);
        else if (kind === "post") navigator.vibrate(25);
      }
    } catch (_) {}
  },
  play(name, v) {
    if (name === "goal" || name === "whistle3" || name === "post" || name === "foul") this.vibrate(name);
    if (!this.on) return; this.init(); if (!this.ctx) return;
    if (this.ctx.state === "suspended" && this.ctx.resume) { try { this.ctx.resume(); } catch (_) {} }
    if (name === "pass") this.tone(150, 70, 0.07, 0.10 * (v || 1), "triangle");
    else if (name === "shot") { this.tone(120, 45, 0.16, 0.28, "triangle"); this.burst(0.25, 0.05, 700); }
    else if (name === "whistle") { this.tone(2900, 2850, 0.35, 0.10, "sine"); this.tone(3100, 3050, 0.35, 0.06, "sine"); }
    else if (name === "whistle3") { [0, 0.45, 0.9].forEach((t, i) => setTimeout(() => this.tone(2900, 2850, i === 2 ? 0.7 : 0.3, 0.10, "sine"), t * 1000)); }
    else if (name === "goal") { this.roar(5.5); this.burst(2.6, 0.45, 900); this.burst(2.0, 0.28, 2200); this.claps(3.2); if (this.crowd) { const t = this.ctx.currentTime; this.crowd.gain.setValueAtTime(0.22, t); this.crowd.gain.exponentialRampToValueAtTime(0.05, t + 8); } }
    else if (name === "save") this.burst(0.5, 0.18, 600);
    else if (name === "chance") { this.burst(0.9, 0.16, 1000); this.tone(300, 520, 0.5, 0.05, "sawtooth"); }
    else if (name === "post") this.tone(900, 700, 0.18, 0.18, "square");
    else if (name === "foul") { this.tone(2400, 2320, 0.22, 0.09, "sine"); }
    else if (name === "ui") this.tone(520, 420, 0.04, 0.04, "sine");
  },
};
if (typeof document !== "undefined") {
  const _unlockSfx = () => {
    try {
      if (SFX.on && !SFX.ctx) SFX.init();
      if (SFX.ctx && SFX.ctx.state === "suspended") SFX.ctx.resume();
    } catch (_) {}
  };
  document.addEventListener("pointerdown", _unlockSfx, { passive: true });
}
