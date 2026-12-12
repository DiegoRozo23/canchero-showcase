import { describe, expect, it } from "vitest";
import {
  annualTotalCOP,
  buildOrderSummary,
  formatCOP,
  getPlan,
  PLANS,
  priceFor,
  validateCheckoutForm,
  validateEmail,
  validatePhone,
} from "./pricing";

describe("precio anual", () => {
  it("anual = 10 meses (ahorro 20%)", () => {
    expect(annualTotalCOP(99000)).toBe(990000);
    expect(annualTotalCOP(199000)).toBe(1990000);
    expect(annualTotalCOP(449000)).toBe(4490000);
  });
  it("priceFor respeta billing", () => {
    const pro = getPlan("pro");
    expect(priceFor(pro, "monthly")).toBe(199000);
    expect(priceFor(pro, "annual")).toBe(1990000);
  });
  it("planes definidos con precios COP correctos", () => {
    expect(PLANS.map((p) => p.id)).toEqual(["starter", "pro", "enterprise"]);
    expect(getPlan("starter").monthlyCOP).toBe(99000);
    expect(getPlan("enterprise").monthlyCOP).toBe(449000);
  });
});

describe("formateo COP", () => {
  it("formatea con separador de miles es-CO", () => {
    expect(formatCOP(99000)).toContain("99.000");
    expect(formatCOP(1990000)).toContain("1.990.000");
    expect(formatCOP(449000)).toContain("449.000");
  });
});

describe("validación email", () => {
  it("acepta correos válidos", () => {
    expect(validateEmail("demo@cancha.co")).toBe(true);
    expect(validateEmail(" a.b@c.co ")).toBe(true);
  });
  it("rechaza inválidos", () => {
    expect(validateEmail("sin-arroba")).toBe(false);
    expect(validateEmail("a@b")).toBe(false);
    expect(validateEmail("")).toBe(false);
  });
});

describe("validación teléfono +57", () => {
  it("acepta móvil CO con y sin +57", () => {
    expect(validatePhone("3001234567")).toBe(true);
    expect(validatePhone("+57 320 123 4567")).toBe(true);
    expect(validatePhone("573001234567")).toBe(true);
  });
  it("rechaza números inválidos", () => {
    expect(validatePhone("12345")).toBe(false);
    expect(validatePhone("2001234567")).toBe(false); // fijo, no empieza por 3
    expect(validatePhone("abc")).toBe(false);
  });
});

describe("validación formulario checkout", () => {
  it("sin errores con datos válidos", () => {
    const errors = validateCheckoutForm({
      name: "Ana Ruiz",
      complex: "Cancha Central",
      email: "ana@cancha.co",
      phone: "+573001234567",
    });
    expect(errors).toEqual({});
  });
  it("errores inline por campo vacío/inválido", () => {
    const errors = validateCheckoutForm({ name: "", complex: "", email: "mal", phone: "1" });
    expect(errors.name).toBeTruthy();
    expect(errors.complex).toBeTruthy();
    expect(errors.email).toBeTruthy();
    expect(errors.phone).toBeTruthy();
  });
});

describe("resumen de orden", () => {
  it("mensual Pro", () => {
    const s = buildOrderSummary("pro", "monthly");
    expect(s.planName).toBe("Pro");
    expect(s.totalCOP).toBe(199000);
    expect(s.billingLabel).toBe("Mensual");
  });
  it("anual Starter cobra 10 meses", () => {
    const s = buildOrderSummary("starter", "annual");
    expect(s.totalCOP).toBe(990000);
    expect(s.totalFormatted).toContain("990.000");
  });
  it("plan desconocido cae a Pro por defecto", () => {
    expect(buildOrderSummary(null, null).planId).toBe("pro");
    expect(buildOrderSummary("xyz", "monthly").planName).toBe("Pro");
  });
});
