import { describe, it, expect, vi, beforeEach } from "vitest";
import { Request, Response } from "express";
import { createIncident, getIncident, getTechnicians, updateIncident, reabrirIncident } from "./incidents.controller";
import { db } from "../../db";
import { incidents } from "../../db/schema";

vi.mock("../../db", () => ({
  db: {
    select: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    transaction: vi.fn(),
  },
}));

describe("Incidents Controller", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  let jsonMock: ReturnType<typeof vi.fn>;
  let statusMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    jsonMock = vi.fn();
    statusMock = vi.fn().mockReturnValue({ json: jsonMock });
    req = { body: {}, params: {}, user: { userId: "user-123", rol: "user" } as any };
    res = {
      json: jsonMock,
      status: statusMock,
    } as Partial<Response>;
    vi.clearAllMocks();
  });

  describe("createIncident", () => {
    it("should create incident successfully", async () => {
      const insertChain = {
        values: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([{
            id: "incident-id",
            user_id: "user-123",
            nombre: "Test Incident",
            punto_venta: "PV-001",
            descripcion: "Test description",
            urgencia: "media",
            estado: "pendiente",
            created_at: new Date(),
          }]),
        }),
      };
      (db.insert as ReturnType<typeof vi.fn>).mockReturnValue(insertChain);

      const userSelectChain = {
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([{
              id: "user-123",
              nombre: "Test User",
              documento: "123456789",
            }]),
          }),
        }),
      };
      (db.select as ReturnType<typeof vi.fn>).mockReturnValue(userSelectChain);

      req.body = {
        nombre: "Nombre ignorado",
        documento: "Documento ignorado",
        punto_venta: "PV-001",
        descripcion: "Test description",
      };

      await createIncident(req as Request, res as Response);

      expect(statusMock).toHaveBeenCalledWith(201);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          nombre: "Test Incident",
          estado: "pendiente",
        })
      );
    });

    it("un usuario normal con documento en el body: SIEMPRE crea a su nombre (no roba identidad)", async () => {
      const insertChain = {
        values: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([{
            id: "incident-id",
            user_id: "user-123",
            nombre: "Test User",
            estado: "pendiente",
          }]),
        }),
      };
      (db.insert as ReturnType<typeof vi.fn>).mockReturnValue(insertChain);

      const userSelectChain = {
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([{
              id: "user-123",
              nombre: "Test User",
              documento: "123456789",
            }]),
          }),
        }),
      };
      (db.select as ReturnType<typeof vi.fn>).mockReturnValue(userSelectChain);

      // Usuario rol "user" intenta atribuir a otro documento: se ignora
      req.body = {
        documento: "999999999",
        punto_venta: "Punto enviado por el cliente",
        descripcion: "Test description",
      };

      await createIncident(req as Request, res as Response);

      const insertValues = insertChain.values.mock.calls[0][0];
      expect(insertValues.user_id).toBe("user-123");
      expect(insertValues.documento).toBe("123456789");
      expect(insertValues.punto_venta).toBe("Test User");
    });

    it("técnico con código de sucursal: el ticket queda a nombre del punto, asignado a él y En proceso", async () => {
      const insertChain = {
        values: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([{ id: "incident-id", user_id: "punto-1", estado: "en_proceso" }]),
        }),
      };
      (db.insert as ReturnType<typeof vi.fn>).mockReturnValue(insertChain);
      const consulta = (fila: object) => ({
        from: vi.fn().mockReturnValue({ where: vi.fn().mockReturnValue({ limit: vi.fn().mockResolvedValue([fila]) }) }),
      });
      (db.select as ReturnType<typeof vi.fn>)
        .mockReturnValueOnce(consulta({ id: "punto-1", nombre: "315 La Virgen", documento: "2222", rol: "user" }))
        .mockReturnValueOnce(consulta({ id: "tec-1", nombre: "andres" }));
      req.user = { userId: "tec-1", rol: "tecnico" } as any;
      req.body = { documento: "2222", punto_venta: "315 La Virgen", descripcion: "Impresora no imprime" };

      await createIncident(req as Request, res as Response);

      expect(statusMock).toHaveBeenCalledWith(201);
      const v = insertChain.values.mock.calls[0][0];
      expect(v.user_id).toBe("punto-1");
      expect(v.punto_venta).toBe("315 La Virgen");
      expect(v.tecnico_id).toBe("tec-1");
      expect(v.agente).toBe("andres");
      expect(v.estado).toBe("en_proceso");
    });

    it("técnico: no puede abrir tickets a nombre de alguien que no es un punto, ni sin código de sucursal", async () => {
      const consulta = (fila: object) => ({
        from: vi.fn().mockReturnValue({ where: vi.fn().mockReturnValue({ limit: vi.fn().mockResolvedValue([fila]) }) }),
      });
      (db.select as ReturnType<typeof vi.fn>).mockReturnValueOnce(
        consulta({ id: "admin-1", nombre: "Admin", documento: "123456789", rol: "admin" })
      );
      req.user = { userId: "tec-1", rol: "tecnico" } as any;
      req.body = { documento: "123456789", punto_venta: "x", descripcion: "y" };
      await createIncident(req as Request, res as Response);
      expect(statusMock).toHaveBeenCalledWith(404);
      expect(db.insert).not.toHaveBeenCalled();

      req.body = { punto_venta: "x", descripcion: "y" };
      await createIncident(req as Request, res as Response);
      expect(statusMock).toHaveBeenCalledWith(400);
    });

    it("admin con documento en el body: atribuye el ticket al usuario dueño del documento", async () => {
      const insertChain = {
        values: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([{
            id: "incident-id",
            user_id: "target-user",
            nombre: "Target User",
            estado: "pendiente",
          }]),
        }),
      };
      (db.insert as ReturnType<typeof vi.fn>).mockReturnValue(insertChain);

      const targetSelectChain = {
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([{
              id: "target-user",
              nombre: "Target User",
              documento: "999999999",
            }]),
          }),
        }),
      };
      (db.select as ReturnType<typeof vi.fn>).mockReturnValue(targetSelectChain);

      req.user = { userId: "admin-1", rol: "admin" } as any;
      req.body = {
        documento: "999999999",
        punto_venta: "PV-001",
        descripcion: "Ticket para otro usuario",
      };

      await createIncident(req as Request, res as Response);

      expect(statusMock).toHaveBeenCalledWith(201);
      const insertValues = insertChain.values.mock.calls[0][0];
      expect(insertValues.user_id).toBe("target-user");
      expect(insertValues.nombre).toBe("Target User");
      expect(insertValues.documento).toBe("999999999");
    });

    it("admin con documento inexistente: 404", async () => {
      const targetSelectChain = {
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([]),
          }),
        }),
      };
      (db.select as ReturnType<typeof vi.fn>).mockReturnValue(targetSelectChain);

      req.user = { userId: "admin-1", rol: "admin" } as any;
      req.body = {
        documento: "000000000",
        punto_venta: "PV-001",
        descripcion: "Ticket para usuario fantasma",
      };

      await createIncident(req as Request, res as Response);

      expect(statusMock).toHaveBeenCalledWith(404);
      expect(jsonMock).toHaveBeenCalledWith({ error: "No existe un usuario con ese documento" });
    });
  });

  describe("getIncident", () => {
    it("should return 404 if incident not found", async () => {
      const selectChain = {
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([]),
          }),
        }),
      };
      (db.select as ReturnType<typeof vi.fn>).mockReturnValue(selectChain);

      req.params = { id: "incident-id" };

      await getIncident(req as Request, res as Response);

      expect(statusMock).toHaveBeenCalledWith(404);
      expect(jsonMock).toHaveBeenCalledWith({ error: "Incidente no encontrado" });
    });

    it("should return 403 if user tries to access another user's incident", async () => {
      const selectChain = {
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([{
              id: "incident-id",
              user_id: "other-user",
              estado: "pendiente",
            }]),
          }),
        }),
      };
      (db.select as ReturnType<typeof vi.fn>).mockReturnValue(selectChain);

      req.params = { id: "incident-id" };
      req.user = { userId: "user-123", rol: "user" } as any;

      await getIncident(req as Request, res as Response);

      expect(statusMock).toHaveBeenCalledWith(403);
      expect(jsonMock).toHaveBeenCalledWith({ error: "Acceso denegado" });
    });

    it("technician can view an unassigned ticket in the general tickets view", async () => {
      const incidentSelect = {
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([{
              id: "incident-id",
              user_id: "requester",
              tecnico_id: null,
              estado: "pendiente",
              cerrado_por: null,
            }]),
          }),
        }),
      };
      const commentsSelect = {
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            orderBy: vi.fn().mockResolvedValue([]),
          }),
        }),
      };
      (db.select as ReturnType<typeof vi.fn>)
        .mockReturnValueOnce(incidentSelect)
        .mockReturnValueOnce(commentsSelect);
      req.params = { id: "incident-id" };
      req.user = { userId: "technician-1", rol: "tecnico" } as any;

      await getIncident(req as Request, res as Response);

      expect(statusMock).not.toHaveBeenCalled();
      expect(jsonMock).toHaveBeenCalledWith(expect.objectContaining({
        id: "incident-id",
        comments: [],
      }));
    });

    it("should return incident with comments if user has access", async () => {
      const incidentSelect = {
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([{
              id: "incident-id",
              user_id: "user-123",
              estado: "pendiente",
              cerrado_por: null,
            }]),
          }),
        }),
      };

      const commentsSelect = {
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            orderBy: vi.fn().mockResolvedValue([]),
          }),
        }),
      };

      (db.select as ReturnType<typeof vi.fn>)
        .mockReturnValueOnce(incidentSelect)
        .mockReturnValueOnce(commentsSelect);

      req.params = { id: "incident-id" };
      req.user = { userId: "user-123", rol: "user" } as any;

      await getIncident(req as Request, res as Response);

      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          id: "incident-id",
          comments: [],
        })
      );
    });
  });

  describe("updateIncident technician assignment", () => {
    it("admin assigns an active technician by user id", async () => {
      const technicianSelect = {
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([{ id: "tech-1", nombre: "Técnico Uno" }]),
          }),
        }),
      };
      const updateChain = {
        set: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            returning: vi.fn().mockResolvedValue([{ id: "incident-1", tecnico_id: "tech-1", agente: "Técnico Uno" }]),
          }),
        }),
      };
      (db.select as ReturnType<typeof vi.fn>).mockReturnValue(technicianSelect);
      (db.update as ReturnType<typeof vi.fn>).mockReturnValue(updateChain);

      req.user = { userId: "admin-1", rol: "admin" } as any;
      req.params = { id: "incident-1" };
      req.body = { tecnico_id: "tech-1" };

      await updateIncident(req as Request, res as Response);

      expect(statusMock).not.toHaveBeenCalled();
      expect(updateChain.set).toHaveBeenCalledWith(expect.objectContaining({
        tecnico_id: "tech-1",
        agente: "Técnico Uno",
      }));
      expect(jsonMock).toHaveBeenCalledWith(expect.objectContaining({ tecnico_id: "tech-1" }));
    });

    describe("getTechnicians", () => {
      it("returns active technicians for assignment", async () => {
        const technicians = [{ id: "tech-1", documento: "12345", nombre: "Técnico Uno" }];
        const selectChain = {
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              orderBy: vi.fn().mockResolvedValue(technicians),
            }),
          }),
        };
        (db.select as ReturnType<typeof vi.fn>).mockReturnValue(selectChain);

        await getTechnicians(req as Request, res as Response);

        expect(jsonMock).toHaveBeenCalledWith(technicians);
      });
    });

    it("technician can change assignments", async () => {
      const technicianSelect = {
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([{ id: "tech-2", nombre: "Técnico Dos" }]),
          }),
        }),
      };
      const updateChain = {
        set: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            returning: vi.fn().mockResolvedValue([{ id: "incident-1", tecnico_id: "tech-2", agente: "Técnico Dos" }]),
          }),
        }),
      };
      (db.select as ReturnType<typeof vi.fn>).mockReturnValue(technicianSelect);
      (db.update as ReturnType<typeof vi.fn>).mockReturnValue(updateChain);

      req.user = { userId: "tech-1", rol: "tecnico" } as any;
      req.params = { id: "incident-1" };
      req.body = { tecnico_id: "tech-2" };

      await updateIncident(req as Request, res as Response);

      expect(statusMock).not.toHaveBeenCalled();
      expect(updateChain.set).toHaveBeenCalledWith(expect.objectContaining({
        tecnico_id: "tech-2",
        agente: "Técnico Dos",
      }));
    });

        it("technician cannot change the status of a ticket assigned to someone else", async () => {
      const selectChain = {
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([{ tecnico_id: "tech-2" }]),
          }),
        }),
      };
      (db.select as ReturnType<typeof vi.fn>).mockReturnValue(selectChain);

      req.user = { userId: "tech-1", rol: "tecnico" } as any;
      req.params = { id: "incident-1" };
      req.body = { estado: "en_proceso" };

      await updateIncident(req as Request, res as Response);

      expect(statusMock).toHaveBeenCalledWith(403);
      expect(db.update).not.toHaveBeenCalled();
    });
    
    describe("estado al asignar o quitar el técnico", () => {
      const preparar = (estadoActual: string) => {
        const selectChain = {
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue([
                { id: "tech-2", nombre: "Técnico Dos", tecnico_id: null, estado: estadoActual },
              ]),
            }),
          }),
        };
        const setMock = vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            returning: vi.fn().mockResolvedValue([{ id: "incident-1" }]),
          }),
        });
        (db.select as ReturnType<typeof vi.fn>).mockReturnValue(selectChain);
        (db.update as ReturnType<typeof vi.fn>).mockReturnValue({ set: setMock });
        (db.insert as ReturnType<typeof vi.fn>).mockReturnValue({ values: vi.fn().mockResolvedValue([]) });
        req.user = { userId: "admin-1", rol: "admin" } as any;
        req.params = { id: "incident-1" };
        return setMock;
      };

      it("un ticket Abierto pasa a En proceso al asignarle técnico", async () => {
        const setMock = preparar("abierto");
        req.body = { tecnico_id: "tech-2" };
        await updateIncident(req as Request, res as Response);
        expect(setMock).toHaveBeenCalledWith(expect.objectContaining({ estado: "en_proceso", tecnico_id: "tech-2" }));
      });

      it("un ticket Pendiente sigue Pendiente al asignarle técnico", async () => {
        const setMock = preparar("pendiente");
        req.body = { tecnico_id: "tech-2" };
        await updateIncident(req as Request, res as Response);
        expect(setMock.mock.calls[0][0]).not.toHaveProperty("estado");
      });

      it("un ticket Resuelto no se asigna ni se le quita el técnico (400): primero hay que reabrirlo", async () => {
        for (const tecnico_id of ["tech-2", null]) {
          const setMock = preparar("resuelto");
          req.body = { tecnico_id };
          statusMock.mockClear();
          await updateIncident(req as Request, res as Response);
          expect(statusMock).toHaveBeenCalledWith(400);
          expect(setMock).not.toHaveBeenCalled();
        }
      });

      it("al quitar el técnico el ticket vuelve a Abierto", async () => {
        const setMock = preparar("en_proceso");
        req.body = { tecnico_id: null };
        await updateIncident(req as Request, res as Response);
        expect(setMock).toHaveBeenCalledWith(expect.objectContaining({ estado: "abierto", tecnico_id: null }));
      });
    });

    it("records the assignment in the history", async () => {
      const selectChain = {
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockResolvedValue([{ id: "tech-2", nombre: "Técnico Dos", tecnico_id: "tech-1" }]),
          }),
        }),
      };
      const updateChain = {
        set: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            returning: vi.fn().mockResolvedValue([{ id: "incident-1", tecnico_id: "tech-2", agente: "Técnico Dos" }]),
          }),
        }),
      };
      const historyInsertChain = { values: vi.fn().mockResolvedValue([]) };
      (db.select as ReturnType<typeof vi.fn>).mockReturnValue(selectChain);
      (db.update as ReturnType<typeof vi.fn>).mockReturnValue(updateChain);
      (db.insert as ReturnType<typeof vi.fn>).mockReturnValue(historyInsertChain);

      req.user = { userId: "admin-1", rol: "admin" } as any;
      req.params = { id: "incident-1" };
      req.body = { tecnico_id: "tech-2" };

      await updateIncident(req as Request, res as Response);

      expect(historyInsertChain.values).toHaveBeenCalledWith(expect.objectContaining({
        incident_id: "incident-1",
        de_usuario_id: "tech-1",
        a_usuario_id: "tech-2",
        asignado_por_id: "admin-1",
        tipo: "asignacion",
      }));
    });
  });

  describe("reabrirIncident", () => {
    // ticket: lo que devuelve la consulta del ticket; luego se consulta el nombre de quien reabre
    const preparar = (ticket: unknown) => {
      const limit = vi.fn().mockResolvedValueOnce(ticket ? [ticket] : []).mockResolvedValueOnce([{ nombre: "Quien Reabre" }]);
      (db.select as ReturnType<typeof vi.fn>).mockReturnValue({
        from: vi.fn().mockReturnValue({ where: vi.fn().mockReturnValue({ limit }) }),
      });
      const setMock = vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({ returning: vi.fn().mockResolvedValue([{ id: "incident-1", estado: "en_proceso" }]) }),
      });
      const valuesMock = vi.fn().mockResolvedValue([]);
      const tx = { update: vi.fn().mockReturnValue({ set: setMock }), insert: vi.fn().mockReturnValue({ values: valuesMock }) };
      (db.transaction as ReturnType<typeof vi.fn>).mockImplementation(async (fn: (t: unknown) => unknown) => fn(tx));
      req.params = { id: "incident-1" };
      return { setMock, valuesMock };
    };

    it("el admin reabre cualquier ticket resuelto: pasa a En proceso y conserva la solución", async () => {
      const { setMock, valuesMock } = preparar({ estado: "resuelto", cerrado_por: "tech-1" });
      req.user = { userId: "admin-1", rol: "admin" } as any;
      await reabrirIncident(req as Request, res as Response);
      expect(setMock).toHaveBeenCalledWith(expect.objectContaining({ estado: "en_proceso", cerrado_por: null, fecha_cierre: null }));
      expect(setMock.mock.calls[0][0]).not.toHaveProperty("solucion");
      expect(setMock.mock.calls[0][0]).not.toHaveProperty("tecnico_id");
      expect(valuesMock).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ tipo: "aviso" })]));
      expect(jsonMock).toHaveBeenCalledWith(expect.objectContaining({ estado: "en_proceso" }));
    });

    it("quien lo resolvió (técnico o desarrollador) lo puede reabrir", async () => {
      const { setMock } = preparar({ estado: "resuelto", cerrado_por: "dev-1" });
      req.user = { userId: "dev-1", rol: "desarrollador" } as any;
      await reabrirIncident(req as Request, res as Response);
      expect(setMock).toHaveBeenCalled();
      expect(statusMock).not.toHaveBeenCalled();
    });

    it("otro técnico no lo puede reabrir (403)", async () => {
      const { setMock } = preparar({ estado: "resuelto", cerrado_por: "tech-1" });
      req.user = { userId: "tech-2", rol: "tecnico" } as any;
      await reabrirIncident(req as Request, res as Response);
      expect(statusMock).toHaveBeenCalledWith(403);
      expect(setMock).not.toHaveBeenCalled();
    });

    it("un ticket que no está resuelto no se reabre (400)", async () => {
      const { setMock } = preparar({ estado: "en_proceso", cerrado_por: null });
      req.user = { userId: "admin-1", rol: "admin" } as any;
      await reabrirIncident(req as Request, res as Response);
      expect(statusMock).toHaveBeenCalledWith(400);
      expect(setMock).not.toHaveBeenCalled();
    });
  });
});
