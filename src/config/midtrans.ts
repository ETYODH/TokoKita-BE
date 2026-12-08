import midtransClient from "midtrans-client";
import dotenv from "dotenv";

dotenv.config();

const isProduction = process.env.MIDTRANS_IS_PRODUCTION === "true";
const serverKey = process.env.MIDTRANS_SERVER_KEY || "";
// Dukung dua nama env yang umum dipakai (backend & Flutter).
const clientKey =
  process.env.MIDTRANS_CLIENT_KEY ||
  process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY ||
  "";

const config = {
  isProduction, // false = Sandbox (Testing), true = Production
  serverKey,
  clientKey,
};

// Dipakai untuk membuat Snap token / redirect URL.
export const snap = new midtransClient.Snap(config);

// Dipakai untuk mengecek status transaksi langsung ke Midtrans.
export const core = new midtransClient.CoreApi(config);
