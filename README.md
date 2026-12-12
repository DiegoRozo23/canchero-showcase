# Canchero — Showcase público (GitHub Pages)

Versión pública **sin backend** de la landing de Canchero + la demo del panel, para mostrar el producto en:

- **Landing:** https://diegorozo23.github.io/canchero-showcase/
- **Demo del panel:** https://diegorozo23.github.io/canchero-showcase/demo/

Stack: Astro 5 + Tailwind CSS 4 (landing) y el SPA del dashboard `canchasFront` compilado como subpágina estática. La demo es `self-serve` (datos en `localStorage`, sin login ni backend); el checkout de la landing queda en modo demo: el pago es simulado y el onboarding (que en producción crea la cuenta en `canchas-bot`) falla con un mensaje claro, sin redirigir a ningún panel real.

## Cómo se publica

Cada push a `main` dispara `.github/workflows/deploy.yml` (`actions/upload-pages-artifact` + `actions/deploy-pages`, fuente de Pages = *GitHub Actions*):

1. `npm ci && npm run build` de la landing con `PUBLIC_BASE=/canchero-showcase`, `PUBLIC_SITE_URL` y `PUBLIC_DEMO_URL` apuntando a la URL pública de arriba (los href internos respetan la base vía `withBase()` en `src/config.ts`).
2. Copia la demo preconstruida `demo-dist/` a `dist/demo/` y genera `dist/demo/404.html` (fallback SPA).
3. Publica el artifact en https://diegorozo23.github.io/canchero-showcase/

## Demo preconstruida (`demo-dist/`)

El repo del dashboard (`NobaraSoft/canchasFront`) es privado y no es accesible desde GitHub Actions sin un PAT a medida, así que la demo va versionada ya compilada en `demo-dist/` (4,5 MB). Para regenerarla desde el worktree local del panel (`C:\Users\DIEGO\orca\workspaces\canchasFront\rediseno-ui`):

```powershell
# 1. Patch temporal en src/main.tsx: basepath desde la base de Vite
#    basepath: import.meta.env.BASE_URL.replace(/\/+$/, '') || '/',
#    (sin esto el router resuelve desde la raíz y la demo bajo subpath no carga)
# 2. Build sin backend (sin .env real; la demo no llama a ninguna API):
$env:VITE_API_BASE_URL=""; $env:VITE_CLERK_PUBLISHABLE_KEY=""
$env:VITE_DEMO_CTA_URL="https://diegorozo23.github.io/canchero-showcase/#precios"
$env:VITE_TERMS_URL="https://diegorozo23.github.io/canchero-showcase/terminos"
$env:VITE_PRIVACY_URL="https://diegorozo23.github.io/canchero-showcase/privacidad"
pnpm build --base=/canchero-showcase/demo/
# 3. Copiar dist/ -> demo-dist/ en este repo, revertir el patch y commitear.
```

## Desarrollo local (landing)

```bash
npm install
npm run dev      # desarrollo (http://localhost:4321, demoUrl -> localhost:5173/demo)
npm run build    # build raíz (canchero.co)
npm test         # Vitest (requiere build previo)
```

La landing completa (copy, secciones, checkout simulado, legales) está en `src/pages/` y `src/components/`; la configuración de URLs públicas vive en `src/config.ts` (`PUBLIC_DEMO_URL`, `PUBLIC_PANEL_URL`, `PUBLIC_ONBOARDING_API_URL`, `PUBLIC_SITE_URL`).
