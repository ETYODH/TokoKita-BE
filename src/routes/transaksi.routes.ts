import { Router } from "express";
import {
  approveOrder,
  checkPaymentStatus,
  confirmCashPayment,
  createPayment,
  createTransaksi,
  getAllTransaksi,
  getOrderDetail,
  getPendingOrders,
  getTransaksiSaya,
  midtransWebhook,
  rejectOrder,
  updateOrderStatus,
} from "../controllers/transaksi.controller.js";
import { authenticateToken } from "../middleware/auth.middleware.js";
import { requireRole } from "../middleware/role.middleware.js";

const router = Router();

// --- Pelanggan ---
router.post("/", authenticateToken, createTransaksi);
router.get("/saya", authenticateToken, getTransaksiSaya);

// --- Kasir & Admin ---
router.get("/pending", authenticateToken, requireRole(["admin", "kasir"]), getPendingOrders);
router.get("/", authenticateToken, requireRole(["admin", "kasir"]), getAllTransaksi);
router.post("/:id/approve", authenticateToken, requireRole(["admin", "kasir"]), approveOrder);
router.post("/:id/reject", authenticateToken, requireRole(["admin", "kasir"]), rejectOrder);
router.post(
  "/:id/confirm-cash",
  authenticateToken,
  requireRole(["admin", "kasir"]),
  confirmCashPayment,
);
router.patch("/:id/status", authenticateToken, requireRole(["admin", "kasir"]), updateOrderStatus);

// --- Pembayaran ---
// Webhook publik: keamanan diverifikasi lewat signature Midtrans.
router.post("/midtrans/webhook", midtransWebhook);
router.post("/:id/payment", authenticateToken, createPayment);
router.get("/:id/payment-status", authenticateToken, checkPaymentStatus);

// Detail pesanan: pelanggan hanya boleh melihat pesanannya sendiri.
router.get("/:id", authenticateToken, getOrderDetail);

export default router;
