import type { Request, Response } from "express";
import { db } from "../config/db.js";
import { produk } from "../config/schema.js";
import { eq } from "drizzle-orm";
import { toPublicUploadUrl } from "../config/uploads.js";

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
    if (!Number.isInteger(id)) {
      return res.status(400).json({ message: "ID produk tidak valid" });
    }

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
    const gambar = req.file ? toPublicUploadUrl(req.file.filename) : null;

    if (!namaProduk || harga === undefined || kategoriId === undefined) {
      return res
        .status(400)
        .json({ message: "Nama produk, harga, dan kategori wajib diisi." });
    }

    const hargaNumber = Number(harga);
    const stokNumber = Number(stok ?? 0);
    const kategoriIdNumber = Number(kategoriId);

    if (!Number.isFinite(hargaNumber) || !Number.isFinite(stokNumber) || !Number.isInteger(kategoriIdNumber)) {
      return res.status(400).json({ message: "Harga, stok, atau kategori tidak valid." });
    }

    await db.insert(produk).values({
      namaProduk,
      harga: hargaNumber,
      stok: stokNumber,
      deskripsi: deskripsi ?? null,
      kategoriId: kategoriIdNumber,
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
    if (!Number.isInteger(id)) {
      return res.status(400).json({ message: "ID produk tidak valid" });
    }

    const { namaProduk, harga, stok, deskripsi, kategoriId } = req.body;

    const updateData: any = {
      namaProduk,
      harga: Number(harga),
      stok: Number(stok),
      deskripsi,
      kategoriId: Number(kategoriId),
    };

    if (!namaProduk || harga === undefined || kategoriId === undefined) {
      return res
        .status(400)
        .json({ message: "Nama produk, harga, dan kategori wajib diisi." });
    }

    if (
      !Number.isFinite(updateData.harga) ||
      !Number.isFinite(updateData.stok) ||
      !Number.isInteger(updateData.kategoriId)
    ) {
      return res.status(400).json({ message: "Harga, stok, atau kategori tidak valid." });
    }

    if (req.file) {
      updateData.gambar = toPublicUploadUrl(req.file.filename);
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
    if (!Number.isInteger(id)) {
      return res.status(400).json({ message: "ID produk tidak valid" });
    }

    await db.delete(produk).where(eq(produk.id, id));
    res.json({ message: "Produk berhasil dihapus" });
  } catch (error: any) {
    res.status(500).json({ message: "Gagal menghapus produk", error: error.message });
  }
};
