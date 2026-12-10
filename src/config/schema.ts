import {
  mysqlTable,
  int,
  varchar,
  text,
  timestamp,
  mysqlEnum,
  boolean,
  index,
  uniqueIndex,
} from "drizzle-orm/mysql-core";
import { relations } from "drizzle-orm";

export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  username: varchar("username", { length: 50 }).notNull().unique(),
  password: varchar("password", { length: 255 }).notNull(),
  role: mysqlEnum("role", ["admin", "kasir", "pembeli"]).default("pembeli").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const kategori = mysqlTable("kategori", {
  id: int("id").autoincrement().primaryKey(),
  namaKategori: varchar("nama_kategori", { length: 100 }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const produk = mysqlTable("produk", {
  id: int("id").autoincrement().primaryKey(),
  namaProduk: varchar("nama_produk", { length: 150 }).notNull(),
  harga: int("harga").notNull(),
  stok: int("stok").default(0).notNull(),
  deskripsi: text("deskripsi"),
  gambar: varchar("gambar", { length: 255 }),
  kategoriId: int("kategori_id").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

/**
 * Pesanan pelanggan.
 *
 * `status` lama tetap dipertahankan agar laporan & tampilan lama tidak rusak.
 * Alur baru memakai dua status terpisah:
 * - statusPesanan  : waiting_approval -> approved -> processing -> ... -> completed
 * - statusPembayaran: pending -> paid / failed / expired / cancelled
 */
export const transaksi = mysqlTable(
  "transaksi",
  {
    id: int("id").autoincrement().primaryKey(),
    kodePesanan: varchar("kode_pesanan", { length: 40 }),
    userId: int("user_id"), // Nullable untuk data lama / guest
    namaPembeli: varchar("nama_pembeli", { length: 100 }),
    namaPenerima: varchar("nama_penerima", { length: 100 }),
    alamat: text("alamat"),
    email: varchar("email", { length: 100 }),
    telepon: varchar("telepon", { length: 30 }),
    catatan: text("catatan"),
    metodePengambilan: mysqlEnum("metode_pengambilan", ["pickup", "delivery"]),
    totalHarga: int("total_harga").notNull(),

    // Status lama (dipakai laporan & kompatibilitas UI lama).
    status: mysqlEnum("status", ["pending", "selesai", "batal"]).default("selesai").notNull(),

    // Status baru yang terpisah.
    statusPesanan: mysqlEnum("status_pesanan", [
      "waiting_approval",
      "approved",
      "rejected",
      "processing",
      "ready_for_pickup",
      "delivering",
      "completed",
      "cancelled",
    ])
      .default("waiting_approval")
      .notNull(),
    statusPembayaran: mysqlEnum("status_pembayaran", [
      "pending",
      "paid",
      "failed",
      "expired",
      "cancelled",
    ])
      .default("pending")
      .notNull(),

    // Persetujuan kasir/admin.
    approvedBy: int("approved_by"),
    approvedAt: timestamp("approved_at"),
    rejectedBy: int("rejected_by"),
    rejectedAt: timestamp("rejected_at"),
    rejectionReason: text("rejection_reason"),

    // Pembayaran.
    metodePembayaran: mysqlEnum("metode_pembayaran", ["cash", "bca_va", "bri_va", "qris"]),
    midtransOrderId: varchar("midtrans_order_id", { length: 64 }),
    midtransTransactionId: varchar("midtrans_transaction_id", { length: 100 }),
    vaNumber: varchar("va_number", { length: 64 }),
    qrString: text("qr_string"),
    qrUrl: text("qr_url"),
    paymentExpiry: timestamp("payment_expiry"),
    paidAt: timestamp("paid_at"),

    // Stok dikembalikan tepat satu kali saat pesanan ditolak/dibatalkan.
    stockRestored: boolean("stock_restored").default(false).notNull(),

    tanggal: timestamp("tanggal").defaultNow().notNull(),
  },
  (table) => [
    index("idx_transaksi_status_pesanan").on(table.statusPesanan),
    index("idx_transaksi_kode_pesanan").on(table.kodePesanan),
    uniqueIndex("uniq_transaksi_midtrans_order_id").on(table.midtransOrderId),
  ],
);

export const detailTransaksi = mysqlTable("detail_transaksi", {
  id: int("id").autoincrement().primaryKey(),
  transaksiId: int("transaksi_id").notNull(),
  produkId: int("produk_id").notNull(),
  namaProduk: varchar("nama_produk", { length: 150 }),
  hargaSatuan: int("harga_satuan"),
  jumlah: int("jumlah").notNull(),
  subtotal: int("subtotal").notNull(),
});

export const pengeluaran = mysqlTable("pengeluaran", {
  id: int("id").autoincrement().primaryKey(),
  keterangan: varchar("keterangan", { length: 255 }).notNull(),
  nominal: int("nominal").notNull(),
  tanggal: timestamp("tanggal").defaultNow().notNull(),
});

export const transaksiRelations = relations(transaksi, ({ many }) => ({
  detailTransaksi: many(detailTransaksi),
}));

export const detailTransaksiRelations = relations(detailTransaksi, ({ one }) => ({
  transaksi: one(transaksi, {
    fields: [detailTransaksi.transaksiId],
    references: [transaksi.id],
  }),
  produk: one(produk, {
    fields: [detailTransaksi.produkId],
    references: [produk.id],
  }),
}));
