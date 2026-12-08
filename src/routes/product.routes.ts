import { Router } from "express";
import {
  getAllProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
} from "../controllers/product.controller.js";
import { authenticateToken } from "../middleware/auth.middleware.js";
import { requireRole } from "../middleware/role.middleware.js";
import { upload } from "../middleware/upload.middleware.js";

const router = Router();

// Endpoint Publik (Pembeli)
router.get("/", getAllProducts);
router.get("/:id", getProductById);

// Endpoint Kasir & Admin (Memerlukan Auth)
router.post("/", authenticateToken, requireRole(["admin", "kasir"]), upload.single("gambar"), createProduct);
router.put("/:id", authenticateToken, requireRole(["admin", "kasir"]), upload.single("gambar"), updateProduct);
router.delete("/:id", authenticateToken, requireRole(["admin", "kasir"]), deleteProduct);

export default router;