/// <reference types="astro/client" />

interface ImportMetaEnv {
  /** "none" | "ga4" | "posthog" (default: none, sin analytics). */
  readonly PUBLIC_ANALYTICS_PROVIDER?: string;
  /** ID público del provider (G-... en GA4, phc_... en PostHog). */
  readonly PUBLIC_ANALYTICS_ID?: string;
  /** Base del backend de onboarding (`POST /onboarding/start`); default `http://localhost:3001` (ver src/config.ts). */
  readonly PUBLIC_ONBOARDING_API_URL?: string;
  /** Base del panel al que redirige el checkout (`/onboarding?tenantId=…&token=…`); default `http://localhost:5173` (ver src/config.ts). */
  readonly PUBLIC_PANEL_URL?: string;
  /** URL pública de la demo en vivo (CTAs «Demo»). Sin definir: demo bajo la base del build o `http://localhost:5173/demo` en local (ver src/config.ts). */
  readonly PUBLIC_DEMO_URL?: string;
  /** Origen público para canonical/OG (en GitHub Pages incluye el subpath). Default `https://canchero.co` (ver src/config.ts). */
  readonly PUBLIC_SITE_URL?: string;
}
