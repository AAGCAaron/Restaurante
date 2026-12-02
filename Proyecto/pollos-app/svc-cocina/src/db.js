// Acceso a PostgreSQL (esquema "cocina"). Las tablas se crean al arrancar con
// SQL idempotente: el servicio no depende de un Job de migración (AGENTS.md §6.2).
import pg from "pg";

const { Pool } = pg;

// DATABASE_URL viene del Secret; DATABASE_SCHEMA del ConfigMap. En el clúster
// el rol ya trae search_path, pero fijarlo aquí hace que el servicio funcione
// igual con cualquier usuario (por ejemplo, un postgres local de pruebas).
const ESQUEMA = process.env.DATABASE_SCHEMA || "cocina";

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

// CREATE ... IF NOT EXISTS: la pueden ejecutar las 2 réplicas a la vez sin
// pisarse. orderId es UNIQUE: es lo que hace idempotente al POST cuando el
// subscriber de svc-tienda reintenta.
export async function inicializarEsquema(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS comandas (
      id             BIGSERIAL PRIMARY KEY,
      order_id       TEXT        NOT NULL UNIQUE,
      customer_id    TEXT,
      total          NUMERIC(12,2),
      platillos      JSONB       NOT NULL DEFAULT '[]'::jsonb,
      estado         TEXT        NOT NULL DEFAULT 'recibido'
                     CHECK (estado IN ('recibido','preparando','listo','entregado')),
      creada_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
      actualizada_en TIMESTAMPTZ NOT NULL DEFAULT now(),
      preparando_en  TIMESTAMPTZ,
      lista_en       TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS comandas_estado_idx ON comandas (estado);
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
