// De quién es cada respuesta cuando alguien jugó por la web y después reclamó con un número que Brutal ya conocía:
// la partida pasa a ese número, pero la respuesta queda con el seudónimo del invitado (lo observado no se reescribe).

/** Pone cada respuesta a nombre del dueño actual de su partida. Sin partida (o sin mudanza), queda como está. */
export function followSessions<T extends { pseudonym_id: string; session_id?: string | null }>(
  obs: T[], sessions: { id: string; pseudonym_id: string }[],
): T[] {
  const owner = new Map(sessions.map((s) => [s.id, s.pseudonym_id]));
  return obs.map((o) => {
    const now = o.session_id ? owner.get(o.session_id) : undefined;
    return now && now !== o.pseudonym_id ? { ...o, pseudonym_id: now } : o;
  });
}
