import mysql from "mysql2/promise";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";

dotenv.config();

async function testDatabase() {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ssl: {
      ca: fs.readFileSync(
        path.resolve(process.cwd(), "certs/ca.pem")
      ),
    },
  });

  try {
    const [rows] = await connection.query(
      "SELECT DATABASE() AS database_name, VERSION() AS version"
    );

    console.log("KONEKSI DATABASE BERHASIL!");
    console.log(rows);
  } finally {
    await connection.end();
  }
}

testDatabase().catch((error) => {
  console.error("KONEKSI DATABASE GAGAL:", error.message);
  process.exitCode = 1;
});