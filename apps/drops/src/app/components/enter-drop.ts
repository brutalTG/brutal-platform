// ============================================================
// ENTRAR AL DROP SIN RECARGAR
// ============================================================
// El onboarding termina con el link personal del Drop (/a/<código>). Antes se abría como página nueva:
// /a/<código> canjeaba el código y recargaba de nuevo en /?access=…, dos cargas completas en negro.
// Acá se canjea el código desde la página que ya está abierta y se pasa al Drop dentro de la misma app.
// Si algo falla, se vuelve al camino de siempre (abrir el link).
// ============================================================

import { API_BASE } from "./api-base";
import { setStandaloneAccessToken } from "./access-context";

/** Precarga lo que viene después del onboarding mientras la persona completa sus datos. */
export function preloadDrop(experience?: string | null) {
  import("./SurveyApp").catch(() => {});
  if (experience && experience.startsWith("/")) {
    try {
      const l = document.createElement("link");
      l.rel = "prefetch";
      l.href = experience;
      l.as = "document";
      document.head.appendChild(l);
    } catch {}
  }
}

/** Canjea el link del Drop y devuelve a qué ruta de la app ir; null si hay que abrir el link de siempre. */
export async function redeemDropLink(dropUrl: string): Promise<string | null> {
  try {
    const u = new URL(dropUrl, window.location.origin);
    const [kind, code] = u.pathname.split("/").filter(Boolean);
    if (u.origin !== window.location.origin || kind !== "a" || !code) return null;
    const res = await fetch(`${API_BASE}/access`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
    if (!res.ok) return null;
    const r = (await res.json()) as { token?: string; destination?: string };
    if (!r.token) return null;
    setStandaloneAccessToken(r.token);
    if (r.destination === "drop") return "/";
    if (r.destination === "profile") return "/?screen=profile";
    return null; // onboarding u otro: que siga el camino de siempre
  } catch {
    return null;
  }
}
