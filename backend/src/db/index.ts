import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "../config/env";
import { logger } from "../lib/logger";

const pool = new Pool({
  connectionString: env.DATABASE_URL,
  ssl: env.DB_SSL ? { rejectUnauthorized: env.DB_SSL_REJECT_UNAUTHORIZED } : false,
  max: 10,
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 30000,
  statement_timeout: 30000, // una query colgada no acapara el pool (max 10)
  // Las fechas se guardan en columnas "timestamp" SIN zona horaria. Si PostgreSQL está en hora de
  // Colombia (pasa en Windows), guardaba la hora local y el backend la leía como UTC: todo salía
  // corrido 5 horas. Con la conexión siempre en UTC se guarda igual en cualquier servidor.
  options: "-c timezone=UTC",
  allowExitOnIdle: true,
});

pool.on("error", (err) => {
  logger.error("PostgreSQL pool error", { error: err.message });
});

export const db = drizzle({ client: pool });
