"use strict";
/* Perekat UI HP: subjudul header, lembar "Lainnya", serta dock & lembar bawah di layar laga.
   Hanya meneruskan klik ke tombol asli; logika gim tetap di hub.js / hub2.js / app.js. */
(function () {
  const el = (id) => document.getElementById(id);
  const amati = (node, fn, opts) => { if (!node) return; new MutationObserver(fn).observe(node, opts || { childList: true, characterData: true, subtree: true }); fn(); };

  function hub() {
    const dok = el("hub-mobile-dock");
    if (!dok) return;

    // Header: "Pekan 3/38 · MIN 30 AGU" di bawah nama klub
    const sub = document.createElement("div");
    sub.id = "hdr-sub";
    el("club-title").parentElement.after(sub);
    const isiSub = () => {
      const pekan = el("current-week-display").textContent.trim().replace(/\s*\/\s*/, "/").replace(/^PEKAN/, "Pekan");
      const m = el("current-date-display").textContent.trim().match(/^(\S+),\s*(\d+)\s+(\S+)/);
      sub.textContent = m ? `${pekan} · ${m[1].slice(0, 3)} ${m[2]} ${m[3].slice(0, 3)}` : pekan;
    };
    amati(el("current-week-display"), isiSub);
    amati(el("current-date-display"), isiSub);

    const lencana = dok.querySelector(".dock-badge");
    amati(el("unread-badge"), () => {
      const b = el("unread-badge");
      lencana.textContent = b.classList.contains("hidden") || b.textContent.trim() === "0" ? "" : b.textContent.trim();
    }, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["class"] });

    const lembar = el("menu-lain"), tombolLain = dok.querySelector('[data-dock="lainnya"]');
    const klikHeader = (judul) => { const b = document.querySelector(`header button[title="${judul}"]`); if (b) b.click(); };
    const AKSI = {
      transfer: () => window.switchTab("transfer"),
      profil: () => klikHeader("Profil manajer"),
      simpan: () => klikHeader("Simpan Gim"),
      backup: () => klikHeader("Ekspor / Impor Save (.json)"),
      atur: () => klikHeader("Pengaturan"),
      patch: () => klikHeader("Update Patch OTA"),
      menu: () => klikHeader("Menu Utama"),
    };
    tombolLain.addEventListener("click", () => lembar.classList.toggle("buka"));
    lembar.addEventListener("click", (e) => {
      const b = e.target.closest("[data-aksi]");
      lembar.classList.remove("buka");
      if (b) AKSI[b.dataset.aksi]();
    });
    dok.addEventListener("click", (e) => { if (!e.target.closest('[data-dock="lainnya"]')) lembar.classList.remove("buka"); });
    // Transfer berada di dalam "Lainnya": sorot tab itu saat panel transfer terbuka
    const tf = el("tab-transfer");
    amati(tf, () => tombolLain.classList.toggle("active", !tf.classList.contains("hidden")), { attributes: true, attributeFilter: ["class"] });
  }

  function laga() {
    const ctl = document.querySelector("#match .topctl");
    if (!ctl) return;
    const kanan = document.querySelector("#match .rightcol"), kiri = document.querySelector("#match .left");
    el("log").closest(".card").classList.add("s-log");
    el("mini-stats").closest(".card").classList.add("s-stat");
    el("taktik-panel").closest(".card").classList.add("s-aksi");

    const kepala = document.createElement("div");
    kepala.className = "sheet-h";
    kepala.innerHTML = '<span></span><button type="button">Tutup</button>';
    kanan.prepend(kepala);
    const buka = (mode) => {
      if (!mode || document.body.dataset.sheet === mode) { delete document.body.dataset.sheet; return; }
      document.body.dataset.sheet = mode;
      kepala.firstChild.textContent = mode === "taktik" ? "Taktik" : "Info laga";
      kanan.scrollTop = 0;
    };
    kepala.lastChild.addEventListener("click", () => buka(null));

    // Di HP, opsi tampilan ikut masuk lembar Info supaya lapangan lega
    const hp = window.matchMedia("(max-width: 700px), (max-height: 560px) and (orientation: landscape)");
    const opsi = kiri.querySelector(".opts"), petunjuk = kiri.querySelector(".hint");
    const tata = () => { (hp.matches ? kanan : kiri).append(opsi, petunjuk); if (!hp.matches) buka(null); };
    hp.addEventListener("change", tata);
    tata();

    const speed = el("speed"), tSpeed = el("dock-speed");
    const isiSpeed = () => { const on = speed.querySelector(".on"); tSpeed.querySelector("b").textContent = on ? on.textContent : "1x"; };
    amati(speed, isiSpeed, { attributes: true, subtree: true, attributeFilter: ["class"] });
    tSpeed.addEventListener("click", () => {
      const semua = [...speed.querySelectorAll("button")];
      semua[(semua.findIndex((b) => b.classList.contains("on")) + 1) % semua.length].click();
    });
    el("dock-taktik").addEventListener("click", () => buka("taktik"));
    el("dock-info").addEventListener("click", () => buka("info"));
    el("dock-ganti").addEventListener("click", () => {
      buka(null);
      if (el("board").classList.contains("hidden")) el("qa-ganti").click();
      else el("board").querySelector(".b-x").click();
    });
    el("tabs").addEventListener("click", (e) => { if (hp.matches && e.target.closest('[data-t="squad"]')) buka(null); });

    // Lapangan berubah ukuran (bangku muncul, layar diputar): gambar ulang kanvas
    if (window.ResizeObserver) new ResizeObserver(() => window.dispatchEvent(new Event("resize"))).observe(document.querySelector("#match .pitchwrap"));
  }

  hub();
  laga();
})();
