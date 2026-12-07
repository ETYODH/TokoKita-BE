import { Router } from "express";
import {
  getAllProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
} from "../controllers/product.controller";
import { authenticateToken } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/role.middleware";
import { upload } from "../middleware/upload.middleware";

const router = Router();

// Endpoint Publik (Pembeli)
router.get("/", getAllProducts);
router.get("/:id", getProductById);

// Endpoint Kasir & Admin (Memerlukan Auth)
router.post("/", authenticateToken, requireRole(["admin", "kasir"]), upload.single("gambar"), createProduct);
router.put("/:id", authenticateToken, requireRole(["admin", "kasir"]), upload.single("gambar"), updateProduct);
router.delete("/:id", authenticateToken, requireRole(["admin", "kasir"]), deleteProduct);

export default router;