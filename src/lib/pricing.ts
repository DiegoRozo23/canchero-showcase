export type Billing = "monthly" | "annual";
export type PlanId = "starter" | "pro" | "enterprise";

export interface Plan {
  id: PlanId;
  name: string;
  monthlyCOP: number;
  tagline: string;
  featured?: boolean;
  features: string[];
}

export const PLANS: Plan[] = [
  {
    id: "starter",
    name: "Starter",
    monthlyCOP: 99000,
    tagline: "1–2 canchas",
    features: ["2 canchas", "1 sede", "WhatsApp", "Agenda", "Avisos automáticos"],
  },
  {
    id: "pro",
    name: "Pro",
    monthlyCOP: 199000,
    tagline: "Cancha llena, caja cuadrada",
    featured: true,
    features: ["6 canchas", "2 sedes", "Cobro de adelanto", "Lista de espera", "Reportes", "Avisos 24 h y 1 h"],
  },
  {
    id: "enterprise",
    name: "Enterprise",
    monthlyCOP: 449000,
    tagline: "Todas las sedes",
    features: ["Canchas ilimitadas", "Sedes ilimitadas", "Torneos y ligas", "Soporte prioritario", "Reportes por sede"],
  },
];

export function getPlan(id: string | null | undefined): Plan {
  return PLANS.find((p) => p.id === id) ?? PLANS[1];
}

/** Anual = 10 meses de 12 (ahorro 20%, i.e. 2 meses gratis). */
export function annualTotalCOP(monthlyCOP: number): number {
  return monthlyCOP * 10;
}

export function priceFor(plan: Plan, billing: Billing): number {
  return billing === "annual" ? annualTotalCOP(plan.monthlyCOP) : plan.monthlyCOP;
}

export function monthlyEquivalentCOP(plan: Plan, billing: Billing): number {
  return billing === "annual" ? Math.round(annualTotalCOP(plan.monthlyCOP) / 12) : plan.monthlyCOP;
}

const copFormatter = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

export function formatCOP(amount: number): string {
  return copFormatter.format(amount).replace(/\s/g, " ");
}

// ---------- Validación ----------
export interface CheckoutForm {
  name: string;
  complex: string;
  email: string;
  phone: string;
}

export type FormErrors = Partial<Record<keyof CheckoutForm, string>>;

export function validateEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

/** Acepta +57 seguido de 10 dígitos (móvil CO) o 10 dígitos solos. Limpia espacios/guiones. */
export function normalizePhone(phone: string): string {
  return phone.replace(/[\s\-()]/g, "");
}

export function validatePhone(phone: string): boolean {
  const digits = normalizePhone(phone).replace(/^\+57/, "").replace(/^57(?=\d{10}$)/, "");
  return /^3\d{9}$/.test(digits);
}

export function validateCheckoutForm(form: CheckoutForm): FormErrors {
  const errors: FormErrors = {};
  if (form.name.trim().length < 2) errors.name = "Escribe tu nombre.";
  if (form.complex.trim().length < 2) errors.complex = "Escribe el nombre de tu complejo.";
  if (!validateEmail(form.email)) errors.email = "Correo no válido (ej: nombre@correo.com).";
  if (!validatePhone(form.phone)) errors.phone = "Celular colombiano no válido: 10 dígitos empezando por 3 (ej: 300 123 4567).";
  return errors;
}

// ---------- Resumen de orden ----------
export interface OrderSummary {
  planId: PlanId;
  planName: string;
  billing: Billing;
  billingLabel: string;
  totalCOP: number;
  totalFormatted: string;
  monthlyEquivalentFormatted: string;
  note: string;
}

export function buildOrderSummary(planId: string | null, billing: string | null): OrderSummary {
  const plan = getPlan(planId);
  const b: Billing = billing === "annual" ? "annual" : "monthly";
  const total = priceFor(plan, b);
  return {
    planId: plan.id,
    planName: plan.name,
    billing: b,
    billingLabel: b === "annual" ? "Anual (10 meses, ahorras 20%)" : "Mensual",
    totalCOP: total,
    totalFormatted: formatCOP(total),
    monthlyEquivalentFormatted: formatCOP(monthlyEquivalentCOP(plan, b)),
    note: "Precios en COP, IVA no incluido. Pro/Enterprise: +2% por adelanto cobrado.",
  };
}

export function generateOrderNumber(seed?: number): string {
  const n = seed ?? Math.floor(Math.random() * 900000) + 100000;
  return `CO-${String(n).padStart(6, "0")}`;
}
