import { Router } from "express";
import { 
  createTransaksi, 
  getAllTransaksi,
  getTransaksiSaya,
  getMidtransStatus,
  createMidtransToken // <-- Import fungsi baru
} from "../controllers/transaksi.controller";
import { authenticateToken } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/role.middleware";

const router = Router();

router.post("/", createTransaksi);
router.get("/saya", authenticateToken, getTransaksiSaya);
router.get("/", authenticateToken, requireRole(["admin", "kasir"]), getAllTransaksi);
router.post("/midtrans-token", createMidtransToken); // <-- Endpoint Baru
router.get("/midtrans-status/:orderId", getMidtransStatus); // <-- Cek status pembayaran

export default router;