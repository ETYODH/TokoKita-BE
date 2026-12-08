import type { Request, Response } from "express";
import { db } from "../config/db.js";
import { kategori } from "../config/schema.js";
import { eq } from "drizzle-orm";

export const getKategori = async (req: Request, res: Response) => {
  try {
    const data = await db.select().from(kategori);
    res.json(data);
  } catch (error: any) {
    res.status(500).json({ message: "Gagal mengambil data kategori", error: error.message });
  }
};

export const createKategori = async (req: Request, res: Response) => {
  try {
    const { nama_kategori } = req.body;

    if (!nama_kategori || typeof nama_kategori !== "string") {
      return res.status(400).json({ message: "Nama kategori wajib diisi." });
    }

    await db.insert(kategori).values({
      namaKategori: nama_kategori.trim(),
    });

    res.status(201).json({ message: "Kategori berhasil dibuat" });
  } catch (error: any) {
    res.status(500).json({ message: "Gagal membuat kategori", error: error.message });
  }
};

export const updateKategori = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { nama_kategori } = req.body;

    const kategoriId = Number(id);
    if (!Number.isInteger(kategoriId)) {
      return res.status(400).json({ message: "ID kategori tidak valid." });
    }

    if (!nama_kategori || typeof nama_kategori !== "string") {
      return res.status(400).json({ message: "Nama kategori wajib diisi." });
    }

    await db
      .update(kategori)
      .set({ namaKategori: nama_kategori.trim() })
      .where(eq(kategori.id, kategoriId));

    res.json({ message: "Kategori berhasil diperbarui" });
  } catch (error: any) {
    res.status(500).json({ message: "Gagal memperbarui kategori", error: error.message });
  }
};
