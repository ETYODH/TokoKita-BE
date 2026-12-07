import midtransClient from 'midtrans-client';
import dotenv from 'dotenv';
dotenv.config();

export const snap = new midtransClient.Snap({
  isProduction: false, // false = Sandbox (Testing)
  serverKey: process.env.MIDTRANS_SERVER_KEY || '',
  clientKey: process.env.MIDTRANS_CLIENT_KEY || '',
});

// Dipakai untuk mengecek status transaksi langsung ke Midtrans.
export const core = new midtransClient.CoreApi({
  isProduction: false, // false = Sandbox (Testing)
  serverKey: process.env.MIDTRANS_SERVER_KEY || '',
  clientKey: process.env.MIDTRANS_CLIENT_KEY || '',
});
