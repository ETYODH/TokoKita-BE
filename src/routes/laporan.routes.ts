import { Router } from "express";
import { getDailyReport } from "../controllers/laporan.controller.js";
import { authenticateToken } from "../middleware/auth.middleware.js";
import { requireRole } from "../middleware/role.middleware.js";

const router = Router();

// Khusus Admin
router.get("/daily", authenticateToken, requireRole(["admin"]), getDailyReport);

export default router;
