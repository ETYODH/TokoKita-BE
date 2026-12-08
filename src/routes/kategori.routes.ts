import { Router } from "express";
import { getKategori, createKategori, updateKategori } from "../controllers/kategori.controller.js";
import { authenticateToken } from "../middleware/auth.middleware.js";
import { requireRole } from "../middleware/role.middleware.js";

const router = Router();

router.get("/", getKategori);
router.post("/", authenticateToken, requireRole(["admin", "kasir"]), createKategori);
router.put("/:id", authenticateToken, requireRole(["admin", "kasir"]), updateKategori);

export default router;