import net from "node:net";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { env } from "../config/env";
import { notificarCorreoDesarrollo } from "./mailer";

const baseTicket = {
  id: "12345678-1234-4abc-8def-112233445566",
  documento: "315",
  nombre: "PV La Virgen",
  reportante_nombre: "Ana Gómez",
  reportante_cedula: "1088000111",
  telefono: "3105551234",
  punto_venta: "La Virgen",
  categoria: "aplicativos",
  descripcion: "Falla al ingresar <script>alert(1)</script>",
  created_at: new Date("2026-12-16T14:00:00Z"),
};

interface MockSmtpCapture {
  port: number;
  commands: string[];
  rawData: string;
  close: () => Promise<void>;
}

function startMockSmtpServer(rejectAuth = false): Promise<MockSmtpCapture> {
  return new Promise((resolve, reject) => {
    const commands: string[] = [];
    let rawData = "";
    const sockets = new Set<net.Socket>();

    const server = net.createServer((socket) => {
      sockets.add(socket);
      socket.on("close", () => sockets.delete(socket));

      let buffer = "";
      let inData = false;
      let authStep = 0;

      socket.write("220 localhost ESMTP Mock\r\n");

      socket.on("data", (chunk) => {
        buffer += chunk.toString("utf8");

        if (inData) {
          const endIdx = buffer.indexOf("\r\n.\r\n");
          if (endIdx === -1) return;
          rawData = buffer.slice(0, endIdx);
          buffer = buffer.slice(endIdx + 5);
          inData = false;
          socket.write("250 2.0.0 OK queued\r\n");
        }

        let lineEnd = buffer.indexOf("\n");
        while (lineEnd !== -1) {
          const line = buffer.slice(0, lineEnd).replace(/\r$/, "");
          buffer = buffer.slice(lineEnd + 1);
          commands.push(line);

          if (authStep === 1) {
            authStep = 2;
            socket.write("334 UGFzc3dvcmQ6\r\n");
          } else if (authStep === 2) {
            authStep = 0;
            if (rejectAuth) {
              socket.write("535 5.7.8 Authentication failed\r\n");
            } else {
              socket.write("235 2.7.0 Authentication successful\r\n");
            }
          } else if (/^EHLO\b/i.test(line)) {
            socket.write("250-localhost\r\n250 AUTH LOGIN\r\n");
          } else if (/^AUTH LOGIN$/i.test(line)) {
            authStep = 1;
            socket.write("334 VXNlcm5hbWU6\r\n");
          } else if (/^MAIL FROM:/i.test(line) || /^RCPT TO:/i.test(line)) {
            socket.write("250 2.1.0 OK\r\n");
          } else if (/^DATA$/i.test(line)) {
            inData = true;
            socket.write("354 Start mail input; end with <CRLF>.<CRLF>\r\n");
            const endIdx = buffer.indexOf("\r\n.\r\n");
            if (endIdx !== -1) {
              rawData = buffer.slice(0, endIdx);
              buffer = buffer.slice(endIdx + 5);
              inData = false;
              socket.write("250 2.0.0 OK queued\r\n");
            } else {
              break;
            }
          } else if (/^QUIT$/i.test(line)) {
            socket.write("221 Bye\r\n");
            socket.end();
          } else {
            socket.write("250 OK\r\n");
          }

          lineEnd = buffer.indexOf("\n");
        }
      });
    });

    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (!addr || typeof addr === "string") {
        reject(new Error("No se pudo obtener el puerto del servidor SMTP simulado"));
        return;
      }
      resolve({
        port: addr.port,
        commands,
        get rawData() {
          return rawData;
        },
        close: () =>
          new Promise<void>((resClose) => {
            for (const s of sockets) s.destroy();
            server.close(() => resClose());
          }),
      });
    });
  });
}

function decodeMimeParts(rawMime: string): { text: string; html: string } {
  const boundaryMatch = rawMime.match(/boundary="([^"]+)"/);
  if (!boundaryMatch) {
    throw new Error("MIME sin boundary");
  }
  const parts = rawMime.split(`--${boundaryMatch[1]}`);
  let text = "";
  let html = "";

  for (const part of parts) {
    const sepIdx = part.indexOf("\r\n\r\n");
    if (sepIdx === -1) continue;
    const headers = part.slice(0, sepIdx);
    const body = part.slice(sepIdx + 4).replace(/\r\n/g, "");
    if (headers.includes("text/plain")) {
      text = Buffer.from(body, "base64").toString("utf8");
    } else if (headers.includes("text/html")) {
      html = Buffer.from(body, "base64").toString("utf8");
    }
  }
  return { text, html };
}

describe("notificarCorreoDesarrollo", () => {
  const originalEnv = { ...env };

  beforeEach(() => {
    env.SMTP_HOST = "";
    env.SMTP_PORT = 587;
    env.SMTP_SECURE = false;
    env.SMTP_USER = "";
    env.SMTP_PASS = "";
    env.SMTP_FROM = "";
    env.DESARROLLO_NOTIFY_EMAIL = "aplicaciones@gruposervired.com.co";
    env.APP_DASHBOARD_URL = "";
  });

  afterEach(() => {
    Object.assign(env, originalEnv);
  });

  it("omite el envío sin lanzar error si SMTP_HOST está vacío", async () => {
    const enviado = await notificarCorreoDesarrollo({
      ticket: baseTicket,
      motivo: "Error en SuperFlex",
      enviadoPor: "Técnico Uno",
    });

    expect(enviado).toBe(false);
  });

  it("envía correo por SMTP (EHLO, AUTH LOGIN, MAIL FROM, RCPT TO, DATA, QUIT) con detalle del ticket y escapa HTML", async () => {
    const mockServer = await startMockSmtpServer(false);
    try {
      env.SMTP_HOST = "127.0.0.1";
      env.SMTP_PORT = mockServer.port;
      env.SMTP_SECURE = false;
      env.SMTP_USER = "notificaciones@gruposervired.com.co";
      env.SMTP_PASS = "secreto";
      env.APP_DASHBOARD_URL = "https://soporte.serviredgane.cloud/";

      const enviado = await notificarCorreoDesarrollo({
        ticket: baseTicket,
        motivo: "Se requiere revisión de <backend>",
        enviadoPor: "Carlos Técnico",
      });

      expect(enviado).toBe(true);
      expect(mockServer.commands).toContain("AUTH LOGIN");
      expect(mockServer.commands).toContain(
        Buffer.from("notificaciones@gruposervired.com.co", "utf8").toString("base64")
      );
      expect(mockServer.commands).toContain(Buffer.from("secreto", "utf8").toString("base64"));
      expect(mockServer.commands).toContain("MAIL FROM:<notificaciones@gruposervired.com.co>");
      expect(mockServer.commands).toContain("RCPT TO:<aplicaciones@gruposervired.com.co>");
      expect(mockServer.commands).toContain("DATA");
      expect(mockServer.commands).toContain("QUIT");

      const { text, html } = decodeMimeParts(mockServer.rawData);
      expect(text).toContain("#TK-33445566");
      expect(text).toContain("La Virgen");
      expect(text).toContain("315");
      expect(text).toContain("Ana Gómez");
      expect(text).toContain("Carlos Técnico");
      expect(text).toContain("Se requiere revisión de <backend>");
      expect(text).toContain("https://soporte.serviredgane.cloud/dashboard/tickets?view=technicians");

      expect(html).toContain("#TK-33445566");
      expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
      expect(html).toContain("Se requiere revisión de &lt;backend&gt;");
      expect(html).toContain("https://soporte.serviredgane.cloud/dashboard/tickets?view=technicians");
    } finally {
      await mockServer.close();
    }
  });

  it("devuelve false sin lanzar excepción si el servidor SMTP rechaza el envío", async () => {
    const mockServer = await startMockSmtpServer(true);
    try {
      env.SMTP_HOST = "127.0.0.1";
      env.SMTP_PORT = mockServer.port;
      env.SMTP_SECURE = false;
      env.SMTP_USER = "notificaciones@gruposervired.com.co";
      env.SMTP_PASS = "clave-mala";

      const enviado = await notificarCorreoDesarrollo({
        ticket: baseTicket,
        motivo: "Revisión de API",
        enviadoPor: "Admin",
      });

      expect(enviado).toBe(false);
    } finally {
      await mockServer.close();
    }
  });
});
