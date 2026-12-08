import "dotenv/config";
import express from "express";
import type { NextFunction, Request, Response } from "express";
import cors from "cors";

import authRoutes from "./routes/auth.routes.js";
import kategoriRoutes from "./routes/kategori.routes.js";
import productRoutes from "./routes/product.routes.js";
import transaksiRoutes from "./routes/transaksi.routes.js";
import laporanRoutes from "./routes/laporan.routes.js";
import userRoutes from "./routes/user.routes.js";
import { UPLOAD_DIR, UPLOAD_URL_PATH, ensureUploadDir } from "./config/uploads.js";

const app = express();

const corsOrigin = process.env.CORS_ORIGIN;
app.use(
  cors({
    origin: corsOrigin
      ? corsOrigin.split(",").map((origin) => origin.trim()).filter(Boolean)
      : "*",
  }),
);
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

// Sajikan gambar produk. Di Vercel folder public/ otomatis dilayani CDN.
ensureUploadDir();
app.use(UPLOAD_URL_PATH, express.static(UPLOAD_DIR, { maxAge: "7d" }));

app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "TokoKita API is running",
  });
});

app.get("/health", (req, res) => {
  res.json({ success: true, status: "ok", uptime: process.uptime() });
});

app.use("/api/auth", authRoutes);
app.use("/api/kategori", kategoriRoutes);
app.use("/api/product", productRoutes);
app.use("/api/transaksi", transaksiRoutes);
app.use("/api/laporan", laporanRoutes);
// Alias agar kompatibel dengan pemanggilan /api/user maupun /api/users.
app.use("/api/user", userRoutes);
app.use("/api/users", userRoutes);

// 404 untuk endpoint yang tidak dikenal.
app.use((req, res) => {
  res.status(404).json({ message: "Endpoint tidak ditemukan" });
});

// Error handler terakhir: pastikan selalu mengembalikan JSON, bukan halaman HTML.
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  console.error("[error]", err);

  if (res.headersSent) {
    return next(err);
  }

  if (err?.code === "LIMIT_FILE_SIZE") {
    return res.status(400).json({ message: "Ukuran gambar maksimal 10 MB." });
  }

  if (err?.name === "MulterError" || err?.message?.includes?.("Hanya file gambar")) {
    return res.status(400).json({ message: err.message });
  }

  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({ message: "Format JSON tidak valid." });
  }

  res.status(err?.status || 500).json({
    message: err?.message || "Terjadi kesalahan pada server",
  });
});

export default app;
