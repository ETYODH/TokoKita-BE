import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import * as schema from "./schema.js";
import { DEFAULT_DB_SSL_CA } from "./ca.js";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";

dotenv.config();

function getSslConfig() {
  if (process.env.DB_SSL === "false") {
    return undefined;
  }

  // Prioritas 1: sertifikat dari environment variable (aman untuk serverless).
  const inlineCa = process.env.DB_SSL_CA;
  if (inlineCa) {
    return { ca: inlineCa.replace(/\\n/g, "\n") };
  }

  // Prioritas 2: file sertifikat (untuk development / server biasa).
  const caPath = process.env.DB_SSL_CA_PATH
    ? path.resolve(process.cwd(), process.env.DB_SSL_CA_PATH)
    : path.resolve(process.cwd(), "certs", "ca.pem");

  if (fs.existsSync(caPath)) {
    return { ca: fs.readFileSync(caPath) };
  }

  // Prioritas 3: sertifikat bawaan di source.
  return { ca: DEFAULT_DB_SSL_CA };
}

const poolConnection = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  port: Number(process.env.DB_PORT) || 3306,
  ssl: getSslConfig(),

  waitForConnections: true,
  connectionLimit: Number(process.env.DB_POOL_SIZE) || 5,
  connectTimeout: 10000,
  enableKeepAlive: true,
});

export const db = drizzle(poolConnection, {
  schema,
  mode: "default",
});
