# TokoKita Backend

REST API TokoKita (Express + TypeScript + Drizzle ORM + MySQL).

## Struktur

```
src/
  config/       koneksi database, schema, Midtrans, upload
  controllers/  logika tiap fitur
  middleware/   auth (JWT), role, upload (multer)
  routes/       definisi endpoint
  index.ts      aplikasi Express (default export, dipakai Vercel)
  server.ts     entry untuk development / hosting biasa (app.listen)
public/uploads/ gambar produk (disajikan sebagai aset statis)
certs/ca.pem    CA untuk koneksi SSL database
drizzle/        migrasi database
```

## Menjalankan lokal

```bash
npm install
cp .env.example .env   # lalu isi nilainya
npm run dev
```

Server berjalan di `http://localhost:3000`.

## Script

| Script              | Fungsi                        |
| ------------------- | ----------------------------- |
| `npm run dev`       | development + auto reload     |
| `npm start`         | jalankan server               |
| `npm run typecheck` | cek tipe TypeScript            |

## Endpoint utama

| Method   | Path                                | Akses            |
| -------- | ----------------------------------- | ---------------- |
| GET      | `/`                                 | publik           |
| GET      | `/health`                           | publik           |
| POST     | `/api/auth/register`                | publik           |
| POST     | `/api/auth/login`                   | publik           |
| GET      | `/api/kategori`                     | publik           |
| POST/PUT | `/api/kategori`                     | admin, kasir     |
| GET      | `/api/product`, `/api/product/:id`  | publik           |
| POST/PUT/DELETE | `/api/product`               | admin, kasir     |
| POST     | `/api/transaksi`                    | publik           |
| GET      | `/api/transaksi/saya`               | login            |
| GET      | `/api/transaksi`                    | admin, kasir     |
| POST     | `/api/transaksi/midtrans-token`     | publik           |
| GET      | `/api/transaksi/midtrans-status/:orderId` | publik     |
| GET      | `/api/laporan/daily`                | admin            |
| GET      | `/api/user`, `/api/users`           | admin            |

Gambar produk diakses lewat `/uploads/<nama-file>`.

## Deploy ke Vercel

1. Push repo ke GitHub.
2. Import repo di [vercel.com/new](https://vercel.com/new). Framework **Express** terdeteksi otomatis (tanpa build command / output directory).
3. Tambahkan environment variable di **Project Settings → Environment Variables** (lihat `.env.example`). Minimal:
   `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `JWT_SECRET`, `MIDTRANS_SERVER_KEY`, `MIDTRANS_CLIENT_KEY`, `MIDTRANS_IS_PRODUCTION`.
4. Deploy. Cek `https://<project>.vercel.app/health`.

Catatan Vercel:

- Folder `public/` disajikan oleh CDN, jadi gambar lama di `public/uploads` tetap tampil.
- Filesystem function **read-only** kecuali `/tmp`. Upload baru saat production ditulis ke `/tmp` sehingga bersifat sementara. Untuk penyimpanan permanen, gunakan object storage (mis. Cloudinary atau Vercel Blob) dan simpan URL-nya di kolom `gambar`.
- Vercel membatasi ukuran body request sekitar **4.5 MB**. Untuk foto produk yang lebih besar, kompres dulu di aplikasi sebelum upload.
- Koneksi SSL database memakai `DB_SSL_CA` → `certs/ca.pem` → CA bawaan di `src/config/ca.ts`, jadi tidak gagal saat deploy.
