# Cara Menggunakan Pixel Pitch Manager (Versi JavaScript + Capacitor Android + OTA)

Game ini kini berjalan **100% di JavaScript** (tanpa Python) dengan mesin simulasi di peramban/HP, penyimpanan IndexedDB + localStorage, proyek **Capacitor Android**, serta **Over-The-Air (OTA) Update** langsung dari dalam game.

---

## 1. Menjalankan Game di Browser (PC atau HP via Wi-Fi)

Pastikan **Node.js** sudah terpasang (`node -v`).

### Mode Lokal (PC)
```powershell
npm start
# atau: node server.js
```
Buka: `http://localhost:8000`

### Mode Jaringan Lokal / Server OTA (Untuk HP Android)
```powershell
npm run start:hp
# atau: node server.js --hp
```
Terminal akan menampilkan IP laptop, misalnya `http://192.168.1.10:8000`, sekaligus endpoint OTA:
`http://192.168.1.10:8000/ota/manifest.json`

---

## 2. Pengaturan Tampilan HP (Portrait & Landscape) & Haptics

Di menu **⚙ Pengaturan** (maupun langsung di layar pertandingan lewat kontrol **Layar HP**):
- **Otomatis (Ikut HP)**: otomatis memakai layout mendatar saat HP dimiringkan (`landscape`) dan layout vertikal dengan *bottom dock* saat berdiri (`portrait`).
- **Portrait (Tegak)**: memaksa tata letak vertikal agar nyaman dimainkan 1 tangan di HP.
- **Landscape (Mendatar)**: memaksa layout 2 kolom sampingan penuh seperti siaran taktik PC/tablet.
- **Getar Haptic Android**: aktifkan getar ringan saat gol, penalti, peluit akhir, atau membentur tiang.

---

## 3. Sistem Over-The-Air (OTA) Patch & Menu Update di Dalam Game

1. Buat paket patch terbaru dari folder `www/`:
   ```powershell
   npm run ota:build
   # Atau naikkan versi otomatis + catatan rilis:
   node scripts/build-ota.js --bump patch --notes "Perbaikan AI & balancing"
   ```
   Perintah ini menghasilkan `ota-releases/bundle-v<versi>.zip`, `bundle-latest.zip`, dan `ota-releases/manifest.json` berisi daftar aset + hash SHA-256. Di Web/PWA, sistem OTA otomatis mengunduh secara inkremental hanya file yang hash-nya berubah.

2. Di dalam game:
   - Pada **Menu Utama** tekan tombol **⟳ Update**, pada **Hub** tekan tombol **Patch**, atau buka **Pengaturan → ⟳ Cek Update Patch**.
   - Masukkan URL server OTA (contoh `/ota/manifest.json` di Web, `http://10.0.2.2:8000/ota/manifest.json` di Emulator Android, atau `http://<IP-Laptop>:8000/ota/manifest.json` / URL hosting HTTPS di HP fisik).
   - Klik **Cek Update** → **Unduh & Pasang**.

---

## 4. Membangun Aplikasi HP Android (Capacitor)

Proyek `android/` sudah dibuat dan disinkronkan (`capacitor.config.json`, `@capgo/capacitor-updater`, serta `usesCleartextTraffic="true"` di `AndroidManifest.xml`). Setelah mengubah isi `www/`:
```powershell
npx cap sync android
npx cap open android
```
Lalu build APK / Run ke HP atau Emulator melalui Android Studio (memerlukan Android SDK & JDK).

---

## 5. Fitur Baru & Kedalaman Karier

- **Bebas Bug Diam & Bola 3D**: Gravitasi `9.81 m/s²`, pantulan rumput, perspektif ketinggian, efek rotasi bola, dan watchdog anti-freeze.
- **Border Pemain & Aura Stamina Super**: Cincin penanda tajam di bawah pemain dan aura kuning menyala saat pasif **Stamina Super** aktif (`stamina ≤ 45%`).
- **Instruksi Pemain, Target Utama, & Bola Mati**: Atur **Selalu Tembak di Kotak**, **Menetap di Pertahanan**, **Target Utama Umpan Tim**, serta **Eksekutor Penalti / Tendangan Bebas / Sudut**.
- **Half-Time Team Talk & Preset Taktik**: Pidato ruang ganti pada menit ke-45 dan tombol 1-klik (`Parkir Bus`, `Seimbang`, `Gegenpress`, `Serang Total`).
- **Ekonomi Riil, Fasilitas Klub, Kontrak, Pinjaman, & Akademi**: Potongan gaji mingguan (bebas potongan ganda saat laga piala), buku kas, upgrade **🏛️ Fasilitas Klub** (Stadion, Pusat Latihan, Akademi Muda Level 1–5), perpanjang kontrak, jendela transfer, opsi **Pinjam 1 Musim** + tebus permanen, pensiun pemain senior, serta promosi prospek U-18 dari **🎓 Akademi Muda**.
- **Kemistri Tim, Moral Pemain & Adu Penalti Visual**: Garis koneksi kemistri XI pada papan taktik, bonus performa pertandingan, pantauan moral & menit bermain pemain, serta **Adu Penalti 2.5D langsung di lapangan** saat laga gugur berakhir seri.
- **Piala Domestik, Eropa (UCL/UEL), Hall of Fame & Simulasi Cepat**: Kualifikasi Eropa sesuai peringkat akhir musim (#1–4 ke Liga Champions Eropa, #5–7/Juara Piala ke Liga Europa), tab **🏛️ Hall of Fame** arsip juara & rekor karir, serta tombol **⚡ Simulasi Cepat** langsung dari Beranda.
- **Anti-Ribet Latihan & Backup Save**: **⚡ Latih Semua (Auto)**, **Auto-Latih Pascalaga**, serta tombol **Backup (.json)** untuk Ekspor/Impor save antar perangkat.

---

## 6. Mengimpor Database Pemain FC 26 (Opsional)

```powershell
node scripts/impor_fc.js path\ke\players.csv
```
Data ditulis langsung ke `www/data/dunia_pemain.json`.
