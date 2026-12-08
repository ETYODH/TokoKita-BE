import { Router } from "express";
import { getUsers } from "../controllers/user.controller.js";
import { authenticateToken } from "../middleware/auth.middleware.js";
import { requireRole } from "../middleware/role.middleware.js";

const router = Router();

router.get("/", authenticateToken, requireRole(["admin"]), getUsers);

export default router;