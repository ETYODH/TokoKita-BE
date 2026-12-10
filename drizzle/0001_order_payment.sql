-- Migrasi alur pesanan + pembayaran TokoKita.
-- Dijalankan dengan `node scripts/migrate-order-payment.mjs`.
-- Setiap kolom dipisah agar aman dijalankan ulang (duplikat diabaikan script).

ALTER TABLE `transaksi` ADD COLUMN `kode_pesanan` varchar(40);
ALTER TABLE `transaksi` ADD COLUMN `nama_penerima` varchar(100);
ALTER TABLE `transaksi` ADD COLUMN `telepon` varchar(30);
ALTER TABLE `transaksi` ADD COLUMN `catatan` text;
ALTER TABLE `transaksi` ADD COLUMN `metode_pengambilan` enum('pickup','delivery');
ALTER TABLE `transaksi` ADD COLUMN `status_pesanan` enum('waiting_approval','approved','rejected','processing','ready_for_pickup','delivering','completed','cancelled') NOT NULL DEFAULT 'waiting_approval';
ALTER TABLE `transaksi` ADD COLUMN `status_pembayaran` enum('pending','paid','failed','expired','cancelled') NOT NULL DEFAULT 'pending';
ALTER TABLE `transaksi` ADD COLUMN `approved_by` int;
ALTER TABLE `transaksi` ADD COLUMN `approved_at` timestamp NULL;
ALTER TABLE `transaksi` ADD COLUMN `rejected_by` int;
ALTER TABLE `transaksi` ADD COLUMN `rejected_at` timestamp NULL;
ALTER TABLE `transaksi` ADD COLUMN `rejection_reason` text;
ALTER TABLE `transaksi` ADD COLUMN `metode_pembayaran` enum('cash','bca_va','bri_va','qris');
ALTER TABLE `transaksi` ADD COLUMN `midtrans_order_id` varchar(64);
ALTER TABLE `transaksi` ADD COLUMN `midtrans_transaction_id` varchar(100);
ALTER TABLE `transaksi` ADD COLUMN `va_number` varchar(64);
ALTER TABLE `transaksi` ADD COLUMN `qr_string` text;
ALTER TABLE `transaksi` ADD COLUMN `qr_url` text;
ALTER TABLE `transaksi` ADD COLUMN `payment_expiry` timestamp NULL;
ALTER TABLE `transaksi` ADD COLUMN `paid_at` timestamp NULL;
ALTER TABLE `transaksi` ADD COLUMN `stock_restored` tinyint(1) NOT NULL DEFAULT 0;

ALTER TABLE `detail_transaksi` ADD COLUMN `nama_produk` varchar(150);
ALTER TABLE `detail_transaksi` ADD COLUMN `harga_satuan` int;

CREATE INDEX `idx_transaksi_status_pesanan` ON `transaksi` (`status_pesanan`);
CREATE INDEX `idx_transaksi_kode_pesanan` ON `transaksi` (`kode_pesanan`);
CREATE UNIQUE INDEX `uniq_transaksi_midtrans_order_id` ON `transaksi` (`midtrans_order_id`);

-- Data lama yang sudah selesai dianggap completed + paid agar tidak muncul
-- sebagai permintaan persetujuan baru.
UPDATE `transaksi`
SET
  `status_pesanan` = 'completed',
  `status_pembayaran` = 'paid',
  `metode_pengambilan` = COALESCE(`metode_pengambilan`, 'pickup'),
  `metode_pembayaran` = COALESCE(`metode_pembayaran`, 'cash'),
  `nama_penerima` = COALESCE(`nama_penerima`, `nama_pembeli`),
  `paid_at` = COALESCE(`paid_at`, `tanggal`),
  `stock_restored` = 1
WHERE `status` = 'selesai' AND `status_pesanan` = 'waiting_approval';
