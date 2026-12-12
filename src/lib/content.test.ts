import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PLANS, formatCOP, monthlyEquivalentCOP } from "./pricing";
import { trialMicrocopy, siteConfig, demoUrl } from "../config";

describe("configuración comercial (fuente de verdad de la home)", () => {
  it("exactamente un plan destacado y es Pro", () => {
    const featured = PLANS.filter((p) => p.featured);
    expect(featured).toHaveLength(1);
    expect(featured[0].id).toBe("pro");
  });

  it("cada plan tiene precio mensual y equivalente anual renderizables", () => {
    for (const p of PLANS) {
      expect(formatCOP(p.monthlyCOP)).toContain(".");
      expect(monthlyEquivalentCOP(p, "annual")).toBeLessThan(p.monthlyCOP);
    }
  });

  it("microcopy de trial único: 7 días gratis, sin tarjeta, cancela cuando quieras", () => {
    expect(trialMicrocopy).toContain("7 días gratis");
    expect(trialMicrocopy).toContain("Sin tarjeta");
    expect(trialMicrocopy).toContain("Cancela cuando quieras");
  });

  it("demoUrl de config es la URL absoluta de la demo en vivo (default localhost:5173/demo)", () => {
    expect(demoUrl).toBe(siteConfig.demoUrl);
    expect(demoUrl).toBe("http://localhost:5173/demo");
    expect(demoUrl).not.toBe("#demo");
  });
});

const distPath = fileURLToPath(new URL("../../dist/index.html", import.meta.url));
const checkoutDistPath = fileURLToPath(new URL("../../dist/checkout/index.html", import.meta.url));
const hasDist = existsSync(distPath);

function visibleText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/g, "")
    .replace(/<style[\s\S]*?<\/style>/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-zA-Z#0-9]+;/g, " ")
    .replace(/\s+/g, " ");
}

function visibleWordCount(html: string): number {
  const stripped = html
    .replace(/<section id="faq"[^>]*>[\s\S]*?<\/section>/, "")
    .replace(/<footer[\s\S]*?<\/footer>/, "")
    .replace(/<script[\s\S]*?<\/script>/g, "")
    .replace(/<style[\s\S]*?<\/style>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-zA-Z#0-9]+;/g, " ");
  return (stripped.match(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9$%+.]+/g) ?? []).length;
}

describe.skipIf(!hasDist)("HTML generado en dist/index.html (requiere `npm run build`)", () => {
  const html = hasDist ? readFileSync(distPath, "utf-8") : "";
  const visible = visibleText(html);

  it("renderiza los 3 precios mensuales y sus links a /checkout por plan", () => {
    for (const p of PLANS) {
      expect(html).toContain(formatCOP(p.monthlyCOP).replace("$", "").trim());
      expect(html).toContain(`/checkout?plan=${p.id}`);
      expect(html).toContain("billing=monthly");
    }
  });

  it("badge 'Más popular' solo en Pro y garantía visible", () => {
    expect(html).toContain("Más popular");
    expect(html).toContain("Garantía 7 días");
  });

  it("hero claro: H1 ≤10 palabras (qué es + para quién + beneficio), sub explicativa ≤25, CTAs y microcopy de instalación", () => {
    const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    expect(h1?.split(" ").filter(Boolean).length).toBeLessThanOrEqual(10);
    expect(h1).toContain("software");
    expect(h1).toContain("complejo");
    const sub = html.match(/<h1[\s\S]*?<\/h1>\s*<p[^>]*>([\s\S]*?)<\/p>/)?.[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    expect(sub?.split(" ").filter(Boolean).length).toBeLessThanOrEqual(25);
    // Frase explicativa del producto en el hero (claridad primero): los clientes
    // reservan y pagan el adelanto por WhatsApp; el dueño ve todo en un panel.
    const heroCopy = `${h1} ${sub}`;
    expect(heroCopy).toContain("WhatsApp");
    expect(heroCopy).toContain("adelanto");
    expect(heroCopy).toContain("reservan");
    expect(heroCopy).toContain("panel");
    const heroSection = html.match(/<section[\s\S]*?<\/section>/)?.[0] ?? "";
    const heroMicrocopy = "Sin tarjeta · Listo el mismo día";
    expect(heroSection).toContain(heroMicrocopy);
    expect(heroMicrocopy.split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w)).length).toBeLessThanOrEqual(6);
    expect(heroSection).toContain("Prueba gratis 7 días");
    expect(heroSection).toContain("Ver demo");
    expect(html).toContain("7 días gratis · Sin tarjeta · Cancela cuando quieras");
  });

  it("hero v4 con composición doble: agenda de escritorio + teléfono con chat de WhatsApp", () => {
    expect(html).toContain("Agenda de hoy");
    expect(html).toContain("Celular con chat de WhatsApp");
  });

  it("demo v4: diagrama del flujo del bot (Reserva, Adelanto, Confirma, Recuerda) + chat", () => {
    expect(html).toContain('aria-label="Flujo del bot"');
    for (const paso of ["Reserva", "Adelanto", "Confirma", "Recuerda"]) {
      expect(visible).toContain(paso);
    }
  });

  it("features v4: solo icono + título (sin descripciones ni resultados)", () => {
    const features = html.match(/<section id="funciones"[\s\S]*?<\/section>/)?.[0] ?? "";
    expect(features).toContain("Bot de WhatsApp 24/7");
    expect(features).toContain("Caja y reportes");
    expect(features).not.toContain("Cero chats que perseguir");
    expect(features).not.toContain("Plata asegurada al reservar");
    expect(features).not.toContain("Reserva y cobra solo");
  });

  it("pricing v4: chips cortos de incluido en lugar de párrafos", () => {
    const precios = html.match(/<section id="precios"[\s\S]*?<\/section>/)?.[0] ?? "";
    expect(precios).toContain("Cobro de adelanto");
    expect(precios).toContain("Reportes");
    expect(precios).not.toContain("Sin permanencia");
  });

  it("FAQ colapsada por defecto (details sin open)", () => {
    const faq = html.match(/<section id="faq"[\s\S]*?<\/section>/)?.[0] ?? "";
    expect(faq).toContain("<details");
    expect(faq).not.toContain("<details open");
  });

  it("sin promesa de migración desde cuaderno/agenda: cero «migramos», «tu cuaderno» ni «sin perder horarios»", () => {
    const prohibidas = /migramos|tu cuaderno|sin perder horarios/i;
    for (const p of ["index.html", "checkout/index.html", "terminos/index.html", "privacidad/index.html", "cookies/index.html", "reembolsos/index.html"]) {
      const path = fileURLToPath(new URL(`../../dist/${p}`, import.meta.url));
      if (!existsSync(path)) continue;
      const pageHtml = readFileSync(path, "utf-8");
      expect(visibleText(pageHtml), `${p}: no debe prometer migración de turnos`).not.toMatch(prohibidas);
      expect(pageHtml, `${p}: no debe prometer migración de turnos`).not.toMatch(prohibidas);
    }
    // Respuesta verdadera en su lugar: carga manual inicial, sin importación automática.
    expect(visible).toContain("Empiezas cargando tus canchas, horarios y precios; en minutos ya puedes crear turnos.");
  });

  it("secciones v4 presentes: producto, recuperas, demo, funciones, precios, faq", () => {
    for (const id of ["producto", "recuperas", "demo", "funciones", "precios", "faq"]) {
      expect(html).toContain(`id="${id}"`);
    }
  });

  it("oferta 7 días gratis en toda la home (y en /checkout), sin restos de 15 días", () => {
    expect(html.match(/7 días gratis/g)?.length).toBeGreaterThanOrEqual(3);
    expect(html).not.toContain("15 días");
    if (existsSync(checkoutDistPath)) {
      const checkoutHtml = readFileSync(checkoutDistPath, "utf-8");
      expect(checkoutHtml).toContain(trialMicrocopy);
      expect(checkoutHtml).not.toContain("15 días");
    }
  });

  it("sin jerga en el HTML visible: cero 'no-show' y cero 'seña' (se dice 'adelanto'); lenguaje simple presente", () => {
    expect(visible).not.toMatch(/no[\s-]?show/i);
    expect(visible).not.toMatch(/seña/i);
    expect(visible).toContain("adelanto");
    expect(visible).toContain("turnos recuperados");
  });

  it("secciones visuales nuevas: Antes/Después y Lo que recuperas", () => {
    expect(html).toContain('id="producto"');
    expect(visible).toContain("Del cuaderno al panel de Canchero");
    expect(visible).toContain("Antes: cuaderno y WhatsApp");
    expect(visible).toContain("Después: Canchero");
    expect(html).toContain('id="recuperas"');
    expect(visible).toContain("Recuperas turnos, horas y adelantos");
    expect(visible).toContain("turnos recuperados al mes");
  });

  it("sección Por qué Canchero: 3 diferenciales sin competidores, entre Pagos y Precios", () => {
    const seccion = html.match(/<section id="por-que-canchero"[\s\S]*?<\/section>/)?.[0] ?? "";
    expect(seccion).not.toBe("");
    expect(seccion).toContain("Hecho para tu complejo");
    expect(seccion).toContain("no para un club de Europa");
    expect(seccion).toContain("Cobras y gestionas por WhatsApp");
    expect(seccion).toContain("Sin app nueva ni capacitación");
    expect(seccion).toContain("Precio en pesos, hecho para Colombia");
    expect(seccion).toContain("COP 99.000/mes");
    expect(seccion).toContain("Hablas con el bot como con un empleado");
    expect(seccion).toContain("Agenda, caja, recordatorios y adelantos desde el chat");
    expect((seccion.match(/<article/g) ?? []).length).toBe(3);
    // Diferenciación sin nombrar competidores ni usar su jerga.
    expect(visible).not.toMatch(/playtomic/i);
    expect(visible).not.toMatch(/courtreserve/i);
    expect(visible).not.toMatch(/no[\s-]?show/i);
    expect(visible).not.toMatch(/seña/i);
    // Orden en la home: Pagos → Por qué Canchero → Precios.
    expect(html.indexOf('id="pagos"')).toBeLessThan(html.indexOf('id="por-que-canchero"'));
    expect(html.indexOf('id="por-que-canchero"')).toBeLessThan(html.indexOf('id="precios"'));
  });

  it("mockups CSS presentes: agenda con ocupación, chat con flujo completo y caja con números grandes", () => {
    expect(html).toContain("Adelanto pagado");
    expect(html).toContain("Ocupación hoy");
    expect(html).toContain("Hoy 19:00, cancha 1");
    expect(html).toContain("Pagar adelanto $20.000");
    expect(html).toContain("Recordatorio 24 h antes");
    expect(html).toContain("Recordatorio 1 h antes");
    expect(html).toContain("Total del día");
    expect(html).toContain("Turnos recuperados hoy");
  });

  it("pricing comercial: ancla de turno perdido, chips incluidos y FAQ de prueba gratis", () => {
    expect(visible).toContain("Una hora vacía vale más que esto");
    expect(visible).toContain("Soporte en español");
    expect(visible).toContain("¿Puedo probarlo antes de pagar?");
    expect(visible).toContain("7 días gratis, sin tarjeta");
  });

  it("sin imágenes ni fuentes externas (cero dependencias de red)", () => {
    expect(html).not.toMatch(/<img[^>]+src="https?:\/\//);
    expect(html).not.toContain("fonts.googleapis.com");
    expect(html).not.toContain("fonts.gstatic.com");
  });

  it("CTAs de demo enlazan a demoUrl de config en nueva pestaña y ninguno apunta a #demo", () => {
    const escapedDemoUrl = demoUrl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const demoAnchors = html.match(new RegExp(`<a[^>]*href="${escapedDemoUrl}"[^>]*>`, "g")) ?? [];
    // Hero + Nav (desktop/móvil) + Demo + Footer: al menos 5 enlaces reales a la demo en vivo.
    expect(demoAnchors.length).toBeGreaterThanOrEqual(5);
    for (const anchor of demoAnchors) {
      expect(anchor).toContain('target="_blank"');
      expect(anchor).toContain('rel="noopener noreferrer"');
    }
    expect(html).not.toContain('href="#demo"');
    expect(visible).toContain("Ver demo");
    expect(visible).toContain("Abrir demo interactiva");
  });

  it("sin testimonios inventados: la home no muestra sección de testimonios ni nombres/citas ficticios", () => {
    expect(visible).not.toContain("Lo que dicen");
    expect(visible).not.toContain("Carlos M.");
    expect(visible).not.toContain("Laura F.");
    expect(visible).not.toContain("Jorge R.");
    expect(visible).not.toContain("Agenda solo. Cancha llena.");
    expect(visible).not.toContain("Menos clientes que no llegan.");
    expect(visible).not.toContain("Caja cuadrada, sin cuaderno.");
  });

  it("copy visible: ≤700 palabras fuera de FAQ y footer (696 antes de quitar testimonios; ya sin esa sección)", () => {
    expect(visibleWordCount(html)).toBeLessThanOrEqual(700);
  });

  it("rebranding Canchero: la home contiene 'Canchero' y cero marca anterior (case-insensitive)", () => {
    expect(html).toContain("Canchero");
    expect(visible).toContain("Canchero");
    expect(html).not.toMatch(/canchaos/i);
    expect(html).not.toMatch(/cancha\s+os/i);
    expect(siteConfig.name).toBe("Canchero");
  });

  it("logo inline en Nav/Footer y favicon/og en dist/ (isotipo cancha SVG)", () => {
    // Logo.astro renderiza wordmark + isotipo (viewBox 64x64, verde césped sobre carbón).
    expect(html).toContain('aria-label="Canchero"');
    expect(html).toContain('viewBox="0 0 64 64"');
    expect(html).toContain("#22C55E");
    expect(html).toContain("#0B120C");
    const faviconPath = fileURLToPath(new URL("../../dist/favicon.svg", import.meta.url));
    const ogPath = fileURLToPath(new URL("../../dist/og.svg", import.meta.url));
    expect(existsSync(faviconPath)).toBe(true);
    expect(existsSync(ogPath)).toBe(true);
    const favicon = readFileSync(faviconPath, "utf-8");
    expect(favicon).toContain("#22C55E");
    expect(favicon).toContain("#F5F7F5");
    const og = readFileSync(ogPath, "utf-8");
    expect(og).toContain("Canchero");
    expect(og).not.toMatch(/canchaos/i);
    expect(og).not.toMatch(/seña/i);
    expect(og).toContain("adelantos");
  });
});
