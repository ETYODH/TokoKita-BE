import "dotenv/config";
import fs from "fs";
import path from "path";
import mysql from "mysql2/promise";

const IGNORED_CODES = new Set([
  "ER_DUP_FIELDNAME", // kolom sudah ada
  "ER_DUP_KEYNAME", // index sudah ada
  "ER_DUP_KEY", // variasi index duplikat
  "ER_CANT_DROP_FIELD_OR_KEY",
]);

async function main() {
  const sqlPath = path.resolve(process.cwd(), "drizzle", "0001_order_payment.sql");
  const sqlText = fs.readFileSync(sqlPath, "utf8");

  const caPath = path.resolve(process.cwd(), "certs", "ca.pem");
  const ca = fs.existsSync(caPath) ? fs.readFileSync(caPath) : undefined;

  const connection = await mysql.createConnection({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: Number(process.env.DB_PORT) || 3306,
    ssl: process.env.DB_SSL === "false" ? undefined : ca ? { ca } : undefined,
    multipleStatements: false,
    connectTimeout: 20000,
  });

  const statements = sqlText
    .split(/;\s*(?:\r?\n|$)/)
    .map((statement) =>
      statement
        .split(/\r?\n/)
        .filter((line) => !line.trim().startsWith("--"))
        .join("\n")
        .trim(),
    )
    .filter(Boolean);

  for (const statement of statements) {
    try {
      await connection.query(statement);
      console.log("OK:", statement.replace(/\s+/g, " ").slice(0, 120));
    } catch (error) {
      if (IGNORED_CODES.has(error?.code)) {
        console.log("SKIP (sudah ada):", statement.replace(/\s+/g, " ").slice(0, 120));
        continue;
      }
      console.error("GAGAL:", statement);
      throw error;
    }
  }

  const [columns] = await connection.query("SHOW COLUMNS FROM `transaksi`");
  console.log("\nKolom transaksi:", columns.map((column) => column.Field).join(", "));
  const [detailColumns] = await connection.query("SHOW COLUMNS FROM `detail_transaksi`");
  console.log("Kolom detail_transaksi:", detailColumns.map((column) => column.Field).join(", "));

  await connection.end();
  console.log("\nMigrasi selesai.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
