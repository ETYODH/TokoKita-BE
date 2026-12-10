import type { Server as HttpServer } from "http";
import { Server, type Socket } from "socket.io";
import jwt from "jsonwebtoken";

export interface RealtimeUser {
  id: number;
  username: string;
  role: string;
}

type SocketData = {
  user?: RealtimeUser;
};

let io: Server | null = null;

function allowedOrigins(): string | string[] {
  const value = process.env.CORS_ORIGIN;
  if (!value) return "*";
  return value
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

/**
 * Socket.IO dipakai untuk pembaruan realtime antarperangkat.
 * Autentikasi memakai JWT yang sama dengan REST API; client hanya masuk ke
 * room miliknya sendiri (user:<id>) dan room role (role:kasir/admin).
 */
export function initRealtime(server: HttpServer): Server {
  io = new Server(server, {
    path: "/socket.io",
    cors: {
      origin: allowedOrigins(),
      methods: ["GET", "POST"],
    },
  });

  io.use((socket: Socket, next) => {
    try {
      const authToken = socket.handshake.auth?.token;
      const queryToken = socket.handshake.query?.token;
      const raw = authToken ?? queryToken;
      const token = Array.isArray(raw) ? raw[0] : raw;

      if (!token || typeof token !== "string") {
        return next(new Error("Token tidak ditemukan."));
      }

      const decoded = jwt.verify(
        token,
        process.env.JWT_SECRET || "secret",
      ) as RealtimeUser;

      (socket.data as SocketData).user = decoded;
      next();
    } catch {
      next(new Error("Token tidak valid atau kadaluwarsa."));
    }
  });

  io.on("connection", (socket) => {
    const user = (socket.data as SocketData).user;
    if (!user) {
      socket.disconnect(true);
      return;
    }

    socket.join(`user:${user.id}`);
    socket.join(`role:${user.role}`);

    socket.emit("connected", {
      userId: user.id,
      role: user.role,
      message: "Realtime connected",
    });
  });

  return io;
}

export function getRealtime(): Server | null {
  return io;
}

function emitToStaff(event: string, payload: unknown) {
  if (!io) return;
  io.to("role:kasir").to("role:admin").emit(event, payload);
}

/** Pesanan baru masuk -> dashboard kasir & admin langsung diberi tahu. */
export function emitOrderCreated(order: unknown, userId: number | null | undefined) {
  const payload = { order, at: new Date().toISOString() };
  emitToStaff("order:new", payload);
  if (userId) {
    io?.to(`user:${userId}`).emit("order:updated", payload);
  }
}

/** Perubahan status/pembayaran -> pelanggan + seluruh kasir/admin. */
export function emitOrderUpdated(order: unknown, userId: number | null | undefined) {
  const payload = { order, at: new Date().toISOString() };
  if (userId) {
    io?.to(`user:${userId}`).emit("order:updated", payload);
  }
  emitToStaff("order:updated", payload);
}

/** Notifikasi khusus staf (mis. permintaan pembayaran tunai). */
export function emitStaff(event: string, payload: unknown) {
  emitToStaff(event, payload);
}
