# Blueprint Game Football Manager

Dec 1, 2026 · @Yusuf

## Gambaran Umum

Game ini adalah football manager berbasis simulasi data: pemain mengatur tim dan taktik, sedangkan hasil pertandingan dihitung dari stat, posisi, dan skill pemain. Pengembangan dimulai dari versi teks yang ringan, lalu diberi visual.

- **Perangkat:** HP Realme C33 untuk uji coba, dan laptop spek rendah dengan VS Code untuk menulis kode. Semua desain harus ringan.
- **Alat (usulan awal):** Python sebagai bahasa utama, Termux di HP, VS Code di laptop, GitHub untuk menyimpan kode, dan JSON atau SQLite untuk data.
- **Data:** nama klub dan pemain dibuat fiktif supaya aman dari soal lisensi.
- **Prinsip:** skill, posisi, dan liga disimpan sebagai data, bukan ditulis langsung di kode, jadi menambah isi game cukup menambah baris data.

## Tahapan Pengembangan

Lima tahap pengembangan semuanya wajib dikerjakan, berurutan dari yang paling dasar.

1. **Prototipe teks:** satu tim, daftar pemain dengan atribut, dan simulasi pertandingan sederhana berbasis probabilitas dari selisih rating tim.
2. **Liga dan jadwal:** banyak tim, sistem klasemen, jadwal kandang-tandang.
3. **Fitur manajemen:** transfer, keuangan, kontrak, cedera, dan perkembangan pemain.
4. **Antarmuka:** mulai dari teks di terminal, lalu tampilan web atau aplikasi.
5. **Mesin simulasi lebih dalam:** formasi, taktik, serta pengaruh kebugaran dan moral pemain.

Urutan pengerjaan desain yang sedang dijalankan sebelum menulis kode:

1. Stat pemain (selesai)
2. Posisi (selesai)
3. Skill, 6 yang pertama (selesai)
4. Liga dan tim (selesai)
5. Simulasi satu pertandingan (berikutnya)

## Stat Pemain

Setiap pemain punya 15 stat dalam 4 kelompok, dinilai pada skala 1-99.

| Kelompok | Stat |
| --- | --- |
| Fisik | kecepatan, stamina, kekuatan, lompatan |
| Teknik | dribel, umpan, tendangan, kontrol bola, sundulan, bertahan (tekel dan intersep) |
| Mental | visi permainan, penempatan posisi, ketenangan |
| Kiper | refleks, penjaga gawang |

- Free kick dan penalti tidak punya stat sendiri: keduanya mengikuti stat tendangan dan ketenangan.
- Sebaran rating yang dituju: sebagian besar pemain 40-85, bintang 85-93, dan 95 ke atas hanya segelintir pemain terbaik.

## Posisi dan Rating per Posisi

Rating pemain dihitung terpisah untuk tiap dari 16 posisi, bukan satu angka tetap, jadi pemain serbaguna seperti Camavinga muncul alami dari stat-nya. Posisinya: GK, CB, LB, RB, LWB, RWB, CDM, CM, CAM, LM, RM, LW, RW, CF, False Nine, dan ST.

Rating dasar sebuah posisi adalah jumlah dari tiap stat dikali bobotnya:

```latex
R_{\text{dasar}} = \sum_{i} s_i \, w_i
```

Sisi kiri dan kanan memakai bobot yang sama. Semua angka adalah titik awal yang akan dituning saat testing.

| Posisi | Stat dan bobot (%) |
| --- | --- |
| GK | refleks 40, penjaga gawang 40, lompatan 10, ketenangan 10 |
| CB | bertahan 40, kekuatan 20, sundulan 20, penempatan 10, kecepatan 10 |
| LB / RB | bertahan 30, kecepatan 20, stamina 20, umpan 10, dribel 10, penempatan 10 |
| LWB / RWB | kecepatan 25, stamina 25, dribel 15, umpan 15, bertahan 15, penempatan 5 |
| CDM | bertahan 30, umpan 20, stamina 15, kekuatan 15, penempatan 10, visi 10 |
| CM | umpan 25, visi 20, stamina 15, kontrol bola 15, dribel 15, bertahan 10 |
| CAM | visi 25, umpan 25, dribel 20, kontrol bola 15, tendangan 15 |
| LM / RM | umpan 25, stamina 20, kecepatan 20, dribel 20, visi 15 |
| LW / RW | kecepatan 30, dribel 30, tendangan 15, stamina 15, umpan 10 |
| CF | tendangan 25, dribel 20, umpan 15, kontrol bola 15, penempatan 15, visi 10 |
| False Nine | visi 25, umpan 20, dribel 20, tendangan 15, kontrol bola 15, penempatan 5 |
| ST | tendangan 40, penempatan 20, kecepatan 15, sundulan 15, ketenangan 10 |

Perbedaan posisi yang mirip: ST adalah pencetak gol murni, CF penyerang kreatif yang ikut membangun serangan, dan False Nine turun ke tengah untuk mengatur serangan dengan umpan dan visi.

## Keakraban Posisi dan Perkembangan Stat

Memindahkan pemain ke posisi baru hanya memberi pengurangan rating kecil yang hilang lewat menit bermain, sehingga kasus seperti rating Mbappe yang anjlok dari 91 ke 87 saat pindah posisi tidak terjadi. Dua hal berubah dengan kecepatan berbeda: keakraban posisi (cepat) dan stat pemain (lambat).

### Keakraban posisi

Setiap pemain punya nilai keakraban K (0-100) untuk tiap posisi. Rating akhir di sebuah posisi:

```latex
R_{\text{posisi}} = \sum_{i} s_i \, w_i \;-\; 0.15 \,(100 - K)
```

Pengurangan paling besar 15 poin (K = 0) dan hilang saat K = 100.

- **Naik:** sekitar +3 per pertandingan penuh di posisi itu, sebanding dengan menit bermain. Dari 30 ke 100 butuh sekitar 24 pertandingan.
- **Turun:** sekitar -1 per pertandingan yang dilewatkan di posisi itu, sampai menyentuh lantai.
- **Lantai:** posisi utama awal tidak turun di bawah 85. Posisi lain yang pernah dimainkan turun paling jauh ke setengah dari puncaknya. Posisi yang belum pernah dimainkan mulai dari nilai awal sesuai jarak posisi.

### Jarak antar posisi (keakraban awal)

| Jarak | Nilai awal | Contoh pasangan |
| --- | --- | --- |
| Sangat dekat | sekitar 70 | LB-LWB, RB-RWB, LW-LM, RW-RM, ST-CF, CM-CDM, CM-CAM, CAM-CF |
| Sedang | sekitar 50 | LM-LB, RM-RB, CM-LM/RM, CB-CDM, CAM-LW/RW |
| Jauh | sekitar 30 | CB-ST, LB-LW, CDM-ST |

False Nine punya nilai awal sendiri: 75 ke CF, 60-65 ke CAM dan ST, 40-50 ke CM, LW, dan RW, serta sekitar 30 ke CB, CDM, dan bek.

Kiper adalah kasus khusus: pemain lapangan tidak bisa menjadi kiper dan sebaliknya, jadi keakraban GK dengan posisi lain selalu 0 dan tidak bisa dilatih.

### Perkembangan stat

Stat yang berhubungan dengan sebuah posisi ikut naik pelan saat pemain sering dimainkan di sana. Per pertandingan penuh:

```latex
\Delta s = 0.10 \times w \times f_{\text{umur}}
```

| Umur | Faktor umur |
| --- | --- |
| sampai 21 | 1,5 |
| 22-27 | 1,0 |
| 28-31 | 0,5 |
| di atas 31 | 0,2 |

- Stat tidak boleh melewati batas potensi pemain. Contoh untuk ST: setelah 30 pertandingan, tendangan sekitar +1,5, kecepatan +0,9, sundulan +0,6, dan rating ST naik sekitar 1 per musim.
- Stat posisi lama **tetap** saat pemain dipindah. Stat hanya turun karena umur atau cedera panjang, bukan karena pindah posisi.
- Contoh: CB liga bawah dengan bertahan 80, kecepatan 69, tendangan 81, sundulan 78 punya rating sekitar 78 di CB dan 77 di ST. Hari pertama sebagai ST ratingnya sekitar 67 (K sekitar 30), lalu mendekati 77 seiring menit bermain.

## Skill Spesial

Skill adalah kemampuan aktif yang bekerja di dalam pertandingan dan efeknya bisa besar, bukan sekadar tambahan kecil pada stat. Satu pemain boleh punya banyak skill (seperti Messi), tanpa batas jumlah yang keras. Game dimulai dengan 6 skill, lalu ditambah bertahap.

### Aturan umum

- **Level 1-3:** Lv 1 tanpa syarat stat, jadi pemain muda boleh punya skill sejak awal. Lv 2 butuh stat acuan sekitar 70, Lv 3 sekitar 82. Nama level: Beginner (Lv 1), Intermediate (Lv 2), dan Expert (Lv 3); di data disimpan sebagai angka 1-3.
- **Jenis:** instan (satu aksi), durasi (aktif beberapa detik lalu jeda), atau pasif (selalu aktif selama pemain di lapangan).
- **Biaya stamina kecil** per pemakaian: ringan sekitar 1%, sedang sekitar 2%, kuat sekitar 3%.
- **Pemicu dan jeda:** skill tidak selalu aktif; ada kemungkinan terpicu dan ada jeda sebelum bisa dipakai lagi, dengan durasi dan jeda berbeda tiap skill.
- **Sinergi:** kombinasi skill tertentu memberi bonus tambahan (contoh: Dribel Lincah + Playmaker menaikkan peluang assist).
- **Kondisi:** skill melemah kalau pemain capek, cedera, atau moralnya rendah.
- **Bisa dilawan:** skill lawan bisa meredam skill lain (contoh: Tembok Pertahanan melemahkan Dribel Lincah).
- **Posisi:** efek sebuah skill bisa lebih besar di posisi yang cocok (contoh: Dribel Lincah di sayap, Playmaker di tengah).

### 6 skill pertama

| Skill | Jenis | Efek Lv 1 / 2 / 3 | Stat acuan | Stamina |
| --- | --- | --- | --- | --- |
| Dribel Lincah | Durasi (sekitar 8 detik, lalu jeda) | Peluang lolos dari lawan saat menggiring bola +10% / +20% / +30% | dribel | 1% |
| Long Shoot | Instan | Peluang gol tembakan luar kotak penalti dari sekitar 4% jadi 8% / 12% / 16% | tendangan | 3% |
| Penalti Taker | Instan | Peluang gol penalti 85% / 90% / 95% | tendangan, ketenangan | 0% |
| Free Kick Specialist | Instan | Peluang gol tendangan bebas langsung 10% / 15% / 22% | tendangan, ketenangan | 3% |
| Playmaker | Pasif | Peluang umpan terobosan berhasil +8% / +15% / +25% | visi, umpan | 0% |
| Stamina Super | Pasif | Stamina turun lebih lambat 10% / 20% / 30% | stamina | 0% |

Semua angka efek adalah titik awal yang akan dituning saat testing.

### Daftar ide cadangan

Ide berikut dicatat dan belum dibuat: Tendangan Pisang, Menggiring Bola Cepat (sprint dengan bola, beda dengan Dribel Lincah yang soal ganti arah), Tembok Pertahanan, Kiper Refleks, Pemimpin Tim, dan Pemain Krusial (lebih sering mencetak gol di menit akhir).

## Pemain Bintang, Reputasi, dan Umur

Status bintang tidak disimpan sebagai label permanen, tetapi dihitung dari kemampuan pemain saat ini, jadi bintang bisa muncul dan bisa hilang.

- **Bisa muncul:** pemain muda berpotensi tinggi yang berkembang, atau permata tersembunyi di liga bawah yang dibina atau dibeli klub besar.
- **Bisa hilang:** kemampuan turun karena umur.
- **Kemampuan dan reputasi dipisah:** kemampuan adalah kualitas asli saat ini, reputasi adalah seberapa terkenal pemain dan berubahnya lebih lambat. Permata tersembunyi punya kemampuan tinggi dan reputasi rendah, jadi murah dan jarang diperhatikan. Bintang yang menua punya reputasi tinggi dan kemampuan yang sudah turun.
- **Kurva umur:** stat naik sampai usia sekitar 25-28, stabil sebentar, lalu turun setelah sekitar 30. Stat fisik (kecepatan, stamina) turun lebih dulu, stat teknik (umpan, tendangan bebas, penalti) bertahan lebih lama. Karena itu skill seperti Stamina Super turun level lebih awal, sedangkan Playmaker dan Penalti Taker lebih awet.

### Agar pemain non-bintang bisa bersaing

- **Spesialis:** pemain biasa dengan 1-2 skill di level tertinggi bisa lebih berguna daripada bintang yang skill-nya serba tanggung.
- **Skill bisa dilawan**, jadi bintang tidak otomatis menang dan pilihan pemain bergantung pada lawan.
- **Cocok dengan taktik:** pemain cepat tanpa nama besar bisa menjadi senjata utama di taktik serangan balik.
- **Pemain muda berkembang** lewat latihan dan menit bermain, yang juga membuat transfer dan scouting menarik.

## Dunia Game: Liga dan Tim

Dunia game punya 3 tingkat liga dengan 20 tim per liga, total 60 tim, dan semua tim serta pemainnya sudah ada sejak awal sebagai data dummy, bukan mulai dari nol.

| Hal | Ketetapan |
| --- | --- |
| Liga | Liga 1, Liga 2, Liga 3 |
| Tim per liga | 20 |
| Pemain per tim | maksimal 25 per tim (total sekitar 1.500 pemain); bangku cadangan maksimal 10; pergantian maksimal 5 per pertandingan |
| Musim | kandang-tandang, 38 pertandingan per tim, 380 per liga |
| Promosi dan degradasi | 3 tim teratas naik, 3 tim terbawah turun (Liga 1 hanya degradasi, Liga 3 hanya promosi) |

Manager di dalam game tidak bisa membuat pemain. Manager hanya melatih, salah satunya dengan memberi menit bermain.

### Generator data awal

Satu skrip Python yang dijalankan sekali di awal membuat semua liga, tim, dan pemain:

- Tiap tim dapat skuad dengan komposisi posisi yang masuk akal (misalnya 3 kiper), nama fiktif, umur, stat, potensi, dan skill awal.
- Rata-rata stat turun berurutan dari Liga 1 ke Liga 3, dengan distribusi normal di tiap liga: sebagian besar pemain di tengah, hanya segelintir bintang.
- Permata tersembunyi: sekitar 2-3% pemain di liga bawah diambil dari distribusi liga yang lebih tinggi, tanpa mengubah rata-rata liga.
- Pemain muda punya stat rendah tapi potensi tinggi; pemain tua punya stat puncak tapi potensi sudah habis.
- Skill dibagikan dengan peluang yang lebih besar untuk pemain bertalenta dan berpotensi tinggi. Pemain muda boleh dapat skill di Lv 1.

Karena datanya berupa tabel, menambah liga atau tim di kemudian hari tidak mengubah desain.

## Simulasi Pertandingan

Pertandingan dihitung per menit game dari menit 1 sampai peluit akhir, dan layar memutarnya dengan 1 menit game = sekitar 2 detik nyata, jadi 90 menit di layar berlangsung sekitar 3 menit nyata.

### Cara menjalankan

- **Ditonton (tim sendiri):** mesin menghitung menit demi menit selagi layar berjalan, jadi manager bisa pause, mengganti pemain (maksimal 5), atau mengubah taktik di tengah jalan. Tersedia tombol percepat dan lewati ke akhir.
- **Dilewati (pertandingan lain di liga):** dihitung instan di belakang layar dan hasilnya langsung masuk klasemen.

### Alur tiap menit

1. **Kekuatan tiap lini:** rata-rata rating pemain di lini serang, tengah, dan bertahan (rating posisi), dikali faktor stamina.
2. **Penguasaan bola:** peluang memegang bola dari perbandingan kekuatan lini tengah kedua tim, plus sedikit bonus kandang.
3. **Peluang tercipta:** tergantung kekuatan serang tim penguasa bola melawan pertahanan lawan.
4. **Penembak dipilih:** berdasarkan posisi dan stat tendangan, dengan tipe tembakan (dalam kotak, jarak jauh, tendangan bebas, penalti).
5. **Hasil tembakan:** peluang gol dari stat penembak melawan refleks dan penjaga gawang kiper. Skill ikut mengubah peluang di langkah ini.
6. **Stamina dan pergantian:** stamina turun tiap menit (dikurangi Stamina Super dan biaya skill), pergantian maksimal 5 pemain.
7. **Catatan kejadian:** setiap kejadian (menit, pemain, jenis aksi) disimpan, lalu diputar ulang sebagai animasi 2D tampak atas.

### Formasi

Formasi adalah daftar 11 posisi. Template awal:

| Formasi | 11 posisi |
| --- | --- |
| 4-4-2 | GK, LB, CB, CB, RB, LM, CM, CM, RM, ST, ST |
| 4-3-3 (seimbang) | GK, LB, CB, CB, RB, CDM, CM, CM, LW, ST, RW |
| 4-3-3 Menyerang | GK, LB, CB, CB, RB, CM, CAM, CAM, LW, ST, RW |
| 4-3-3 Bertahan | GK, LB, CB, CB, RB, CDM, CDM, CM, LW, ST, RW |
| 4-2-3-1 | GK, LB, CB, CB, RB, CDM, CDM, LM, CAM, RM, ST |
| 3-5-2 | GK, CB, CB, CB, LWB, CM, CDM, CM, RWB, ST, ST |
| 4-3-3 False Nine | GK, LB, CB, CB, RB, CDM, CM, CM, LW, False Nine, RW |
| 4-4-1-1 | GK, LB, CB, CB, RB, LM, CM, CM, RM, CF, ST |

Template mudah ditambah karena hanya berupa data. Manager juga ingin bisa menyusun formasi sendiri: mesin hanya butuh daftar 11 posisi (tepat 1 GK), jadi formasi buatan sendiri didukung sejak awal, sedangkan antarmuka untuk memilihnya menyusul belakangan.

### Mentalitas

| Mentalitas | Efek |
| --- | --- |
| Bertahan | lini bertahan lebih kuat, serangan lebih lemah, stamina terkuras lebih lambat |
| Seimbang | tanpa perubahan |
| Menyerang | serangan lebih kuat, pertahanan lebih rawan, stamina terkuras lebih cepat |

Taktik lanjutan seperti serangan balik, tekanan tinggi, dan umpan pendek, serta sinergi skill dengan taktik, menyusul di tahap berikutnya.

## Visual Pertandingan dan Keputusan Terbuka

Visual yang diinginkan adalah tampilan 3D atau figur orang-orangan yang berlari, dilihat dari kamera atas. Karena 3D penuh berat untuk laptop spek rendah, usulannya mulai dari 2D tampak atas (pemain berupa lingkaran atau figur kecil di lapangan) yang dibuat di browser dengan JavaScript (Canvas atau Phaser). Visual ini ditambahkan setelah mesin simulasi jadi, dengan cara memutar ulang kejadian pertandingan dari mesin itu.

Keputusan: visual sementara memakai 2D tampak atas, dan 3D ditunda.

### Yang masih terbuka

- [ ] Rumus simulasi satu pertandingan (sedang dikerjakan)
- [ ] Penyesuaian semua angka awal saat testing: bobot posisi, laju keakraban, laju stat, efek dan biaya skill
