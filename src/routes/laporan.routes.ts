import { Router } from "express";
import { getDailyReport } from "../controllers/laporan.controller";
import { authenticateToken } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/role.middleware";

const router = Router();

// Khusus Admin
router.get("/daily", authenticateToken, requireRole(["admin"]), getDailyReport);

export default router;