import { describe, it, expect } from "vitest";
import { cambiarMiContrasenaSchema } from "./auth.schema";

describe("cambiarMiContrasenaSchema (cambiar mi contraseña)", () => {
  it("acepta la actual y una nueva diferente de mínimo 8 caracteres", () => {
    expect(cambiarMiContrasenaSchema.safeParse({ contrasenaActual: "Vieja123", contrasenaNueva: "Nueva12345" }).success).toBe(true);
  });
  it("rechaza si falta la contraseña actual", () => {
    expect(cambiarMiContrasenaSchema.safeParse({ contrasenaActual: "", contrasenaNueva: "Nueva12345" }).success).toBe(false);
  });
  it("rechaza una nueva de menos de 8 caracteres", () => {
    expect(cambiarMiContrasenaSchema.safeParse({ contrasenaActual: "Vieja123", contrasenaNueva: "corta" }).success).toBe(false);
  });
  it("rechaza si la nueva es igual a la actual", () => {
    expect(cambiarMiContrasenaSchema.safeParse({ contrasenaActual: "Igual12345", contrasenaNueva: "Igual12345" }).success).toBe(false);
  });
});
