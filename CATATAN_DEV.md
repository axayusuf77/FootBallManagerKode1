# CATATAN DEV: Game Football Manager (Update Terkini)

## 1. Tech Stack & Arsitektur
- **Platform:** Web App & Mobile Hybrid (Capacitor untuk Android, ringan untuk HP spek rendah seperti Realme C33).
- **Frontend:** Vanilla HTML5, CSS (`style.css`, `mobile.css`, `tw.css`, `tema.css`, `tema-match.css`), dan Vanilla JavaScript (tanpa framework berat).
- **Backend / Dev Server:** Node.js (`server.js`) + sistem Over-The-Air Update (`ota.js`, `ota_ui.js`, `build-ota.js`).
- **Database:** File JSON statis & LocalStorage (`storage.js`).

## 2. Struktur File Penting (`www/`)
- **Halaman Utama:**
  - `index.html` & `menu.html` / `menu.js`: Layar awal & navigasi utama.
  - `hub.html`, `hub.js`, `hub2.js`: Dashboard manajemen klub (skuad, klasemen, jadwal, transfer, keuangan).
  - `match.html` & `app.js`: Layar pertandingan 2D langsung.
- **Mesin Inti (`www/js/engine/`):**
  - `match_sim.js`: Mesin kalkulasi & simulasi pertandingan.
  - `skuad.js`: Logika rating posisi (16 posisi), keakraban posisi, perkembangan stat, & manajemen tim.
  - `ekonomi.js`: Keuangan klub, gaji, transfer, & kontrak.
  - `api.js`, `prng.js`, `storage.js`, `ota.js`: Penghubung data, randomizer konsisten, penyimpanan save game, & update aplikasi.
- **Visual, Animasi & Audio Match:**
  - `stage.js` & `choreo.js`: Rendering lapangan 2D, pergerakan pemain, dan koreografi kejadian laga.
  - `pixelrig.js`, `sprites.js`, `faces.js`, `icons.js`, `skillicons.js`: Aset visual karakter pixel/2D, wajah pemain, dan ikon.
  - `atmos.js`, `cuaca.js`, `sfx.js`: Efek atmosfer stadion, cuaca, dan efek suara.
- **Mode & Pengaturan:**
  - `karier.js` & `dunia.js`: Progresi musim, liga (Liga 1-3, 60 tim), promosi/degradasi.
  - `settings.js` & `tema.js`: Pengaturan game & tema tampilan.
- **Data (`www/data/`):**
  - `dunia_pemain.json` (1.3 MB) & `skuad.json` (321 KB): Database pemain & klub.
  - `formasi.json`, `posisi.json`, `peran.json`, `skill.json`, `simpanan.json`: Data aturan main.
- **Testing & Tools:**
  - `tests/run_tests.js`: Automated test script untuk mengecek logika game.
  - `scripts/impor_fc.js` & `scripts/build-ota.js`: Skrip bantu impor data & build update.

## 3. Aturan Desain & Mekanik Utama
- **Ringan & Cepat:** Wajib tetap mulus di HP spek rendah (hindari library 3D berat atau manipulasi DOM berlebihan).
- **Simulasi 3 Menit:** 90 menit pertandingan berjalan ~3 menit real-time (1 menit game ≈ 2 detik nyata) dengan opsi pause, ganti pemain (maks 5), percepat, dan skip.
- **Data-Driven:** Formasi, peran, posisi, dan skill dibaca dari folder `www/data/`, bukan di-hardcode.
- **Sistem Rating & Keakraban:** 15 stat dalam 4 kelompok, 16 posisi dengan perhitungan bobot stat + pengurangan berdasarkan keakraban posisi ($K$ 0–100).
- **Skill Spesial:** Sistem level 1–3 (Beginner, Intermediate, Expert) yang terbagi menjadi tipe instan, durasi, dan pasif.

## 4. Target Pekerjaan Saat Ini
- [ ] Menambah fitur baru pada mode manajemen/pertandingan.
- [ ] Memperbaiki tampilan (UI/UX) agar lebih rapi dan responsif di layar HP maupun desktop.
