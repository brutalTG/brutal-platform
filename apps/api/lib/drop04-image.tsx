import 'server-only';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import type { Drop04Profile } from './drop04';
import { env } from './env';

// La placa del personaje del Drop 04, con la estética de la experiencia: fanzine fotocopiado,
// papel, tinta negra y un solo naranja. 1080 × 1350 (se ve entera en el chat de WhatsApp).
const PAPER = '#F4F1EA';
const INK = '#111111';
const OR = '#FF5A1F';
const MUT = '#6D675D';
const W = 1080;
const H = 1350;

type Font = { name: string; data: ArrayBuffer; weight: 700 | 800 | 900; style: 'normal' };
let fonts: Promise<Font[]> | null = null;
function loadFonts() {
  const buf = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  fonts ??= Promise.all([
    readFile(join(process.cwd(), 'assets/fonts/ArchivoBlack-Regular.ttf')),
    readFile(join(process.cwd(), 'assets/fonts/Archivo-Bold.ttf')),
  ]).then(([black, bold]) => [
    { name: 'Archivo Black', data: buf(black), weight: 900 as const, style: 'normal' as const },
    { name: 'Archivo', data: buf(bold), weight: 700 as const, style: 'normal' as const },
  ]);
  return fonts;
}


/** Una barra con el marcador naranja, entre dos polos. */
const Axis = ({ left, right, value }: { left: string; right: string; value: number }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'Archivo Black', fontSize: 24, letterSpacing: 0.5 }}>
      <span>{left}</span><span>{right}</span>
    </div>
    <div style={{ display: 'flex', position: 'relative', height: 22, border: `4px solid ${INK}`, background: '#fff' }}>
      <div style={{ position: 'absolute', top: -14, left: `${Math.round(Math.max(0.04, Math.min(0.96, value)) * 100)}%`, width: 10, height: 42, marginLeft: -5, background: OR }} />
    </div>
  </div>
);

export async function drop04Image(p: Drop04Profile, nickname?: string | null) {
  const nick = (nickname ?? '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 16);
  const words = p.name.toUpperCase().split(' ');
  // El nombre en dos renglones como máximo, cada uno con el resaltado negro.
  const lines: string[] = [];
  for (const w of words) {
    const last = lines[lines.length - 1];
    if (last && (last + ' ' + w).length <= 13) lines[lines.length - 1] = last + ' ' + w; else lines.push(w);
  }
  // El tamaño sale del renglón más largo: que ninguno se parta adentro del resaltado.
  const longest = Math.max(...lines.map((l) => l.length));
  const size = longest <= 11 ? 100 : 84;
  return new ImageResponse(
    (
      <div style={{ width: W, height: H, display: 'flex', flexDirection: 'column', background: PAPER, color: INK, fontFamily: 'Archivo', position: 'relative' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 30, padding: '72px 84px 0', flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', fontFamily: 'Archivo Black', fontSize: 58, letterSpacing: -2 }}>
            Brutal<span style={{ fontSize: 20, marginTop: 6, marginLeft: 2 }}>TM</span>
          </div>
          <div style={{ display: 'flex' }}>
            <div style={{ display: 'flex', background: OR, padding: '12px 24px 10px', fontFamily: 'Archivo Black', fontSize: 28, transform: 'rotate(-2.5deg)' }}>
              DROP 04 · ¿HASTA DÓNDE LLEGA TU FUTURO?
            </div>
          </div>
          <div style={{ display: 'flex', fontFamily: 'Archivo Black', fontSize: 38, marginTop: 16 }}>{nick ? `${nick.toUpperCase()}, TE SALIÓ` : 'TE SALIÓ'}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {lines.map((l) => (
              <div key={l} style={{ display: 'flex' }}>
                <div style={{ display: 'flex', background: INK, color: PAPER, fontFamily: 'Archivo Black', fontSize: size, lineHeight: 1, padding: '6px 16px 10px', letterSpacing: -3 }}>{l}</div>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', fontSize: 40, lineHeight: 1.25, fontWeight: 700 }}>{p.phrase}</div>
          {p.parents !== null ? (
            <div style={{ display: 'flex', borderTop: `4px solid ${INK}`, paddingTop: 20, gap: 60 }}>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <div style={{ display: 'flex', fontFamily: 'Archivo Black', fontSize: 22, color: MUT }}>TUS VIEJOS A TU EDAD</div>
                <div style={{ display: 'flex', alignItems: 'baseline', fontFamily: 'Archivo Black', fontSize: 120, lineHeight: 1 }}>{p.parents}<span style={{ fontSize: 44, color: MUT }}>/3</span></div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <div style={{ display: 'flex', fontFamily: 'Archivo Black', fontSize: 22, color: MUT }}>VOS</div>
                <div style={{ display: 'flex', alignItems: 'baseline', fontFamily: 'Archivo Black', fontSize: 120, lineHeight: 1, color: OR }}>{p.mine}<span style={{ fontSize: 44, color: MUT }}>/3</span></div>
              </div>
            </div>
          ) : null}
          {p.contradiction ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, borderLeft: `8px solid ${OR}`, paddingLeft: 20 }}>
              <div style={{ display: 'flex', fontFamily: 'Archivo Black', fontSize: 22, color: MUT }}>TU CONTRADICCIÓN</div>
              <div style={{ display: 'flex', fontSize: 30, lineHeight: 1.25, fontWeight: 700 }}>{p.contradiction}</div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 26, marginTop: 6 }}>
              <Axis left="VIVÍS AL DÍA" right="MIRÁS LEJOS" value={p.horizon} />
              <Axis left="NO LO QUERÉS" right="LO ESPERÁS" value={p.hope} />
            </div>
          )}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, background: INK, color: PAPER, padding: '40px 84px 46px' }}>
          <div style={{ display: 'flex', fontFamily: 'Archivo Black', fontSize: 50, letterSpacing: -1 }}>¿Y A VOS QUÉ TE SALE?</div>
          <div style={{ display: 'flex', fontFamily: 'Archivo Black', fontSize: 30, color: OR }}>{`Jugalo en ${new URL(env.dropsOrigin).host}/jugar`}</div>
        </div>
      </div>
    ),
    { width: W, height: H, fonts: await loadFonts() },
  );
}

/** Los bytes del PNG, para mandarlo por WhatsApp. */
export async function drop04Png(p: Drop04Profile, nickname?: string | null) {
  const res = await drop04Image(p, nickname);
  return new Uint8Array(await res.arrayBuffer());
}
