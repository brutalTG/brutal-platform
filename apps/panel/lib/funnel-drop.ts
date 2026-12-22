// A qué Drop pertenece cada persona nueva cuando hay más de uno en juego. Sin base de datos: se prueba solo.

/**
 * Se queda con la gente de este Drop: la que lo jugó o la que abrió su link. Quien abrió o jugó solo otro, afuera.
 * Quien no tiene ningún dato todavía (recién le escribió al bot) queda: no se sabe a cuál va.
 */
export function ofDrop<T extends { id: string }>(
  nodes: T[], drop: { id: string; slug: string },
  starts: { node_id: string; drop_slug: string }[], plays: { node_id: string; drop_id: string }[],
): T[] {
  const mine = new Set([...starts.filter((s) => s.drop_slug === drop.slug), ...plays.filter((p) => p.drop_id === drop.id)].map((x) => x.node_id));
  const known = new Set([...starts, ...plays].map((x) => x.node_id));
  return nodes.filter((n) => mine.has(n.id) || !known.has(n.id));
}

/** Campañas del equipo para probar (prueba-claude, qa…): no son gente de los anuncios. */
export const isInternalCampaign = (name: string) => /^(bauti|brutal|claude-check)$|^(qa|test|prueba)/i.test(name);

/** Drop que cae directo en la primera carta: qué hizo cada persona con ella. Contestarla implica haberla visto y tocado. */
export function firstCard(events: Set<string> | undefined, position: number) {
  const answered = position >= 1;
  const touched = answered || Boolean(events?.has('card_touch'));
  return { seen: touched || Boolean(events?.has('card_view')), touched, answered };
}
