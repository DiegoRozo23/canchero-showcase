/** Microcopy único bajo cada CTA (consistencia de oferta). */
export const trialMicrocopy = "7 días gratis · Sin tarjeta · Cancela cuando quieras";

/**
 * URLs del flujo checkout → onboarding (cuenta real en el backend `canchas-bot`
 * y wizard en el panel `canchasFront`):
 * - `PUBLIC_ONBOARDING_API_URL` (build-time): base del backend que expone
 *   `POST /onboarding/start`. Default local: `http://localhost:3001`.
 * - `PUBLIC_PANEL_URL` (build-time): base del panel; tras crear la cuenta el
 *   checkout redirige a `{panelUrl}/onboarding?tenantId=…&token=…`.
 *   Default local: `http://localhost:5173`.
 * En producción se cambian por los dominios reales vía `.env` del entorno de
 * build (ver README, sección «Checkout conectado al onboarding»). Una variable
 * definida pero vacía queda vacía a propósito: el checkout muestra entonces un
 * error claro en vez de llamar a un destino equivocado.
 */
function publicUrl(value: string | undefined, fallback: string): string {
  return (typeof value === "string" ? value : fallback).trim().replace(/\/+$/, "");
}

export const onboardingApiUrl = publicUrl(
  import.meta.env.PUBLIC_ONBOARDING_API_URL,
  "http://localhost:3001",
);

export const panelUrl = publicUrl(
  import.meta.env.PUBLIC_PANEL_URL,
  "http://localhost:5173",
);

/**
 * Base path del build de Astro (`base:` / `import.meta.env.BASE_URL`):
 * `""` en local y en canchero.co (raíz); `"/canchero-showcase"` en el build
 * de GitHub Pages (PUBLIC_BASE). Los href internos absolutos deben pasar por
 * `withBase()` para respetar el subpath.
 */
export const basePath = (import.meta.env.BASE_URL || "/").replace(/\/+$/, "");

/** Prefija una ruta interna absoluta (`/terminos`, `/#precios`) con la base del build. */
export function withBase(path: string): string {
  return `${basePath}${path.startsWith("/") ? path : `/${path}`}`;
}

/**
 * URL de la demo en vivo (self-serve, sin login):
 * - `PUBLIC_DEMO_URL` (build-time) manda: en GitHub Pages apunta a
 *   `https://diegorozo23.github.io/canchero-showcase/demo/`.
 * - Sin variable y con base path (otro deploy bajo subpath), la demo se sirve
 *   bajo la misma base: `{basePath}/demo`.
 * - Sin variable ni base (dev local): `http://localhost:5173/demo`.
 */
export const demoUrl = publicUrl(
  import.meta.env.PUBLIC_DEMO_URL,
  basePath ? `${basePath}/demo` : "http://localhost:5173/demo",
);

/** Placeholders centralizados: demo, pago y enlaces sociales. */
export const siteConfig = {
  name: "Canchero",
  // PUBLIC_SITE_URL (build-time): origen público para canonical/OG; en GitHub
  // Pages incluye el subpath (https://diegorozo23.github.io/canchero-showcase).
  url: publicUrl(import.meta.env.PUBLIC_SITE_URL, "https://canchero.co"),
  email: "hola@canchero.co",
  whatsapp: "https://wa.me/573001234567?text=Hola%2C%20quiero%20info%20de%20Canchero",
  // Demo en vivo (self-serve, sin login): PUBLIC_DEMO_URL o la demo bajo la
  // base del build; default local http://localhost:5173/demo (ver `demoUrl`).
  demoUrl,
  demoExternalUrl: demoUrl,
  // Onboarding real tras el pago simulado (ver bloque superior): cambiar en
  // producción por los dominios reales vía PUBLIC_ONBOARDING_API_URL / PUBLIC_PANEL_URL.
  onboardingApiUrl,
  panelUrl,
  paymentProvider: "mock", // "wompi" | "mercadopago" | "mock"
  social: {
    instagram: "#",
    facebook: "#",
    linkedin: "#",
    youtube: "#",
  },
} as const;

/**
 * Datos del prestador para las páginas legales (/terminos, /privacidad, /cookies, /reembolsos).
 * PLACEHOLDERS: el owner debe completar con los datos reales de la empresa antes de lanzar.
 * No publicar el sitio con estos valores temporales.
 */
export const provider = {
  razonSocial: "[RAZÓN SOCIAL — Canchero]",
  nit: "[NIT]",
  domicilio: "[DOMICILIO — dirección, ciudad, Colombia]",
  telefono: "[TELÉFONO]",
  email: siteConfig.email,
} as const;
