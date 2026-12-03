import { loadEnv, defineConfig } from "@medusajs/framework/utils"

loadEnv(process.env.NODE_ENV || "development", process.cwd())

const redisUrl = process.env.REDIS_URL

// La misma imagen corre en dos modos (AGENTS.md §6.1):
//   server -> atiende HTTP (2 réplicas)
//   worker -> ejecuta subscribers y jobs programados (1 réplica)
const workerMode = (process.env.MEDUSA_WORKER_MODE as "shared" | "worker" | "server") || "shared"

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    // El esquema "medusa" lo crea initdb; databaseSchema le dice a MikroORM
    // que cree y busque sus tablas ahí, no en "public" (al que los usuarios
    // del proyecto no tienen acceso).
    databaseSchema: process.env.DATABASE_SCHEMA || "medusa",
    redisUrl,
    workerMode,
    http: {
      storeCors: process.env.STORE_CORS!,
      adminCors: process.env.ADMIN_CORS!,
      authCors: process.env.AUTH_CORS!,
      jwtSecret: process.env.JWT_SECRET || "supersecret",
      cookieSecret: process.env.COOKIE_SECRET || "supersecret",
    },
  },
  admin: {
    // El worker no sirve HTTP: construir el admin ahí es tiempo perdido.
    disable: workerMode === "worker",
  },
  // Redis es lo que permite correr 2 réplicas de svc-tienda: sin él, cada
  // réplica tendría su propio bus de eventos en memoria y los subscribers se
  // ejecutarían dos veces o ninguna (AGENTS.md §7).
  modules: redisUrl
    ? [
        {
          resolve: "@medusajs/medusa/event-bus-redis",
          options: { redisUrl },
        },
        {
          resolve: "@medusajs/medusa/cache-redis",
          options: { redisUrl },
        },
        {
          resolve: "@medusajs/medusa/workflow-engine-redis",
          options: { redis: { url: redisUrl } },
        },
        {
          resolve: "@medusajs/medusa/locking",
          options: {
            providers: [
              {
                resolve: "@medusajs/medusa/locking-redis",
                id: "locking-redis",
                is_default: true,
                options: { redisUrl },
              },
            ],
          },
        },
      ]
    : [],
})
