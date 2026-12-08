import type { Request, Response } from "express";
import { db } from "../config/db.js";
import { users } from "../config/schema.js";

export const getUsers = async (req: Request, res: Response) => {
  try {
    const data = await db
      .select({ id: users.id, username: users.username, role: users.role })
      .from(users);
    res.json(data);
  } catch (error: any) {
    res.status(500).json({ message: "Gagal mengambil data pengguna", error: error.message });
  }
};
