import type { Request, Response } from "express";
import { db } from "../config/db.js";
import { transaksi } from "../config/schema.js";
import { sql } from "drizzle-orm";

export const getDailyReport = async (req: Request, res: Response) => {
  try {
    const report = await db.execute(
      sql`SELECT DATE(tanggal) as tanggal, SUM(total_harga) as totalPemasukan, COUNT(id) as totalTransaksi FROM transaksi GROUP BY DATE(tanggal) ORDER BY DATE(tanggal) DESC`,
    );
    res.json(report[0]);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: "Gagal mengambil laporan", error: error.message });
  }
};
