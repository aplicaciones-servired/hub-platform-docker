import dotenv from "dotenv";

dotenv.config();

function requireEnv(name: string): string {
  const value = (process.env[name] || "").trim();
  if (!value) {
    throw new Error(`${name} es requerida. Define la variable de entorno.`);
  }
  return value;
}

function requireStrongSecret(name: string, minLength: number): string {
  const value = requireEnv(name);
  if (value.length < minLength) {
    throw new Error(
      `${name} debe tener al menos ${minLength} caracteres. Genera uno con: openssl rand -hex 32`
    );
  }
  return value;
}

function parsePort(value: string | undefined, fallback: number): number {
  const parsed = parseInt(value || String(fallback), 10);
  if (Number.isNaN(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error("PORT debe ser un número válido entre 1 y 65535.");
  }
  return parsed;
}

function parsePositiveInt(
  value: string | undefined,
  fallback: number,
  name: string
): number {
  const parsed = parseInt(value || String(fallback), 10);
  if (Number.isNaN(parsed) || parsed < 1) {
    throw new Error(`${name} debe ser un número entero mayor o igual a 1.`);
  }
  return parsed;
}

export interface ParsedSmtpConfig {
  host?: string;
  port?: number;
  secure?: boolean;
  user?: string;
  pass?: string;
  from?: string;
  to?: string;
}

function parseSmtpPort(value: unknown): number | undefined {
  if (typeof value === "number") {
    return Number.isInteger(value) && value >= 1 && value <= 65535 ? value : undefined;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) return undefined;
    try {
      return parsePort(trimmed, 587);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function parseSmtpSecure(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const lower = value.trim().toLowerCase();
    if (lower === "true") return true;
    if (lower === "false") return false;
  }
  return undefined;
}

function assignSmtpKey(target: ParsedSmtpConfig, rawKey: string, value: unknown): void {
  const key = rawKey.trim().toUpperCase();
  const strVal = typeof value === "string" ? value : value !== undefined && value !== null ? String(value) : "";

  switch (key) {
    case "HOST":
    case "SMTP_HOST":
      if (strVal.trim()) target.host = strVal.trim();
      break;
    case "PORT":
    case "SMTP_PORT": {
      const port = parseSmtpPort(value);
      if (port !== undefined) target.port = port;
      break;
    }
    case "SECURE":
    case "SMTP_SECURE": {
      const secure = parseSmtpSecure(value);
      if (secure !== undefined) target.secure = secure;
      break;
    }
    case "USER":
    case "SMTP_USER":
      if (strVal.trim()) target.user = strVal.trim();
      break;
    case "PASS":
    case "SMTP_PASS":
      if (strVal !== "") target.pass = strVal;
      break;
    case "FROM":
    case "SMTP_FROM":
      if (strVal.trim()) target.from = strVal.trim();
      break;
    case "TO":
    case "NOTIFYEMAIL":
    case "NOTIFY_EMAIL":
    case "DESARROLLO_NOTIFY_EMAIL":
      if (strVal.trim()) target.to = strVal.trim();
      break;
  }
}

export function parseSmtpConfig(raw: string): ParsedSmtpConfig {
  const trimmed = raw.trim();
  if (!trimmed) return {};

  const result: ParsedSmtpConfig = {};

  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        assignSmtpKey(result, k, v);
      }
      return result;
    } catch {
      return {};
    }
  }

  for (const rawLine of trimmed.split(/\r?\n/)) {
    let line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    line = line.replace(/^export\s+/, "");
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;

    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      val.length >= 2 &&
      ((val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'")))
    ) {
      val = val.slice(1, -1);
    }
    assignSmtpKey(result, key, val);
  }

  return result;
}

function decodeBase64Env(b64: string | undefined): string {
  const clean = (b64 || "").trim();
  if (!clean) return "";
  try {
    return Buffer.from(clean, "base64").toString("utf8");
  } catch {
    return "";
  }
}

const smtpCfg = parseSmtpConfig(
  decodeBase64Env(process.env.SMTP_CONFIG_B64) || process.env.SMTP_CONFIG || ""
);

export const env = {
  DATABASE_URL: requireEnv("DATABASE_URL"),
  JWT_SECRET: requireStrongSecret("JWT_SECRET", 32),
  JWT_REFRESH_SECRET: requireStrongSecret("JWT_REFRESH_SECRET", 32),
  JWT_EXPIRES_IN: (process.env.JWT_EXPIRES_IN || "1h").trim() || "1h",
  PORT: parsePort(process.env.PORT, 3001),
  NODE_ENV: process.env.NODE_ENV || "development",
  LOG_LEVEL: (process.env.LOG_LEVEL as string) || (process.env.NODE_ENV === "production" ? "info" : "debug"),
  DB_SSL: process.env.DB_SSL === "true",
  DB_SSL_REJECT_UNAUTHORIZED: process.env.DB_SSL_REJECT_UNAUTHORIZED !== "false",
  EMAIL_DOMAIN: process.env.EMAIL_DOMAIN || "hub.ai",
  CORS_ORIGIN: process.env.CORS_ORIGIN,
  MAX_LOGIN_ATTEMPTS: parsePositiveInt(process.env.MAX_LOGIN_ATTEMPTS, 5, "MAX_LOGIN_ATTEMPTS"),
  EXPO_ACCESS_TOKEN: process.env.EXPO_ACCESS_TOKEN || "",
  S3_ENDPOINT: process.env.S3_ENDPOINT || "",
  S3_BUCKET: process.env.S3_BUCKET || "imagenes-soporte",
  S3_ACCESS_KEY: process.env.S3_ACCESS_KEY || "",
  S3_SECRET_KEY: process.env.S3_SECRET_KEY || "",
  EXTERNAL_SYSTEMS_URL: process.env.EXTERNAL_SYSTEMS_URL || "",
  SMTP_HOST: (smtpCfg.host ?? process.env.SMTP_HOST ?? "").trim(),
  SMTP_PORT: smtpCfg.port ?? parsePort(process.env.SMTP_PORT, 587),
  SMTP_SECURE: smtpCfg.secure !== undefined ? smtpCfg.secure : process.env.SMTP_SECURE === "true",
  SMTP_USER: (smtpCfg.user ?? process.env.SMTP_USER ?? "").trim(),
  SMTP_PASS: smtpCfg.pass ?? process.env.SMTP_PASS ?? "",
  SMTP_FROM: (smtpCfg.from ?? process.env.SMTP_FROM ?? "").trim(),
  DESARROLLO_NOTIFY_EMAIL: (
    smtpCfg.to ||
    process.env.DESARROLLO_NOTIFY_EMAIL ||
    "aplicaciones@gruposervired.com.co"
  ).trim(),
  APP_DASHBOARD_URL: (process.env.APP_DASHBOARD_URL || "").trim(),
  ALLOWED_HOSTS: (process.env.ALLOWED_HOSTS || "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean),
};
