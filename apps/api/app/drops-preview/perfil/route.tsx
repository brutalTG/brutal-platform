import { env } from '@/lib/env';
import { drop04Profile } from '@/lib/drop04';
import { drop04Image } from '@/lib/drop04-image';

export const runtime = 'nodejs';
export const maxDuration = 30;

// Solo en test: la imagen del personaje del Drop 04 tal como la manda el bot, para revisarla sin reclamar.
// /drops-preview/perfil?k=arq&pv=1&tiene=2&h=0.7&rr=0.6&c=casa_firma&a=No%20lo%20quiero,%20ando%20bien%20as%C3%AD&nick=Juli
export async function GET(req: Request) {
  if (env.brutalEnv !== 'test') return new Response('Solo en test', { status: 404 });
  const q = new URL(req.url).searchParams;
  const p = drop04Profile({
    key: q.get('k') ?? 'arq', h: Number(q.get('h') ?? 0.6), rr: Number(q.get('rr') ?? 0.5),
    pv: q.has('pv') ? Number(q.get('pv')) : null, tiene: Number(q.get('tiene') ?? 0),
    contra: q.get('c') ? { id: q.get('c'), a: q.get('a') } : null,
  });
  if (!p) return new Response('Personaje inválido (k = arq, reb, ata, vie o adu)', { status: 400 });
  return drop04Image(p, q.get('nick'));
}
