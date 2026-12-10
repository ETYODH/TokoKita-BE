import type { Request, Response } from "express";
import { db } from "../config/db.js";
import { users } from "../config/schema.js";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

const ALLOWED_ROLES = ["admin", "kasir", "pembeli"] as const;

export const register = async (req: Request, res: Response) => {
  try {
    const { username, password } = req.body;
    const role = req.body.role ?? "kasir";

    if (!username || !password) {
      return res.status(400).json({ message: "Username dan password wajib diisi." });
    }

    if (typeof username !== "string" || typeof password !== "string" || password.length < 6) {
      return res
        .status(400)
        .json({ message: "Username harus berupa teks dan password minimal 6 karakter." });
    }

    if (!ALLOWED_ROLES.includes(role)) {
      return res.status(400).json({ message: "Role tidak valid." });
    }

    // Akun staff hanya boleh dibuat oleh admin yang sudah login. Registrasi
    // publik dibatasi untuk pembeli agar tidak ada yang bisa membuat akun
    // kasir/admin sendiri lalu menyetujui pesanan.
    if (role !== "pembeli") {
      const authHeader = req.headers["authorization"];
      const token = authHeader && authHeader.split(" ")[1];
      if (!token) {
        return res
          .status(403)
          .json({ message: "Hanya admin yang dapat membuat akun staff." });
      }

      try {
        const decoded = jwt.verify(
          token,
          process.env.JWT_SECRET || "secret",
        ) as any;
        if (decoded?.role !== "admin") {
          return res
            .status(403)
            .json({ message: "Hanya admin yang dapat membuat akun staff." });
        }
      } catch {
        return res
          .status(403)
          .json({ message: "Token admin tidak valid atau kadaluwarsa." });
      }
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    await db.insert(users).values({
      username: username.trim(),
      password: hashedPassword,
      role,
    });

    res.status(201).json({ message: "Registrasi berhasil." });
  } catch (error: any) {
    if (error?.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ message: "Username sudah digunakan." });
    }
    res.status(500).json({ message: "Gagal registrasi", error: error.message });
  }
};

export const login = async (req: Request, res: Response) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ message: "Username dan password wajib diisi." });
    }

    const existingUser = await db.select().from(users).where(eq(users.username, username));

    if (existingUser.length === 0) {
      return res.status(404).json({ message: "Pengguna tidak ditemukan." });
    }

    const user = existingUser[0];
    const isPasswordValid = await bcrypt.compare(password, user.password);

    if (!isPasswordValid) {
      return res.status(401).json({ message: "Password salah." });
    }

    const token = jwt.sign(
      { id: user.id, username: user.username, role: user.role },
      process.env.JWT_SECRET || "secret",
      { expiresIn: "1d" },
    );

    res.json({
      message: "Login berhasil",
      token,
      user: { id: user.id, username: user.username, role: user.role },
    });
  } catch (error: any) {
    res.status(500).json({ message: "Gagal login", error: error.message });
  }
};
