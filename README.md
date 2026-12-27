<div align="center">
  <img src="./assets/images/icon.png" alt="Logo Aplikasi CFD" width="120" />

  # CFD

  **Aplikasi Mobile Pelaporan Kejadian Berbasis Lokasi (Offline-First & Real-Time)**

  [![Expo](https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo&logoColor=white)](https://expo.dev)
  [![React Native](https://img.shields.io/badge/React%20Native-0.88-61DAFB?logo=react&logoColor=black)](https://reactnative.dev)
  [![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
  [![Supabase](https://img.shields.io/badge/Supabase-Backend%20%26%20Realtime-3ECF8E?logo=supabase&logoColor=white)](https://supabase.com)
  [![OpenStreetMap](https://img.shields.io/badge/Maps-OpenStreetMap%20%2B%20Leaflet-7EBC6F?logo=openstreetmap&logoColor=white)](https://www.openstreetmap.org)
</div>

---

## Apa itu CFD?

**CFD** adalah aplikasi mobile lintas platform (Android, iOS, dan Web) untuk **melaporkan, memantau, dan menindaklanjuti kejadian di sekitar berbasis lokasi geografis**.

Aplikasi ini dirancang agar tetap ringan, hemat biaya, dan andal di kondisi jaringan terbatas:
- **Tanpa Google Maps API Key** — peta interaktif menggunakan **OpenStreetMap + Leaflet.js**.
- **Tanpa Firebase** — notifikasi kejadian terdekat bekerja menggunakan **Supabase Realtime** dan notifikasi lokal perangkat.
- **Siap Offline (*Offline-First*)** — laporan baru dapat disimpan sebagai *draft* di *offline sandbox* dan daftar laporan memiliki *cache* otomatis saat koneksi terputus.

---

## Fitur Utama

| Fitur | Deskripsi |
| --- | --- |
| **Autentikasi Pengguna** | Registrasi dan masuk akun menggunakan **Supabase Auth** dengan penyimpanan sesi aman dan persisten melalui `expo-secure-store`. |
| **Peta Interaktif Gratis** | Menampilkan peta **OpenStreetMap + Leaflet.js** via `react-native-webview` lengkap dengan penanda posisi pengguna (**biru**), laporan publik (**merah**), dan *draft* offline (**hijau**). |
| **Pelacakan Lokasi Adaptif** | `distanceInterval` menyesuaikan pergerakan pengguna agar akurat sekaligus hemat daya baterai. |
| **Izin *Just-In-Time* (JIT)** | Dialog penjelasan ditampilkan sebelum meminta izin sistem untuk lokasi, kamera, dan galeri. |
| **Kalkulasi Jarak (Haversine)** | Menghitung jarak lurus secara akurat antara koordinat pengguna dan setiap titik laporan kejadian. |
| **Buat Laporan + Bukti Foto** | Mengirim laporan berisi judul, deskripsi, foto dari kamera/galeri, dan titik GPS (dengan *mini-map* pratinjau lokasi) ke **Supabase**, atau menyimpannya ke **offline sandbox**. |
| **Daftar Laporan & Cache Offline** | Menggabungkan laporan online dan offline dalam satu tampilan dengan *fallback* otomatis ke *cache* `AsyncStorage` saat tidak ada internet. |
| **Notifikasi Lokal Terdekat (≤ 2 km)** | Mendengarkan event `INSERT` pada tabel `reports` melalui **Supabase Realtime**. Jika jarak laporan ≤ 2 km dari posisi pengguna, notifikasi lokal muncul dan mengetuknya langsung membuka halaman **Daftar Laporan (`/reports`)**. |
| **UI Responsif & Modern** | Tata letak adaptif lintas ukuran layar, komponen beranimasi, serta *skeleton loader* saat memuat data. |

---

## Alur Layar

| Rute | Fungsi |
| --- | --- |
| `/` (`index.tsx`) | Halaman utama dengan peta interaktif, lokasi pengguna, dan pin seluruh laporan. |
| `/report` (`report.tsx`) | Formulir pembuatan laporan kejadian lengkap dengan foto dan titik lokasi GPS. |
| `/reports` (`reports.tsx`) | Daftar laporan (gabungan online & offline) beserta jarak dari pengguna. |
| `/sign-in` (`sign-in.tsx`) | Halaman masuk akun pengguna. |
| `/sign-up` (`sign-up.tsx`) | Halaman pendaftaran akun baru. |

---

## Tech Stack

- **Framework:** Expo SDK 58 (`~58.1.5`), React Native `0.88.2`, React `19.3.0`, TypeScript `~6.0.3`
- **Navigasi:** Expo Router (`~58.1.2`)
- **Backend & Storage:** Supabase (`@supabase/supabase-js` — Auth, Database, Realtime, S3 Storage)
- **Peta:** OpenStreetMap + Leaflet.js via `react-native-webview` (`14.0.1`)
- **Animasi & UI:** `react-native-reanimated`, `expo-image`, `expo-splash-screen`
- **Native Modules & Penyimpanan:** `expo-location`, `expo-image-picker`, `expo-notifications`, `expo-secure-store`, `expo-file-system`, `@react-native-async-storage/async-storage`, `@react-native-community/netinfo`

---

## Struktur Proyek

```text
assets/
├── images/                 # Ikon aplikasi, adaptive icon Android, splash icon, favicon
├── BACKGROUND CFD.png      # Latar belakang antarmuka aplikasi
├── COVER APK.png           # Sumber utama logo/ikon aplikasi
└── LOGO CFD.png            # Logo transparan putih untuk header di dalam aplikasi

src/
├── app/                    # Rute Expo Router (_layout, index, report, reports, sign-in, sign-up)
├── components/             # LeafletMap, AppBackground, AnimatedUI, SkeletonLoader
├── data/                   # Layanan fetch, cache, dan insert laporan Supabase
├── hooks/                  # useLocationTracking, useJustInTimePermissions, useResponsiveLayout
├── lib/                    # Inisialisasi Supabase client & helper S3 storage
├── services/               # nearbyNotifications, sandboxStorage, secureStorage
└── utils/                  # Kalkulasi jarak Haversine
```

---

## Cara Menjalankan di Lokal

### 1. Install dependency
```bash
npm install
```

### 2. Konfigurasi environment variable
Buat file `.env` di root proyek:
```env
EXPO_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your_publishable_key
```

### 3. Aktifkan Supabase Realtime
Di dashboard Supabase, buka **Database → Publications / Realtime**, lalu aktifkan tabel **`reports`** agar fitur notifikasi laporan terdekat dapat menerima event `INSERT`.

### 4. Jalankan server development
```bash
npx expo start
```
Buka aplikasi melalui **Expo Go** atau *development build* pada perangkat fisik.

> **Catatan:**
> - Notifikasi lokal (tanpa Firebase) bekerja saat aplikasi aktif dan membutuhkan izin **Lokasi** serta **Notifikasi** pada perangkat.
> - Peta OpenStreetMap membutuhkan koneksi internet untuk memuat *tile* peta dan Leaflet CDN.

---

## Pengecekan Kode

```bash
npx tsc --noEmit   # Typecheck TypeScript
npx expo lint      # Lint ESLint
```

---

## Build Android APK (EAS Build)

Konfigurasi aplikasi (`app.json` & `eas.json`) sudah disiapkan:
- **Package Name:** `com.triovalo.cfd`
- **Owner:** `trio-valo-jaya`
- **URL Scheme:** `cfd`

1. **Login ke akun EAS**
   ```bash
   npx eas-cli@latest login
   ```

2. **Profil `preview` pada `eas.json`**
   ```json
   "preview": {
     "distribution": "internal",
     "android": {
       "buildType": "apk"
     }
   }
   ```

3. **Tambahkan Environment Variables di EAS Cloud**
   File `.env` lokal tidak ikut terunggah saat *cloud build*. Tambahkan variabel berikut melalui dashboard [expo.dev](https://expo.dev) (**Project → Environment variables**) atau EAS CLI:
   - `EXPO_PUBLIC_SUPABASE_URL`
   - `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

4. **Jalankan build APK**
   ```bash
   npx eas-cli@latest build --platform android --profile preview
   ```
   Setelah selesai, EAS akan menyediakan tautan unduhan dan QR code untuk memasang file `.apk` di perangkat Android.
