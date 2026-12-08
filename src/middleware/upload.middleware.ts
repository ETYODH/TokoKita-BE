import multer from "multer";
import path from "path";
import { UPLOAD_DIR, ensureUploadDir } from "../config/uploads.js";

ensureUploadDir();

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + path.extname(file.originalname).toLowerCase());
  },
});

const allowedTypes = [
  "image/jpeg",
  "image/png",
  "image/jpg",
  "image/webp",
  "image/avif",
  "image/gif",
];

const fileFilter = (req: any, file: Express.Multer.File, cb: any) => {
  if (allowedTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error("Hanya file gambar (JPG, PNG, WEBP, AVIF, GIF) yang diperbolehkan!"), false);
  }
};

export const upload = multer({
  storage,
  fileFilter,
  limits: {
    // 10 MB, cukup untuk foto produk dari kamera HP.
    fileSize: 10 * 1024 * 1024,
  },
});
