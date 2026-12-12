/**
 * Onboarding real tras el pago simulado del checkout.
 *
 * Contrato (backend `canchas-bot`, ver `bot-whatsapp/docs/onboarding.md`):
 *   POST {onboardingApiUrl}/onboarding/start
 *   body: { nombreComplejo, email, telefono }
 *   201:  { tenantId, token, qr, expiresAt, warning? }
 *   400 faltan campos · 429 rate limit (pública, sin auth)
 *
 * Flujo en la landing:
 * 1. `startOnboarding` llama al endpoint con los datos del formulario.
 * 2. Si responde OK guarda `{ tenantId, token, expiresAt }` en localStorage
 *    (clave `ONBOARDING_STORAGE_KEY`) y devuelve `redirectUrl` al wizard del
 *    panel: `{panelUrl}/onboarding?tenantId=<id>&token=<token>`. El QR lo
 *    muestra el panel (no la landing), por eso `qr`/`warning` se ignoran aquí.
 * 3. Si falla (sin URL, 400/429/red/respuesta inválida) devuelve
 *    `{ ok: false, message }` con el mensaje único para el usuario y el
 *    checkout NO muestra la pantalla de éxito ni redirige.
 *
 * Todo es inyectable (fetch, storage, redirect, URLs) para tests sin red/DOM,
 * siguiendo el patrón de `src/lib/analytics.ts`.
 */
import { onboardingApiUrl as defaultOnboardingApiUrl, panelUrl as defaultPanelUrl } from "../config";

/** Clave de localStorage donde vive la sesión de onboarding creada. */
export const ONBOARDING_STORAGE_KEY = "canchero:onboarding-session";

/** Mensaje único y claro ante cualquier fallo de creación de cuenta. */
export const ONBOARDING_ERROR_MESSAGE =
  "No pudimos crear tu cuenta, intenta de nuevo en un minuto.";

export interface OnboardingStartInput {
  nombreComplejo: string;
  email: string;
  telefono: string;
}

export interface OnboardingSession {
  tenantId: string;
  token: string;
  expiresAt: string | null;
}

export type OnboardingErrorCode =
  | "missing_config"
  | "rate_limited"
  | "bad_request"
  | "http_error"
  | "network_error"
  | "invalid_response";

export type OnboardingResult =
  | { ok: true; session: OnboardingSession; redirectUrl: string }
  | {
      ok: false;
      code: OnboardingErrorCode;
      /** Status HTTP cuando el fallo viene del backend (400/429/…); ausente en red/config. */
      status?: number;
      /** Detalle técnico para logs/tests (sin secretos); el checkout muestra `message`. */
      detail?: string;
      message: string;
    };

export interface OnboardingStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface OnboardingFetchResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}

export type OnboardingFetch = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
) => Promise<OnboardingFetchResponse>;

export interface StartOnboardingOptions {
  /** Base del backend; default: `onboardingApiUrl` de `src/config.ts` (`PUBLIC_ONBOARDING_API_URL`). */
  apiUrl?: string;
  /** Base del panel; default: `panelUrl` de `src/config.ts` (`PUBLIC_PANEL_URL`). */
  panelUrl?: string;
  /** Fetch inyectable (tests); default: `globalThis.fetch`. */
  fetchImpl?: OnboardingFetch;
  /** Storage inyectable (tests); default: `localStorage`. `null` = no guardar. */
  storage?: OnboardingStorage | null;
  /** Se invoca con el `redirectUrl` solo en éxito (tests / navegación). */
  redirect?: (url: string) => void;
}

/** Recorta espacios y slashes finales; `undefined`/vacío queda `""` (sin URL). */
export function normalizeBaseUrl(value: string | null | undefined): string {
  return typeof value === "string" ? value.trim().replace(/\/+$/, "") : "";
}

/** `{apiUrl}/onboarding/start`, o `null` si no hay URL configurada. */
export function buildOnboardingStartUrl(apiUrl: string | null | undefined): string | null {
  const base = normalizeBaseUrl(apiUrl);
  return base ? `${base}/onboarding/start` : null;
}

/** `{panelUrl}/onboarding?tenantId=…&token=…`, o `null` si no hay URL configurada. */
export function buildPanelOnboardingUrl(
  panel: string | null | undefined,
  tenantId: string,
  token: string,
): string | null {
  const base = normalizeBaseUrl(panel);
  if (!base) return null;
  return `${base}/onboarding?tenantId=${encodeURIComponent(tenantId)}&token=${encodeURIComponent(token)}`;
}

/**
 * Normaliza el teléfono al formato del backend: `+57` + 10 dígitos.
 * Acepta `300 123 4567`, `573001234567` y `+57 300 123 4567`.
 */
export function normalizeTelefono(telefono: string): string {
  const clean = telefono.replace(/[\s\-()]/g, "");
  if (/^\+57\d{10}$/.test(clean)) return clean;
  if (/^57\d{10}$/.test(clean)) return `+${clean}`;
  if (/^3\d{9}$/.test(clean)) return `+57${clean}`;
  return clean;
}

/** Body exacto de `POST /onboarding/start` desde los campos del formulario. */
export function buildOnboardingPayload(input: OnboardingStartInput): OnboardingStartInput {
  return {
    nombreComplejo: input.nombreComplejo.trim(),
    email: input.email.trim(),
    telefono: normalizeTelefono(input.telefono),
  };
}

function defaultStorage(): OnboardingStorage | null {
  try {
    const s = (globalThis as { localStorage?: OnboardingStorage }).localStorage;
    return s ?? null;
  } catch {
    return null;
  }
}

/** Guarda `{ tenantId, token, expiresAt }` como JSON. Devuelve false si el storage falló. Nunca lanza. */
export function saveOnboardingSession(
  session: OnboardingSession,
  storage?: OnboardingStorage | null,
): boolean {
  const store = storage === undefined ? defaultStorage() : storage;
  if (!store) return false;
  try {
    store.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify(session));
    return true;
  } catch {
    return false;
  }
}

/** Lee la sesión guardada, o `null` si no hay / está corrupta. Nunca lanza. */
export function loadOnboardingSession(
  storage?: OnboardingStorage | null,
): OnboardingSession | null {
  const store = storage === undefined ? defaultStorage() : storage;
  if (!store) return null;
  try {
    const raw = store.getItem(ONBOARDING_STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<OnboardingSession>;
    if (typeof data?.tenantId !== "string" || typeof data?.token !== "string") return null;
    return {
      tenantId: data.tenantId,
      token: data.token,
      expiresAt: typeof data.expiresAt === "string" ? data.expiresAt : null,
    };
  } catch {
    return null;
  }
}

function fail(
  code: OnboardingErrorCode,
  extra: { status?: number; detail?: string } = {},
): OnboardingResult {
  return { ok: false, code, ...extra, message: ONBOARDING_ERROR_MESSAGE };
}

/**
 * Crea la cuenta vía `POST /onboarding/start` y, en éxito, guarda la sesión y
 * prepara la redirección al wizard del panel. Nunca lanza: todo fallo vuelve
 * como `{ ok: false, message }` para mostrarlo en el formulario.
 */
export async function startOnboarding(
  input: OnboardingStartInput,
  options: StartOnboardingOptions = {},
): Promise<OnboardingResult> {
  const apiUrl = normalizeBaseUrl(options.apiUrl ?? defaultOnboardingApiUrl);
  const panel = normalizeBaseUrl(options.panelUrl ?? defaultPanelUrl);

  const startUrl = buildOnboardingStartUrl(apiUrl);
  if (!startUrl) {
    return fail("missing_config", {
      detail: "Falta configurar PUBLIC_ONBOARDING_API_URL (onboardingApiUrl en src/config.ts).",
    });
  }
  if (!panel) {
    return fail("missing_config", {
      detail: "Falta configurar PUBLIC_PANEL_URL (panelUrl en src/config.ts).",
    });
  }

  const fetchImpl =
    options.fetchImpl ??
    ((globalThis as { fetch?: OnboardingFetch }).fetch?.bind(globalThis) as
      | OnboardingFetch
      | undefined);
  if (!fetchImpl) {
    return fail("network_error", { detail: "fetch no disponible en este entorno." });
  }

  let response: OnboardingFetchResponse;
  try {
    response = await fetchImpl(startUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildOnboardingPayload(input)),
    });
  } catch {
    return fail("network_error");
  }

  if (!response.ok) {
    const code: OnboardingErrorCode =
      response.status === 429
        ? "rate_limited"
        : response.status === 400
          ? "bad_request"
          : "http_error";
    return fail(code, { status: response.status });
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return fail("invalid_response", { status: response.status });
  }

  const body = (data ?? {}) as { tenantId?: unknown; token?: unknown; expiresAt?: unknown };
  if (
    typeof body.tenantId !== "string" ||
    body.tenantId.trim() === "" ||
    typeof body.token !== "string" ||
    body.token.trim() === ""
  ) {
    return fail("invalid_response", {
      status: response.status,
      detail: "La respuesta no trajo tenantId/token.",
    });
  }

  const session: OnboardingSession = {
    tenantId: body.tenantId,
    token: body.token,
    expiresAt: typeof body.expiresAt === "string" ? body.expiresAt : null,
  };

  // Best-effort: el panel igual recibe tenantId/token por query string.
  saveOnboardingSession(session, options.storage);

  const redirectUrl = buildPanelOnboardingUrl(panel, session.tenantId, session.token);
  if (!redirectUrl) {
    return fail("missing_config", {
      detail: "Falta configurar PUBLIC_PANEL_URL (panelUrl en src/config.ts).",
    });
  }

  try {
    options.redirect?.(redirectUrl);
  } catch {
    /* la navegación la puede hacer el llamador con el redirectUrl devuelto */
  }

  return { ok: true, session, redirectUrl };
}
