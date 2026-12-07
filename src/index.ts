
import express from "express";
import cors from "cors";
import dotenv from "dotenv";

import authRoutes from "./routes/auth.routes";
import kategoriRoutes from "./routes/kategori.routes";
import productRoutes from "./routes/product.routes";
import transaksiRoutes from "./routes/transaksi.routes";
import laporanRoutes from "./routes/laporan.routes";

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json());

app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "TokoKita API is running",
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/kategori", kategoriRoutes);
app.use("/api/product", productRoutes);
app.use("/api/transaksi", transaksiRoutes);
app.use("/api/laporan", laporanRoutes);

export default app;
