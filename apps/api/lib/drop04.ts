// ============================================================
// DROP 04 · ¿HASTA DÓNDE LLEGA TU FUTURO? — el personaje que manda el bot
// ============================================================
// La experiencia (apps/drops/public/x/futuro/) calcula el personaje en el teléfono y lo manda como la última
// escena (carta d04-15-perfil). Acá se valida contra listas fijas: la imagen que manda el bot nunca lleva texto
// escrito por el teléfono, solo personajes, frases y respuestas que ya están en este archivo.
// ============================================================

export const PERFILES = {
  arq: { n: 'El arquitecto sin terreno', f: 'Tenés los planos de toda tu vida. Lo único que no aparece es el terreno.' },
  reb: { n: 'El rebelde con agenda', f: 'La casa, el anillo y el nene no están en tu lista. Pero lista tenés, y larga.' },
  ata: { n: 'El atajador de penales', f: 'Querés lo mismo que todos, pero primero hay que sacar la de hoy. Y mañana, otra.' },
  vie: { n: 'El viernes eterno', f: 'El futuro te queda grande. Y la verdad, ni lo extrañás.' },
  adu: { n: 'El adulto del grupo', f: 'Tenés lo que tus viejos tenían a tu edad. Tus amigos te piden consejos y vos no sabés ni cómo llegaste.' },
} as const;
export type PerfilKey = keyof typeof PERFILES;

/** Las respuestas de los sellos (carta 3), tal como están en la experiencia. */
export const SELLOS = ['Lo quiero, pero todavía no estoy para eso', 'Lo quiero, pero Argentina no me tira un centro', 'No lo quiero, ando bien así', 'Ya lo tengo o estoy en eso'] as const;

export type Drop04Profile = {
  key: PerfilKey;
  name: string;
  phrase: string;
  /** 0 = vivís al día, 1 = mirás lejos. */
  horizon: number;
  /** 0 = no lo querés, 1 = lo esperás. */
  hope: number;
  /** Cuántas de casa, hijos y laburo estable tenían sus viejos a su edad (null si no contestó). */
  parents: number | null;
  /** Cuántas tiene él o ella. */
  mine: number;
  /** Una contradicción entre dos respuestas propias, o null. */
  contradiction: string | null;
};

const unit = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0.5;
};
const count3 = (v: unknown) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 3 ? n : null;
};
const low = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** La contradicción, armada acá con textos fijos. Solo se acepta un sello que existe. */
export function contradictionText(raw: unknown): string | null {
  const c = raw as { id?: unknown; a?: unknown } | null;
  if (!c || typeof c !== 'object') return null;
  const a = String(c.a ?? '');
  if (!(SELLOS as readonly string[]).includes(a)) return null;
  if (c.id === 'hijos') return `A los hijos les pusiste «${low(a)}». Pero con la Argentina de 2046 arreglada dijiste «ahí sí».`;
  if (c.id === 'casa_no_firma') return `A la casa propia le pusiste «${low(a)}». Pero cuando te ofrecimos el crédito, no firmaste: «no me ato a nada».`;
  if (c.id === 'casa_firma') return `Dijiste que la casa propia «${low(a)}». Pero el crédito lo firmaste.`;
  return null;
}

/** El personaje a partir de lo que guardó la escena final (signal.observations.value). Null si no sirve. */
export function drop04Profile(value: unknown): Drop04Profile | null {
  const v = value as Record<string, unknown> | null;
  if (!v || typeof v !== 'object') return null;
  const key = String(v.key ?? '') as PerfilKey;
  if (!(key in PERFILES)) return null;
  return {
    key,
    name: PERFILES[key].n,
    phrase: PERFILES[key].f,
    horizon: unit(v.h),
    hope: unit(v.rr),
    parents: count3(v.pv),
    mine: count3(v.tiene) ?? 0,
    contradiction: contradictionText(v.contra),
  };
}

/** Lo que acompaña la imagen en WhatsApp. */
export function drop04Caption(p: Drop04Profile) {
  return `Te salió: ${p.name}.\n${p.phrase}`;
}
