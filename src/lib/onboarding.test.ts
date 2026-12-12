import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { onboardingApiUrl, panelUrl, siteConfig } from "../config";
import {
  buildOnboardingStartUrl,
  buildPanelOnboardingUrl,
  loadOnboardingSession,
  normalizeTelefono,
  ONBOARDING_ERROR_MESSAGE,
  ONBOARDING_STORAGE_KEY,
  saveOnboardingSession,
  startOnboarding,
  type OnboardingFetch,
  type OnboardingStorage,
} from "./onboarding";

class MemoryStorage implements OnboardingStorage {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  get size(): number {
    return this.map.size;
  }
}

const input = {
  nombreComplejo: "Complejo Las Palmas",
  email: "admin@palmas.co",
  telefono: "300 123 4567",
};

function okFetch(body: unknown, status = 201): OnboardingFetch {
  return vi.fn(async () => ({ ok: true, status, json: async () => body }));
}

describe("config: onboardingApiUrl / panelUrl con defaults locales", () => {
  it("defaults locales documentados (localhost:3001 / localhost:5173)", () => {
    expect(onboardingApiUrl).toBe("http://localhost:3001");
    expect(panelUrl).toBe("http://localhost:5173");
    expect(siteConfig.onboardingApiUrl).toBe(onboardingApiUrl);
    expect(siteConfig.panelUrl).toBe(panelUrl);
  });

  it("arma las URLs del flujo sin slashes duplicados", () => {
    expect(buildOnboardingStartUrl("http://localhost:3001/")).toBe(
      "http://localhost:3001/onboarding/start",
    );
    expect(buildPanelOnboardingUrl("http://localhost:5173/", "t-1", "tok-1")).toBe(
      "http://localhost:5173/onboarding?tenantId=t-1&token=tok-1",
    );
    expect(buildOnboardingStartUrl("")).toBeNull();
    expect(buildPanelOnboardingUrl("", "t-1", "tok-1")).toBeNull();
  });

  it("codifica tenantId/token en la URL del panel", () => {
    const url = buildPanelOnboardingUrl("http://localhost:5173", "t 1", "a+b/c=");
    expect(url).toContain("tenantId=t%201");
    expect(url).toContain("token=a%2Bb%2Fc%3D");
  });
});

describe("normalizeTelefono → +57 + 10 dígitos", () => {
  it("acepta móvil CO con y sin +57", () => {
    expect(normalizeTelefono("300 123 4567")).toBe("+573001234567");
    expect(normalizeTelefono("573001234567")).toBe("+573001234567");
    expect(normalizeTelefono("+57 320 123 4567")).toBe("+573201234567");
  });
});

describe("startOnboarding: éxito (201 del backend)", () => {
  it("llama POST /onboarding/start, guarda la sesión y redirige al panel", async () => {
    const storage = new MemoryStorage();
    const redirect = vi.fn();
    const fetchImpl = okFetch({
      tenantId: "tenant-123",
      token: "tok-abc",
      qr: "data:image/png;base64,…",
      expiresAt: "2026-12-12T16:00:00.000Z",
    });

    const result = await startOnboarding(input, {
      apiUrl: "http://localhost:3001/",
      panelUrl: "http://localhost:5173",
      fetchImpl,
      storage,
      redirect,
    });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = (fetchImpl as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toBe("http://localhost:3001/onboarding/start");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(init.body)).toEqual({
      nombreComplejo: "Complejo Las Palmas",
      email: "admin@palmas.co",
      telefono: "+573001234567",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("se esperaba éxito");
    expect(result.session).toEqual({
      tenantId: "tenant-123",
      token: "tok-abc",
      expiresAt: "2026-12-12T16:00:00.000Z",
    });
    expect(result.redirectUrl).toBe(
      "http://localhost:5173/onboarding?tenantId=tenant-123&token=tok-abc",
    );
    expect(redirect).toHaveBeenCalledWith(result.redirectUrl);

    const stored = storage.getItem(ONBOARDING_STORAGE_KEY);
    expect(stored).toBeTruthy();
    expect(JSON.parse(stored!)).toEqual(result.session);
    expect(loadOnboardingSession(storage)).toEqual(result.session);
  });

  it("sin expiresAt en la respuesta guarda expiresAt null y redirige igual", async () => {
    const storage = new MemoryStorage();
    const redirect = vi.fn();
    const result = await startOnboarding(input, {
      fetchImpl: okFetch({ tenantId: "t-9", token: "tok-9" }),
      storage,
      redirect,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("se esperaba éxito");
    expect(result.session.expiresAt).toBeNull();
    expect(redirect).toHaveBeenCalledWith(
      "http://localhost:5173/onboarding?tenantId=t-9&token=tok-9",
    );
  });
});

describe("startOnboarding: fallos → error claro, sin sesión ni redirección (sin éxito)", () => {
  it("429 rate limit: mensaje «intenta de nuevo en un minuto», sin guardar ni redirigir", async () => {
    const storage = new MemoryStorage();
    const redirect = vi.fn();
    const fetchImpl: OnboardingFetch = vi.fn(async () => ({
      ok: false,
      status: 429,
      json: async () => ({ message: "Too Many Requests" }),
    }));

    const result = await startOnboarding(input, { fetchImpl, storage, redirect });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("se esperaba fallo");
    expect(result.code).toBe("rate_limited");
    expect(result.status).toBe(429);
    expect(result.message).toBe(ONBOARDING_ERROR_MESSAGE);
    expect(result.message).toMatch(/no pudimos crear tu cuenta/i);
    expect(result.message).toMatch(/intenta de nuevo en un minuto/i);
    expect(redirect).not.toHaveBeenCalled();
    expect(storage.size).toBe(0);
    expect(loadOnboardingSession(storage)).toBeNull();
  });

  it("400 validación del backend: mismo error claro, sin éxito", async () => {
    const storage = new MemoryStorage();
    const redirect = vi.fn();
    const fetchImpl: OnboardingFetch = vi.fn(async () => ({
      ok: false,
      status: 400,
      json: async () => ({ message: "faltan campos" }),
    }));

    const result = await startOnboarding(input, { fetchImpl, storage, redirect });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("se esperaba fallo");
    expect(result.code).toBe("bad_request");
    expect(result.status).toBe(400);
    expect(result.message).toMatch(/no pudimos crear tu cuenta/i);
    expect(redirect).not.toHaveBeenCalled();
    expect(storage.size).toBe(0);
  });

  it("error de red (fetch rechaza): error claro, sin éxito", async () => {
    const storage = new MemoryStorage();
    const redirect = vi.fn();
    const fetchImpl: OnboardingFetch = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });

    const result = await startOnboarding(input, { fetchImpl, storage, redirect });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("se esperaba fallo");
    expect(result.code).toBe("network_error");
    expect(result.message).toBe(ONBOARDING_ERROR_MESSAGE);
    expect(result.message).toMatch(/intenta de nuevo en un minuto/i);
    expect(redirect).not.toHaveBeenCalled();
    expect(storage.size).toBe(0);
  });

  it("sin URL del API configurada: error claro de configuración, sin llamar fetch", async () => {
    const storage = new MemoryStorage();
    const redirect = vi.fn();
    const fetchImpl = vi.fn(async () => {
      throw new Error("no debería llamarse");
    });

    const result = await startOnboarding(input, {
      apiUrl: "",
      panelUrl: "http://localhost:5173",
      fetchImpl,
      storage,
      redirect,
    });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("se esperaba fallo");
    expect(result.code).toBe("missing_config");
    expect(result.detail).toMatch(/PUBLIC_ONBOARDING_API_URL/);
    expect(result.message).toMatch(/no pudimos crear tu cuenta/i);
    expect(result.message).toMatch(/intenta de nuevo en un minuto/i);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
    expect(storage.size).toBe(0);
  });

  it("sin URL del panel configurada: error claro, sin crear la cuenta", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("no debería llamarse");
    });

    const result = await startOnboarding(input, {
      apiUrl: "http://localhost:3001",
      panelUrl: " ",
      fetchImpl,
      storage: new MemoryStorage(),
    });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("se esperaba fallo");
    expect(result.code).toBe("missing_config");
    expect(result.detail).toMatch(/PUBLIC_PANEL_URL/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("respuesta 201 sin tenantId/token: respuesta inválida, sin éxito", async () => {
    const storage = new MemoryStorage();
    const redirect = vi.fn();

    const result = await startOnboarding(input, {
      fetchImpl: okFetch({ tenantId: "t-1" }),
      storage,
      redirect,
    });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("se esperaba fallo");
    expect(result.code).toBe("invalid_response");
    expect(result.message).toBe(ONBOARDING_ERROR_MESSAGE);
    expect(redirect).not.toHaveBeenCalled();
    expect(storage.size).toBe(0);
  });
});

describe("sesión en storage", () => {
  it("save/load roundtrip y null con storage corrupto", () => {
    const storage = new MemoryStorage();
    const session = { tenantId: "t-1", token: "tok-1", expiresAt: "2026-12-12T16:00:00Z" };
    expect(saveOnboardingSession(session, storage)).toBe(true);
    expect(loadOnboardingSession(storage)).toEqual(session);

    storage.setItem(ONBOARDING_STORAGE_KEY, "{roto");
    expect(loadOnboardingSession(storage)).toBeNull();
    expect(saveOnboardingSession(session, null)).toBe(false);
  });
});

// Integración en el bundle: el checkout construido trae el cableado completo
// (requiere `npm run build` previo; se salta sin dist/, como el resto de la suite).
const distPath = (p: string) => fileURLToPath(new URL(`../../dist/${p}`, import.meta.url));
const hasDist = existsSync(distPath("checkout/index.html"));

function checkoutJsText(): string {
  const dir = distPath("_astro");
  if (!existsSync(dir)) return "";
  return readdirSync(dir)
    .filter((f) => f.includes("checkout") && f.endsWith(".js"))
    .map((f) => readFileSync(`${dir}/${f}`, "utf-8"))
    .join("\n");
}

describe.skipIf(!hasDist)("checkout construido: onboarding cableado", () => {
  const html = readFileSync(distPath("checkout/index.html"), "utf-8");

  it("el HTML trae el config de onboarding, el error de formulario y el éxito oculto", () => {
    expect(html).toContain("onboarding-data");
    expect(html).toContain("http://localhost:3001");
    expect(html).toContain("http://localhost:5173");
    expect(html).toContain('id="err-onboarding"');
    expect(html).toContain('id="success"');
    expect(html).toContain("hidden");
  });

  it("el JS llama a /onboarding/start y redirige a /onboarding?tenantId=", () => {
    const js = checkoutJsText();
    expect(js).toContain("/onboarding/start");
    expect(js).toContain("/onboarding?tenantId=");
    expect(js).toContain(ONBOARDING_STORAGE_KEY);
    expect(js).toContain("No pudimos crear tu cuenta, intenta de nuevo en un minuto.");
  });
});
