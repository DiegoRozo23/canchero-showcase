import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Tests de regresión QA end-to-end (dist/, requiere `npm run build`).
 * Cada bloque cubre un bug confirmado en navegador (Playwright + axe):
 * B1 anchors muertos fuera de la home, B2 aria-expanded del menú móvil,
 * B3 solape banner de consentimiento / barra móvil, B4 microcopy contradictorio
 * del hero, B5 «COP» duplicado en el resumen de éxito, B6 reenvío tras éxito,
 * B7 sección CTA final fuera de landmarks (axe `region`).
 */

const dist = (p: string) => fileURLToPath(new URL(`../../dist/${p}`, import.meta.url));
const readDist = (p: string) => readFileSync(dist(p), "utf-8");
const hasDist = existsSync(dist("index.html"));

function assetText(suffix: string): string {
  const dir = dist("_astro");
  if (!existsSync(dir)) return "";
  return readdirSync(dir)
    .filter((f) => f.endsWith(suffix))
    .map((f) => readFileSync(`${dir}/${f}`, "utf-8"))
    .join("\n");
}

const nonHomePages = ["checkout", "terminos", "privacidad", "cookies", "reembolsos"] as const;

describe.skipIf(!hasDist)("QA B1: anchors de Nav/Footer resuelven fuera de la home", () => {
  it("checkout y legales no usan hrefs hash desnudos a secciones de la home", () => {
    for (const p of nonHomePages) {
      const html = readDist(`${p}/index.html`);
      for (const id of ["producto", "precios", "faq", "recuperas"]) {
        expect(html, `${p}: no debe contener href="#${id}"`).not.toContain(`href="#${id}"`);
      }
    }
  });

  it("legales enlazan a /#producto, /#recuperas, /#precios y /#faq (Nav + Footer)", () => {
    for (const p of ["terminos", "privacidad", "cookies", "reembolsos"] as const) {
      const html = readDist(`${p}/index.html`);
      for (const id of ["producto", "recuperas", "precios", "faq"]) {
        expect(html, `${p}: debe contener href="/#${id}"`).toContain(`href="/#${id}"`);
      }
    }
  });

  it("/checkout enlaza a /#producto, /#precios y /#faq (Nav; sin Footer)", () => {
    const html = readDist("checkout/index.html");
    for (const id of ["producto", "precios", "faq"]) {
      expect(html, `checkout: debe contener href="/#${id}"`).toContain(`href="/#${id}"`);
    }
  });
});

describe.skipIf(!hasDist)("QA B2: menú móvil — aria-expanded siempre refleja el estado", () => {
  const html = hasDist ? readDist("index.html") : "";

  it("el handler de .mobile-link resetea aria-expanded a false al cerrar", () => {
    expect(html).toMatch(/mobile-link[\s\S]{0,300}aria-expanded/);
    expect(html).toContain('setAttribute("aria-expanded", "false")');
  });

  it("Escape cierra el menú y devuelve el foco al botón", () => {
    expect(html).toContain('"Escape"');
    expect(html).toMatch(/Escape[\s\S]{0,300}aria-expanded/);
  });
});

describe.skipIf(!hasDist)("QA B3: el banner de consentimiento no tapa la barra móvil", () => {
  it("la home marca la barra móvil y el CSS compila la regla de elevación", () => {
    expect(readDist("index.html")).toContain("data-mobile-bar");
    const css = assetText(".css");
    expect(css).toContain("#consent-banner");
    expect(css).toContain("data-mobile-bar");
    expect(css).toContain("5.5rem");
  });

  it("sin barra móvil (checkout) la regla no aplica: no hay data-mobile-bar", () => {
    expect(readDist("checkout/index.html")).not.toContain("data-mobile-bar");
  });
});

function checkoutJsText(): string {
  const dir = dist("_astro");
  if (!existsSync(dir)) return "";
  return readdirSync(dir)
    .filter((f) => f.includes("checkout") && f.endsWith(".js"))
    .map((f) => readFileSync(`${dir}/${f}`, "utf-8"))
    .join("\n");
}

describe.skipIf(!hasDist)("QA B6: tras el éxito no se puede reenviar (sin doble orden)", () => {
  it("el JS de checkout bloquea los controles y deja «Pago confirmado» (sin re-habilitar)", () => {
    const js = checkoutJsText();
    expect(js).toContain("Pago confirmado");
    expect(js).not.toContain("disabled = false");
    expect(js).not.toContain("disabled=false");
  });
});

describe.skipIf(!hasDist)("QA B5: resumen de éxito del checkout sin «COP» duplicado", () => {
  it("el JS de checkout ya no concatena \" COP · \" tras el total formateado ($ … COP)", () => {
    const js = checkoutJsText();
    expect(js).toContain("Total ");
    expect(js).not.toContain('" COP · "');
    expect(js).not.toContain("' COP · '");
  });
});

describe.skipIf(!hasDist)("QA B7: la sección CTA final vive en un landmark (axe «region»)", () => {
  it("home y legales etiquetan la sección CTA con aria-labelledby → region", () => {
    for (const p of ["index", "terminos/index", "privacidad/index", "cookies/index", "reembolsos/index"]) {
      const html = readDist(`${p}.html`);
      expect(html, `${p}: falta aria-labelledby="cta-final"`).toContain('aria-labelledby="cta-final"');
      expect(html, `${p}: falta id="cta-final" en el h2`).toContain('id="cta-final"');
    }
  });
});

describe.skipIf(!hasDist)("QA B4: tiempos de activación consistentes (hero = FAQ)", () => {
  const html = hasDist ? readDist("index.html") : "";

  it("el hero ya no promete «Instalación en 2 días»", () => {
    expect(html).not.toContain("Instalación en 2 días");
    expect(html).not.toContain("en 2 días");
  });

  it("hero y FAQ dicen lo mismo: listo el mismo día", () => {
    expect(html).toContain("Sin tarjeta · Listo el mismo día");
    expect(html).toContain("El mismo día: minutos");
  });
});
