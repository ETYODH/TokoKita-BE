import crypto from "crypto";
import type { Request, Response } from "express";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "../config/db.js";
import { detailTransaksi, produk, transaksi } from "../config/schema.js";
import { core } from "../config/midtrans.js";
import type { AuthRequest } from "../middleware/auth.middleware.js";
import {
  emitOrderCreated,
  emitOrderUpdated,
  emitStaff,
} from "../realtime.js";

type PaymentMethod = "cash" | "bca_va" | "bri_va" | "qris";
type PaymentStatus = "pending" | "paid" | "failed" | "expired" | "cancelled";
type OrderStatus =
  | "waiting_approval"
  | "approved"
  | "rejected"
  | "processing"
  | "ready_for_pickup"
  | "delivering"
  | "completed"
  | "cancelled";

const PAYMENT_METHODS: PaymentMethod[] = ["cash", "bca_va", "bri_va", "qris"];
const ORDER_STATUSES: OrderStatus[] = [
  "waiting_approval",
  "approved",
  "rejected",
  "processing",
  "ready_for_pickup",
  "delivering",
  "completed",
  "cancelled",
];

class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function tanggalKode() {
  const now = new Date();
  const y = now.getFullYear().toString().slice(2);
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}${m}${d}`;
}

function buatKodePesanan() {
  const acak = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `TK-${tanggalKode()}-${acak}`;
}

function buatMidtransOrderId(kode: string, metode: PaymentMethod) {
  const suffix = Date.now().toString(36).toUpperCase();
  return `${kode}-${metode.replace("_", "").toUpperCase()}-${suffix}`.slice(0, 50);
}

async function getOrderById(id: number) {
  const rows = await db.query.transaksi.findMany({
    where: eq(transaksi.id, id),
    with: { detailTransaksi: { with: { produk: true } } },
    limit: 1,
  });
  return rows[0] ?? null;
}

function authUser(req: AuthRequest) {
  return req.user ?? null;
}

function isStaff(user: { role: string } | null) {
  return !!user && (user.role === "kasir" || user.role === "admin");
}

function kirimError(res: Response, error: unknown) {
  if (error instanceof HttpError) {
    return res.status(error.status).json({ message: error.message });
  }
  const message = error instanceof Error ? error.message : "Terjadi kesalahan pada server";
  return res.status(500).json({ message, error: message });
}

/**
 * Mengembalikan stok untuk detail pesanan. Dipanggil di dalam transaksi DB dan
 * dilindungi flag stock_restored supaya tidak pernah dobel.
 */
async function restoreStockIfNeeded(tx: any, orderId: number) {
  const rows = await tx
    .select()
    .from(transaksi)
    .where(eq(transaksi.id, orderId))
    .for("update");

  if (rows.length === 0) return false;
  if (rows[0].stockRestored) return false;

  const details = await tx
    .select()
    .from(detailTransaksi)
    .where(eq(detailTransaksi.transaksiId, orderId));

  for (const detail of details) {
    await tx
      .update(produk)
      .set({ stok: sql`${produk.stok} + ${detail.jumlah}` })
      .where(eq(produk.id, detail.produkId));
  }

  await tx
    .update(transaksi)
    .set({ stockRestored: true })
    .where(eq(transaksi.id, orderId));

  return true;
}

async function simpanStatusPembayaran(
  orderId: number,
  statusPembayaran: PaymentStatus,
  options: {
    midtransTransactionId?: string | null;
    vaNumber?: string | null;
    paidAt?: Date | null;
    onlyIfPending?: boolean;
  } = {},
) {
  const rows = await db.select().from(transaksi).where(eq(transaksi.id, orderId));
  if (rows.length === 0) return null;

  const order = rows[0];

  // Pesanan yang sudah ditolak/dibatalkan tidak boleh berubah menjadi paid
  // hanya karena notifikasi lama masih datang.
  if (order.statusPesanan === "rejected" || order.statusPesanan === "cancelled") {
    return getOrderById(orderId);
  }

  // Webhook Midtrans bisa datang berulang. Status paid tidak boleh diturunkan.
  if (order.statusPembayaran === "paid" && statusPembayaran !== "paid") {
    return getOrderById(orderId);
  }
  if (options.onlyIfPending && order.statusPembayaran !== "pending") {
    return getOrderById(orderId);
  }

  const patch: Record<string, unknown> = { statusPembayaran };

  if (statusPembayaran === "paid") {
    patch.paidAt = options.paidAt ?? new Date();
    patch.status = "selesai";
    if (order.statusPesanan === "approved") {
      patch.statusPesanan = "processing";
    }
  }

  if (options.midtransTransactionId) {
    patch.midtransTransactionId = options.midtransTransactionId;
  }
  if (options.vaNumber) {
    patch.vaNumber = options.vaNumber;
  }

  await db.update(transaksi).set(patch).where(eq(transaksi.id, orderId));

  const fresh = await getOrderById(orderId);
  if (fresh) emitOrderUpdated(fresh, fresh.userId);
  return fresh;
}

// ---------------------------------------------------------------------------
// Membuat pesanan (checkout pickup/delivery)
// ---------------------------------------------------------------------------
export const createTransaksi = async (req: AuthRequest, res: Response) => {
  try {
    const user = authUser(req);
    if (!user) {
      return res.status(401).json({ message: "Silakan login terlebih dahulu." });
    }

    const { items, metodePengambilan } = req.body ?? {};

    if (!Array.isArray(items) || items.length === 0) {
      throw new HttpError(400, "Keranjang belanja kosong");
    }
    if (metodePengambilan !== "pickup" && metodePengambilan !== "delivery") {
      throw new HttpError(400, "Pilih metode pengambilan: pickup atau delivery.");
    }

    // Gabungkan produk yang sama supaya stok tidak terpotong dobel.
    const itemMap = new Map<number, number>();
    for (const item of items) {
      const produkId = Number(item?.produkId);
      const jumlah = Number(item?.jumlah);
      if (!Number.isInteger(produkId) || produkId <= 0) {
        throw new HttpError(400, "Data item transaksi tidak valid");
      }
      if (!Number.isInteger(jumlah) || jumlah <= 0) {
        throw new HttpError(400, "Jumlah produk tidak valid");
      }
      itemMap.set(produkId, (itemMap.get(produkId) ?? 0) + jumlah);
    }

    let namaPenerima = user.username;
    let alamat: string | null = null;
    let email: string | null = null;
    let telepon: string | null = null;

    if (metodePengambilan === "delivery") {
      namaPenerima = String(req.body?.namaPenerima ?? "").trim();
      alamat = String(req.body?.alamat ?? "").trim();
      email = String(req.body?.email ?? "").trim();
      telepon = String(req.body?.telepon ?? "").trim() || null;

      if (!namaPenerima) throw new HttpError(400, "Nama penerima wajib diisi.");
      if (!alamat) throw new HttpError(400, "Alamat lengkap wajib diisi.");
      if (!email) throw new HttpError(400, "Email wajib diisi.");
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        throw new HttpError(400, "Format email tidak valid.");
      }
    }

    const hasil = await db.transaction(async (tx) => {
      let totalHarga = 0;
      const lines: {
        produkId: number;
        namaProduk: string;
        hargaSatuan: number;
        jumlah: number;
        subtotal: number;
      }[] = [];

      for (const [produkId, jumlah] of itemMap) {
        const rows = await tx
          .select()
          .from(produk)
          .where(eq(produk.id, produkId))
          .for("update");

        if (rows.length === 0) {
          throw new HttpError(404, `Produk dengan ID ${produkId} tidak ditemukan`);
        }

        const prod = rows[0];
        if (prod.stok < jumlah) {
          throw new HttpError(
            400,
            `Stok ${prod.namaProduk} tidak mencukupi. Tersisa ${prod.stok}.`,
          );
        }

        const subtotal = prod.harga * jumlah;
        totalHarga += subtotal;

        lines.push({
          produkId,
          namaProduk: prod.namaProduk,
          hargaSatuan: prod.harga,
          jumlah,
          subtotal,
        });

        await tx
          .update(produk)
          .set({ stok: sql`${produk.stok} - ${jumlah}` })
          .where(eq(produk.id, produkId));
      }

      const kodePesanan = buatKodePesanan();

      const [inserted] = await tx.insert(transaksi).values({
        kodePesanan,
        userId: user.id,
        namaPembeli: user.username,
        namaPenerima,
        alamat,
        email,
        telepon,
        metodePengambilan,
        totalHarga,
        status: "pending",
        statusPesanan: "waiting_approval",
        statusPembayaran: "pending",
      });

      const transaksiId = inserted.insertId;

      for (const line of lines) {
        await tx.insert(detailTransaksi).values({
          transaksiId,
          produkId: line.produkId,
          namaProduk: line.namaProduk,
          hargaSatuan: line.hargaSatuan,
          jumlah: line.jumlah,
          subtotal: line.subtotal,
        });
      }

      return { transaksiId };
    });

    const order = await getOrderById(hasil.transaksiId);
    if (order) emitOrderCreated(order, order.userId);

    return res.status(201).json({
      message: "Pesanan berhasil dibuat dan menunggu persetujuan kasir.",
      order,
    });
  } catch (error) {
    return kirimError(res, error);
  }
};

// ---------------------------------------------------------------------------
// Daftar & detail pesanan
// ---------------------------------------------------------------------------
export const getAllTransaksi = async (_req: Request, res: Response) => {
  try {
    const data = await db.query.transaksi.findMany({
      with: { detailTransaksi: { with: { produk: true } } },
      orderBy: [desc(transaksi.tanggal)],
    });
    return res.json(data);
  } catch (error) {
    return kirimError(res, error);
  }
};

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

    return res.json(data);
  } catch (error) {
    return kirimError(res, error);
  }
};

export const getPendingOrders = async (_req: AuthRequest, res: Response) => {
  try {
    // Termasuk pesanan aktif setelah pembayaran supaya kasir bisa melanjutkan
    // status (processing -> ready_for_pickup/delivering -> completed).
    const data = await db.query.transaksi.findMany({
      where: inArray(transaksi.statusPesanan, [
        "waiting_approval",
        "approved",
        "processing",
        "ready_for_pickup",
        "delivering",
      ]),
      with: { detailTransaksi: { with: { produk: true } } },
      orderBy: [desc(transaksi.tanggal)],
    });
    return res.json(data);
  } catch (error) {
    return kirimError(res, error);
  }
};

export const getOrderDetail = async (req: AuthRequest, res: Response) => {
  try {
    const user = authUser(req);
    if (!user) return res.status(401).json({ message: "Silakan login terlebih dahulu." });

    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ message: "ID pesanan tidak valid" });

    const order = await getOrderById(id);
    if (!order) return res.status(404).json({ message: "Pesanan tidak ditemukan" });

    if (!isStaff(user) && order.userId !== user.id) {
      return res.status(403).json({ message: "Anda tidak berhak melihat pesanan ini." });
    }

    return res.json(order);
  } catch (error) {
    return kirimError(res, error);
  }
};

// ---------------------------------------------------------------------------
// Persetujuan kasir/admin
// ---------------------------------------------------------------------------
export const approveOrder = async (req: AuthRequest, res: Response) => {
  try {
    const user = authUser(req);
    if (!user) return res.status(401).json({ message: "Silakan login terlebih dahulu." });

    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ message: "ID pesanan tidak valid" });

    const rows = await db.select().from(transaksi).where(eq(transaksi.id, id));
    if (rows.length === 0) return res.status(404).json({ message: "Pesanan tidak ditemukan" });
    if (rows[0].statusPesanan !== "waiting_approval") {
      return res.status(409).json({ message: "Pesanan ini sudah diproses." });
    }

    await db
      .update(transaksi)
      .set({
        statusPesanan: "approved",
        status: "pending",
        approvedBy: user.id,
        approvedAt: new Date(),
        rejectedBy: null,
        rejectedAt: null,
        rejectionReason: null,
      })
      .where(eq(transaksi.id, id));

    const order = await getOrderById(id);
    if (order) emitOrderUpdated(order, order.userId);

    return res.json({
      message: "Pesanan disetujui. Pelanggan dapat melanjutkan pembayaran.",
      order,
    });
  } catch (error) {
    return kirimError(res, error);
  }
};

export const rejectOrder = async (req: AuthRequest, res: Response) => {
  try {
    const user = authUser(req);
    if (!user) return res.status(401).json({ message: "Silakan login terlebih dahulu." });

    const id = Number(req.params.id);
    const alasan = String(req.body?.alasan ?? "").trim();

    if (!Number.isInteger(id)) return res.status(400).json({ message: "ID pesanan tidak valid" });
    if (!alasan) return res.status(400).json({ message: "Alasan penolakan wajib diisi." });

    await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(transaksi)
        .where(eq(transaksi.id, id))
        .for("update");

      if (rows.length === 0) throw new HttpError(404, "Pesanan tidak ditemukan");
      if (rows[0].statusPesanan !== "waiting_approval") {
        throw new HttpError(409, "Pesanan ini sudah diproses.");
      }
      if (rows[0].statusPembayaran === "paid") {
        throw new HttpError(409, "Pesanan yang sudah dibayar tidak dapat ditolak.");
      }

      await restoreStockIfNeeded(tx, id);

      await tx
        .update(transaksi)
        .set({
          statusPesanan: "rejected",
          statusPembayaran: "cancelled",
          status: "batal",
          rejectedBy: user.id,
          rejectedAt: new Date(),
          rejectionReason: alasan,
        })
        .where(eq(transaksi.id, id));
    });

    const order = await getOrderById(id);
    if (order) emitOrderUpdated(order, order.userId);

    return res.json({
      message: "Pesanan ditolak dan alasan sudah dikirim ke pelanggan.",
      order,
    });
  } catch (error) {
    return kirimError(res, error);
  }
};

// ---------------------------------------------------------------------------
// Pembayaran Midtrans Core API / tunai
// ---------------------------------------------------------------------------
export const createPayment = async (req: AuthRequest, res: Response) => {
  try {
    const user = authUser(req);
    if (!user) return res.status(401).json({ message: "Silakan login terlebih dahulu." });

    const id = Number(req.params.id);
    const metode = String(req.body?.metode ?? "").toLowerCase() as PaymentMethod;

    if (!Number.isInteger(id)) return res.status(400).json({ message: "ID pesanan tidak valid" });
    if (!PAYMENT_METHODS.includes(metode)) {
      return res.status(400).json({ message: "Metode pembayaran tidak valid." });
    }

    const order = await getOrderById(id);
    if (!order) return res.status(404).json({ message: "Pesanan tidak ditemukan" });
    if (order.userId !== user.id) {
      return res.status(403).json({ message: "Anda tidak berhak membayar pesanan ini." });
    }
    if (order.statusPesanan === "rejected" || order.statusPesanan === "cancelled") {
      return res.status(409).json({ message: "Pesanan ini sudah ditolak/dibatalkan." });
    }
    if (order.statusPesanan !== "approved") {
      return res
        .status(409)
        .json({ message: "Pembayaran baru bisa dilakukan setelah pesanan disetujui kasir." });
    }
    if (order.statusPembayaran === "paid") {
      return res.status(409).json({ message: "Pesanan ini sudah dibayar." });
    }

    // Idempotensi: refresh halaman tidak boleh membuat transaksi Midtrans baru.
    if (
      metode !== "cash" &&
      order.metodePembayaran === metode &&
      order.statusPembayaran === "pending" &&
      order.midtransOrderId &&
      order.paymentExpiry &&
      new Date(order.paymentExpiry).getTime() > Date.now()
    ) {
      return res.json({
        message: "Silakan lanjutkan pembayaran yang sudah dibuat.",
        order,
      });
    }

    // Batalkan transaksi online lama bila pelanggan mengganti metode atau
    // transaksi sebelumnya sudah kedaluwarsa. Ini mencegah pembayaran ganda.
    if (order.midtransOrderId && order.statusPembayaran === "pending") {
      const sudahKedaluwarsa =
        !order.paymentExpiry ||
        new Date(order.paymentExpiry).getTime() <= Date.now();
      if (order.metodePembayaran !== metode || sudahKedaluwarsa) {
        try {
          await (core as any).transaction.cancel(order.midtransOrderId);
        } catch {
          // Transaksi lama mungkin sudah kedaluwarsa; abaikan.
        }
      }
    }

    if (metode === "cash") {
      await db
        .update(transaksi)
        .set({
          metodePembayaran: "cash",
          statusPembayaran: "pending",
          midtransOrderId: null,
          midtransTransactionId: null,
          vaNumber: null,
          qrString: null,
          qrUrl: null,
          paymentExpiry: null,
          paidAt: null,
        })
        .where(eq(transaksi.id, id));

      const fresh = await getOrderById(id);
      if (fresh) emitOrderUpdated(fresh, fresh.userId);
      emitStaff("payment:cash-requested", {
        order: fresh,
        message: "Pelanggan memilih pembayaran tunai.",
      });

      return res.json({
        message: "Pembayaran tunai menunggu konfirmasi kasir.",
        order: fresh,
      });
    }

    const midtransOrderId = buatMidtransOrderId(
      order.kodePesanan || `TK-${order.id}`,
      metode,
    );

    const itemDetails = order.detailTransaksi.map((detail: any) => ({
      id: String(detail.produkId),
      price: Number(detail.hargaSatuan ?? detail.produk?.harga ?? 0),
      quantity: Number(detail.jumlah),
      name: String(detail.namaProduk ?? detail.produk?.namaProduk ?? "Produk").slice(0, 50),
    }));

    const parameter: Record<string, unknown> = {
      transaction_details: {
        order_id: midtransOrderId,
        gross_amount: order.totalHarga,
      },
      item_details: itemDetails,
      customer_details: {
        first_name: order.namaPenerima || order.namaPembeli || "Customer",
        email: order.email || undefined,
        phone: order.telepon || undefined,
      },
      custom_expiry: {
        expiry_duration: 30,
        unit: "minute",
      },
    };

    if (metode === "bca_va" || metode === "bri_va") {
      parameter.payment_type = "bank_transfer";
      parameter.bank_transfer = {
        bank: metode === "bca_va" ? "bca" : "bri",
      };
    } else {
      parameter.payment_type = "qris";
    }

    let result: any;
    try {
      result = await (core as any).charge(parameter);
    } catch (midtransError: any) {
      const detail =
        midtransError?.ApiResponse?.status_message ||
        midtransError?.message ||
        "Gagal membuat transaksi Midtrans.";
      throw new HttpError(502, detail);
    }

    const vaNumber =
      result?.va_numbers?.[0]?.va_number ??
      result?.permata_va_number ??
      null;

    const actions = Array.isArray(result?.actions) ? result.actions : [];
    const qrAction = actions.find(
      (action: any) =>
        action?.name === "generate_qr_code" || action?.name === "qr_code",
    );
    const qrUrl = qrAction?.url ?? result?.qr_url ?? null;
    const qrString = result?.qr_string ?? null;

    const expiry = new Date(Date.now() + 30 * 60 * 1000);

    await db
      .update(transaksi)
      .set({
        metodePembayaran: metode,
        statusPembayaran: "pending",
        midtransOrderId,
        midtransTransactionId: result?.transaction_id ?? null,
        vaNumber,
        qrString,
        qrUrl,
        paymentExpiry: expiry,
        paidAt: null,
      })
      .where(eq(transaksi.id, id));

    const fresh = await getOrderById(id);
    if (fresh) emitOrderUpdated(fresh, fresh.userId);

    return res.json({
      message:
        metode === "qris"
          ? "QRIS berhasil dibuat. Silakan scan QR di aplikasi."
          : "Virtual Account berhasil dibuat.",
      order: fresh,
    });
  } catch (error) {
    return kirimError(res, error);
  }
};

export const confirmCashPayment = async (req: AuthRequest, res: Response) => {
  try {
    const user = authUser(req);
    if (!user) return res.status(401).json({ message: "Silakan login terlebih dahulu." });

    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ message: "ID pesanan tidak valid" });

    const rows = await db.select().from(transaksi).where(eq(transaksi.id, id));
    if (rows.length === 0) return res.status(404).json({ message: "Pesanan tidak ditemukan" });

    const order = rows[0];
    if (order.metodePembayaran !== "cash") {
      return res.status(400).json({ message: "Pesanan ini bukan pembayaran tunai." });
    }
    if (order.statusPesanan !== "approved" && order.statusPesanan !== "processing") {
      return res
        .status(409)
        .json({ message: "Pesanan belum disetujui kasir atau sudah tidak aktif." });
    }
    if (order.statusPembayaran === "paid") {
      return res.json({ message: "Pembayaran tunai sudah dikonfirmasi.", order: await getOrderById(id) });
    }

    await db
      .update(transaksi)
      .set({
        statusPembayaran: "paid",
        paidAt: new Date(),
        status: "selesai",
        statusPesanan: order.statusPesanan === "approved" ? "processing" : order.statusPesanan,
      })
      .where(eq(transaksi.id, id));

    const fresh = await getOrderById(id);
    if (fresh) emitOrderUpdated(fresh, fresh.userId);

    return res.json({
      message: "Pembayaran tunai dikonfirmasi. Status pesanan menjadi paid.",
      order: fresh,
    });
  } catch (error) {
    return kirimError(res, error);
  }
};

// ---------------------------------------------------------------------------
// Status pesanan (kasir/admin)
// ---------------------------------------------------------------------------
export const updateOrderStatus = async (req: AuthRequest, res: Response) => {
  try {
    const user = authUser(req);
    if (!user) return res.status(401).json({ message: "Silakan login terlebih dahulu." });

    const id = Number(req.params.id);
    const statusBaru = String(req.body?.status ?? "").toLowerCase() as OrderStatus;

    if (!Number.isInteger(id)) return res.status(400).json({ message: "ID pesanan tidak valid" });
    if (!ORDER_STATUSES.includes(statusBaru)) {
      return res.status(400).json({ message: "Status pesanan tidak valid." });
    }
    if (statusBaru === "waiting_approval" || statusBaru === "approved" || statusBaru === "rejected") {
      return res
        .status(400)
        .json({ message: "Gunakan endpoint persetujuan untuk status tersebut." });
    }

    const rows = await db.select().from(transaksi).where(eq(transaksi.id, id));
    if (rows.length === 0) return res.status(404).json({ message: "Pesanan tidak ditemukan" });

    const order = rows[0];

    if (statusBaru === "cancelled" && order.statusPembayaran === "paid") {
      return res.status(409).json({
        message: "Pesanan yang sudah dibayar tidak bisa dibatalkan dari sini.",
      });
    }

    // Status lanjutan hanya boleh setelah pembayaran dikonfirmasi, supaya
    // pesanan tidak selesai tanpa pernah dibayar.
    if (statusBaru !== "cancelled" && order.statusPembayaran !== "paid") {
      return res.status(409).json({
        message: "Pesanan harus dibayar terlebih dahulu sebelum diproses.",
      });
    }

    if (statusBaru === "cancelled") {
      await db.transaction(async (tx) => {
        await restoreStockIfNeeded(tx, id);
        await tx
          .update(transaksi)
          .set({
            statusPesanan: "cancelled",
            status: "batal",
            statusPembayaran: order.statusPembayaran === "paid" ? "paid" : "cancelled",
          })
          .where(eq(transaksi.id, id));
      });

      // Hentikan transaksi Midtrans yang masih menunggu agar pelanggan tidak
      // bisa membayar pesanan yang sudah dibatalkan.
      if (order.midtransOrderId && order.statusPembayaran === "pending") {
        try {
          await (core as any).transaction.cancel(order.midtransOrderId);
        } catch {
          // Abaikan bila transaksi sudah tidak aktif.
        }
      }
    } else {
      await db
        .update(transaksi)
        .set({
          statusPesanan: statusBaru,
          status: statusBaru === "completed" ? "selesai" : order.status,
        })
        .where(eq(transaksi.id, id));
    }

    const fresh = await getOrderById(id);
    if (fresh) emitOrderUpdated(fresh, fresh.userId);

    return res.json({ message: "Status pesanan diperbarui.", order: fresh });
  } catch (error) {
    return kirimError(res, error);
  }
};

// ---------------------------------------------------------------------------
// Webhook Midtrans (signature + idempotent)
// ---------------------------------------------------------------------------
export const midtransWebhook = async (req: Request, res: Response) => {
  try {
    const {
      order_id,
      status_code,
      gross_amount,
      signature_key,
      transaction_status,
      fraud_status,
      transaction_id,
      va_numbers,
    } = req.body ?? {};

    if (
      !order_id ||
      status_code === undefined ||
      gross_amount === undefined ||
      !signature_key ||
      !transaction_status
    ) {
      return res.status(400).json({ message: "Payload notifikasi tidak lengkap." });
    }

    const serverKey = process.env.MIDTRANS_SERVER_KEY || "";
    const expected = crypto
      .createHash("sha512")
      .update(`${order_id}${status_code}${gross_amount}${serverKey}`)
      .digest("hex");

    if (
      expected.length !== String(signature_key).length ||
      !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(String(signature_key)))
    ) {
      return res.status(403).json({ message: "Signature notifikasi tidak valid." });
    }

    const rows = await db
      .select()
      .from(transaksi)
      .where(eq(transaksi.midtransOrderId, String(order_id)));

    if (rows.length === 0) {
      return res.status(404).json({ message: "Pesanan untuk notifikasi ini tidak ditemukan." });
    }

    const order = rows[0];

    if (order.statusPesanan === "rejected" || order.statusPesanan === "cancelled") {
      return res.json({
        success: true,
        message: "Pesanan sudah ditolak/dibatalkan; notifikasi diabaikan.",
      });
    }

    if (Math.round(Number(gross_amount)) !== Number(order.totalHarga)) {
      return res.status(400).json({ message: "Nominal notifikasi tidak sesuai." });
    }

    if (order.statusPembayaran === "paid") {
      return res.json({ success: true, message: "Notifikasi sudah diproses sebelumnya." });
    }

    const vaNumber = Array.isArray(va_numbers) ? va_numbers[0]?.va_number ?? null : null;
    const value = String(transaction_status).toLowerCase();

    if (value === "capture") {
      if (String(fraud_status ?? "").toLowerCase() === "challenge") {
        await simpanStatusPembayaran(order.id, "pending", {
          midtransTransactionId: transaction_id,
          vaNumber,
        });
      } else {
        await simpanStatusPembayaran(order.id, "paid", {
          midtransTransactionId: transaction_id,
          vaNumber,
        });
      }
    } else if (value === "settlement") {
      await simpanStatusPembayaran(order.id, "paid", {
        midtransTransactionId: transaction_id,
        vaNumber,
      });
    } else if (value === "pending") {
      await simpanStatusPembayaran(order.id, "pending", {
        midtransTransactionId: transaction_id,
        vaNumber,
      });
    } else if (value === "deny" || value === "failure") {
      await simpanStatusPembayaran(order.id, "failed", {
        midtransTransactionId: transaction_id,
        vaNumber,
      });
    } else if (value === "expire") {
      await simpanStatusPembayaran(order.id, "expired", {
        midtransTransactionId: transaction_id,
        vaNumber,
      });
    } else if (value === "cancel") {
      await simpanStatusPembayaran(order.id, "cancelled", {
        midtransTransactionId: transaction_id,
        vaNumber,
      });
    }

    return res.json({ success: true });
  } catch (error) {
    return kirimError(res, error);
  }
};

// ---------------------------------------------------------------------------
// Cek status pembayaran (polling fallback)
// ---------------------------------------------------------------------------
export const checkPaymentStatus = async (req: AuthRequest, res: Response) => {
  try {
    const user = authUser(req);
    if (!user) return res.status(401).json({ message: "Silakan login terlebih dahulu." });

    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ message: "ID pesanan tidak valid" });

    let order = await getOrderById(id);
    if (!order) return res.status(404).json({ message: "Pesanan tidak ditemukan" });

    if (!isStaff(user) && order.userId !== user.id) {
      return res.status(403).json({ message: "Anda tidak berhak melihat pesanan ini." });
    }

    if (
      order.midtransOrderId &&
      order.metodePembayaran !== "cash" &&
      order.statusPembayaran === "pending"
    ) {
      try {
        const status = await (core as any).transaction.status(order.midtransOrderId);
        const value = String(status?.transaction_status ?? "").toLowerCase();

        if (value === "settlement" || (value === "capture" && String(status?.fraud_status).toLowerCase() === "accept")) {
          order =
            (await simpanStatusPembayaran(order.id, "paid", {
              midtransTransactionId: status?.transaction_id,
            })) ?? order;
        } else if (value === "expire") {
          order =
            (await simpanStatusPembayaran(order.id, "expired", {
              midtransTransactionId: status?.transaction_id,
            })) ?? order;
        } else if (value === "deny" || value === "failure") {
          order =
            (await simpanStatusPembayaran(order.id, "failed", {
              midtransTransactionId: status?.transaction_id,
            })) ?? order;
        } else if (value === "cancel") {
          order =
            (await simpanStatusPembayaran(order.id, "cancelled", {
              midtransTransactionId: status?.transaction_id,
            })) ?? order;
        }
      } catch {
        // Midtrans belum mengenal order ini / jaringan bermasalah.
      }
    }

    return res.json(order);
  } catch (error) {
    return kirimError(res, error);
  }
};
