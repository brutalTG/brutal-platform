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
