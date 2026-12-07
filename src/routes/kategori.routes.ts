import { Router } from "express";
import { getKategori, createKategori, updateKategori } from "../controllers/kategori.controller";
import { authenticateToken } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/role.middleware";

const router = Router();

router.get("/", getKategori);
router.post("/", authenticateToken, requireRole(["admin", "kasir"]), createKategori);
router.put("/:id", authenticateToken, requireRole(["admin", "kasir"]), updateKategori);

export default router;