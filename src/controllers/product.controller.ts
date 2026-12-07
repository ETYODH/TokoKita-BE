import { Request, Response } from "express";
import { db } from "../config/db";
import { produk } from "../config/schema";
import { eq } from "drizzle-orm";

export const getAllProducts = async (req: Request, res: Response) => {
  try {
    const data = await db.select().from(produk);
    res.json(data);
  } catch (error: any) {
    res.status(500).json({ message: "Gagal mengambil data produk", error: error.message });
  }
};

export const getProductById = async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const data = await db.select().from(produk).where(eq(produk.id, id));
    if (data.length === 0) return res.status(404).json({ message: "Produk tidak ditemukan" });
    res.json(data[0]);
  } catch (error: any) {
    res.status(500).json({ message: "Gagal mengambil produk", error: error.message });
  }
};

export const createProduct = async (req: Request, res: Response) => {
  try {
    const { namaProduk, harga, stok, deskripsi, kategoriId } = req.body;
    const gambar = req.file ? `/uploads/${req.file.filename}` : null;

    await db.insert(produk).values({
      namaProduk,
      harga: Number(harga),
      stok: Number(stok),
      deskripsi,
      kategoriId: Number(kategoriId),
      gambar,
    });

    res.status(201).json({ message: "Produk berhasil ditambahkan" });
  } catch (error: any) {
    res.status(500).json({ message: "Gagal menambahkan produk", error: error.message });
  }
};

export const updateProduct = async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const { namaProduk, harga, stok, deskripsi, kategoriId } = req.body;
    
    const updateData: any = {
      namaProduk,
      harga: Number(harga),
      stok: Number(stok),
      deskripsi,
      kategoriId: Number(kategoriId),
    };

    if (req.file) {
      updateData.gambar = `/uploads/${req.file.filename}`;
    }

    await db.update(produk).set(updateData).where(eq(produk.id, id));
    res.json({ message: "Produk berhasil diperbarui" });
  } catch (error: any) {
    res.status(500).json({ message: "Gagal memperbarui produk", error: error.message });
  }
};

export const deleteProduct = async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    await db.delete(produk).where(eq(produk.id, id));
    res.json({ message: "Produk berhasil dihapus" });
  } catch (error: any) {
    res.status(500).json({ message: "Gagal menghapus produk", error: error.message });
  }
};