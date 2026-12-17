"use strict";
/* Tema (terang/gelap) dan cuaca laga: dipakai hub, menu, dan halaman laga. Pilihan disimpan di localStorage. */
const CUACA = {
  OPSI: [["auto", "Otomatis (acak tiap laga)"], ["siang", "Siang cerah"], ["sore", "Sore (golden hour)"], ["malam", "Malam (lampu stadion)"], ["hujan", "Hujan (siang)"], ["malam-hujan", "Hujan malam"]],
  baca() { try { return localStorage.getItem("fm-cuaca") || "auto"; } catch (e) { return "auto"; } },
  /* kembalikan {tod, rain}: tod = siang|sore|malam */
  pilih(mode) {
    mode = mode || CUACA.baca();
    if (mode === "auto") { const r = Math.random(); mode = r < 0.3 ? "siang" : r < 0.55 ? "sore" : r < 0.8 ? "malam" : r < 0.9 ? "hujan" : "malam-hujan"; }
    return { tod: mode.startsWith("malam") ? "malam" : mode === "hujan" ? "siang" : mode, rain: mode.includes("hujan") };
  },
  kode(w) { return w.tod + (w.rain ? "-hujan" : ""); },
  dari(kode) { kode = kode || "siang"; return { tod: kode.split("-")[0], rain: kode.includes("hujan") }; },
  label(w) { return { siang: "Siang", sore: "Sore", malam: "Malam" }[w.tod] + (w.rain ? " • Hujan" : " • Cerah"); },
  suhu(w) { return { siang: 28, sore: 24, malam: 19 }[w.tod] - (w.rain ? 4 : 0); },
  tema() { try { return localStorage.getItem("fm-tema") === "gelap" ? "gelap" : "terang"; } catch (e) { return "terang"; } },
  setTema(t) { try { localStorage.setItem("fm-tema", t); } catch (e) { /* abaikan */ } CUACA.terapkan(); },
  terapkan() { document.documentElement.dataset.tema = CUACA.tema(); },
};
CUACA.terapkan();
