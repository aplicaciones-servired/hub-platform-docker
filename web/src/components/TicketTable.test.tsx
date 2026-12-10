import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import TicketTable from "./TicketTable";

const mockTickets = [
  {
    id: "1",
    asunto: "Test Issue",
    categoria: "Test Category",
    solicitante: "John Doe",
    estado: "Abierto",
    createdAt: "2024-01-01",
    fechaCierre: null,
    agente: "Técnico Uno",
  },
  {
    id: "2",
    asunto: "Another Issue",
    categoria: "Another Category",
    solicitante: "Jane Doe",
    estado: "En Proceso",
    createdAt: "2024-01-02",
    fechaCierre: null,
    agente: null,
  },
];

describe("TicketTable", () => {
  it("renders table with tickets", () => {
    render(
      <TicketTable
        tickets={mockTickets}
        onStatusChange={vi.fn()}
        onViewDetail={vi.fn()}
        onAssignAgent={vi.fn()}
      />
    );
    
    expect(screen.getByText("Test Issue")).toBeInTheDocument();
    expect(screen.getByText("Another Issue")).toBeInTheDocument();
    expect(screen.getByText("John Doe")).toBeInTheDocument();
    expect(screen.getByText("Jane Doe")).toBeInTheDocument();
    expect(screen.getByText("Técnico Uno")).toBeInTheDocument();
    expect(screen.getByText("Sin asignar")).toBeInTheDocument();
  });

  it("renders action buttons for each ticket", () => {
    render(
      <TicketTable
        tickets={mockTickets}
        onStatusChange={vi.fn()}
        onViewDetail={vi.fn()}
        onAssignAgent={vi.fn()}
      />
    );
    
    const actionButtons = screen.getAllByRole("button");
    expect(actionButtons.length).toBeGreaterThan(0);
  });

  it("renders empty state when no tickets", () => {
    render(
      <TicketTable
        tickets={[]}
        onStatusChange={vi.fn()}
        onViewDetail={vi.fn()}
        onAssignAgent={vi.fn()}
      />
    );
    
    expect(screen.getByText(/no se encontraron tickets/i)).toBeInTheDocument();
  });

  it("displays correct status badges", () => {
    render(
      <TicketTable
        tickets={mockTickets}
        onStatusChange={vi.fn()}
        onViewDetail={vi.fn()}
        onAssignAgent={vi.fn()}
      />
    );
    
    expect(screen.getByText("Abierto")).toBeInTheDocument();
    expect(screen.getByText("En Proceso")).toBeInTheDocument();
  });

  it("displays ticket IDs", () => {
    render(
      <TicketTable
        tickets={mockTickets}
        onStatusChange={vi.fn()}
        onViewDetail={vi.fn()}
        onAssignAgent={vi.fn()}
      />
    );
    
    expect(screen.getByText("#TK-1")).toBeInTheDocument();
    expect(screen.getByText("#TK-2")).toBeInTheDocument();
  });

  describe("ticket resuelto: Acciones", () => {
    const resuelto = [{ ...mockTickets[0], id: "r1", estado: "Resuelto", agente: "Técnico Uno" }];
    const tecnicos = [
      { id: "t1", nombre: "Técnico Uno", documento: "200" },
      { id: "t2", nombre: "Técnico Dos", documento: "400" },
    ];
    const abrir = (fila: Record<string, unknown>) => {
      render(
        <TicketTable
          tickets={[{ ...resuelto[0], ...fila }]}
          onStatusChange={vi.fn()}
          onViewDetail={vi.fn()}
          onAssignAgent={vi.fn()}
          onReabrir={vi.fn()}
          technicians={tecnicos}
          canAssign
        />
      );
      fireEvent.click(screen.getByText("Acciones"));
    };

    it("no muestra la lista de técnicos; quien puede reabrir ve el aviso y el botón Reabrir", () => {
      abrir({ canReopen: true });
      expect(screen.queryByText("Asignar a un técnico")).not.toBeInTheDocument();
      expect(screen.queryByText("Técnico Dos")).not.toBeInTheDocument();
      expect(screen.getByText(/primero reábrelo/)).toBeInTheDocument();
      expect(screen.getByText("Reabrir ticket")).toBeInTheDocument();
    });

    it("un técnico que no lo resolvió solo ve 'Ver detalle'", () => {
      abrir({ canReopen: false });
      expect(screen.queryByText("Asignar a un técnico")).not.toBeInTheDocument();
      expect(screen.queryByText("Reabrir ticket")).not.toBeInTheDocument();
      expect(screen.queryByText(/primero reábrelo/)).not.toBeInTheDocument();
      expect(screen.getByText(/Ver detalle/)).toBeInTheDocument();
    });

    it("un ticket que no está resuelto sí muestra la lista de técnicos", () => {
      abrir({ estado: "En Proceso", canReopen: false });
      expect(screen.getByText("Asignar a un técnico")).toBeInTheDocument();
      expect(screen.getByText("Técnico Dos")).toBeInTheDocument();
    });
  });
});
