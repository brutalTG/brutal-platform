// ============================================================
// ONBOARDING DE UNA PANTALLA (Drop 03)
// ============================================================
// Lo mínimo para jugar, todo junto: edad con un deslizador, género y zona con un toque. Sin apodo.
// Se usa cuando el Drop en juego lo pide (config.onboarding.mode = 'single'). Mismo papel y tinta que el Drop.
// ============================================================

import { useRef, useState } from "react";

const GENDERS = ["Hombre", "Mujer", "No binario", "Prefiero no decir"];
const ZONES = ["CABA", "GBA Norte", "GBA Sur", "GBA Oeste", "Interior"];
const MIN = 18, MAX = 35; // El Drop es para mayores de 18.

const INK = "#151413", PAPER = "#F3EFE7", RED = "#E3261C", YEL = "#FFD400", MUT = "#6B665E", LINE = "#D9D2C4";

export type SingleAnswers = { age: number; gender: string; location: string };

function Chip({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className="flex items-center gap-[10px] min-h-[50px] rounded-[14px] px-[14px] font-bold text-[15px] text-left transition-transform active:scale-[0.98]"
      style={{ border: `2px solid ${INK}`, background: on ? YEL : "#FFFDF8", color: INK }}
    >
      <span className="flex-none w-[22px] h-[22px] rounded-[7px] grid place-items-center" style={{ border: `2px solid ${INK}`, background: on ? INK : "transparent" }}>
        {on && <svg viewBox="0 0 14 14" width="12" height="12"><path d="M2.5 7.5l3 3 6-7" stroke={YEL} strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>}
      </span>
      {label}
    </button>
  );
}

/** onEvent: para el embudo (tocó la edad, intentó jugar, qué le faltó). */
export function SingleOnboarding({ onSubmit, submitting, error, onEvent }: { onSubmit: (a: SingleAnswers) => void; submitting: boolean; error: string | null; onEvent?: (detail: string) => void }) {
  const [age, setAge] = useState(22);
  const [touched, setTouched] = useState(false);
  const [gender, setGender] = useState<string | null>(null);
  const [zone, setZone] = useState<string | null>(null);
  const [miss, setMiss] = useState<string | null>(null);
  const rail = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const pct = ((age - MIN) / (MAX - MIN)) * 100;
  const setFromX = (x: number) => {
    const r = rail.current?.getBoundingClientRect();
    if (!r || !r.width) return;
    const v = Math.round(MIN + Math.max(0, Math.min(1, (x - r.left) / r.width)) * (MAX - MIN));
    setAge(v); if (!touched) onEvent?.("age"); setTouched(true); setMiss(null);
  };

  const submit = () => {
    onEvent?.("tap_jugar");
    if (!touched) { onEvent?.("miss_age"); return setMiss("Mové el deslizador hasta tu edad."); }
    if (!gender) { onEvent?.("miss_gender"); return setMiss("Elegí cómo te identificás."); }
    if (!zone) { onEvent?.("miss_zone"); return setMiss("Elegí dónde vivís."); }
    onEvent?.("submit");
    onSubmit({ age, gender, location: zone });
  };

  return (
    <div className="min-h-dvh w-full flex justify-center" style={{ background: PAPER, color: INK, fontFamily: "Archivo, system-ui, sans-serif" }}>
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anton&family=Archivo:wght@500;700;800&family=JetBrains+Mono:wght@500&display=swap" />
      <div className="w-full max-w-[420px] flex flex-col px-[18px]" style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 18px)", paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 22px)" }}>
        <div className="flex items-center justify-between">
          <span className="font-['Roboto'] font-bold text-[24px] tracking-[-0.025em]">Brutal™</span>
          <span className="text-[12px]" style={{ fontFamily: "'JetBrains Mono', monospace", color: MUT }}>ANTES DE ARRANCAR</span>
        </div>

        <h1 className="mt-5 mb-1" style={{ fontFamily: "Anton, Impact, sans-serif", fontSize: 34, lineHeight: 1.1, textTransform: "uppercase", fontWeight: 400 }}>
          Tres datos y <mark style={{ background: YEL, color: INK, padding: "0 .12em", borderRadius: 4 }}>entrás</mark>.
        </h1>
        <p className="text-[15px] m-0" style={{ color: MUT }}>Sin nombre ni teléfono. Es para leer las respuestas por edad y por zona.</p>

        <section className="mt-6">
          <div className="flex items-baseline justify-between">
            <p className="font-extrabold text-[16px] m-0">¿Cuántos años tenés?</p>
            <span style={{ fontFamily: "Anton, sans-serif", fontSize: 40, lineHeight: 1, opacity: touched ? 1 : 0.35 }}>{age}</span>
          </div>
          <div
            className="relative h-[44px] mt-2 cursor-pointer"
            style={{ touchAction: "none" }}
            role="slider" tabIndex={0} aria-label="Edad" aria-valuemin={MIN} aria-valuemax={MAX} aria-valuenow={age}
            onPointerDown={(e) => { dragging.current = true; (e.target as Element).setPointerCapture?.(e.pointerId); setFromX(e.clientX); }}
            onPointerMove={(e) => { if (dragging.current) setFromX(e.clientX); }}
            onPointerUp={() => { dragging.current = false; }}
            onPointerCancel={() => { dragging.current = false; }}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowUp") { setAge((v) => Math.min(MAX, v + 1)); setTouched(true); e.preventDefault(); }
              if (e.key === "ArrowLeft" || e.key === "ArrowDown") { setAge((v) => Math.max(MIN, v - 1)); setTouched(true); e.preventDefault(); }
            }}
          >
            <div ref={rail} className="absolute left-[14px] right-[14px] top-[17px] h-[10px] rounded-[5px]" style={{ background: LINE }}>
              <div className="absolute left-0 top-0 bottom-0 rounded-[5px]" style={{ width: `${pct}%`, background: INK }} />
              <div className="absolute top-1/2 w-[34px] h-[34px] -mt-[17px] -ml-[17px] rounded-full" style={{ left: `${pct}%`, background: INK, boxShadow: `0 0 0 5px ${YEL}` }} />
            </div>
          </div>
          <div className="flex justify-between text-[13px] font-semibold" style={{ color: MUT }}><span>{MIN}</span><span>{MAX}</span></div>
        </section>

        <section className="mt-5">
          <p className="font-extrabold text-[16px] mb-2 mt-0">¿Cómo te identificás?</p>
          <div className="grid grid-cols-2 gap-2">
            {GENDERS.map((g) => <Chip key={g} label={g} on={gender === g} onClick={() => { setGender(g); setMiss(null); }} />)}
          </div>
        </section>

        <section className="mt-5">
          <p className="font-extrabold text-[16px] mb-2 mt-0">¿Dónde vivís?</p>
          <div className="grid grid-cols-2 gap-2">
            {ZONES.map((z) => <Chip key={z} label={z} on={zone === z} onClick={() => { setZone(z); setMiss(null); }} />)}
          </div>
        </section>

        <div className="flex-1 min-h-[20px]" />
        <p className="text-[13px] text-center min-h-[18px] my-2" style={{ color: RED }}>{miss ?? error ?? ""}</p>
        <button
          type="button"
          onClick={submit}
          disabled={submitting}
          className="w-full h-[56px] rounded-full text-white font-extrabold text-[17px] active:scale-[0.985] transition-transform"
          style={{ background: RED, opacity: submitting ? 0.6 : 1 }}
        >
          {submitting ? "Entrando…" : "Jugar"}
        </button>
      </div>
    </div>
  );
}
