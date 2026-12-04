// Acceso a PostgreSQL (esquema "lealtad"). Las tablas se crean al arrancar con
// SQL idempotente: el servicio no depende de un Job de migración (AGENTS.md §6.3).
import pg from "pg";
import { SERVICIO } from "./log.js";

const { Pool } = pg;

const ESQUEMA = process.env.DATABASE_SCHEMA || "lealtad";

export function crearPool(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) throw new Error("Falta DATABASE_URL");
  const pool = new Pool({
    connectionString,
    options: `-c search_path=${ESQUEMA}`,
    max: Number(process.env.PG_POOL_MAX || 10),
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
  });
  // Cuando postgres-0 se reinicia (Demo 2), cierra las conexiones inactivas y
  // el Pool emite "error". Sin este manejador Node mata el proceso y el pod
  // entra en CrashLoopBackOff. El pool descarta la conexión rota y abre otra
  // en la siguiente consulta: basta con registrarlo.
  pool.on("error", (e) => {
    console.error(JSON.stringify({ level: 40, service: SERVICIO, msg: `conexión a PostgreSQL perdida: ${e.message}` }));
  });
  return pool;
}

// Al arrancar, PostgreSQL puede no estar listo todavía: su Service es headless
// y no resuelve por DNS mientras postgres-0 no esté Ready. Se reintenta hasta
// 20 s, dentro de la ventana de la liveness probe (5 s + 3 × 10 s), en vez de
// morir al primer intento y caer en el backoff creciente de Kubernetes.
export async function esperarBaseDeDatos(pool, { limiteMs = 20_000, esperaMs = 2_000 } = {}) {
  const inicio = Date.now();
  for (;;) {
    try {
      await pool.query("SELECT 1");
      return;
    } catch (e) {
      if (Date.now() - inicio + esperaMs > limiteMs) throw e;
      console.error(JSON.stringify({ level: 40, service: SERVICIO, msg: `esperando a PostgreSQL: ${e.message}` }));
      await new Promise((r) => setTimeout(r, esperaMs));
    }
  }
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
