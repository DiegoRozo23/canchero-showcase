import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const dist = (p: string) => fileURLToPath(new URL(`../../dist/${p}`, import.meta.url));
const legalPaths = ["terminos", "privacidad", "cookies", "reembolsos"] as const;
const hasHome = existsSync(dist("index.html"));
const hasLegal = hasHome && legalPaths.every((p) => existsSync(dist(`${p}/index.html`)));

function visibleText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/g, "")
    .replace(/<style[\s\S]*?<\/style>/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-zA-Z#0-9]+;/g, " ")
    .replace(/\s+/g, " ");
}

function readDist(p: string): string {
  return readFileSync(dist(p), "utf-8");
}

describe.skipIf(!hasHome)("Home: sección de pagos (Nequi / link / efectivo)", () => {
  const html = readDist("index.html");
  const visible = visibleText(html);

  it("presenta la sección Pagos con título y las 3 formas de cobro", () => {
    expect(html).toContain('id="pagos"');
    expect(visible).toContain("Cobra el adelanto a tu manera");
    expect(visible).toContain("Nequi");
    expect(visible).toContain("Link de pago");
    expect(visible).toContain("Efectivo");
    expect(visible).toContain("Cada complejo elige cómo cobrar");
  });

  it("explica Nequi manual, link automático y efectivo (sin jerga prohibida)", () => {
    expect(visible).toContain("confirma el adelanto desde el panel");
    expect(visible).toContain("se confirma solo");
    expect(visible).toContain("sin adelanto");
    expect(visible).not.toMatch(/seña/i);
    expect(visible).not.toMatch(/no[\s-]?show/i);
  });

  it("muestra el mockup de teléfono con QR", () => {
    expect(html).toContain("Teléfono con QR de Nequi");
    expect(visible).toContain("Confirmar pago");
  });

  it("footer enlaza a las 4 páginas legales", () => {
    for (const p of legalPaths) {
      expect(html).toContain(`href="/${p}"`);
    }
  });
});

describe.skipIf(!hasLegal)("Páginas legales en dist/ (títulos, secciones clave y datos del prestador)", () => {
  it("/terminos: servicio SaaS, precios COP, facturación, uso, cancelación, PI, responsabilidad y ley", () => {
    const html = readDist("terminos/index.html");
    const visible = visibleText(html);
    expect(visible).toContain("Términos y condiciones");
    for (const h of [
      "Descripción del servicio",
      "Planes y precios",
      "Facturación mensual y anual",
      "Uso aceptable",
      "Cancelación",
      "Propiedad intelectual",
      "Limitación de responsabilidad",
      "Modificaciones",
      "Ley aplicable",
    ]) {
      expect(visible).toContain(h);
    }
    expect(visible).toContain("Colombia");
    expect(visible).toContain("99.000");
    expect(visible).toContain("199.000");
    expect(visible).toContain("449.000");
    expect(visible).not.toMatch(/seña/i);
    expect(visible).not.toMatch(/no[\s-]?show/i);
    expect(html).toContain("COP");
  });

  it("/privacidad: Ley 1581/2012, Decreto 1377/2013, responsable, finalidades, ARCO, canales, transferencias y seguridad", () => {
    const visible = visibleText(readDist("privacidad/index.html"));
    expect(visible).toContain("Política de privacidad");
    expect(visible).toContain("Ley 1581 de 2012");
    expect(visible).toContain("Decreto 1377 de 2013");
    for (const h of [
      "Responsable del tratamiento",
      "Finalidades",
      "Datos recolectados",
      "Derechos del titular (ARCO)",
      "Canales de atención",
      "Transferencias",
      "Retención y seguridad",
    ]) {
      expect(visible).toContain(h);
    }
    for (const derecho of ["Acceso", "Rectificación", "Cancelación", "Oposición"]) {
      expect(visible).toContain(derecho);
    }
    expect(visible).not.toMatch(/seña/i);
  });

  it("/cookies: necesarias y analíticas, finalidad y cómo desactivarlas", () => {
    const visible = visibleText(readDist("cookies/index.html"));
    expect(visible).toContain("Política de cookies");
    expect(visible).toContain("Necesarias");
    expect(visible).toContain("Analíticas");
    expect(visible).toContain("Finalidad");
    expect(visible).toContain("Cómo desactivarlas");
  });

  it("/reembolsos: prueba de 7 días, cancelación en cualquier momento, periodo no usado y excepciones", () => {
    const visible = visibleText(readDist("reembolsos/index.html"));
    expect(visible).toContain("Política de reembolsos");
    expect(visible).toContain("7 días gratis");
    expect(visible).toContain("Cancelación en cualquier momento");
    expect(visible).toContain("periodo no usado");
    expect(visible).toContain("Excepciones");
  });

  it("las 4 páginas incluyen el bloque de datos del prestador con placeholders de config", () => {
    for (const p of legalPaths) {
      const visible = visibleText(readDist(`${p}/index.html`));
      expect(visible).toContain("Datos del prestador");
      expect(visible).toContain("[RAZÓN SOCIAL — Canchero]");
      expect(visible).toContain("[NIT]");
    }
  });

  it("rebranding Canchero: cero marca anterior en las legales y en /checkout", () => {
    for (const p of legalPaths) {
      const html = readDist(`${p}/index.html`);
      expect(html).toContain("Canchero");
      expect(html).not.toMatch(/canchaos/i);
    }
    if (existsSync(dist("checkout/index.html"))) {
      const checkout = readDist("checkout/index.html");
      expect(checkout).toContain("Canchero");
      expect(checkout).not.toMatch(/canchaos/i);
    }
  });

  it("las 4 páginas enlazan entre sí vía footer legal", () => {
    for (const p of legalPaths) {
      const html = readDist(`${p}/index.html`);
      for (const q of legalPaths) {
        expect(html).toContain(`href="/${q}"`);
      }
    }
  });
});

describe.skipIf(!existsSync(dist("checkout/index.html")))("Checkout: checkbox obligatorio de términos", () => {
  const html = readDist("checkout/index.html");
  const visible = visibleText(html);

  it("renderiza el checkbox required con links a términos y privacidad", () => {
    expect(html).toContain('id="f-terms"');
    expect(html).toContain('type="checkbox"');
    expect(html).toContain("required");
    expect(html).toContain('href="/terminos"');
    expect(html).toContain('href="/privacidad"');
    expect(visible).toContain("Acepto los");
    expect(visible).toContain("política de privacidad");
  });
});
