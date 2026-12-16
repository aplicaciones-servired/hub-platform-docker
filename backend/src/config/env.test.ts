import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("dotenv", () => ({
  default: { config: vi.fn() },
}));

beforeEach(() => {
  vi.resetModules();
});

describe("env configuration", () => {
  it("throws when JWT_SECRET is missing", async () => {
    await expect(async () => {
      process.env = { DATABASE_URL: "postgres://test:test@localhost:5432/test", JWT_REFRESH_SECRET: "test_jwt_refresh_secret_1234567890_abcd" };
      await import("./env");
    }).rejects.toThrow("JWT_SECRET es requerida");
  });

  it("throws when JWT_REFRESH_SECRET is missing", async () => {
    await expect(async () => {
      process.env = { DATABASE_URL: "postgres://test:test@localhost:5432/test", JWT_SECRET: "test_jwt_secret_1234567890_abcdefgh" };
      await import("./env");
    }).rejects.toThrow("JWT_REFRESH_SECRET es requerida");
  });

  it("throws when JWT_SECRET is empty string", async () => {
    await expect(async () => {
      process.env = { DATABASE_URL: "postgres://test:test@localhost:5432/test", JWT_SECRET: "  ", JWT_REFRESH_SECRET: "test_jwt_refresh_secret_1234567890_abcd" };
      await import("./env");
    }).rejects.toThrow("JWT_SECRET es requerida");
  });

  it("throws when JWT_REFRESH_SECRET is empty string", async () => {
    await expect(async () => {
      process.env = { DATABASE_URL: "postgres://test:test@localhost:5432/test", JWT_SECRET: "test_jwt_secret_1234567890_abcdefgh", JWT_REFRESH_SECRET: "" };
      await import("./env");
    }).rejects.toThrow("JWT_REFRESH_SECRET es requerida");
  });

  it("throws when JWT_SECRET is too weak", async () => {
    await expect(async () => {
      process.env = { DATABASE_URL: "postgres://test:test@localhost:5432/test", JWT_SECRET: "too_short", JWT_REFRESH_SECRET: "test_jwt_refresh_secret_1234567890_abcd" };
      await import("./env");
    }).rejects.toThrow("JWT_SECRET debe tener al menos 32 caracteres");
  });

  it("throws when JWT_REFRESH_SECRET is too weak", async () => {
    await expect(async () => {
      process.env = { DATABASE_URL: "postgres://test:test@localhost:5432/test", JWT_SECRET: "test_jwt_secret_1234567890_abcdefgh", JWT_REFRESH_SECRET: "too_short" };
      await import("./env");
    }).rejects.toThrow("JWT_REFRESH_SECRET debe tener al menos 32 caracteres");
  });

  it("parses PORT as integer", async () => {
    process.env = {
      DATABASE_URL: "postgres://test:test@localhost:5432/test",
      JWT_SECRET: "test_jwt_secret_1234567890_abcdefgh",
      JWT_REFRESH_SECRET: "test_jwt_refresh_secret_1234567890_abcd",
      PORT: "4000",
    };
    const { env } = await import("./env");
    expect(env.PORT).toBe(4000);
  });

  it("defaults PORT to 3001", async () => {
    process.env = {
      DATABASE_URL: "postgres://test:test@localhost:5432/test",
      JWT_SECRET: "test_jwt_secret_1234567890_abcdefgh",
      JWT_REFRESH_SECRET: "test_jwt_refresh_secret_1234567890_abcd",
    };
    const { env } = await import("./env");
    expect(env.PORT).toBe(3001);
  });

  it("defaults NODE_ENV to development", async () => {
    process.env = {
      DATABASE_URL: "postgres://test:test@localhost:5432/test",
      JWT_SECRET: "test_jwt_secret_1234567890_abcdefgh",
      JWT_REFRESH_SECRET: "test_jwt_refresh_secret_1234567890_abcd",
    };
    const { env } = await import("./env");
    expect(env.NODE_ENV).toBe("development");
  });

  it("defaults EMAIL_DOMAIN to hub.ai", async () => {
    process.env = {
      DATABASE_URL: "postgres://test:test@localhost:5432/test",
      JWT_SECRET: "test_jwt_secret_1234567890_abcdefgh",
      JWT_REFRESH_SECRET: "test_jwt_refresh_secret_1234567890_abcd",
    };
    const { env } = await import("./env");
    expect(env.EMAIL_DOMAIN).toBe("hub.ai");
  });

  it("reads EMAIL_DOMAIN from env", async () => {
    process.env = {
      DATABASE_URL: "postgres://test:test@localhost:5432/test",
      JWT_SECRET: "test_jwt_secret_1234567890_abcdefgh",
      JWT_REFRESH_SECRET: "test_jwt_refresh_secret_1234567890_abcd",
      EMAIL_DOMAIN: "custom.ai",
    };
    const { env } = await import("./env");
    expect(env.EMAIL_DOMAIN).toBe("custom.ai");
  });

  it("parses DB_SSL as boolean", async () => {
    process.env = {
      DATABASE_URL: "postgres://test:test@localhost:5432/test",
      JWT_SECRET: "test_jwt_secret_1234567890_abcdefgh",
      JWT_REFRESH_SECRET: "test_jwt_refresh_secret_1234567890_abcd",
      DB_SSL: "true",
    };
    const { env } = await import("./env");
    expect(env.DB_SSL).toBe(true);
  });

  it("defaults DB_SSL to false", async () => {
    process.env = {
      DATABASE_URL: "postgres://test:test@localhost:5432/test",
      JWT_SECRET: "test_jwt_secret_1234567890_abcdefgh",
      JWT_REFRESH_SECRET: "test_jwt_refresh_secret_1234567890_abcd",
    };
    const { env } = await import("./env");
    expect(env.DB_SSL).toBe(false);
  });

  it("reads SMTP_CONFIG JSON and overrides default SMTP_PORT/SMTP_SECURE", async () => {
    process.env = {
      DATABASE_URL: "postgres://test:test@localhost:5432/test",
      JWT_SECRET: "test_jwt_secret_1234567890_abcdefgh",
      JWT_REFRESH_SECRET: "test_jwt_refresh_secret_1234567890_abcd",
      SMTP_PORT: "587",
      SMTP_SECURE: "false",
      SMTP_CONFIG: JSON.stringify({
        host: "smtp.gmail.com",
        port: 465,
        secure: true,
        user: "aplicaciones@gruposervired.com.co",
        pass: "clave$@#123",
        from: "aplicaciones@gruposervired.com.co",
      }),
    };
    const { env } = await import("./env");
    expect(env.SMTP_HOST).toBe("smtp.gmail.com");
    expect(env.SMTP_PORT).toBe(465);
    expect(env.SMTP_SECURE).toBe(true);
    expect(env.SMTP_USER).toBe("aplicaciones@gruposervired.com.co");
    expect(env.SMTP_PASS).toBe("clave$@#123");
    expect(env.SMTP_FROM).toBe("aplicaciones@gruposervired.com.co");
    expect(env.DESARROLLO_NOTIFY_EMAIL).toBe("aplicaciones@gruposervired.com.co");
  });

  it("reads SMTP_CONFIG_B64 in JSON and multi-line .env formats", async () => {
    const jsonB64 = Buffer.from(
      JSON.stringify({
        SMTP_HOST: "smtp.office365.com",
        SMTP_PORT: "587",
        SMTP_SECURE: "false",
        SMTP_USER: "aplicaciones@gruposervired.com.co",
        SMTP_PASS: "p@ss$#\"test",
        SMTP_FROM: "aplicaciones@gruposervired.com.co",
      }),
      "utf8"
    ).toString("base64");

    process.env = {
      DATABASE_URL: "postgres://test:test@localhost:5432/test",
      JWT_SECRET: "test_jwt_secret_1234567890_abcdefgh",
      JWT_REFRESH_SECRET: "test_jwt_refresh_secret_1234567890_abcd",
      SMTP_CONFIG_B64: jsonB64,
    };
    const { env: envJson } = await import("./env");
    expect(envJson.SMTP_HOST).toBe("smtp.office365.com");
    expect(envJson.SMTP_PORT).toBe(587);
    expect(envJson.SMTP_SECURE).toBe(false);
    expect(envJson.SMTP_PASS).toBe('p@ss$#"test');

    vi.resetModules();
    const dotenvContent = [
      "# Comentario SMTP",
      "SMTP_HOST=smtp.servired.local",
      "SMTP_PORT=465",
      "SMTP_SECURE=true",
      'SMTP_USER="aplicaciones@gruposervired.com.co"',
      "SMTP_PASS='clave$con#comillas'",
      "SMTP_FROM=aplicaciones@gruposervired.com.co",
      "DESARROLLO_NOTIFY_EMAIL=dev@gruposervired.com.co",
    ].join("\n");

    process.env = {
      DATABASE_URL: "postgres://test:test@localhost:5432/test",
      JWT_SECRET: "test_jwt_secret_1234567890_abcdefgh",
      JWT_REFRESH_SECRET: "test_jwt_refresh_secret_1234567890_abcd",
      SMTP_PORT: "587",
      SMTP_SECURE: "false",
      SMTP_CONFIG_B64: Buffer.from(dotenvContent, "utf8").toString("base64"),
    };
    const { env: envDotenv } = await import("./env");
    expect(envDotenv.SMTP_HOST).toBe("smtp.servired.local");
    expect(envDotenv.SMTP_PORT).toBe(465);
    expect(envDotenv.SMTP_SECURE).toBe(true);
    expect(envDotenv.SMTP_USER).toBe("aplicaciones@gruposervired.com.co");
    expect(envDotenv.SMTP_PASS).toBe("clave$con#comillas");
    expect(envDotenv.DESARROLLO_NOTIFY_EMAIL).toBe("dev@gruposervired.com.co");
  });

  it("falls back to individual SMTP_* vars when SMTP_CONFIG is absent or malformed", async () => {
    process.env = {
      DATABASE_URL: "postgres://test:test@localhost:5432/test",
      JWT_SECRET: "test_jwt_secret_1234567890_abcdefgh",
      JWT_REFRESH_SECRET: "test_jwt_refresh_secret_1234567890_abcd",
      SMTP_CONFIG: "{not-valid-json",
      SMTP_HOST: "smtp.local",
      SMTP_PORT: "2525",
      SMTP_USER: "local@test.com",
      SMTP_PASS: "localpass",
    };
    const { env } = await import("./env");
    expect(env.SMTP_HOST).toBe("smtp.local");
    expect(env.SMTP_PORT).toBe(2525);
    expect(env.SMTP_USER).toBe("local@test.com");
    expect(env.SMTP_PASS).toBe("localpass");
  });
});
