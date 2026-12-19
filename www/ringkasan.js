/* Layar ringkasan pasca-laga (papan skor + tab Ringkasan / Statistik / Pemain).
   Hanya menyusun tampilan: data dari snapshot match_sim.js, rating dihitung app.js (buildRow). */
(function (root) {
  "use strict";

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const singkat = (n) => { const w = String(n).trim().split(/\s+/); return w.length > 1 ? w[0][0] + ". " + w.slice(1).join(" ") : w[0]; };
  const inisial = (n) => String(n).split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  const kelasRating = (v) => (v >= 8 ? "rk-top" : v >= 7 ? "rk-baik" : v >= 6.5 ? "rk-cukup" : v >= 6 ? "rk-kurang" : "rk-buruk");
  const badge = (v) => `<span class="rk-rat ${kelasRating(v)}">${v.toFixed(1)}</span>`;
  const KARTU = (merah) => `<i class="rk-kartu${merah ? " merah" : ""}" title="${merah ? "Kartu merah" : "Kartu kuning"}"></i>`;

  /** Semua pemain yang turun: starting XI (urut formasi) lalu pengganti yang masuk (urut menit). */
  function susunan(tim, kejadian, ti) {
    const masuk = new Map(), keluar = new Map();
    for (const e of kejadian) {
      if (e.ti !== ti) continue;
      if (e.masuk) masuk.set(e.masuk, e.menit);
      if (e.keluar) keluar.set(e.keluar, e.menit);
    }
    const semua = [
      ...tim.main.map((p) => ({ p, tipe: "main" })),
      ...(tim.diganti || []).map((p) => ({ p, tipe: "keluar" })),
      // tim.keluar berisi kartu merah DAN cedera tanpa pengganti: hanya yang merah diberi penalti rating
      ...(tim.keluar || []).map((p) => ({ p, tipe: p.cedera ? "keluar" : "merah" })),
    ].map((x) => ({ ...x, masuk: masuk.has(x.p.nama) ? masuk.get(x.p.nama) : null, keluar: keluar.has(x.p.nama) ? keluar.get(x.p.nama) : null }));
    const inti = semua.filter((x) => x.masuk === null).sort((a, b) => (a.p.badan ?? 0) - (b.p.badan ?? 0));
    const ganti = semua.filter((x) => x.masuk !== null).sort((a, b) => a.masuk - b.masuk);
    return { inti, ganti };
  }

  /** Pencetak gol (menit digabung per pemain) dan kartu merah satu tim, untuk kepala papan skor. */
  function ringkasTim(kejadian, ti) {
    const gol = new Map(), merah = [];
    for (const e of kejadian) {
      if (e.ti !== ti) continue;
      if (e.jenis === "gol") {
        if (!gol.has(e.pemain)) gol.set(e.pemain, []);
        gol.get(e.pemain).push({ menit: e.menit, penalti: e.tipe === "penalti", assist: e.assist || null });
      } else if (e.kartu === "merah") merah.push({ pemain: e.pemain, menit: e.menit });
    }
    return { gol: [...gol].map(([pemain, daftar]) => ({ pemain, daftar })), merah };
  }

  /** Statistik laga dari mesin: [label, tuan, tamu, satuan]. */
  function statistik(stat) {
    const [a, b] = stat;
    const tot = a.kuasa + b.kuasa;
    const pa = tot ? Math.round((a.kuasa / tot) * 100) : 50;
    const akurasi = (s) => (s.umpan ? Math.round((100 * s.umpan_ok) / s.umpan) : 0);
    return [
      ["Penguasaan bola", pa, 100 - pa, "%"],
      ["Total tembakan", a.tembakan, b.tembakan],
      ["Tembakan tepat sasaran", a.tepat, b.tepat],
      ["Operan", a.umpan, b.umpan],
      ["Akurasi operan", akurasi(a), akurasi(b), "%"],
      ["Tendangan sudut", a.sudut, b.sudut],
      ["Pelanggaran", a.pelanggaran, b.pelanggaran],
      ["Kartu kuning", a.kuning, b.kuning],
      ["Kartu merah", a.merah, b.merah],
    ];
  }

  /** Man of the Match: rating tertinggi, seri diputus oleh kontribusi. */
  function motm(baris) {
    return baris.reduce((m, r) => (!m || r.rat > m.rat || (r.rat === m.rat && r.kon > m.kon) ? r : m), null);
  }

  function htmlKepala(d, terbaik) {
    const { S, penalti } = d;
    const tim = (i) => `<div class="rk-tim"><span class="rk-crest t${i}">${esc(inisial(S.tim[i].nama))}</span><b>${esc(S.tim[i].nama)}</b></div>`;
    const pencetak = (i) => {
      const r = ringkasTim(d.kejadian, i);
      const gol = r.gol.map((g) => {
        const assist = [...new Set(g.daftar.map((x) => x.assist).filter(Boolean))];
        return `<li>⚽ ${esc(singkat(g.pemain))} ${g.daftar.map((x) => `${x.menit}'${x.penalti ? " (P)" : ""}`).join(", ")}` +
          (assist.length ? `<small>assist: ${assist.map((n) => esc(singkat(n))).join(", ")}</small>` : "") + `</li>`;
      });
      const merah = r.merah.map((m) => `<li>${KARTU(true)} ${esc(singkat(m.pemain))} ${m.menit}'</li>`);
      return `<ul class="t${i}">${gol.concat(merah).join("")}</ul>`;
    };
    const isi = pencetak(0) + pencetak(1);
    return `<div class="rk-papan">${tim(0)}
        <div class="rk-tengah"><div class="rk-skor">${S.skor[0]}<em>-</em>${S.skor[1]}</div>
          ${penalti ? `<div class="rk-pen">Pen ${penalti[0]} - ${penalti[1]}</div>` : ""}<span class="rk-ft">FT</span></div>
        ${tim(1)}</div>
      ${isi.includes("<li>") ? `<div class="rk-pencetak">${isi}</div>` : ""}
      ${terbaik ? `<div class="rk-motm"><span class="rk-motm-l">★ MOTM</span><b>${esc(singkat(terbaik.p.nama))}</b><small>${esc(S.tim[terbaik.ti].nama)}</small>${badge(terbaik.rat)}</div>` : ""}`;
  }

  function htmlTimeline(d) {
    const skor = [0, 0];
    const item = (e) => {
      const nama = (n) => esc(singkat(n));
      if (e.jenis === "gol") {
        skor[e.ti]++;
        return ["⚽", `<b>${nama(e.pemain)}</b> <span class="rk-sk">${skor[0]}-${skor[1]}</span>`,
          e.assist ? `assist: ${nama(e.assist)}` : e.tipe === "penalti" ? "penalti" : ""];
      }
      if (e.jenis === "ganti") return [`<span class="rk-ganti">⇄</span>`, `<b class="masuk">▲ ${nama(e.masuk)}</b>`, `▼ ${nama(e.keluar)}`];
      if (e.jenis === "cedera") {
        return ["🚑", `<b>${nama(e.keluar)}</b>`, e.masuk ? `cedera, ▲ ${nama(e.masuk)}` : "cedera, keluar lapangan"];
      }
      const merah = e.kartu === "merah";
      return [KARTU(merah), `<b>${nama(e.pemain)}</b>`, merah ? (e.kuning2 ? "kartu kuning kedua" : "kartu merah") : ""];
    };
    let html = "", jeda = false;
    const pemisah = (teks) => `<li class="rk-sep"><span>${teks}</span></li>`;
    let skorHT = null;
    for (const e of d.kejadian) {
      if (!jeda && e.menit > 45) { jeda = true; skorHT = skor.slice(); html += pemisah(`HT ${skorHT[0]} - ${skorHT[1]}`); }
      const [ikon, utama, sub] = item(e);
      html += `<li class="rk-ev t${e.ti}"><div class="rk-sisi"><span class="rk-ik">${ikon}</span><span class="rk-tx">${utama}${sub ? `<small>${sub}</small>` : ""}</span></div><span class="rk-mnt">${e.menit}'</span></li>`;
    }
    if (!jeda) html += pemisah(`HT ${skor[0]} - ${skor[1]}`);
    html += pemisah(`FT ${d.S.skor[0]} - ${d.S.skor[1]}`);
    const kosong = d.kejadian.length ? "" : `<p class="rk-kosong">Tidak ada gol, kartu, atau pergantian.</p>`;
    return `${kosong}<ol class="rk-timeline">${html}</ol>`;
  }

  function htmlStat(d) {
    const nama = `<div class="rk-st-nama"><b class="t0">${esc(d.S.tim[0].nama)}</b><b class="t1">${esc(d.S.tim[1].nama)}</b></div>`;
    return nama + statistik(d.S.stat).map(([label, x, y, sat = ""]) => {
      const jumlah = x + y, w = jumlah ? (x / jumlah) * 100 : 50;
      return `<div class="rk-st"><div class="rk-st-l"><b>${x}${sat}</b><span>${label}</span><b>${y}${sat}</b></div>
        <div class="rk-bar"><i class="t0" style="width:${jumlah ? w : 0}%"></i><i class="t1" style="width:${jumlah ? 100 - w : 0}%"></i></div></div>`;
    }).join("");
  }

  function htmlPemain(d, tim, terbaik, ti) {
    const baris = (r) => {
      const p = r.p;
      const info = [
        r.masuk !== null ? `<span class="masuk">▲ ${r.masuk}'</span>` : "",
        r.keluar !== null ? `<span class="keluar">▼ ${r.keluar}'</span>` : "",
        r.gol ? "⚽".repeat(Math.min(r.gol, 5)) : "",
        r.assist ? `<span class="rk-as">A${r.assist > 1 ? "×" + r.assist : ""}</span>` : "",
        p.kuning ? KARTU(false) : "",
        r.tipe === "merah" ? KARTU(true) : "",
        p.cedera ? "🚑" : "",
      ].filter(Boolean).join(" ");
      return `<li class="rk-pl"><span class="rk-pos">${esc(r.masuk !== null ? p.pos : p.slot)}</span>${d.wajah(p, ti)}
        <span class="rk-nm"><b>${esc(p.nama)}${terbaik && r.p === terbaik.p ? ' <span class="rk-bintang">★</span>' : ""}</b><small>${info || "&nbsp;"}</small></span>${badge(r.rat)}</li>`;
    };
    const t = tim[ti];
    return `<h4>Starting XI · ${esc(d.S.tim[ti].formasi)}</h4><ul>${t.inti.map(baris).join("")}</ul>
      ${t.ganti.length ? `<h4>Pemain pengganti</h4><ul>${t.ganti.map(baris).join("")}</ul>` : ""}`;
  }

  /**
   * Isi layar ringkasan ke dalam elemen #fulltime.
   * d = { S: snapshot akhir, penalti: [a,b]|null, baris(p, tipe, ti): {p,ti,gol,assist,rat,kon}, wajah(p, ti): html }
   */
  function tampil(el, d) {
    d.kejadian = d.S.kejadian || [];
    const tim = d.S.tim.map((t, ti) => {
      const s = susunan(t, d.kejadian, ti);
      const nilai = (x) => ({ ...d.baris(x.p, x.tipe, ti), tipe: x.tipe, masuk: x.masuk, keluar: x.keluar });
      return { inti: s.inti.map(nilai), ganti: s.ganti.map(nilai) };
    });
    const terbaik = motm(tim.flatMap((t) => t.inti.concat(t.ganti)));
    const q = (s) => el.querySelector(s);
    q("#rk-kepala").innerHTML = htmlKepala(d, terbaik);
    q("#rk-timeline").innerHTML = htmlTimeline(d);
    q("#rk-stat").innerHTML = htmlStat(d);
    const gambarPemain = (ti) => {
      q("#rk-daftar").innerHTML = htmlPemain(d, tim, terbaik, ti);
      el.querySelectorAll("#rk-tim-pilih button").forEach((b, i) => { b.textContent = d.S.tim[i].nama; b.classList.toggle("on", i === ti); });
    };
    gambarPemain(0);
    const tab = (nama) => {
      el.querySelectorAll(".rk-tabs button").forEach((b) => b.classList.toggle("on", b.dataset.rk === nama));
      el.querySelectorAll(".rk-pane").forEach((p) => p.classList.toggle("hidden", p.dataset.rk !== nama));
      q(".rk-isi").scrollTop = 0;
    };
    tab("ringkasan");
    q(".rk-tabs").onclick = (ev) => { const b = ev.target.closest("button"); if (b) tab(b.dataset.rk); };
    q("#rk-tim-pilih").onclick = (ev) => { const b = ev.target.closest("button"); if (b) gambarPemain(+b.dataset.i); };
  }

  const api = { susunan, ringkasTim, statistik, motm, tampil, htmlKepala, htmlTimeline, htmlStat, htmlPemain };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.Ringkasan = api;
})(typeof window !== "undefined" ? window : globalThis);
