# Fokus App — Dashboard Tab Baru

Ekstensi Chrome/Edge (Manifest V3) yang mengganti halaman tab baru dengan dashboard yang tenang, terinspirasi Momentum.

## Fitur

| Fitur | Keterangan |
| --- | --- |
| Jam & sapaan | Jam besar, sapaan "Selamat pagi/siang/sore/malam" + nama. Format 12/24 jam, opsi detik. |
| Fokus harian | "Apa fokus utamamu hari ini?" — reset otomatis tiap hari. |
| To-do | Tambah, centang, edit (klik dua kali), hapus, tab Aktif/Selesai. Juga tersedia di popup toolbar. |
| Pengingat to-do | Ikon lonceng → +15 menit, +1 jam, sore ini, besok 09:00, atau waktu bebas. Bisa juga langsung saat mengetik: `Kirim laporan @14:30`. Notifikasi punya tombol **Tandai selesai** dan **Tunda 10 menit**. Pengingat yang terlewat saat browser tertutup tetap muncul begitu browser dibuka lagi (maksimal 24 jam). |
| Jadwal maju otomatis | Kalau to-do berjam dicentang sebelum slotnya habis (dari tab baru, popup, atau tombol notifikasi), to-do berjam berikutnya hari itu digeser maju ke waktu yang kosong. Jam istirahat (default 12:00–13:00) dilewati, to-do bertanda `fixed` tetap di tempat, lalu muncul notifikasi "Jadwal dimajukan N menit". Bisa dimatikan di Pengaturan → Jadwal to-do. |
| Impor to-do | Tugas dari `import/todos.json` (mis. rencana harian yang dibuat skrip dari aplikasi tugasmu) otomatis masuk ke to-do saat ekstensi dimuat atau tab baru dibuka, lengkap dengan jam pengingat dan tautan ke tugas aslinya. |
| Cuaca | Open-Meteo (tanpa API key). Lokasi otomatis (GPS → fallback IP) atau pilih kota manual. Prakiraan 5 hari, °C/°F. |
| Kalender | Google Calendar (OAuth) dan/atau URL iCal (Google, Outlook, Apple, dll). Agenda 7 hari, acara berikutnya tampil di pojok kiri atas, notifikasi X menit sebelum acara. |
| Mode Fokus | Blokir media sosial (facebook, instagram, x/twitter, tiktok, youtube, reddit — bisa diubah) selama 25/50/90 menit atau sampai dimatikan. Tab yang sudah terbuka ikut dialihkan. Halaman blokir menampilkan sisa waktu dan fokus harianmu. |
| Latar | Foto Unsplash baru tiap hari dengan kategori pilihan (alam, pegunungan, pantai, hutan, langit malam, air terjun), lengkap dengan kredit fotografer. Diambil lewat server Fokus App supaya tidak perlu API key, dan di-cache supaya tab baru langsung tampil. Bisa diganti manual atau pakai gradien. |
| Kutipan | Satu kutipan motivasi per hari. |

## Pasang (mode developer)

1. Buka `chrome://extensions` (atau `edge://extensions`).
2. Aktifkan **Developer mode**.
3. Klik **Load unpacked** → pilih folder `fokus-tab` ini.
4. Buka tab baru. Chrome akan menanyakan apakah ingin mempertahankan tab baru dari ekstensi — pilih **Pertahankan**.
5. Sematkan (pin) ikon Fokus di toolbar untuk akses cepat ke Mode Fokus dan to-do.

## Menghubungkan kalender

### Cara 1 — URL iCal (paling mudah, tanpa setup)

1. Buka Google Calendar di web → ⚙ **Setelan**.
2. Di kiri, pilih kalender yang ingin ditampilkan → **Integrasikan kalender**.
3. Salin **Alamat rahasia dalam format iCal**.
4. Di tab baru: ⚙ Pengaturan → **Kalender** → tempel di kolom **URL iCal** (satu URL per baris).

Ini bersifat baca-saja dan diperbarui otomatis tiap 15 menit. Outlook, Apple iCloud, Notion Calendar, dll. juga menyediakan URL `.ics`.

### Cara 2 — Hubungkan Google Calendar

Pengaturan → **Kalender** → **Hubungkan Google**, lalu izinkan akses baca-saja. Setelah itu kalender tetap tersambung tanpa perlu login ulang, sampai kamu klik **Putuskan Google** atau mencabut akses di [myaccount.google.com/permissions](https://myaccount.google.com/permissions).

Login ini memakai aplikasi Google milik Fokus dan server penukar token di `fokus.bytara.web.id` (repo terpisah `fokus-auth`, private, diletakkan berdampingan di `../fokus-auth`). Server itu hanya menukar kode login dan refresh token menjadi token akses karena ia yang memegang client secret. Server tidak menyimpan apa pun. Pengaturannya ada di `js/lib/config.js`: kalau `GOOGLE_CLIENT_ID` kosong, tombol Hubungkan Google disembunyikan dan hanya URL iCal yang tersedia.

Untuk pengembangan: ID ekstensi unpacked bergantung pada lokasi folder, dan ID itu harus terdaftar di Worker (`ALLOWED_EXTENSION_IDS`) serta sebagai redirect URI `https://<id-ekstensi>.chromiumapp.org/` di Google Cloud. Paket rilis memakai ID tetap dari `release-key.txt` (lihat "Rilis lewat fokus.bytara.web.id"), sedangkan salinan develop memakai ID-nya sendiri. Kalau kamu fork repo ini, kamu butuh client Google dan server penukar token sendiri: isi `js/lib/config.js` dengan alamat dan client ID milikmu.

## Impor to-do dari file

Isi `import/todos.json` dengan daftar seperti ini:

```json
[
  { "key": "2026-11-26/192", "text": "#192 Revisi form pendaftaran", "at": "2026-11-26T08:45", "url": "https://tasks.example.com/t/192" },
  { "key": "2026-11-26/update", "text": "Update status tugas", "at": "2026-11-26T16:30", "fixed": true }
]
```

- `key` wajib dan unik. Tiap key hanya diimpor sekali, jadi to-do yang sudah dihapus tidak muncul lagi selama key-nya masih ada di file.
- File ini jadi acuan to-do impor. Begitu sebuah key tidak ada lagi di file (mis. rencana kemarin ditimpa rencana hari ini), to-do-nya ikut dihapus, baik yang sudah selesai maupun yang belum. To-do yang kamu tulis sendiri tidak tersentuh. File kosong (`[]`) atau tidak valid diabaikan, jadi daftar tidak berubah.
- `at` (opsional) adalah jam pengingat waktu lokal. Kalau waktunya sudah lewat saat diimpor, jam tetap tampil tapi tidak ada notifikasi.
- `url` (opsional) memunculkan tombol ↗ di to-do.
- `fixed` (opsional, `true`) membuat jamnya tidak ikut digeser saat jadwal dimajukan otomatis. To-do sesudahnya juga tetap di tempat.

File dibaca ulang setiap tab baru dibuka, tanpa perlu reload ekstensi.

## Izin browser

Fokus hanya meminta akses tetap ke host yang memang dipakainya: server Fokus App, foto Unsplash, Google Calendar API, Open-Meteo, dan BigDataCloud. Akses lain diminta saat dibutuhkan:

- **Mode fokus**: saat klik **Mulai fokus**, browser meminta izin untuk situs yang diblokir, supaya Fokus bisa menampilkan halaman "Tetap fokus". Kalau ditolak, situs tetap diblokir, tapi dengan halaman error bawaan browser.
- **URL iCal**: saat klik **Simpan** di Pengaturan → Kalender, browser meminta izin membaca host URL tersebut.

## Rilis lewat fokus.bytara.web.id

Fokus App tidak didistribusikan lewat Chrome Web Store. Pengguna mengunduh zip dari `https://fokus.bytara.web.id/pasang` lalu memasangnya dengan **Load unpacked**.

1. Naikkan `version` di `manifest.json`.
2. Build:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\build.ps1
   ```
   Hasilnya `dist\fokus-app-<versi>.zip`, ditambah salinan untuk website di `..\fokus-auth\public\` (`download/fokus-app.zip` dan `version.json`).
3. Terbitkan: `npx wrangler deploy` di folder `fokus-auth`.

Extension yang sudah terpasang mengecek `version.json` tiap 12 jam dan memberi notifikasi sekali per versi baru, dengan tautan ke panduan update.

**ID extension tetap.** Paket rilis memakai `key` dari `release-key.txt` (kunci publik, aman dibagikan), sehingga semua pemasangan punya ID `knhihegdbelkennbeoodghdobkkkhlfg`. ID ini terdaftar di `ALLOWED_EXTENSION_IDS` Worker dan sebagai redirect URI `https://knhihegdbelkennbeoodghdobkkkhlfg.chromiumapp.org/` di client Google. Kunci privatnya ada di `%USERPROFILE%\.fokus-app\fokus-app.pem`. Simpan baik-baik dan jangan taruh di `htdocs`. Kunci itu tidak dipakai untuk Load unpacked, tapi dibutuhkan kalau suatu saat mau memakai ID yang sama di Web Store.

Salinan develop (`manifest.json` tanpa `key`) tetap memakai ID-nya sendiri, jadi data to-do pribadimu tidak tercampur dengan versi rilis. Jangan aktifkan keduanya sekaligus, karena keduanya sama-sama mengambil alih tab baru.

## Struktur

```
fokus-tab/
├── manifest.json
├── background.js          service worker: blokir situs (declarativeNetRequest), alarm, notifikasi
├── newtab.html            dashboard tab baru
├── blocked.html           halaman saat situs diblokir
├── popup.html             popup toolbar (mode fokus + to-do cepat)
├── css/                   base.css (token & komponen), newtab.css, blocked.css, popup.css
├── icons/
├── import/todos.json      to-do yang diimpor otomatis (lihat "Impor to-do dari file")
├── build.ps1              membuat zip rilis di dist/
└── js/
    ├── lib/               dipakai bersama halaman & service worker
    │   ├── store.js       chrome.storage + nilai default
    │   ├── calendar.js    Google Calendar API (login lewat Worker) + iCal, cache `calendarCache`
    │   ├── config.js      alamat server login + Google Client ID
    │   ├── ics.js         parser iCal (RRULE, EXDATE, TZID, acara seharian)
    │   ├── weather.js     Open-Meteo + geolokasi
    │   ├── focus.js       normalisasi domain, mulai/akhiri sesi
    │   ├── todos.js       pembuatan to-do + sintaks @HH:MM
    │   ├── schedule.js    geser jadwal maju saat to-do selesai lebih cepat
    │   ├── background-image.js  foto latar Unsplash lewat server Fokus App
│   └── …              util, icons, quotes
    ├── newtab/            satu modul per widget
    ├── blocked.js
    └── popup.js
```

## Privasi

Semua data (to-do, pengaturan, cache) disimpan lokal di `chrome.storage.local`. Permintaan jaringan hanya ke: Open-Meteo (cuaca), BigDataCloud (nama kota dari koordinat/IP), server Fokus App `fokus.bytara.web.id` untuk foto latar Unsplash (gambarnya diunduh dari images.unsplash.com), Google dan server login Fokus `fokus.bytara.web.id` (jika kalender Google dihubungkan; server hanya menukar token dan tidak menyimpan apa pun), dan URL iCal yang kamu masukkan.

## Lisensi

[MIT](LICENSE). Bebas dipakai, diubah, dan dibagikan ulang selama catatan hak cipta dan lisensinya tetap disertakan. Foto latar tetap milik fotografernya masing-masing di Unsplash dan tunduk pada [Lisensi Unsplash](https://unsplash.com/license).
