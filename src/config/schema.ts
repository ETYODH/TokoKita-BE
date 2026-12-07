import { mysqlTable, int, varchar, text, timestamp, mysqlEnum } from "drizzle-orm/mysql-core";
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

export const transaksi = mysqlTable("transaksi", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("user_id"), // Nullable untuk guest
  namaPembeli: varchar("nama_pembeli", { length: 100 }), // <-- BARU
  alamat: text("alamat"), // <-- BARU
  email: varchar("email", { length: 100 }), // <-- BARU
  totalHarga: int("total_harga").notNull(),
  status: mysqlEnum("status", ["pending", "selesai", "batal"]).default("selesai").notNull(),
  tanggal: timestamp("tanggal").defaultNow().notNull(),
});

export const detailTransaksi = mysqlTable("detail_transaksi", {
  id: int("id").autoincrement().primaryKey(),
  transaksiId: int("transaksi_id").notNull(),
  produkId: int("produk_id").notNull(),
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