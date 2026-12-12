/**
 * Capa de analytics configurable (GA4 / PostHog), no-op por defecto.
 *
 * Configuración por variables públicas de Astro (build-time):
 *   PUBLIC_ANALYTICS_PROVIDER=none|ga4|posthog   (default: none)
 *   PUBLIC_ANALYTICS_ID=G-XXXXXXXXXX | phc_...   (requerido para ga4/posthog)
 *
 * Reglas:
 * - Sin provider o sin ID: `track` no hace nada y no se cargan scripts externos.
 * - En desarrollo/test (`import.meta.env.DEV` o `MODE === "test"`) siempre no-op.
 * - El provider solo se inicializa si el usuario acepta el banner de cookies
 *   (consentimiento guardado en localStorage). Si rechaza, `track` queda no-op.
 * - `track`/`initAnalytics` nunca lanzan errores, cargue o no el provider.
 */

export type AnalyticsProvider = "none" | "ga4" | "posthog";
export type AnalyticsProps = Record<string, string | number | boolean>;
export type ConsentPreference = "accepted" | "rejected";

export const CONSENT_STORAGE_KEY = "canchero:analytics-consent";

export interface AnalyticsEnvLike {
  DEV?: unknown;
  MODE?: unknown;
  PROD?: unknown;
  PUBLIC_ANALYTICS_PROVIDER?: unknown;
  PUBLIC_ANALYTICS_ID?: unknown;
}

export interface ResolvedAnalyticsConfig {
  provider: AnalyticsProvider;
  id: string;
  /** true en dev/test: fuerza no-op aunque haya provider+ID. */
  disabled: boolean;
}

export function normalizeProvider(value: unknown): AnalyticsProvider {
  const v = typeof value === "string" ? value.trim().toLowerCase() : "";
  return v === "ga4" || v === "posthog" ? v : "none";
}

/** Dev/test siempre deshabilitado (no-op), sin importar provider/ID. */
export function isDisabledEnv(env: AnalyticsEnvLike | null | undefined): boolean {
  if (!env) return false;
  return env.DEV === true || env.MODE === "test";
}

function importMetaEnv(): AnalyticsEnvLike {
  try {
    return (import.meta as unknown as { env?: AnalyticsEnvLike }).env ?? {};
  } catch {
    return {};
  }
}

export function resolveAnalyticsConfig(
  env: AnalyticsEnvLike | null | undefined = importMetaEnv(),
): ResolvedAnalyticsConfig {
  const provider = normalizeProvider(env?.PUBLIC_ANALYTICS_PROVIDER);
  const id = typeof env?.PUBLIC_ANALYTICS_ID === "string" ? env.PUBLIC_ANALYTICS_ID.trim() : "";
  return { provider, id, disabled: isDisabledEnv(env) };
}

// ---------- Consentimiento (localStorage) ----------

export interface ConsentStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function defaultConsentStorage(): ConsentStorage | null {
  try {
    const s = (globalThis as { localStorage?: ConsentStorage }).localStorage;
    return s ?? null;
  } catch {
    return null;
  }
}

/**
 * Lee la preferencia guardada. `storage` undefined = localStorage real;
 * `null` explícito = sin almacenamiento (devuelve null). Nunca lanza.
 */
export function readConsentPreference(
  storage?: ConsentStorage | null,
): ConsentPreference | null {
  const store = storage === undefined ? defaultConsentStorage() : storage;
  if (!store) return null;
  try {
    const v = store.getItem(CONSENT_STORAGE_KEY);
    return v === "accepted" || v === "rejected" ? v : null;
  } catch {
    return null;
  }
}

/** Guarda la preferencia. Devuelve false si el storage falló. Nunca lanza. */
export function writeConsentPreference(
  value: ConsentPreference,
  storage?: ConsentStorage | null,
): boolean {
  const store = storage === undefined ? defaultConsentStorage() : storage;
  if (!store) return false;
  try {
    store.setItem(CONSENT_STORAGE_KEY, value);
    return true;
  } catch {
    return false;
  }
}

/** El banner solo se muestra si aún no hay preferencia guardada. */
export function shouldShowConsentBanner(pref: ConsentPreference | null): boolean {
  return pref === null;
}

// ---------- Adapter / despacho ----------

export interface AnalyticsAdapter {
  track(event: string, props?: AnalyticsProps): void;
  init?: () => void;
}

export type ScriptLoader = (src: string, onLoad?: () => void) => void;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnalyticsGlobalTarget = Record<string, any>;

export function analyticsScriptUrl(
  provider: AnalyticsProvider,
  id: string,
): string | null {
  if (!id || provider === "none") return null;
  if (provider === "ga4") {
    return `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
  }
  return "https://us-assets.i.posthog.com/static/array.js";
}

/**
 * Despacha un evento al global ya cargado (gtag/posthog), si existe.
 * Devuelve false si el provider no está disponible. Nunca lanza.
 */
export function dispatchAnalyticsEvent(
  provider: AnalyticsProvider,
  id: string,
  event: string,
  props: AnalyticsProps | undefined,
  target: AnalyticsGlobalTarget,
): boolean {
  if (!id || provider === "none") return false;
  try {
    if (provider === "ga4") {
      const gtag = target.gtag;
      if (typeof gtag !== "function") return false;
      gtag("event", event, props ?? {});
      return true;
    }
    const posthog = target.posthog;
    if (!posthog || typeof posthog.capture !== "function") return false;
    posthog.capture(event, props ?? {});
    return true;
  } catch {
    return false;
  }
}

function bootstrapGa4(id: string, target: AnalyticsGlobalTarget): void {
  if (!Array.isArray(target.dataLayer)) target.dataLayer = [];
  if (typeof target.gtag !== "function") {
    target.gtag = (...args: unknown[]) => {
      target.dataLayer.push(args);
    };
  }
  target.gtag("js", new Date());
  target.gtag("config", id);
}

function initPosthog(id: string, target: AnalyticsGlobalTarget): void {
  const posthog = target.posthog;
  if (posthog && typeof posthog.init === "function") {
    posthog.init(id, {
      api_host: "https://us.i.posthog.com",
      ui_host: "https://us.posthog.com",
    });
  }
}

function defaultLoadScript(
  src: string,
  provider: AnalyticsProvider,
  doc: AnalyticsGlobalTarget | undefined,
  onLoad?: () => void,
): boolean {
  if (!doc || typeof doc.createElement !== "function") return false;
  try {
    const existing =
      typeof doc.querySelector === "function"
        ? doc.querySelector(`script[data-analytics-provider="${provider}"]`)
        : null;
    if (existing) return true;
    const script = doc.createElement("script");
    script.async = true;
    script.src = src;
    script.setAttribute("data-analytics-provider", provider);
    script.onload = () => {
      try {
        onLoad?.();
      } catch {
        /* noop */
      }
    };
    script.onerror = () => {
      /* noop: track() sigue siendo no-op si el CDN falla */
    };
    (doc.head ?? doc.body)?.appendChild(script);
    return true;
  } catch {
    return false;
  }
}

// ---------- Tracker (fábrica testeable) ----------

export interface CreateTrackerOptions {
  /** Override del provider (env var si se omite). Valores inválidos => "none". */
  provider?: unknown;
  /** Override del ID (env var si se omite). */
  id?: unknown;
  /** Env inyectable para tests; default: import.meta.env. */
  env?: AnalyticsEnvLike;
  /** Adapter inyectable (tests/Custom). Si se omite, se usa gtag/posthog global. */
  adapter?: AnalyticsAdapter | null;
  /** Global donde buscar gtag/posthog (default: globalThis). */
  globalTarget?: AnalyticsGlobalTarget;
  /** Documento para cargar el script del provider (default: el del global). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  document?: any;
  /** Cargador de scripts inyectable para tests (evita red/DOM). */
  loadScript?: ScriptLoader;
  /** Consentimiento fijo (tests). Tiene prioridad sobre storage si se pasa. */
  consent?: ConsentPreference | null;
  /** Consentimiento dinámico (se consulta en cada track/init). */
  getConsent?: () => ConsentPreference | null;
  /** Storage de consentimiento inyectable (tests). */
  storage?: ConsentStorage | null;
}

export interface AnalyticsTracker {
  track(event: string, props?: AnalyticsProps): void;
  /**
   * Inicializa el provider (carga su script dinámicamente) solo si está
   * configurado, no es dev/test y el consentimiento es "accepted".
   * Devuelve true solo si esta llamada lo inicializó. Nunca lanza.
   */
  init(): boolean;
  /** true si ahora mismo track()/init() pueden actuar (config + consent). */
  isEnabled(): boolean;
}

export function createTracker(options: CreateTrackerOptions = {}): AnalyticsTracker {
  const resolved = resolveAnalyticsConfig(options.env ?? importMetaEnv());
  const provider: AnalyticsProvider =
    options.provider !== undefined ? normalizeProvider(options.provider) : resolved.provider;
  const id =
    options.id !== undefined
      ? typeof options.id === "string"
        ? options.id.trim()
        : ""
      : resolved.id;
  const disabled = resolved.disabled;
  const target: AnalyticsGlobalTarget =
    options.globalTarget ?? (globalThis as AnalyticsGlobalTarget);
  const doc =
    options.document ??
    (target.document as AnalyticsGlobalTarget | undefined) ??
    (globalThis as AnalyticsGlobalTarget).document;
  let initialized = false;

  function currentConsent(): ConsentPreference | null {
    try {
      if (options.getConsent) return options.getConsent();
    } catch {
      return null;
    }
    if (options.consent !== undefined) return options.consent;
    return readConsentPreference(options.storage);
  }

  function isEnabled(): boolean {
    return !disabled && provider !== "none" && id !== "" && currentConsent() === "accepted";
  }

  function track(event: string, props?: AnalyticsProps): void {
    if (!event || !isEnabled()) return;
    try {
      if (options.adapter) {
        options.adapter.track(event, props);
      } else {
        dispatchAnalyticsEvent(provider, id, event, props, target);
      }
    } catch {
      /* Nunca lanzar: la landing no debe romperse por analytics. */
    }
  }

  function init(): boolean {
    if (initialized || !isEnabled()) return false;
    try {
      if (options.adapter) {
        options.adapter.init?.();
        initialized = true;
        return true;
      }
      const url = analyticsScriptUrl(provider, id);
      if (!url) return false;
      if (provider === "ga4") bootstrapGa4(id, target);
      const onLoad =
        provider === "posthog" ? () => initPosthog(id, target) : undefined;
      let loaded: boolean;
      if (options.loadScript) {
        options.loadScript(url, onLoad);
        loaded = true;
      } else {
        loaded = defaultLoadScript(url, provider, doc, onLoad);
      }
      if (!loaded) return false;
      initialized = true;
      return true;
    } catch {
      return false;
    }
  }

  return { track, init, isEnabled };
}

// ---------- Instancia por defecto (la que usa la landing) ----------

let defaultTracker: AnalyticsTracker | null = null;

function getDefaultTracker(): AnalyticsTracker {
  if (!defaultTracker) {
    defaultTracker = createTracker({
      env: importMetaEnv(),
      getConsent: () => readConsentPreference(),
    });
  }
  return defaultTracker;
}

/** Envía un evento al provider configurado. No-op sin config/consent. Nunca lanza. */
export function track(event: string, props?: AnalyticsProps): void {
  getDefaultTracker().track(event, props);
}

/** Carga el script del provider si hay consentimiento aceptado. Ver createTracker().init. */
export function initAnalytics(): boolean {
  return getDefaultTracker().init();
}

export function isAnalyticsEnabled(): boolean {
  return getDefaultTracker().isEnabled();
}

/** Helper de tests: recrea la instancia por defecto en la próxima llamada. */
export function resetDefaultAnalyticsTracker(): void {
  defaultTracker = null;
}

// ---------- Delegación de clicks vía data-analytics ----------

export interface ParsedAnalyticsEvent {
  event: string;
  props: AnalyticsProps;
}

/**
 * Convierte el dataset de un elemento `data-analytics` en {event, props}.
 * - `data-analytics="cta_click"` => event.
 * - `data-analytics-location="hero"` => props.location ("location", "label",
 *   "question", "plan", "billing", ... cualquier sufijo data-analytics-*).
 * - `data-plan="pro"` existente en Pricing => props.plan (fallback).
 * - `billing` (fallback): query param `billing` del href (el toggle de
 *   Pricing actualiza los hrefs); para plan_select sin billing => "monthly".
 * - `label` (fallback para cta_click): texto visible del elemento.
 */
export function analyticsEventFromDataset(
  dataset: Record<string, string | undefined>,
  opts: { href?: string | null; text?: string | null } = {},
): ParsedAnalyticsEvent | null {
  const event = dataset.analytics?.trim();
  if (!event) return null;
  const props: AnalyticsProps = {};
  for (const [key, value] of Object.entries(dataset)) {
    if (!value || key === "analytics" || !key.startsWith("analytics") || key.length <= 9) {
      continue;
    }
    const raw = key.slice("analytics".length);
    const propName = raw.charAt(0).toLowerCase() + raw.slice(1);
    props[propName] = value;
  }
  if (dataset.plan && props.plan === undefined) props.plan = dataset.plan;
  if (props.billing === undefined && opts.href) {
    try {
      const billing = new URL(opts.href, "https://x.local").searchParams.get("billing");
      if (billing) props.billing = billing;
    } catch {
      /* href no parseable: se ignora el fallback */
    }
  }
  if (event === "plan_select" && props.billing === undefined) props.billing = "monthly";
  if (event === "cta_click" && props.label === undefined && opts.text) {
    const label = opts.text.replace(/\s+/g, " ").trim();
    if (label) props.label = label;
  }
  return { event, props };
}

interface AnalyticsElementLike {
  dataset?: Record<string, string | undefined>;
  textContent?: string | null;
  open?: boolean;
  getAttribute?: (name: string) => string | null;
  closest?: (selector: string) => AnalyticsElementLike | null;
}

export interface AnalyticsEventTargetLike {
  addEventListener: (type: string, listener: (event: Event) => void, options?: unknown) => void;
  removeEventListener: (type: string, listener: (event: Event) => void, options?: unknown) => void;
}

const boundDataAnalytics = new WeakMap<object, () => void>();

/**
 * Escucha clicks (delegación) y `toggle` de FAQ en `root` (default: document)
 * y emite el evento declarado con `data-analytics` en el elemento clicado.
 * No hace preventDefault: la navegación sigue su curso. Devuelve unbind().
 * Volver a bindear el mismo root es no-op (devuelve el unbind existente).
 */
export function bindDataAnalytics(
  root?: AnalyticsEventTargetLike | null,
  trackFn: (event: string, props?: AnalyticsProps) => void = track,
): () => void {
  const targetRoot: AnalyticsEventTargetLike | null =
    root ??
    (typeof document !== "undefined"
      ? (document as unknown as AnalyticsEventTargetLike)
      : null);
  if (!targetRoot) return () => {};
  const existing = boundDataAnalytics.get(targetRoot);
  if (existing) return existing;

  const emitFrom = (el: AnalyticsElementLike | null | undefined) => {
    if (!el) return;
    const parsed = analyticsEventFromDataset(el.dataset ?? {}, {
      href: el.getAttribute?.("href") ?? null,
      text: el.textContent ?? null,
    });
    if (parsed) trackFn(parsed.event, parsed.props);
  };

  const onClick = (event: Event) => {
    try {
      const raw = (event as { target?: unknown }).target as
        | AnalyticsElementLike
        | null
        | undefined;
      const el = typeof raw?.closest === "function" ? raw.closest("[data-analytics]") : null;
      emitFrom(el);
    } catch {
      /* noop */
    }
  };

  const onToggle = (event: Event) => {
    try {
      const el = (event as { target?: unknown }).target as AnalyticsElementLike | null | undefined;
      // Solo al abrir (la FAQ arranca cerrada): toggle con open=true.
      if (!el || el.open !== true) return;
      const match =
        typeof el.closest === "function" ? el.closest("[data-analytics]") : el;
      emitFrom(match);
    } catch {
      /* noop */
    }
  };

  targetRoot.addEventListener("click", onClick);
  targetRoot.addEventListener("toggle", onToggle, true);
  const unbind = () => {
    try {
      targetRoot.removeEventListener("click", onClick);
      targetRoot.removeEventListener("toggle", onToggle, true);
    } catch {
      /* noop */
    }
    boundDataAnalytics.delete(targetRoot);
  };
  boundDataAnalytics.set(targetRoot, unbind);
  return unbind;
}
