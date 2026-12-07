CREATE TABLE `kategori` (
	`id` int AUTO_INCREMENT NOT NULL,
	`nama_kategori` varchar(100) NOT NULL,
	`deskripsi` text,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `kategori_id` PRIMARY KEY(`id`),
	CONSTRAINT `kategori_nama_kategori_unique` UNIQUE(`nama_kategori`)
);
--> statement-breakpoint
CREATE TABLE `products` (
	`id` int AUTO_INCREMENT NOT NULL,
	`nama_produk` varchar(150) NOT NULL,
	`harga` int NOT NULL,
	`stok` int NOT NULL DEFAULT 0,
	`deskripsi` text,
	`gambar` varchar(255),
	`kategori_id` int NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `products_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` int AUTO_INCREMENT NOT NULL,
	`username` varchar(100) NOT NULL,
	`password` varchar(255) NOT NULL,
	`role` enum('admin','pembeli') NOT NULL DEFAULT 'pembeli',
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_username_unique` UNIQUE(`username`)
);
--> statement-breakpoint
ALTER TABLE `products` ADD CONSTRAINT `products_kategori_id_kategori_id_fk` FOREIGN KEY (`kategori_id`) REFERENCES `kategori`(`id`) ON DELETE restrict ON UPDATE cascade;