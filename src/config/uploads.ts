import fs from "fs";
import path from "path";

// Vercel (serverless) hanya mengizinkan penulisan pada folder /tmp.
const isServerless = Boolean(process.env.VERCEL);

function resolveUploadDir(): string {
  if (process.env.UPLOAD_DIR) {
    return path.isAbsolute(process.env.UPLOAD_DIR)
      ? process.env.UPLOAD_DIR
      : path.resolve(process.cwd(), process.env.UPLOAD_DIR);
  }

  if (isServerless) {
    return path.posix.join("/tmp", "uploads");
  }

  // Disimpan di public/uploads agar file ikut ter-deploy dan bisa disajikan
  // sebagai aset statis (Vercel menyajikan folder public/ lewat CDN).
  return path.resolve(process.cwd(), "public", "uploads");
}

export const UPLOAD_DIR = resolveUploadDir();

export function ensureUploadDir(): string {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  return UPLOAD_DIR;
}

// URL publik untuk gambar yang tersimpan di UPLOAD_DIR.
export const UPLOAD_URL_PATH = "/uploads";

export function toPublicUploadUrl(filename: string): string {
  return `${UPLOAD_URL_PATH}/${filename}`;
}
