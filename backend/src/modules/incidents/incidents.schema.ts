import { z } from "zod";

// Tipos de incidente válidos. Deben coincidir con los códigos de
// mobile/src/constants/categorias.ts y web/src/lib/categorias.ts
// Los códigos NO se cambian nunca (están guardados en los tickets); el grupo sí se puede mover.
export const CATEGORIAS_INCIDENTE = [
  // Programas
  "aplicativos",
  "bloqueo_usuario",
  "otro",
  // Equipos o instalaciones
  "instalacion_equipo",
  "cambio_hardware",
  "traslado_corresponsal",
  "danos_fisicos",
  "mantenimiento_preventivo",
  "impresoras_pda",
  "otro_fisico",
  // Infraestructura
  "internet_vpn",
  "problemas_red",
  "problemas_comunicacion",
  "soporte_telecomunicaciones",
  "energia",
  "baterias",
  "mto_radios_cctv",
  "entrega_videos_cctv",
  "revision_grabacion",
  "otro_infraestructura",
] as const;


// Tipos de cada grupo, para filtrar en el panel por grupo completo
// (tecnologico = Programas, fisico = Equipos o instalaciones)
export const GRUPOS_CATEGORIA = {
  tecnologico: ["aplicativos", "bloqueo_usuario", "otro"],
  fisico: [
    "instalacion_equipo",
    "cambio_hardware",
    "traslado_corresponsal",
    "danos_fisicos",
    "mantenimiento_preventivo",
    "impresoras_pda",
    "otro_fisico",
  ],
  infraestructura: [
    "internet_vpn",
    "problemas_red",
    "problemas_comunicacion",
    "soporte_telecomunicaciones",
    "energia",
    "baterias",
    "mto_radios_cctv",
    "entrega_videos_cctv",
    "revision_grabacion",
    "otro_infraestructura",
  ],
} as const;

export const uuidParamsSchema = z.object({ id: z.string().uuid("ID inválido") });

export const createIncidentSchema = z.object({
  punto_venta: z.string().min(1, "El punto de venta es requerido").max(150),
  telefono: z.string().regex(/^\d{6,20}$/, "El teléfono debe tener entre 6 y 20 dígitos").or(z.literal("")).optional().default(""),
  descripcion: z.string().min(1, "La descripción es requerida").max(2000),
  urgencia: z.enum(["baja", "media", "alta"]).default("media"),
    categoria: z.enum(CATEGORIAS_INCIDENTE).optional(),
  // Solo admins: atribuir el ticket a otro usuario por documento
    reportante_nombre: z.string().trim().min(3, "El nombre debe tener al menos 3 letras").max(100).optional(),
  reportante_cedula: z.string().trim().regex(/^\d{6,10}$/, "La cédula debe tener entre 6 y 10 números").optional(),
    imagenes: z
    .array(z.string().regex(/^incidentes\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.(jpg|png|webp)$/, "Foto inválida"))
    .max(3, "Máximo 3 fotos por reporte")
    .optional(),
  
  documento: z.string().max(20).optional(),
});

export const updateIncidentSchema = z.object({
  estado: z.enum(["pendiente", "en_proceso", "resuelto"]).optional(),
  agente: z.string().min(1, "El técnico no puede estar vacío").max(100).optional(),
  tecnico_id: z.string().uuid().nullable().optional(),
  solucion: z.string().max(5000).optional(),
  // Fotos de la solución (máximo 3), se mandan al resolver
  solucion_imagenes: z.array(z.string().regex(/^incidentes\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.(jpg|png|webp)$/, "Foto inválida")).max(3, "Máximo 3 fotos en la solución").optional(),
  imagen_url: z
    .string()
    .max(500)
    .refine(
      (v) => v === "" || v.startsWith("/uploads/") || /^https?:\/\//.test(v),
      "imagen_url debe ser una URL http(s) o una ruta /uploads/"
    )
    .optional(),
    comentario: z.string().optional(),
});

export const commentSchema = z.object({
  texto: z.string().min(1, "El comentario es requerido").max(5000),
});


// Chat de seguimiento: un mensaje puede tener texto, fotos (máximo 3) o ambos
export const mensajeSchema = z.object({
  texto: z.string().trim().max(5000, "El mensaje no puede superar 5000 caracteres").optional().default(""),
  imagenes: z
    .array(z.string().regex(/^incidentes\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.(jpg|png|webp)$/, "Foto inválida"))
    .max(3, "Máximo 3 fotos por mensaje")
    .optional(),
  interno: z.boolean().optional().default(false),
  requiere_respuesta: z.boolean().optional().default(false),
});

// Área de Desarrollo: motivo al enviar o devolver un ticket
export const motivoDesarrolloSchema = z.object({
  motivo: z.string().trim().min(3, "Escribe el motivo").max(1000),
});

// Área de Desarrollo: al devolver se elige el técnico que lo recibe
export const devolverDesarrolloSchema = motivoDesarrolloSchema.extend({
  tecnico_id: z.string().uuid("Elige el técnico que recibe el ticket"),
});

// Área de Desarrollo: cómo se resolvió
export const solucionDesarrolloSchema = z.object({
  solucion: z.string().trim().min(3, "Escribe cómo se resolvió").max(5000),
  solucion_imagenes: z.array(z.string().regex(/^incidentes\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.(jpg|png|webp)$/, "Foto inválida")).max(3, "Máximo 3 fotos en la solución").optional(),
});


// Filtros de la tabla de tickets. Los usan la lista y la exportación a Excel,
// así el Excel siempre trae lo mismo que se ve en pantalla.
const filtrosTickets = {
  search: z.string().max(100).optional(),
  assignedOnly: z.enum(["true", "false"]).optional().transform((value) => value === "true"),
  estado: z.enum(["abierto", "pendiente", "en_proceso", "resuelto"]).optional(),
  categoria: z.enum(CATEGORIAS_INCIDENTE).optional(),
  grupo: z.enum(["fisico", "tecnologico", "infraestructura"]).optional(),
  // "sin_asignar", "area_desarrollo", "devueltos" o el id de un técnico
  asignado: z
    .union([z.literal("sin_asignar"), z.literal("area_desarrollo"), z.literal("devueltos"), z.string().uuid()])
    .optional(),
  // Tickets que tomó un desarrollador en particular (filtro del admin)
  desarrollador: z.string().uuid().optional(),
  // Área de Desarrollo: solo los que ningún desarrollador ha tomado
  sueltos: z.enum(["true", "false"]).optional().transform((value) => value === "true"),
  // Seguimiento de técnicos: solo los tickets de ruta (se resuelven en persona)
  ruta: z.enum(["true", "false"]).optional().transform((value) => value === "true"),
  // Área de Desarrollo: filtrar por tickets que pasaron por el área (útil para desarrollador con acceso total)
  soloDesarrollo: z.enum(["true", "false"]).optional().transform((value) => value === "true"),
  start: z
    .string()
    .optional()
    .refine((val) => !val || !isNaN(Date.parse(val)), "start debe ser una fecha válida"),
  end: z
    .string()
    .optional()
    .refine((val) => !val || !isNaN(Date.parse(val)), "end debe ser una fecha válida"),
};


export const listIncidentsQuerySchema = {
  query: z.object({
    page: z
      .string()
      .optional()
      .default("1")
      .transform(Number)
      .pipe(z.number().int().min(1)),
    limit: z
      .string()
      .optional()
      .default("20")
      .transform(Number)
      .pipe(z.number().int().min(1).max(100)),
    urgencia: z.enum(["baja", "media", "alta"]).optional(),
    ...filtrosTickets,
  }),
};

export const exportQuerySchema = {
  query: z.object({
    page: z
      .string()
      .optional()
      .default("1")
      .transform(Number)
      .pipe(z.number().int().min(1)),
    limit: z
      .string()
      .optional()
      .default("1000")
      .transform(Number)
      .pipe(z.number().int().min(1).max(2000)),
    ...filtrosTickets,
  }),
};

export const statsQuerySchema = {
  query: z.object({
    start: z
      .string()
      .optional()
      .refine((val) => !val || !isNaN(Date.parse(val)), "start debe ser una fecha válida"),
    end: z
      .string()
      .optional()
      .refine((val) => !val || !isNaN(Date.parse(val)), "end debe ser una fecha válida"),
    agente: z.string().max(100).optional(),
  }),
};