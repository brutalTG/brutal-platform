// ============================================================
// EXPERIENCIA — un Drop que es una sola pieza (Drop 03 · Un día de diciembre)
// ============================================================
// La experiencia corre entera en una página propia (apps/drops/public/x/...) dentro de un iframe del
// mismo origen. Cada escena es una carta en la base (formato 'scene'): la página avisa cada respuesta
// con postMessage y acá se manda al servidor en orden. Al terminar (la historia del cierre pasa sola en 8 s), la pantalla final de siempre:
// el premio, los tickets grandes y el botón para reclamarlos por WhatsApp.
//
// Mensajes de la página:
//   brutal:ready                         → le contestamos brutal:init (desde qué escena sigue, si es prueba)
//   brutal:scene  { n, answer, data, items, cost, latency_ms }   → respuesta de la escena n (1 a N)
//   brutal:finish { tickets }            → terminó; cerramos la partida y mostramos la pantalla final
// ============================================================

import { useCallback, useEffect, useRef, useState } from "react";
import type { Drop } from "./drop-types";
import { FinalScreen } from "./final-screen";
import { BrandLoader } from "./brand-loader";
import { metaEvent } from "./meta-pixel";
import { API_BASE } from "./api-base";
import { userAuthHeaders } from "./access-context";

/** Guarda un dato del perfil (con reintentos). Devuelve si con eso el perfil quedó completo. */
async function saveProfileField(field: string, value: unknown): Promise<boolean> {
  for (let i = 0; i < 5; i++) {
    try {
      const r = await fetch(`${API_BASE}/profile/field`, { method: "POST", headers: userAuthHeaders(), body: JSON.stringify({ field, value }) });
      if (r.status === 400) return false;
      if (r.ok) return Boolean((await r.json()).complete);
    } catch {}
    await new Promise((res) => setTimeout(res, 800 * (i + 1)));
  }
  return false;
}
import { serverStartSession, uploadScene, completeSession, claimRewards, resumedIndex, currentSessionId, type WebClaim } from "./session-uploader";
import { getStandaloneAccessToken } from "./access-context";

type SceneMsg = { type: "brutal:scene"; n: number; answer?: string; data?: Record<string, unknown>; items?: unknown[]; cost?: number; latency_ms?: number | null };

/** El número de escena de cada carta, en el orden de esta partida (lo define la base). La página juega en ese orden. */
const sceneOrder = (questions: Drop["questions"]) => questions.map((q) => Number((q as { scene?: unknown }).scene));

/** Un paso del embudo que solo ve el teléfono. Nunca frena el juego. */
function track(step: string, drop: string, detail: string) {
  fetch(`${API_BASE}/funnel`, { method: "POST", headers: userAuthHeaders(), body: JSON.stringify({ step, drop, detail: detail.slice(0, 60) }), keepalive: true }).catch(() => {});
}

export function ExperienceRunner({ drop, isTest }: { drop: Drop; isTest: boolean }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [session, setSession] = useState<string | null>(null);
  const [startError, setStartError] = useState(false);
  const [phase, setPhase] = useState<"play" | "final">("play");
  const [tickets, setTickets] = useState(0);
  const [serverTickets, setServerTickets] = useState<number | null>(null);
  const [webClaim, setWebClaim] = useState<WebClaim | null>(null);
  const [botUrl, setBotUrl] = useState<string | null>(null);
  const sent = useRef(new Set<number>());
  const failed = useRef(false);
  const completion = useRef<Promise<unknown> | null>(null);
  const scenes = drop.questions;
  // La página de la experiencia carga en paralelo con la apertura de la partida; el init sale cuando están las dos.
  const frameReady = useRef(false);
  const registered = useRef(false);
  const initSent = useRef(false);

  // Abre (o retoma) la partida antes de cargar la página: la página guarda su estado por partida.
  useEffect(() => {
    let alive = true;
    serverStartSession(drop.id).then((id) => {
      if (!alive) return;
      if (id) setSession(id); else setStartError(true);
    });
    return () => { alive = false; };
  }, [drop.id]);

  const post = useCallback((msg: Record<string, unknown>) => {
    frame.current?.contentWindow?.postMessage(msg, window.location.origin);
  }, []);

  // Lo que pasa antes de la primera respuesta: si la carta se llegó a ver, si la tocaron, cuánto esperaron los que se
  // fueron y si algo se rompió. Sin esto, «no contestó» no distingue a quien se fue de quien nunca vio nada.
  const watching = useRef(false);
  const watchFirstCard = useCallback(() => {
    const win = frame.current?.contentWindow;
    if (isTest || watching.current || !win) return;
    watching.current = true;
    let seen = false, touched = false, left = false;
    const secs = () => `s${Math.min(999, Math.round(performance.now() / 1000))}`;
    // requestAnimationFrame no corre con la página oculta: una precarga del navegador no cuenta como vista.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      seen = true;
      // Con el tamaño de pantalla: dentro de Instagram la página puede abrirse en una ventana más baja que el teléfono.
      track("card_view", drop.id, `${secs()}_${window.innerWidth}x${window.innerHeight}`);
      metaEvent("ViewContent", drop.id, { content_name: drop.id });
    }));
    win.addEventListener("pointerdown", () => { if (!touched) { touched = true; track("card_touch", drop.id, secs()); } }, true);
    // Cómo terminó ese primer toque: si tocó una opción, tocó otra cosa o arrastró (por ejemplo, para cerrar Instagram).
    let down: { x: number; y: number; button: boolean } | null = null, dx = 0, dy = 0, lifted = false;
    win.addEventListener("pointerdown", (e) => {
      if (!down) down = { x: e.clientX, y: e.clientY, button: Boolean((e.target as Element | null)?.closest?.("button")) };
    }, true);
    win.addEventListener("pointermove", (e) => { if (down && !lifted) { dx = e.clientX - down.x; dy = e.clientY - down.y; } }, true);
    const lift = (canceled: boolean) => {
      if (!down || lifted) return;
      lifted = true;
      const how = Math.hypot(dx, dy) > 12
        ? (Math.abs(dy) >= Math.abs(dx) ? (dy > 0 ? "arrastra_abajo" : "arrastra_arriba") : "arrastra_costado")
        : canceled ? "cortado" : down.button ? "opcion" : "fuera_de_opcion";
      track("card_lift", drop.id, how);
    };
    win.addEventListener("pointerup", () => lift(false), true);
    win.addEventListener("pointercancel", () => lift(true), true);
    // Un toque que cae en la página y no en la carta: la carta está tapada o corrida.
    window.addEventListener("pointerdown", () => { if (!touched) track("page_touch", drop.id, "1"); }, { capture: true, once: true });
    // Cuánto tiempo la tuvo a la vista sin tocarla. No depende del aviso de salida, que en iPhone casi nunca llega.
    let shown = 0;
    const stay = setInterval(() => {
      if (touched || shown >= 30) { clearInterval(stay); return; }
      if (!seen || document.visibilityState !== "visible") return;
      shown += 1;
      if (shown === 3 || shown === 10 || shown === 30) track("card_stay", drop.id, `s${shown}`);
    }, 1000);
    win.addEventListener("error", (e) => track("js_error", drop.id, String(e.message ?? "").replace(/[^a-z0-9]+/gi, "_")));
    // En iPhone, al cerrar el navegador de Instagram muchas veces solo avisa visibilitychange, no pagehide.
    const leave = () => { if (!touched && !left) { left = true; track(seen ? "card_leave" : "load_leave", drop.id, secs()); } };
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") leave(); });
    // La página cargó pero la carta no se armó (un navegador viejo donde el juego no corre): queda anotado.
    setTimeout(() => { if (seen && !win.document?.querySelector("button")) track("js_error", drop.id, "carta_en_blanco"); }, 2000);
  }, [drop.id, isTest]);

  const finish = useCallback((t: number) => {
    setTickets(Math.max(0, Math.round(t) || 0));
    if (!isTest) localStorage.setItem(`brutal_drop_completed_${drop.id}`, "true");
    completion.current = completeSession({});
    setPhase("final");
  }, [drop.id, isTest]);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return;
      const m = e.data as { type?: string } & Record<string, any>;
      if (m?.type === "brutal:ready") {
        frameReady.current = true;
        if (session && !initSent.current) { initSent.current = true; post({ type: "brutal:init", from: resumedIndex(), session: currentSessionId(), test: isTest, total: scenes.length, order: sceneOrder(scenes), need: drop.profileNeed ?? [], age: drop.profileAge ?? null }); watchFirstCard(); }
        return;
      }
      if (m?.type === "brutal:scene") {
        const s = m as SceneMsg;
        const n = Number(s.n);
        const q = scenes[n - 1] as any;
        if (!Number.isInteger(n) || !q || sent.current.has(n)) return;
        sent.current.add(n);
        uploadScene(n - 1, q.questionId, drop.id, { answer: s.answer, data: s.data, items: s.items, cost: s.cost }, typeof s.latency_ms === "number" ? s.latency_ms : null)
          .then((ok) => { if (!ok) failed.current = true; });
        return;
      }
      if (m?.type === "brutal:profile") {
        // Edad, zona o género contestados entre escenas: se guardan en el perfil. Con los tres, el onboarding está hecho.
        saveProfileField(String(m.field), m.value).then((complete) => {
          if (complete && !isTest && !registered.current) { registered.current = true; metaEvent("CompleteRegistration", drop.id, { content_name: drop.id }); }
        });
        return;
      }
      if (m?.type === "brutal:finish") finish(Number(m.tickets) || 0);
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [post, finish, watchFirstCard, scenes, drop.id, isTest, session]);

  // Si la página ya avisó que está lista antes de que se abriera la partida, el init sale ahora.
  useEffect(() => {
    if (session && frameReady.current && !initSent.current) {
      initSent.current = true;
      post({ type: "brutal:init", from: resumedIndex(), session: currentSessionId(), test: isTest, total: scenes.length, order: sceneOrder(scenes), need: drop.profileNeed ?? [], age: drop.profileAge ?? null });
      watchFirstCard();
    }
  }, [session, post, watchFirstCard, isTest, scenes, drop.profileNeed, drop.profileAge]);

  if (startError) {
    return (
      <div className="fixed inset-0 bg-black text-white flex flex-col items-center justify-center p-8 text-center">
        <p className="font-['Silkscreen'] text-[20px] mb-3">NO PUDIMOS ARRANCAR</p>
        <p className="font-['Fira_Code'] text-[13px] text-white/60 mb-6">Revisá tu conexión y volvé a entrar.</p>
        <button onClick={() => window.location.reload()} className="h-14 px-8 rounded-full bg-[#E8FF00] text-black font-extrabold">Reintentar</button>
      </div>
    );
  }

  if (phase === "final") {
    return (
      <FinalScreen
        prize={drop.reveal?.prize}
        tickets={serverTickets ?? tickets}
        webClaim={webClaim}
        botUrl={botUrl}
        dropKey={isTest ? undefined : drop.id}
        note={typeof (drop.reveal as { claimNote?: unknown } | undefined)?.claimNote === "string" ? (drop.reveal as { claimNote: string }).claimNote : undefined}
        onClaim={async () => {
          try {
            await completion.current;
            if (!getStandaloneAccessToken()) return true;
            for (let i = 0; i < 5; i++) {
              try {
                const r = await claimRewards({ dropId: drop.id, coins: 0, tickets, finalTickets: tickets });
                if (r.whatsapp) setWebClaim(r.whatsapp);
                if (r.botUrl) setBotUrl(r.botUrl);
                const t = Number(r.whatsapp?.tickets ?? r.credited?.tickets);
                if (Number.isFinite(t) && t >= 0 && !r.alreadyClaimed) setServerTickets(t);
                return r.ok;
              } catch (e) {
                if (i === 4) throw e;
                // El servidor todavía está cerrando la partida: reintenta y vuelve a cerrarla por las dudas.
                await new Promise((res) => setTimeout(res, 1200 * (i + 1)));
                completion.current = completeSession({});
                await completion.current;
              }
            }
            return false;
          } catch (err) {
            console.error("[BRUTAL] Reclamo de la experiencia:", err);
            return false;
          }
        }}
      />
    );
  }

  if (!drop.experience?.src) return null;

  return (
    <>
      <iframe
        ref={frame}
        src={drop.experience.src}
        title={drop.name}
        className="fixed inset-0 w-full border-0"
        style={{ height: "100dvh", background: drop.experience.background ?? "#F3EFE7" }}
        allow="clipboard-write; vibrate"
      />
      {!session && <BrandLoader label="Armando tu Drop" />}
    </>
  );
}
