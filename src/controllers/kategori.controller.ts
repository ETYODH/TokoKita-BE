import { Request, Response } from "express";
import { db } from "../config/db";
import { kategori } from "../config/schema";
import { eq } from "drizzle-orm";

export const getKategori = async (req: Request, res: Response) => {
  const data = await db.select().from(kategori);
  res.json(data);
};

export const createKategori = async (req: Request, res: Response) => {
  const { nama_kategori } = req.body;

  await db.insert(kategori).values({ 
    namaKategori: nama_kategori 
  });

  res.status(201).json({ message: "Kategori berhasil dibuat" });
};

export const updateKategori = async (req: Request, res: Response) => {
  const { id } = req.params;
  const { nama_kategori } = req.body;

  await db
    .update(kategori)
    .set({ namaKategori: nama_kategori })
    .where(eq(kategori.id, Number(id)));

  res.json({ message: "Kategori berhasil diperbarui" });
};