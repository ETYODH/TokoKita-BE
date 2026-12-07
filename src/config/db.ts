
import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import * as schema from "./schema";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";

dotenv.config();

const poolConnection = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  port: Number(process.env.DB_PORT),

  ssl: {
    ca: fs.readFileSync(
      path.resolve(process.cwd(), "certs/ca.pem")
    ),
  },

  waitForConnections: true,
  connectionLimit: 5,
});

export const db = drizzle(poolConnection, {
  schema,
  mode: "default",
});
