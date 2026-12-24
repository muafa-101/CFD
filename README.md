# CFD

Aplikasi mobile pelaporan kejadian berbasis lokasi yang dibangun dengan **Expo (React Native)**, **Expo Router**, **Supabase**, dan peta **OpenStreetMap + Leaflet.js**.

## Fitur Utama

- **Autentikasi Pengguna** — Registrasi dan login menggunakan Supabase Auth dengan penyimpanan sesi persisten (`sign-in` / `sign-up`).
- **Peta Interaktif Gratis (OpenStreetMap + Leaflet.js)** — Menampilkan posisi pengguna (titik biru) dan pin laporan publik (merah) serta draft offline (hijau) melalui `react-native-webview` tanpa memerlukan Google Maps API Key.
- **Pelacakan Lokasi Adaptif & Izin Just-In-Time (JIT)** — `distanceInterval` menyesuaikan kecepatan gerak pengguna, dan izin lokasi/kamera/galeri diminta dengan dialog penjelasan sebelum prompt sistem.
- **Kalkulasi Jarak (Haversine)** — Menghitung jarak lurus antara lokasi pengguna dan setiap laporan kejadian.
- **Buat Laporan + Bukti Foto** — Mengirim laporan lengkap dengan judul, deskripsi, foto dari kamera/galeri, dan titik GPS ke Supabase (termasuk mini-map lokasi) serta dukungan penyimpanan **offline sandbox**.
- **Daftar Laporan & Cache Offline** — Menampilkan gabungan laporan offline dan online dengan fallback otomatis ke cache `AsyncStorage` saat tidak ada koneksi.
- **Notifikasi Lokal Laporan Terdekat (≤ 2 km)** — Mendengarkan laporan baru secara real-time dari Supabase Realtime (`INSERT` pada tabel `reports`); jika berjarak ≤ 2 km dari lokasi pengguna, notifikasi lokal muncul dan mengetuknya langsung membuka halaman **Daftar Laporan (`/reports`)**. *(Tidak memerlukan Firebase.)*

## Tech Stack

- **Framework:** Expo SDK 58 (`~58.0.23`), React Native `0.88.1`, TypeScript
- **Navigasi:** Expo Router (`~58.0.30`)
- **Backend & Storage:** Supabase (`@supabase/supabase-js`, Realtime, Auth, S3 Storage)
- **Peta:** OpenStreetMap + Leaflet.js `1.9.4` via `react-native-webview`
- **Native Modules Expo:** `expo-location`, `expo-image-picker`, `expo-notifications`, `expo-secure-store`, `expo-file-system`, `expo-image`

## Struktur Proyek

```text
src/
├── app/                # Route Expo Router (_layout, index, report, reports, sign-in, sign-up)
├── components/         # LeafletMap, AppBackground, AnimatedUI, SkeletonLoader
├── data/               # Service fetch/cache/insert laporan Supabase
├── hooks/              # useLocationTracking, useJustInTimePermissions, useResponsiveLayout
├── lib/                # Inisialisasi Supabase client & helper S3 storage
├── services/           # nearbyNotifications, sandboxStorage, secureStorage
└── utils/              # Kalkulasi jarak Haversine
```

## Cara Menjalankan di Lokal

1. **Install dependency**
   ```bash
   npm install
   ```

2. **Siapkan file `.env`** di root proyek:
   ```env
   EXPO_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
   EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your_publishable_key
   ```

3. **Aktifkan Supabase Realtime untuk fitur notifikasi**
   Di dashboard Supabase, buka **Database → Publications / Realtime**, lalu aktifkan tabel **`reports`**.

4. **Jalankan server development**
   ```bash
   npx expo start
   ```
   Buka di **Expo Go** atau **development build** pada perangkat fisik.

> **Catatan:** Notifikasi lokal (Opsi B tanpa Firebase) berjalan saat aplikasi dibuka/aktif dan membutuhkan izin lokasi serta notifikasi di perangkat. Peta OpenStreetMap membutuhkan koneksi internet untuk memuat tile dan Leaflet CDN.

## Pengecekan Kode

```bash
npx tsc --noEmit   # Typecheck TypeScript
npx expo lint      # Lint ESLint
```

## Build Aplikasi (Android APK via EAS Build)

Proyek ini sudah memiliki `eas.json`, `owner: "trio-valo-jaya"`, `extra.eas.projectId`, dan `"package": "com.triovalo.cfd"` di `app.json` (tanpa memerlukan Google Maps API Key).

1. **Login EAS**
   ```bash
   npx eas-cli@latest login
   ```

2. **Pastikan profil `preview` di `eas.json` menghasilkan APK**
   ```json
   "preview": {
     "distribution": "internal",
     "android": {
       "buildType": "apk"
     }
   }
   ```

3. **Tambahkan Environment Variables ke EAS Cloud**
   File `.env` lokal tidak ikut ter-upload saat cloud build. Tambahkan di dashboard [expo.dev](https://expo.dev) (Project → **Environment variables**) atau via CLI:
   - `EXPO_PUBLIC_SUPABASE_URL`
   - `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

4. **Jalankan build APK**
   ```bash
   npx eas-cli@latest build --platform android --profile preview
   ```
   Setelah selesai, EAS akan menampilkan tautan unduhan dan QR code untuk memasang file `.apk` langsung di HP Android.
