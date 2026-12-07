import { Request, Response } from "express";
import { db } from "../config/db";
import { users } from "../config/schema";

export const getUsers = async (req: Request, res: Response) => {
  const data = await db
    .select({ id: users.id, username: users.username, role: users.role })
    .from(users);
  res.json(data);
};
