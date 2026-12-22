# Cold Wallet EVM (offline)

1. Buat repo baru di GitHub, upload semua isi folder ini (termasuk .github).
2. Tab Actions -> "Build APK" -> Run workflow.
3. Setelah selesai, download artifact `coldwallet-evm-apk`, unzip, install app-debug.apk.

Tanpa GitHub: `npm install && npm run build` menghasilkan www/index.html (single file, bisa dibuka offline di browser).

## Alur hardware-wallet
1. Perangkat online: buka halaman pendamping (`docs/index.html`, juga via GitHub Pages) -> buat transaksi -> muncul QR.
2. Cold wallet (APK, offline): tab "Scan / Tempel" -> scan QR -> periksa -> Tanda tangani -> muncul QR.
3. Perangkat online: "Scan QR hasil tanda tangan" -> Kirim ke jaringan.
