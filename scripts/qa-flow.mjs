// End-to-end QA untuk alur pesanan & pembayaran TokoKita.
// Jalankan: node scripts/qa-flow.mjs
// Script membuat akun/produk uji sementara lalu membersihkannya kembali.
import "dotenv/config";
import fs from "fs";
import path from "path";
import mysql from "mysql2/promise";
import bcrypt from "bcryptjs";
import crypto from "crypto";

const BASE = process.env.QA_BASE_URL || "http://localhost:3000";
const suffix = Date.now().toString(36);
const buyerName = `qa_buyer_${suffix}`;
const kasirName = `qa_kasir_${suffix}`;
const password = `QaPass_${suffix}`;

let buyerId = null;
let kasirId = null;
let prod = null;
let originalStock = null;
let connection = null;

function assert(condition, message) {
  if (!condition) throw new Error(`ASSERT: ${message}`);
}

async function api(pathname, { method = "GET", token, body } = {}) {
  const response = await fetch(`${BASE}${pathname}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try {
    json = await response.json();
  } catch {
    json = null;
  }
  return { status: response.status, body: json };
}

async function main() {
  const caPath = path.resolve(process.cwd(), "certs", "ca.pem");
  const ca = fs.existsSync(caPath) ? fs.readFileSync(caPath) : undefined;
  connection = await mysql.createConnection({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: Number(process.env.DB_PORT) || 3306,
    ssl: process.env.DB_SSL === "false" ? undefined : ca ? { ca } : undefined,
    multipleStatements: false,
  });

  const hash = await bcrypt.hash(password, 10);
  const [buyerResult] = await connection.query(
    "INSERT INTO users (username, password, role) VALUES (?, ?, 'pembeli')",
    [buyerName, hash],
  );
  buyerId = buyerResult.insertId;
  const [kasirResult] = await connection.query(
    "INSERT INTO users (username, password, role) VALUES (?, ?, 'kasir')",
    [kasirName, hash],
  );
  kasirId = kasirResult.insertId;

  const loginBuyer = await api("/api/auth/login", {
    method: "POST",
    body: { username: buyerName, password },
  });
  assert(loginBuyer.status === 200, "buyer login");
  const buyerToken = loginBuyer.body.token;

  const loginKasir = await api("/api/auth/login", {
    method: "POST",
    body: { username: kasirName, password },
  });
  assert(loginKasir.status === 200, "cashier login");
  const kasirToken = loginKasir.body.token;

  const products = await api("/api/product");
  assert(products.status === 200 && Array.isArray(products.body), "products");
  prod = products.body
    .filter((item) => Number(item.stok) >= 5)
    .sort((a, b) => Number(b.stok) - Number(a.stok))[0];
  assert(prod, "product with stock >= 5");
  originalStock = Number(prod.stok);
  console.log(`QA product #${prod.id} stock=${originalStock}`);

  // ---------------------------------------------------------------------
  // 1. Buat pesanan pickup + validasi status & snapshot harga
  // ---------------------------------------------------------------------
  const create1 = await api("/api/transaksi", {
    method: "POST",
    token: buyerToken,
    body: {
      items: [{ produkId: prod.id, jumlah: 2 }],
      metodePengambilan: "pickup",
      harga: 1, // harus diabaikan backend
    },
  });
  assert(create1.status === 201, `create order 1 (${create1.status})`);
  const order1 = create1.body.order;
  assert(order1.statusPesanan === "waiting_approval", "order 1 waiting approval");
  assert(order1.statusPembayaran === "pending", "order 1 payment pending");
  assert(Number(order1.totalHarga) === Number(prod.harga) * 2, "server price used");
  assert(
    Number(order1.detailTransaksi[0].hargaSatuan) === Number(prod.harga),
    "price snapshot stored",
  );

  // Stok langsung berkurang
  let productNow = (await api(`/api/product/${prod.id}`)).body;
  assert(
    Number(productNow.stok) === originalStock - 2,
    "stock deducted on order",
  );

  // Bayar sebelum approval harus ditolak
  const payBefore = await api(`/api/transaksi/${order1.id}/payment`, {
    method: "POST",
    token: buyerToken,
    body: { metode: "cash" },
  });
  assert(payBefore.status === 409, "payment before approval blocked");

  // Pembeli tidak boleh melihat daftar pending kasir
  const pendingBuyer = await api("/api/transaksi/pending", {
    token: buyerToken,
  });
  assert(pendingBuyer.status === 403, "buyer cannot access cashier pending list");

  // Kasir melihat pesanan
  const pendingKasir = await api("/api/transaksi/pending", {
    token: kasirToken,
  });
  assert(pendingKasir.status === 200, "cashier pending list");
  assert(
    pendingKasir.body.some((item) => Number(item.id) === Number(order1.id)),
    "order 1 visible to cashier",
  );

  // Pembeli tidak boleh approve
  const approveBuyer = await api(`/api/transaksi/${order1.id}/approve`, {
    method: "POST",
    token: buyerToken,
  });
  assert(approveBuyer.status === 403, "buyer cannot approve");

  const approveKasir = await api(`/api/transaksi/${order1.id}/approve`, {
    method: "POST",
    token: kasirToken,
  });
  assert(approveKasir.status === 200, "cashier approve");
  assert(approveKasir.body.order.statusPesanan === "approved", "order approved");

  // ---------------------------------------------------------------------
  // 2. Cash: pending -> kasir konfirmasi -> paid -> status selesai
  // ---------------------------------------------------------------------
  const cash = await api(`/api/transaksi/${order1.id}/payment`, {
    method: "POST",
    token: buyerToken,
    body: { metode: "cash" },
  });
  assert(cash.status === 200, "create cash payment");
  assert(cash.body.order.statusPembayaran === "pending", "cash pending");

  const confirmBuyer = await api(
    `/api/transaksi/${order1.id}/confirm-cash`,
    { method: "POST", token: buyerToken },
  );
  assert(confirmBuyer.status === 403, "buyer cannot confirm cash");

  const confirmKasir = await api(
    `/api/transaksi/${order1.id}/confirm-cash`,
    { method: "POST", token: kasirToken },
  );
  assert(confirmKasir.status === 200, "cashier confirm cash");
  assert(confirmKasir.body.order.statusPembayaran === "paid", "cash paid");

  for (const [status, label] of [
    ["processing", "processing"],
    ["ready_for_pickup", "ready for pickup"],
    ["completed", "completed"],
  ]) {
    const update = await api(`/api/transaksi/${order1.id}/status`, {
      method: "PATCH",
      token: kasirToken,
      body: { status },
    });
    assert(update.status === 200, `update status ${label}`);
    assert(update.body.order.statusPesanan === status, `status ${label} stored`);
  }

  // ---------------------------------------------------------------------
  // 3. Reject wajib alasan + stok kembali
  // ---------------------------------------------------------------------
  const create2 = await api("/api/transaksi", {
    method: "POST",
    token: buyerToken,
    body: {
      items: [{ produkId: prod.id, jumlah: 1 }],
      metodePengambilan: "pickup",
    },
  });
  assert(create2.status === 201, "create order 2");
  const order2 = create2.body.order;

  const rejectEmpty = await api(`/api/transaksi/${order2.id}/reject`, {
    method: "POST",
    token: kasirToken,
    body: { alasan: "   " },
  });
  assert(rejectEmpty.status === 400, "reject requires reason");

  const reject = await api(`/api/transaksi/${order2.id}/reject`, {
    method: "POST",
    token: kasirToken,
    body: { alasan: "Stok habis untuk QA" },
  });
  assert(reject.status === 200, "cashier reject");
  assert(reject.body.order.statusPesanan === "rejected", "order rejected");
  assert(
    reject.body.order.rejectionReason === "Stok habis untuk QA",
    "rejection reason stored",
  );

  productNow = (await api(`/api/product/${prod.id}`)).body;
  assert(
    Number(productNow.stok) === originalStock - 2,
    "rejected order stock restored",
  );

  const payRejected = await api(`/api/transaksi/${order2.id}/payment`, {
    method: "POST",
    token: buyerToken,
    body: { metode: "cash" },
  });
  assert(payRejected.status === 409, "rejected order cannot be paid");

  // ---------------------------------------------------------------------
  // 4. Delivery: validasi form + data tersimpan
  // ---------------------------------------------------------------------
  const deliveryInvalid = await api("/api/transaksi", {
    method: "POST",
    token: buyerToken,
    body: {
      items: [{ produkId: prod.id, jumlah: 1 }],
      metodePengambilan: "delivery",
    },
  });
  assert(deliveryInvalid.status === 400, "delivery requires address/email");

  const deliveryValid = await api("/api/transaksi", {
    method: "POST",
    token: buyerToken,
    body: {
      items: [{ produkId: prod.id, jumlah: 1 }],
      metodePengambilan: "delivery",
      namaPenerima: "QA Receiver",
      alamat: "Jl. QA No. 1, Jakarta",
      email: "qa@example.com",
      telepon: "08123456789",
    },
  });
  assert(deliveryValid.status === 201, "create delivery order");
  const orderDelivery = deliveryValid.body.order;
  assert(orderDelivery.metodePengambilan === "delivery", "delivery method stored");
  assert(orderDelivery.namaPenerima === "QA Receiver", "recipient stored");
  assert(orderDelivery.alamat.includes("Jl. QA"), "address stored");

  const cancelDelivery = await api(
    `/api/transaksi/${orderDelivery.id}/status`,
    {
      method: "PATCH",
      token: kasirToken,
      body: { status: "cancelled" },
    },
  );
  assert(cancelDelivery.status === 200, "cancel delivery order");
  productNow = (await api(`/api/product/${prod.id}`)).body;
  assert(
    Number(productNow.stok) === originalStock - 2,
    "cancelled delivery stock restored",
  );

  // ---------------------------------------------------------------------
  // 5. Midtrans BCA VA: charge, idempotensi, webhook signature + idempotent
  // ---------------------------------------------------------------------
  const create3 = await api("/api/transaksi", {
    method: "POST",
    token: buyerToken,
    body: {
      items: [{ produkId: prod.id, jumlah: 1 }],
      metodePengambilan: "pickup",
    },
  });
  assert(create3.status === 201, "create order 3");
  const order3 = create3.body.order;
  await api(`/api/transaksi/${order3.id}/approve`, {
    method: "POST",
    token: kasirToken,
  });

  const va = await api(`/api/transaksi/${order3.id}/payment`, {
    method: "POST",
    token: buyerToken,
    body: { metode: "bca_va" },
  });
  assert(va.status === 200, `create BCA VA (${va.status}: ${va.body?.message})`);
  const vaOrder = va.body.order;
  assert(vaOrder.metodePembayaran === "bca_va", "payment method bca_va");
  assert(vaOrder.vaNumber && String(vaOrder.vaNumber).length > 4, "VA number returned");
  assert(vaOrder.midtransOrderId, "midtrans order id returned");
  console.log(`BCA VA: ${vaOrder.vaNumber}`);

  const vaAgain = await api(`/api/transaksi/${order3.id}/payment`, {
    method: "POST",
    token: buyerToken,
    body: { metode: "bca_va" },
  });
  assert(vaAgain.status === 200, "repeat payment request");
  assert(
    vaAgain.body.order.midtransOrderId === vaOrder.midtransOrderId,
    "no duplicate Midtrans transaction",
  );

  const fakeWebhook = await api("/api/transaksi/midtrans/webhook", {
    method: "POST",
    body: {
      order_id: vaOrder.midtransOrderId,
      status_code: "200",
      gross_amount: `${vaOrder.totalHarga}.00`,
      signature_key: "deadbeef",
      transaction_status: "settlement",
      transaction_id: "qa-fake",
    },
  });
  assert(fakeWebhook.status === 403, "invalid webhook signature rejected");

  const serverKey = process.env.MIDTRANS_SERVER_KEY || "";
  const gross = `${vaOrder.totalHarga}.00`;
  const signature = crypto
    .createHash("sha512")
    .update(`${vaOrder.midtransOrderId}200${gross}${serverKey}`)
    .digest("hex");
  const webhook = await api("/api/transaksi/midtrans/webhook", {
    method: "POST",
    body: {
      order_id: vaOrder.midtransOrderId,
      status_code: "200",
      gross_amount: gross,
      signature_key: signature,
      transaction_status: "settlement",
      transaction_id: `qa-${suffix}`,
    },
  });
  assert(webhook.status === 200, `valid webhook (${webhook.status})`);
  const afterWebhook = await api(`/api/transaksi/${order3.id}`, {
    token: buyerToken,
  });
  assert(afterWebhook.body.statusPembayaran === "paid", "webhook marks paid");

  const webhookAgain = await api("/api/transaksi/midtrans/webhook", {
    method: "POST",
    body: {
      order_id: vaOrder.midtransOrderId,
      status_code: "200",
      gross_amount: gross,
      signature_key: signature,
      transaction_status: "settlement",
      transaction_id: `qa-${suffix}`,
    },
  });
  assert(webhookAgain.status === 200, "duplicate webhook is idempotent");

  // ---------------------------------------------------------------------
  // 6. QRIS: QR string/URL dari respons Midtrans
  // ---------------------------------------------------------------------
  const create4 = await api("/api/transaksi", {
    method: "POST",
    token: buyerToken,
    body: {
      items: [{ produkId: prod.id, jumlah: 1 }],
      metodePengambilan: "pickup",
    },
  });
  assert(create4.status === 201, "create order 4");
  const order4 = create4.body.order;
  await api(`/api/transaksi/${order4.id}/approve`, {
    method: "POST",
    token: kasirToken,
  });

  const qris = await api(`/api/transaksi/${order4.id}/payment`, {
    method: "POST",
    token: buyerToken,
    body: { metode: "qris" },
  });
  assert(qris.status === 200, `create QRIS (${qris.status}: ${qris.body?.message})`);
  const qrisOrder = qris.body.order;
  assert(qrisOrder.metodePembayaran === "qris", "payment method qris");
  assert(
    Boolean(qrisOrder.qrString) || Boolean(qrisOrder.qrUrl),
    "QRIS payload returned",
  );
  console.log(
    `QRIS: ${qrisOrder.qrString ? "qr_string" : "qr_url"} available`,
  );

  const cancelQris = await api(`/api/transaksi/${order4.id}/status`, {
    method: "PATCH",
    token: kasirToken,
    body: { status: "cancelled" },
  });
  assert(cancelQris.status === 200, "cancel QRIS order");

  // ---------------------------------------------------------------------
  // 6b. BRI Virtual Account
  // ---------------------------------------------------------------------
  const create5 = await api("/api/transaksi", {
    method: "POST",
    token: buyerToken,
    body: {
      items: [{ produkId: prod.id, jumlah: 1 }],
      metodePengambilan: "pickup",
    },
  });
  assert(create5.status === 201, "create order 5");
  const order5 = create5.body.order;
  await api(`/api/transaksi/${order5.id}/approve`, {
    method: "POST",
    token: kasirToken,
  });

  const bri = await api(`/api/transaksi/${order5.id}/payment`, {
    method: "POST",
    token: buyerToken,
    body: { metode: "bri_va" },
  });
  assert(bri.status === 200, `create BRI VA (${bri.status}: ${bri.body?.message})`);
  assert(bri.body.order.metodePembayaran === "bri_va", "payment method bri_va");
  assert(
    bri.body.order.vaNumber &&
      String(bri.body.order.vaNumber).length > 4,
    "BRI VA number returned",
  );
  console.log(`BRI VA: ${bri.body.order.vaNumber}`);

  const cancelBri = await api(`/api/transaksi/${order5.id}/status`, {
    method: "PATCH",
    token: kasirToken,
    body: { status: "cancelled" },
  });
  assert(cancelBri.status === 200, "cancel BRI order");

  // ---------------------------------------------------------------------
  // 7. Registrasi publik tidak boleh membuat admin/kasir
  // ---------------------------------------------------------------------
  const publicStaff = await api("/api/auth/register", {
    method: "POST",
    body: {
      username: `qa_evil_${suffix}`,
      password: "secret123",
      role: "admin",
    },
  });
  assert(publicStaff.status === 403, "public admin registration blocked");

  console.log("\nALL QA CHECKS PASSED");
}

main()
  .catch((error) => {
    console.error("\nQA FAILED:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (!connection) return;
    try {
      if (prod && originalStock !== null) {
        await connection.query("UPDATE produk SET stok = ? WHERE id = ?", [
          originalStock,
          prod.id,
        ]);
      }
      if (buyerId || kasirId) {
        const ids = [buyerId, kasirId].filter(Boolean);
        const placeholders = ids.map(() => "?").join(",");
        const [orders] = await connection.query(
          `SELECT id FROM transaksi WHERE user_id IN (${placeholders})`,
          ids,
        );
        const orderIds = orders.map((row) => row.id);
        if (orderIds.length > 0) {
          const orderPlaceholders = orderIds.map(() => "?").join(",");
          await connection.query(
            `DELETE FROM detail_transaksi WHERE transaksi_id IN (${orderPlaceholders})`,
            orderIds,
          );
          await connection.query(
            `DELETE FROM transaksi WHERE id IN (${orderPlaceholders})`,
            orderIds,
          );
        }
        await connection.query(
          `DELETE FROM users WHERE id IN (${placeholders})`,
          ids,
        );
      }
      console.log("QA data cleaned up.");
    } catch (cleanupError) {
      console.error("QA cleanup failed:", cleanupError.message);
    } finally {
      await connection.end();
    }
  });
