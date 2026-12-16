import net from "node:net";
import tls from "node:tls";
import { randomUUID } from "node:crypto";
import { env } from "../config/env";
import { logger } from "./logger";

export interface DatosCorreoDesarrollo {
  ticket: {
    id: string;
    documento: string;
    nombre: string;
    reportante_nombre?: string | null;
    reportante_cedula?: string | null;
    telefono?: string | null;
    punto_venta: string;
    categoria?: string | null;
    descripcion: string;
    created_at?: Date | string | null;
  };
  motivo: string;
  enviadoPor: string;
}

export interface SmtpMailOptions {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  pass?: string;
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  timeoutMs?: number;
}

const CATEGORIA_LABELS: Record<string, string> = {
  aplicativos: "Aplicativos (SIS, SuperFlex, Bnet...)",
  bloqueo_usuario: "Bloqueo de usuario / activación",
  otro: "Otro (programas)",
  instalacion_equipo: "Instalación y desinstalación de equipo",
  cambio_hardware: "Cambio de hardware",
  traslado_corresponsal: "Traslado de corresponsales",
  danos_fisicos: "Daños físicos",
  mantenimiento_preventivo: "Mantenimiento preventivo de equipos",
  impresoras_pda: "Soporte PDA / impresoras",
  otro_fisico: "Otro (equipos o instalaciones)",
  internet_vpn: "Internet / VPN",
  problemas_red: "Problemas de red",
  problemas_comunicacion: "Problemas de comunicación",
  soporte_telecomunicaciones: "Soporte de telecomunicaciones",
  energia: "Energía",
  baterias: "Baterías",
  mto_radios_cctv: "Mantenimiento de radios y CCTV",
  entrega_videos_cctv: "Entrega de videos CCTV",
  revision_grabacion: "Revisión de grabación",
  otro_infraestructura: "Otro (infraestructura)",
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatCategoria(categoria?: string | null): string {
  if (!categoria) return "Sin categoría";
  return CATEGORIA_LABELS[categoria] || categoria;
}

function formatFechaCo(fecha?: Date | string | null): string {
  if (!fecha) return "No disponible";
  const date = fecha instanceof Date ? fecha : new Date(fecha);
  if (Number.isNaN(date.getTime())) return "No disponible";
  return date.toLocaleString("es-CO", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getTicketsDesarrolloUrl(): string {
  const base =
    env.APP_DASHBOARD_URL ||
    (env.CORS_ORIGIN || "")
      .split(",")
      .map((s) => s.trim())
      .find((s) => /^https?:\/\//i.test(s)) ||
    "";
  if (!base) return "";
  return `${base.replace(/\/+$/, "")}/dashboard/tickets?view=technicians`;
}

export function buildDesarrolloEmail(datos: DatosCorreoDesarrollo): {
  subject: string;
  text: string;
  html: string;
} {
  const { ticket, motivo, enviadoPor } = datos;
  const shortId = ticket.id.replace(/-/g, "").slice(-8).toUpperCase();
  const ticketCode = `#TK-${shortId}`;
  const solicitante = ticket.reportante_nombre || ticket.nombre || "No registrado";
  const cedula = ticket.reportante_cedula || "No registrada";
  const telefono = ticket.telefono || "No registrado";
  const categoriaLabel = formatCategoria(ticket.categoria);
  const fechaCreacion = formatFechaCo(ticket.created_at);
  const fechaAsignacion = formatFechaCo(new Date());
  const panelUrl = getTicketsDesarrolloUrl();

  const subject = `[HUB Soporte] Ticket ${ticketCode} asignado al Área de Desarrollo`;

  const textLines = [
    `Se ha asignado un nuevo ticket al Área de Desarrollo (${ticketCode}).`,
    "",
    `Ticket: ${ticketCode} (${ticket.id})`,
    `Punto de Venta: ${ticket.punto_venta}`,
    `Código del punto: ${ticket.documento}`,
    `Solicitante: ${solicitante}`,
    `Cédula del solicitante: ${cedula}`,
    `Teléfono: ${telefono}`,
    `Tipo de problema: ${categoriaLabel}`,
    `Enviado por: ${enviadoPor}`,
    `Fecha de creación: ${fechaCreacion}`,
    `Fecha de asignación: ${fechaAsignacion}`,
    "",
    `Motivo del escalamiento:`,
    motivo,
    "",
    `Descripción del problema:`,
    ticket.descripcion,
  ];
  if (panelUrl) {
    textLines.push("", `Ver en el panel: ${panelUrl}`);
  }

  const rows: [string, string][] = [
    ["Ticket", `${ticketCode} (${ticket.id})`],
    ["Punto de Venta", ticket.punto_venta],
    ["Código del punto", ticket.documento],
    ["Solicitante", solicitante],
    ["Cédula del solicitante", cedula],
    ["Teléfono", telefono],
    ["Tipo de problema", categoriaLabel],
    ["Enviado por", enviadoPor],
    ["Fecha de creación", fechaCreacion],
    ["Fecha de asignación", fechaAsignacion],
  ];

  const rowsHtml = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:8px 12px;border-bottom:1px solid #E5E7EB;font-weight:600;color:#374151;width:190px;">${escapeHtml(label)}</td><td style="padding:8px 12px;border-bottom:1px solid #E5E7EB;color:#111827;">${escapeHtml(value)}</td></tr>`
    )
    .join("");

  const linkHtml = panelUrl
    ? `<p style="margin-top:20px;"><a href="${escapeHtml(panelUrl)}" style="display:inline-block;padding:10px 18px;background:#25207E;color:#FFFFFF;text-decoration:none;border-radius:8px;font-weight:600;">Abrir Tickets de Desarrollo</a></p>`
    : "";

  const html = `
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:640px;margin:0 auto;color:#111827;background:#F9FAFB;padding:24px;border-radius:12px;">
      <div style="background:#25207E;color:#FFFFFF;padding:16px 20px;border-radius:10px 10px 0 0;">
        <h2 style="margin:0;font-size:18px;">Nuevo ticket asignado al Área de Desarrollo</h2>
        <p style="margin:4px 0 0;font-size:13px;opacity:0.9;">Ticket ${escapeHtml(ticketCode)}</p>
      </div>
      <div style="background:#FFFFFF;padding:20px;border:1px solid #E5E7EB;border-top:none;border-radius:0 0 10px 10px;">
        <table style="width:100%;border-collapse:collapse;font-size:14px;">
          ${rowsHtml}
        </table>
        <div style="margin-top:16px;padding:12px 14px;background:#FEF3C7;border-left:4px solid #D97706;border-radius:6px;">
          <p style="margin:0 0 4px;font-size:12px;font-weight:700;color:#92400E;text-transform:uppercase;">Motivo del escalamiento</p>
          <p style="margin:0;font-size:14px;color:#78350F;white-space:pre-wrap;">${escapeHtml(motivo)}</p>
        </div>
        <div style="margin-top:14px;padding:12px 14px;background:#F3F4F6;border-radius:6px;">
          <p style="margin:0 0 4px;font-size:12px;font-weight:700;color:#374151;text-transform:uppercase;">Descripción del problema</p>
          <p style="margin:0;font-size:14px;color:#1F2937;white-space:pre-wrap;">${escapeHtml(ticket.descripcion)}</p>
        </div>
        ${linkHtml}
      </div>
    </div>
  `;

  return {
    subject,
    text: textLines.join("\n"),
    html,
  };
}

function assertSafeHeader(name: string, value: string): string {
  if (/[\r\n]/.test(value)) {
    throw new Error(`Header SMTP inválido en ${name}`);
  }
  return value.trim();
}

function encodeBase64Wrapped(input: string): string {
  const b64 = Buffer.from(input, "utf8").toString("base64");
  return b64.match(/.{1,76}/g)?.join("\r\n") ?? "";
}

function encodeSubjectUtf8(subject: string): string {
  const clean = assertSafeHeader("Subject", subject);
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  return `=?UTF-8?B?${Buffer.from(clean, "utf8").toString("base64")}?=`;
}

function extractEmailAddress(value: string): string {
  const clean = assertSafeHeader("Address", value);
  const bracketMatch = clean.match(/<([^<>]+)>/);
  const addr = (bracketMatch ? bracketMatch[1] : clean).trim();
  if (!addr || /[\r\n<>\s]/.test(addr) || !addr.includes("@")) {
    throw new Error(`Dirección de correo inválida: ${value}`);
  }
  return addr;
}

function parseRecipients(to: string): string[] {
  const list = to
    .split(/[;,]/)
    .map((item) => item.trim())
    .filter(Boolean);
  if (list.length === 0) {
    throw new Error("No hay destinatarios configurados para el correo");
  }
  return list.map(extractEmailAddress);
}

export function buildMimeMessage(params: {
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
}): string {
  const from = assertSafeHeader("From", params.from);
  const to = assertSafeHeader("To", params.to);
  const fromAddr = extractEmailAddress(from);
  const domain = fromAddr.split("@")[1] || "localhost";
  const boundary = `----=_HubSoporte_${randomUUID().replace(/-/g, "")}`;
  const messageId = `<${randomUUID()}@${domain}>`;

  const headers = [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: ${encodeSubjectUtf8(params.subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: ${messageId}`,
    `MIME-Version: 1.0`,
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ];

  const body = [
    `--${boundary}`,
    `Content-Type: text/plain; charset=UTF-8`,
    `Content-Transfer-Encoding: base64`,
    ``,
    encodeBase64Wrapped(params.text),
    `--${boundary}`,
    `Content-Type: text/html; charset=UTF-8`,
    `Content-Transfer-Encoding: base64`,
    ``,
    encodeBase64Wrapped(params.html),
    `--${boundary}--`,
    ``,
  ];

  return `${headers.join("\r\n")}\r\n\r\n${body.join("\r\n")}`;
}

function dotStuff(mime: string): string {
  const normalized = mime.replace(/\r?\n/g, "\r\n").replace(/\r\n$/, "");
  return normalized.replace(/(^|\r\n)\./g, "$1..");
}

interface SmtpResponse {
  code: number;
  lines: string[];
}

class SmtpSocketSession {
  private socket: net.Socket | tls.TLSSocket;
  private readonly timeoutMs: number;
  private buffer = "";
  private waiter: ((resp: SmtpResponse) => void) | null = null;
  private rejecter: ((err: Error) => void) | null = null;
  private queued: SmtpResponse[] = [];
  private closedError: Error | null = null;

  constructor(socket: net.Socket | tls.TLSSocket, timeoutMs: number) {
    this.socket = socket;
    this.timeoutMs = timeoutMs;
    this.attachListeners(socket);
  }

  private onData = (chunk: Buffer) => {
    this.buffer += chunk.toString("utf8");
    this.consumeLines();
  };

  private onError = (err: Error) => {
    this.fail(err);
  };

  private onTimeout = () => {
    const err = new Error("Tiempo de espera agotado en conexión SMTP");
    this.socket.destroy(err);
    this.fail(err);
  };

  private onClose = () => {
    if (!this.closedError) {
      this.fail(new Error("La conexión SMTP se cerró inesperadamente"));
    }
  };

  private attachListeners(sock: net.Socket | tls.TLSSocket) {
    sock.setTimeout(this.timeoutMs);
    sock.on("data", this.onData);
    sock.on("error", this.onError);
    sock.on("timeout", this.onTimeout);
    sock.on("close", this.onClose);
  }

  private detachListeners(sock: net.Socket | tls.TLSSocket) {
    sock.off("data", this.onData);
    sock.off("error", this.onError);
    sock.off("timeout", this.onTimeout);
    sock.off("close", this.onClose);
  }

  private fail(err: Error) {
    this.closedError = err;
    if (this.rejecter) {
      const reject = this.rejecter;
      this.waiter = null;
      this.rejecter = null;
      reject(err);
    }
  }

  private pendingLines: string[] = [];

  private consumeLines() {
    let idx = this.buffer.indexOf("\n");
    while (idx !== -1) {
      const rawLine = this.buffer.slice(0, idx).replace(/\r$/, "");
      this.buffer = this.buffer.slice(idx + 1);

      if (rawLine.length > 0) {
        this.pendingLines.push(rawLine);
        const match = rawLine.match(/^(\d{3})([ -])/);
        if (match && match[2] === " ") {
          const resp: SmtpResponse = {
            code: Number(match[1]),
            lines: this.pendingLines,
          };
          this.pendingLines = [];
          if (this.waiter) {
            const resolve = this.waiter;
            this.waiter = null;
            this.rejecter = null;
            resolve(resp);
          } else {
            this.queued.push(resp);
          }
        }
      }
      idx = this.buffer.indexOf("\n");
    }
  }

  readResponse(): Promise<SmtpResponse> {
    if (this.queued.length > 0) {
      return Promise.resolve(this.queued.shift()!);
    }
    if (this.closedError) {
      return Promise.reject(this.closedError);
    }
    return new Promise<SmtpResponse>((resolve, reject) => {
      this.waiter = resolve;
      this.rejecter = reject;
    });
  }

  async sendCommand(command: string, expectedCodes: number[]): Promise<SmtpResponse> {
    this.socket.write(`${command}\r\n`);
    const resp = await this.readResponse();
    if (!expectedCodes.includes(resp.code)) {
      throw new Error(`SMTP error (${resp.code}): ${resp.lines.join(" | ")}`);
    }
    return resp;
  }

  async sendDataPayload(mime: string, expectedCodes: number[]): Promise<SmtpResponse> {
    const stuffed = dotStuff(mime);
    this.socket.write(`${stuffed}\r\n.\r\n`);
    const resp = await this.readResponse();
    if (!expectedCodes.includes(resp.code)) {
      throw new Error(`SMTP DATA error (${resp.code}): ${resp.lines.join(" | ")}`);
    }
    return resp;
  }

  async upgradeToTls(servername: string): Promise<void> {
    const plainSocket = this.socket;
    this.detachListeners(plainSocket);
    this.buffer = "";
    this.pendingLines = [];
    this.queued = [];

    const tlsSocket = await new Promise<tls.TLSSocket>((resolve, reject) => {
      const upgraded = tls.connect({
        socket: plainSocket,
        servername,
      });
      const onError = (err: Error) => {
        upgraded.destroy();
        reject(err);
      };
      upgraded.once("error", onError);
      upgraded.once("secureConnect", () => {
        upgraded.off("error", onError);
        resolve(upgraded);
      });
    });

    this.socket = tlsSocket;
    this.attachListeners(tlsSocket);
  }

  close() {
    this.closedError = new Error("Sesión SMTP cerrada");
    this.detachListeners(this.socket);
    if (!this.socket.destroyed) {
      this.socket.end();
      this.socket.destroy();
    }
  }
}

async function connectSocket(options: {
  host: string;
  port: number;
  secure: boolean;
  timeoutMs: number;
}): Promise<net.Socket | tls.TLSSocket> {
  return new Promise((resolve, reject) => {
    const sock = options.secure
      ? tls.connect({ host: options.host, port: options.port, servername: options.host })
      : net.createConnection({ host: options.host, port: options.port });

    const readyEvent = options.secure ? "secureConnect" : "connect";
    const onTimeout = () => {
      sock.destroy();
      reject(new Error(`Timeout conectando a SMTP ${options.host}:${options.port}`));
    };
    const onError = (err: Error) => {
      sock.destroy();
      reject(err);
    };

    sock.setTimeout(options.timeoutMs);
    sock.once("timeout", onTimeout);
    sock.once("error", onError);
    sock.once(readyEvent, () => {
      sock.off("timeout", onTimeout);
      sock.off("error", onError);
      resolve(sock);
    });
  });
}

function hasCapability(lines: string[], keyword: string): string | undefined {
  const upper = keyword.toUpperCase();
  return lines.find((line) => line.slice(4).toUpperCase().startsWith(upper));
}

export async function sendSmtpMail(options: SmtpMailOptions): Promise<void> {
  const timeoutMs = options.timeoutMs ?? 10000;
  const fromAddr = extractEmailAddress(options.from);
  const recipients = parseRecipients(options.to);
  const ehloDomain = (fromAddr.split("@")[1] || "localhost").replace(/[^A-Za-z0-9.-]/g, "") || "localhost";
  const mime = buildMimeMessage({
    from: options.from,
    to: options.to,
    subject: options.subject,
    text: options.text,
    html: options.html,
  });

  const socket = await connectSocket({
    host: options.host,
    port: options.port,
    secure: options.secure,
    timeoutMs,
  });

  const session = new SmtpSocketSession(socket, timeoutMs);

  try {
    const greeting = await session.readResponse();
    if (greeting.code !== 220) {
      throw new Error(`SMTP greeting inesperado (${greeting.code}): ${greeting.lines.join(" | ")}`);
    }

    let ehlo = await session.sendCommand(`EHLO ${ehloDomain}`, [250]);

    if (!options.secure && hasCapability(ehlo.lines, "STARTTLS")) {
      await session.sendCommand("STARTTLS", [220]);
      await session.upgradeToTls(options.host);
      ehlo = await session.sendCommand(`EHLO ${ehloDomain}`, [250]);
    }

    if (options.user) {
      const authLine = hasCapability(ehlo.lines, "AUTH") || "";
      const supportsPlain = /\bPLAIN\b/i.test(authLine);

      if (supportsPlain) {
        const token = Buffer.from(`\0${options.user}\0${options.pass ?? ""}`, "utf8").toString("base64");
        await session.sendCommand(`AUTH PLAIN ${token}`, [235]);
      } else {
        await session.sendCommand("AUTH LOGIN", [334]);
        await session.sendCommand(Buffer.from(options.user, "utf8").toString("base64"), [334]);
        await session.sendCommand(Buffer.from(options.pass ?? "", "utf8").toString("base64"), [235]);
      }
    }

    await session.sendCommand(`MAIL FROM:<${fromAddr}>`, [250]);
    for (const rcpt of recipients) {
      await session.sendCommand(`RCPT TO:<${rcpt}>`, [250, 251]);
    }

    await session.sendCommand("DATA", [354]);
    await session.sendDataPayload(mime, [250]);

    await session.sendCommand("QUIT", [221]).catch(() => {});
  } finally {
    session.close();
  }
}

/**
 * Envía un correo al Área de Desarrollo con el detalle del ticket recién asignado.
 * Nunca lanza excepciones: si SMTP no está configurado o falla, registra el evento y devuelve false.
 */
export async function notificarCorreoDesarrollo(
  datos: DatosCorreoDesarrollo
): Promise<boolean> {
  const { ticket } = datos;

  if (!env.SMTP_HOST || !env.DESARROLLO_NOTIFY_EMAIL) {
    logger.warn(
      "SMTP no configurado: se omite envío de correo al Área de Desarrollo",
      { ticketId: ticket.id }
    );
    return false;
  }

  const { subject, text, html } = buildDesarrolloEmail(datos);
  const from = env.SMTP_FROM || env.SMTP_USER || "soporte@gruposervired.com.co";
  const to = env.DESARROLLO_NOTIFY_EMAIL;

  try {
    await sendSmtpMail({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      user: env.SMTP_USER || undefined,
      pass: env.SMTP_PASS || undefined,
      from,
      to,
      subject,
      text,
      html,
    });
    logger.info("Correo de notificación enviado al Área de Desarrollo", {
      ticketId: ticket.id,
      to,
    });
    return true;
  } catch (error) {
    logger.error("Error enviando correo al Área de Desarrollo", {
      ticketId: ticket.id,
      error: (error as Error).message,
    });
    return false;
  }
}
