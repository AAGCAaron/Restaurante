// Acceso a PostgreSQL (esquema "lealtad"). Las tablas se crean al arrancar con
// SQL idempotente: el servicio no depende de un Job de migración (AGENTS.md §6.3).
import pg from "pg";

const { Pool } = pg;

const ESQUEMA = process.env.DATABASE_SCHEMA || "lealtad";

export function crearPool(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) throw new Error("Falta DATABASE_URL");
  return new Pool({
    connectionString,
    options: `-c search_path=${ESQUEMA}`,
    max: Number(process.env.PG_POOL_MAX || 10),
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
  });
}

// Se guarda el movimiento, no el saldo: order_id UNIQUE hace idempotente al
// POST cuando el subscriber de svc-tienda reintenta, y el saldo se calcula
// sumando. Si se guardara un saldo acumulado, un reintento lo duplicaría.
export async function inicializarEsquema(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS puntos (
      id          BIGSERIAL PRIMARY KEY,
      order_id    TEXT        NOT NULL UNIQUE,
      customer_id TEXT        NOT NULL,
      total       NUMERIC(12,2) NOT NULL,
      puntos      INTEGER     NOT NULL CHECK (puntos >= 0),
      creada_en   TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS puntos_customer_idx ON puntos (customer_id);
  `);
}

export async function conexionViva(pool) {
  try {
    await pool.query("SELECT 1");
    return true;
  } catch {
    return false;
  }
}
