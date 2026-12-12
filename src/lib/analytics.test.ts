import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  analyticsEventFromDataset,
  analyticsScriptUrl,
  bindDataAnalytics,
  CONSENT_STORAGE_KEY,
  createTracker,
  dispatchAnalyticsEvent,
  initAnalytics,
  isDisabledEnv,
  normalizeProvider,
  readConsentPreference,
  resetDefaultAnalyticsTracker,
  resolveAnalyticsConfig,
  shouldShowConsentBanner,
  track,
  writeConsentPreference,
  type ConsentStorage,
} from "./analytics";

const PROD_ENV = { DEV: false, MODE: "production" } as const;

function fakeStorage(initial: Record<string, string> = {}): ConsentStorage & {
  data: Record<string, string>;
} {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

afterEach(() => {
  resetDefaultAnalyticsTracker();
  delete (globalThis as { gtag?: unknown }).gtag;
  delete (globalThis as { posthog?: unknown }).posthog;
});

describe("config: provider / ID / dev-test", () => {
  it("normalizeProvider acepta ga4/posthog sin importar mayúsculas y el resto es none", () => {
    expect(normalizeProvider("ga4")).toBe("ga4");
    expect(normalizeProvider(" GA4 ")).toBe("ga4");
    expect(normalizeProvider("PostHog")).toBe("posthog");
    expect(normalizeProvider("none")).toBe("none");
    expect(normalizeProvider("mixpanel")).toBe("none");
    expect(normalizeProvider(undefined)).toBe("none");
    expect(normalizeProvider(42)).toBe("none");
  });

  it("dev/test deshabilita: import.meta.env.DEV o MODE=test", () => {
    expect(isDisabledEnv({ DEV: true, MODE: "production" })).toBe(true);
    expect(isDisabledEnv({ DEV: false, MODE: "test" })).toBe(true);
    expect(isDisabledEnv({ DEV: false, MODE: "production" })).toBe(false);
    expect(isDisabledEnv({})).toBe(false);
  });

  it("resolveAnalyticsConfig lee PUBLIC_ANALYTICS_PROVIDER / PUBLIC_ANALYTICS_ID", () => {
    expect(
      resolveAnalyticsConfig({
        ...PROD_ENV,
        PUBLIC_ANALYTICS_PROVIDER: "ga4",
        PUBLIC_ANALYTICS_ID: " G-TEST123 ",
      }),
    ).toEqual({ provider: "ga4", id: "G-TEST123", disabled: false });
    expect(resolveAnalyticsConfig({ ...PROD_ENV })).toEqual({
      provider: "none",
      id: "",
      disabled: false,
    });
    expect(
      resolveAnalyticsConfig({
        DEV: true,
        MODE: "development",
        PUBLIC_ANALYTICS_PROVIDER: "posthog",
        PUBLIC_ANALYTICS_ID: "phc_x",
      }).disabled,
    ).toBe(true);
  });
});

describe("track no-op (sin provider, sin ID, dev/test, sin consentimiento)", () => {
  it("provider none o sin ID: no llama al adapter", () => {
    const adapter = { track: vi.fn(), init: vi.fn() };
    createTracker({
      provider: "none",
      id: "G-TEST",
      env: PROD_ENV,
      consent: "accepted",
      adapter,
    }).track("cta_click", { location: "hero", label: "X" });
    createTracker({
      provider: "ga4",
      id: "",
      env: PROD_ENV,
      consent: "accepted",
      adapter,
    }).track("cta_click", { location: "hero", label: "X" });
    expect(adapter.track).not.toHaveBeenCalled();
  });

  it("dev/test: track por defecto no llama a gtag aunque exista global", () => {
    const gtag = vi.fn();
    (globalThis as { gtag?: unknown }).gtag = gtag;
    // En Vitest, import.meta.env dispara el modo test => no-op forzado.
    track("cta_click", { location: "hero", label: "X" });
    expect(gtag).not.toHaveBeenCalled();
    expect(() => track("demo_open")).not.toThrow();
  });

  it("sin consentimiento aceptado no trackea; al aceptar, el mismo tracker sí", () => {
    const adapter = { track: vi.fn() };
    let pref: "accepted" | "rejected" | null = null;
    const tracker = createTracker({
      provider: "ga4",
      id: "G-TEST",
      env: PROD_ENV,
      adapter,
      getConsent: () => pref,
    });
    tracker.track("cta_click", { location: "nav", label: "Y" });
    pref = "rejected";
    tracker.track("cta_click", { location: "nav", label: "Y" });
    expect(adapter.track).not.toHaveBeenCalled();
    pref = "accepted";
    tracker.track("cta_click", { location: "nav", label: "Y" });
    expect(adapter.track).toHaveBeenCalledWith("cta_click", {
      location: "nav",
      label: "Y",
    });
  });

  it("nunca lanza si el provider no cargó o explota", () => {
    const sinGlobal = createTracker({
      provider: "ga4",
      id: "G-TEST",
      env: PROD_ENV,
      consent: "accepted",
      globalTarget: {},
    });
    expect(() => sinGlobal.track("demo_open")).not.toThrow();

    const explota = createTracker({
      provider: "posthog",
      id: "phc_test",
      env: PROD_ENV,
      consent: "accepted",
      globalTarget: {
        posthog: {
          capture: () => {
            throw new Error("boom");
          },
        },
      },
    });
    expect(() => explota.track("whatsapp_click")).not.toThrow();
    expect(explota.isEnabled()).toBe(true);
  });
});

describe("track con adapter mockeado y globales gtag/posthog", () => {
  it("adapter mockeado recibe nombre y props correctos", () => {
    const adapter = { track: vi.fn(), init: vi.fn() };
    const tracker = createTracker({
      provider: "ga4",
      id: "G-TEST",
      env: PROD_ENV,
      consent: "accepted",
      adapter,
    });
    tracker.track("plan_select", { plan: "pro", billing: "annual" });
    tracker.track("checkout_success", { order: "CO-123456" });
    expect(adapter.track).toHaveBeenCalledWith("plan_select", {
      plan: "pro",
      billing: "annual",
    });
    expect(adapter.track).toHaveBeenCalledWith("checkout_success", {
      order: "CO-123456",
    });
  });

  it("ga4: llama gtag('event', nombre, props)", () => {
    const gtag = vi.fn();
    const tracker = createTracker({
      provider: "ga4",
      id: "G-TEST",
      env: PROD_ENV,
      consent: "accepted",
      globalTarget: { gtag },
    });
    tracker.track("cta_click", { location: "pricing", label: "Elegir Pro" });
    expect(gtag).toHaveBeenCalledWith("event", "cta_click", {
      location: "pricing",
      label: "Elegir Pro",
    });
  });

  it("posthog: llama posthog.capture(nombre, props)", () => {
    const capture = vi.fn();
    const tracker = createTracker({
      provider: "posthog",
      id: "phc_test",
      env: PROD_ENV,
      consent: "accepted",
      globalTarget: { posthog: { capture } },
    });
    tracker.track("faq_open", { question: "¿Puedo probarlo antes de pagar?" });
    expect(capture).toHaveBeenCalledWith("faq_open", {
      question: "¿Puedo probarlo antes de pagar?",
    });
  });

  it("dispatchAnalyticsEvent: sin ID/provider none devuelve false", () => {
    const gtag = vi.fn();
    expect(dispatchAnalyticsEvent("ga4", "", "demo_open", undefined, { gtag })).toBe(false);
    expect(dispatchAnalyticsEvent("none", "G-X", "demo_open", undefined, { gtag })).toBe(false);
    expect(gtag).not.toHaveBeenCalled();
  });
});

describe("init: carga dinámica del script solo con consentimiento accepted", () => {
  it("analyticsScriptUrl por provider", () => {
    expect(analyticsScriptUrl("ga4", "G-ABC 1")).toContain(
      "googletagmanager.com/gtag/js?id=G-ABC%201",
    );
    expect(analyticsScriptUrl("posthog", "phc_x")).toContain("posthog.com/static/array.js");
    expect(analyticsScriptUrl("none", "G-X")).toBeNull();
    expect(analyticsScriptUrl("ga4", "")).toBeNull();
  });

  it("ga4: define stub gtag, carga el script una sola vez y agenda config", () => {
    const loads: string[] = [];
    const target: Record<string, unknown> = {};
    const tracker = createTracker({
      provider: "ga4",
      id: "G-TEST",
      env: PROD_ENV,
      consent: "accepted",
      globalTarget: target,
      loadScript: (src, onLoad) => {
        loads.push(src);
        onLoad?.();
      },
    });
    expect(tracker.init()).toBe(true);
    expect(loads).toHaveLength(1);
    expect(loads[0]).toContain("googletagmanager.com/gtag/js?id=G-TEST");
    expect(typeof target.gtag).toBe("function");
    expect(target.dataLayer).toContainEqual(["config", "G-TEST"]);
    // Segunda llamada: no recarga.
    expect(tracker.init()).toBe(false);
    expect(loads).toHaveLength(1);
  });

  it("posthog: al cargar el script llama posthog.init(id, {api_host})", () => {
    const init = vi.fn();
    const loads: string[] = [];
    const tracker = createTracker({
      provider: "posthog",
      id: "phc_test",
      env: PROD_ENV,
      consent: "accepted",
      globalTarget: { posthog: { init, capture: vi.fn() } },
      loadScript: (src, onLoad) => {
        loads.push(src);
        onLoad?.();
      },
    });
    expect(tracker.init()).toBe(true);
    expect(loads[0]).toContain("posthog");
    expect(init).toHaveBeenCalledWith(
      "phc_test",
      expect.objectContaining({ api_host: expect.stringContaining("posthog.com") }),
    );
  });

  it("sin consentimiento / sin ID / dev: init no carga nada y devuelve false", () => {
    const loadScript = vi.fn();
    const base = { env: PROD_ENV, loadScript, globalTarget: {} };
    expect(createTracker({ ...base, provider: "ga4", id: "G-T", consent: "rejected" }).init()).toBe(false);
    expect(createTracker({ ...base, provider: "ga4", id: "G-T", consent: null }).init()).toBe(false);
    expect(createTracker({ ...base, provider: "none", id: "G-T", consent: "accepted" }).init()).toBe(false);
    expect(createTracker({ ...base, provider: "ga4", id: "", consent: "accepted" }).init()).toBe(false);
    expect(
      createTracker({ provider: "ga4", id: "G-T", env: { DEV: true, MODE: "development" }, consent: "accepted", loadScript, globalTarget: {} }).init(),
    ).toBe(false);
    expect(loadScript).not.toHaveBeenCalled();
    // initAnalytics por defecto (test mode) tampoco carga nada ni lanza.
    expect(() => initAnalytics()).not.toThrow();
    expect(initAnalytics()).toBe(false);
  });

  it("con adapter: init delega en adapter.init una sola vez", () => {
    const adapter = { track: vi.fn(), init: vi.fn() };
    const tracker = createTracker({
      provider: "posthog",
      id: "phc_test",
      env: PROD_ENV,
      consent: "accepted",
      adapter,
    });
    expect(tracker.init()).toBe(true);
    expect(tracker.init()).toBe(false);
    expect(adapter.init).toHaveBeenCalledTimes(1);
  });
});

describe("consentimiento en storage", () => {
  it("guarda y lee accepted/rejected con la clave pública", () => {
    const storage = fakeStorage();
    expect(readConsentPreference(storage)).toBeNull();
    expect(writeConsentPreference("accepted", storage)).toBe(true);
    expect(storage.data[CONSENT_STORAGE_KEY]).toBe("accepted");
    expect(readConsentPreference(storage)).toBe("accepted");
    expect(writeConsentPreference("rejected", storage)).toBe(true);
    expect(readConsentPreference(storage)).toBe("rejected");
  });

  it("valores basura o storage que explota => null / false sin lanzar", () => {
    expect(readConsentPreference(fakeStorage({ [CONSENT_STORAGE_KEY]: "quiza" }))).toBeNull();
    const roto: ConsentStorage = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(() => readConsentPreference(roto)).not.toThrow();
    expect(readConsentPreference(roto)).toBeNull();
    expect(writeConsentPreference("accepted", roto)).toBe(false);
    expect(readConsentPreference(null)).toBeNull();
  });

  it("shouldShowConsentBanner: solo sin preferencia guardada (respeta lo guardado)", () => {
    expect(shouldShowConsentBanner(null)).toBe(true);
    expect(shouldShowConsentBanner("accepted")).toBe(false);
    expect(shouldShowConsentBanner("rejected")).toBe(false);
  });
});

describe("data-analytics: parseo de props desde el dataset", () => {
  it("cta_click con location y label", () => {
    expect(
      analyticsEventFromDataset({
        analytics: "cta_click",
        analyticsLocation: "hero",
        analyticsLabel: "Prueba gratis 7 días",
      }),
    ).toEqual({
      event: "cta_click",
      props: { location: "hero", label: "Prueba gratis 7 días" },
    });
  });

  it("plan_select: plan de data-plan y billing del href (toggle anual)", () => {
    expect(
      analyticsEventFromDataset(
        { analytics: "plan_select", plan: "pro", analyticsPlan: "pro" },
        { href: "/checkout?plan=pro&billing=annual" },
      ),
    ).toEqual({ event: "plan_select", props: { plan: "pro", billing: "annual" } });
    // Sin billing en el href, plan_select cae a monthly (default de la landing).
    expect(
      analyticsEventFromDataset({ analytics: "plan_select", plan: "starter" }),
    ).toEqual({ event: "plan_select", props: { plan: "starter", billing: "monthly" } });
  });

  it("faq_open con question, demo_open/whatsapp_click sin props, sin evento => null", () => {
    expect(
      analyticsEventFromDataset({
        analytics: "faq_open",
        analyticsQuestion: "¿Puedo cancelar cuando quiera?",
      }),
    ).toEqual({
      event: "faq_open",
      props: { question: "¿Puedo cancelar cuando quiera?" },
    });
    expect(analyticsEventFromDataset({ analytics: "demo_open" })).toEqual({
      event: "demo_open",
      props: {},
    });
    expect(analyticsEventFromDataset({ analytics: "whatsapp_click" })?.event).toBe(
      "whatsapp_click",
    );
    expect(analyticsEventFromDataset({ plan: "pro" })).toBeNull();
    expect(analyticsEventFromDataset({})).toBeNull();
  });

  it("cta_click sin label declarado usa el texto visible (colapsado)", () => {
    expect(
      analyticsEventFromDataset(
        { analytics: "cta_click", analyticsLocation: "nav" },
        { text: "  7 días\n  gratis " },
      ),
    ).toEqual({
      event: "cta_click",
      props: { location: "nav", label: "7 días gratis" },
    });
  });
});

describe("bindDataAnalytics (delegación click/toggle)", () => {
  function fakeRoot() {
    const listeners = new Map<string, Array<(e: never) => void>>();
    return {
      listeners,
      addEventListener(type: string, fn: (e: never) => void) {
        listeners.set(type, [...(listeners.get(type) ?? []), fn]);
      },
      removeEventListener(type: string, fn: (e: never) => void) {
        listeners.set(type, (listeners.get(type) ?? []).filter((f) => f !== fn));
      },
      emit(type: string, event: unknown) {
        for (const fn of listeners.get(type) ?? []) fn(event as never);
      },
    };
  }

  function fakeElement(
    dataset: Record<string, string>,
    opts: { href?: string | null; text?: string; open?: boolean } = {},
  ) {
    const el: Record<string, unknown> = {
      dataset,
      textContent: opts.text ?? "",
      open: opts.open,
      getAttribute: (name: string) => (name === "href" ? (opts.href ?? null) : null),
      closest: (sel: string) => (sel === "[data-analytics]" && dataset.analytics ? el : null),
    };
    return el;
  }

  it("click delega cta_click/plan_select/demo_open/whatsapp_click y respeta unbind", () => {
    const root = fakeRoot();
    const trackFn = vi.fn();
    const unbind = bindDataAnalytics(root, trackFn);

    root.emit("click", {
      target: fakeElement(
        { analytics: "cta_click", analyticsLocation: "mobile_bar", analyticsLabel: "Empezar gratis" },
      ),
    });
    root.emit("click", {
      target: fakeElement(
        { analytics: "plan_select", plan: "enterprise", analyticsPlan: "enterprise" },
        { href: "/checkout?plan=enterprise&billing=monthly" },
      ),
    });
    root.emit("click", { target: fakeElement({ analytics: "demo_open" }) });
    root.emit("click", { target: fakeElement({ analytics: "whatsapp_click" }) });
    root.emit("click", { target: fakeElement({}) }); // sin data-analytics: closest => null

    expect(trackFn).toHaveBeenCalledWith("cta_click", {
      location: "mobile_bar",
      label: "Empezar gratis",
    });
    expect(trackFn).toHaveBeenCalledWith("plan_select", {
      plan: "enterprise",
      billing: "monthly",
    });
    expect(trackFn).toHaveBeenCalledWith("demo_open", {});
    expect(trackFn).toHaveBeenCalledWith("whatsapp_click", {});
    expect(trackFn).toHaveBeenCalledTimes(4);

    unbind();
    root.emit("click", { target: fakeElement({ analytics: "demo_open" }) });
    expect(trackFn).toHaveBeenCalledTimes(4);
  });

  it("toggle de FAQ solo emite faq_open al abrir (open=true), no al cerrar", () => {
    const root = fakeRoot();
    const trackFn = vi.fn();
    bindDataAnalytics(root, trackFn);
    const dataset = {
      analytics: "faq_open",
      analyticsQuestion: "¿Funciona en el celular?",
    };
    root.emit("toggle", { target: fakeElement(dataset, { open: false }) });
    expect(trackFn).not.toHaveBeenCalled();
    root.emit("toggle", { target: fakeElement(dataset, { open: true }) });
    expect(trackFn).toHaveBeenCalledWith("faq_open", {
      question: "¿Funciona en el celular?",
    });
  });
});

// ---------- HTML generado (dist/) ----------

const distDir = fileURLToPath(new URL("../../dist/", import.meta.url));
const indexDistPath = fileURLToPath(new URL("../../dist/index.html", import.meta.url));
const hasDist = existsSync(indexDistPath);

function readDistTexts(): { html: string; all: string } {
  const htmlParts: string[] = [];
  const allParts: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".html") || entry.name.endsWith(".js")) {
        const content = readFileSync(full, "utf-8");
        allParts.push(content);
        if (entry.name.endsWith(".html")) htmlParts.push(content);
      }
    }
  };
  walk(distDir);
  return { html: htmlParts.join("\n"), all: allParts.join("\n") };
}

describe.skipIf(!hasDist)("HTML generado: data-analytics en CTAs/planes y banner (dist/)", () => {
  const html = readFileSync(indexDistPath, "utf-8");
  const dist = readDistTexts();

  it("cta_click presente en nav, hero, footer y mobile_bar con label", () => {
    expect(html.match(/data-analytics="cta_click"/g)?.length).toBeGreaterThanOrEqual(4);
    for (const location of ["nav", "hero", "footer", "mobile_bar"]) {
      expect(html).toContain(`data-analytics-location="${location}"`);
    }
    expect(html).toContain('data-analytics-label="Prueba gratis 7 días"');
    expect(html).toContain('data-analytics-label="Empezar gratis"');
  });

  it("plan_select en los 3 planes de pricing (con data-plan por plan)", () => {
    expect(html.match(/data-analytics="plan_select"/g)?.length).toBeGreaterThanOrEqual(3);
    for (const plan of ["starter", "pro", "enterprise"]) {
      expect(html).toContain(`data-plan="${plan}"`);
      expect(html).toContain(`data-analytics-plan="${plan}"`);
    }
  });

  it("demo_open, whatsapp_click y faq_open (con question) instrumentados", () => {
    expect(html).toContain('data-analytics="demo_open"');
    expect(html.match(/data-analytics="whatsapp_click"/g)?.length).toBeGreaterThanOrEqual(2);
    expect(html).toContain('data-analytics="faq_open"');
    expect(html).toContain("data-analytics-question=");
    expect(html).toContain("¿Puedo probarlo antes de pagar?");
  });

  it("checkout: checkout_start, checkout_submit y checkout_success en el bundle", () => {
    for (const event of ["checkout_start", "checkout_submit", "checkout_success"]) {
      expect(dist.all).toContain(event);
    }
    expect(dist.all).toContain("plan_select");
  });

  it("banner de consentimiento en el HTML (Aceptar/Rechazar, oculto hasta decidir)", () => {
    expect(html).toContain('id="consent-banner"');
    expect(html).toContain("data-analytics-consent-banner");
    expect(html).toContain("Aceptar");
    expect(html).toContain("Rechazar");
    expect(dist.all).toContain(CONSENT_STORAGE_KEY);
  });

  it("sin provider configurado: ningún <script src> de terceros en el HTML", () => {
    expect(dist.html).not.toMatch(
      /<script[^>]+src="https?:\/\/[^"]*(googletagmanager\.com|posthog\.com)/,
    );
  });
});
