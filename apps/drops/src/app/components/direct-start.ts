// Entrada directa: /jugar trae en una sola respuesta el Drop y la partida ya abierta (Drops sin placa de inicio).
// SurveyApp los toma de acá en vez de volver a pedirlos. Si la página se recarga, se piden como siempre.
import type { Drop } from "./drop-types";

export type DirectStart = { drop: Drop; sessionId: string };

let current: DirectStart | null = null;
let sessionTaken = false;

export function setDirectStart(d: DirectStart) { current = d; sessionTaken = false; }
export const directDrop = (): Drop | null => current?.drop ?? null;

/** La partida recién abierta, una sola vez: si se vuelve a pedir, contesta el servidor (que sabe por qué carta va). */
export function takeDirectSession(dropId: string): string | null {
  if (!current || sessionTaken || current.drop.id !== dropId) return null;
  sessionTaken = true;
  return current.sessionId;
}
