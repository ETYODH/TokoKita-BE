import { Router } from "express";
import { getUsers } from "../controllers/user.controller";
import { authenticateToken } from "../middleware/auth.middleware";
import { requireRole } from "../middleware/role.middleware";

const router = Router();

router.get("/", authenticateToken, requireRole(["admin"]), getUsers);

export default router;