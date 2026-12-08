import type { Request, Response } from "express";
import { db } from "../config/db.js";
import { transaksi, detailTransaksi, produk } from "../config/schema.js";
import { eq, desc } from "drizzle-orm";
import { snap, core } from "../config/midtrans.js";
import type { AuthRequest } from "../middleware/auth.middleware.js";

export const createTransaksi = async (req: Request, res: Response) => {
  try {
    const { items, userId, namaPembeli, alamat, email } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: "Keranjang belanja kosong" });
    }

    let totalHarga = 0;
    const detailItems: { produkId: number; jumlah: number; subtotal: number }[] = [];

    for (const item of items) {
      const produkId = Number(item?.produkId);
      const jumlah = Number(item?.jumlah);

      if (!Number.isInteger(produkId) || !Number.isInteger(jumlah) || jumlah <= 0) {
        return res.status(400).json({ message: "Data item transaksi tidak valid" });
      }

      const prod = await db.select().from(produk).where(eq(produk.id, produkId));
      if (prod.length === 0) return res.status(404).json({ message: "Produk tidak ditemukan" });
      if (prod[0].stok < jumlah) return res.status(400).json({ message: `Stok ${prod[0].namaProduk} habis!` });

      const subtotal = prod[0].harga * jumlah;
      totalHarga += subtotal;

      detailItems.push({ produkId, jumlah, subtotal });
      await db.update(produk).set({ stok: prod[0].stok - jumlah }).where(eq(produk.id, produkId));
    }

    const [newTx] = await db.insert(transaksi).values({
      userId: userId || null,
      namaPembeli: namaPembeli || "Guest",
      alamat: alamat || "-",
      email: email || "-",
      totalHarga,
      status: "selesai",
    });

    for (const detail of detailItems) {
      await db.insert(detailTransaksi).values({ transaksiId: newTx.insertId, ...detail });
    }

    res.status(201).json({
      message: "Transaksi berhasil",
      transaksiId: newTx.insertId,
      totalHarga,
      namaPembeli,
      email,
      alamat,
    });
  } catch (error: any) {
    res.status(500).json({ message: "Gagal membuat transaksi", error: error.message });
  }
};

export const getAllTransaksi = async (req: Request, res: Response) => {
  try {
    const data = await db.query.transaksi.findMany({
      with: { detailTransaksi: { with: { produk: true } } },
      orderBy: [desc(transaksi.tanggal)],
    });
    res.json(data);
  } catch (error: any) {
    res.status(500).json({ message: "Gagal mengambil data transaksi", error: error.message });
  }
};

export const createMidtransToken = async (req: Request, res: Response) => {
  try {
    const { orderId, grossAmount } = req.body;

    if (!orderId || grossAmount === undefined) {
      return res.status(400).json({ message: "orderId dan grossAmount wajib diisi." });
    }

    const parameter = {
      transaction_details: {
        order_id: orderId,
        gross_amount: Number(grossAmount),
      },
    };

    const transaction = await snap.createTransaction(parameter);

    res.status(201).json({
      token: transaction.token,
      redirect_url: transaction.redirect_url, // Ini URL yang akan dibuka di Flutter
    });
  } catch (error: any) {
    res.status(500).json({ message: "Gagal membuat token Midtrans", error: error.message });
  }
};

// Riwayat transaksi milik pembeli yang sedang login.
export const getTransaksiSaya = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ message: "Akses ditolak. Token tidak ditemukan." });
    }

    const data = await db.query.transaksi.findMany({
      where: eq(transaksi.userId, userId),
      with: { detailTransaksi: { with: { produk: true } } },
      orderBy: [desc(transaksi.tanggal)],
    });

    res.json(data);
  } catch (error: any) {
    res.status(500).json({ message: "Gagal mengambil data transaksi", error: error.message });
  }
};

// Cek status pembayaran ke Midtrans (untuk auto-detect setelah bayar).
export const getMidtransStatus = async (req: Request, res: Response) => {
  try {
    const { orderId } = req.params;
    // Tipe bawaan midtrans-client belum memuat `transaction.status`.
    const status = await (core as any).transaction.status(orderId);

    res.json({
      order_id: status.order_id,
      transaction_status: status.transaction_status,
      fraud_status: status.fraud_status,
      payment_type: status.payment_type,
    });
  } catch (error: any) {
    res.status(404).json({
      message: "Status transaksi tidak ditemukan",
      error: error.message,
    });
  }
};
