// @ts-check
import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import sitemap from "@astrojs/sitemap";

// Base path del build (ej. GitHub Pages: PUBLIC_BASE=/canchero-showcase).
// Sin definir se publica en la raíz (canchero.co).
const base = process.env.PUBLIC_BASE?.trim();

export default defineConfig({
  site: process.env.PUBLIC_SITE_URL?.trim() || "https://canchero.co",
  base: base ? (base.startsWith("/") ? base : `/${base}`) : undefined,
  integrations: [sitemap()],
  vite: { plugins: [tailwindcss()] },
});