// ============================================================
// DROP JSON SCHEMA — Complete type definitions
// ============================================================
// This file defines the structure of a Drop JSON.
// A Drop is a complete sequence of interactions (questions,
// interstitials, dead drops) that a user plays through.
// ============================================================

export interface RafagaItem {
  text: string;
  optionA: string;
  optionB: string;
}

// --- Question content by type ---

export interface ChoiceQuestion {
  type: "choice";
  text: string;
  /** 2–6 options */
  options: string[];
}

export interface PredictionBetQuestion {
  type: "prediction_bet";
  text: string;
  optionA: string;
  optionB: string;
  /** Max tickets for the bet slider (default: 100) */
  maxTickets?: number;
}

/** Predicción: "¿qué eligió la mayoría del club?". Todas las opciones pagan lo mismo (payout). */
export interface MarketQuestion {
  type: "market";
  text: string;
  /** El texto de la carta a la que apunta (lo arma el servidor). */
  refText?: string;
  /** Las opciones de la carta de referencia (las arma el servidor). */
  options: string[];
  payout?: number;
  traders?: number;
}

export interface RankingQuestion {
  type: "ranking";
  text: string;
  /** 3 a 10 opciones para ordenar (más de 5: botones compactos y puestos numerados, ej. tier list) */
  options: string[];
}

export interface ConfesionarioQuestion {
  type: "confesionario";
  text: string;
  /** Message shown on interstitial after submitting (default: "Nadie nunca va a saber lo que escribiste.") */
  interstitialMessage?: string;
}

export interface SliderQuestion {
  type: "slider";
  text: string;
  /** Min value (default: 0) */
  min?: number;
  /** Max value (default: 10) */
  max?: number;
  /** Label for the left end (default: "Nada") */
  labelLeft?: string;
  /** Label for the right end (default: "Totalmente") */
  labelRight?: string;
}

export interface BinaryMediaQuestion {
  type: "binary_media";
  /** URL of the image to display */
  imageUrl: string;
  optionA: string;
  optionB: string;
}

export interface RafagaQuestion {
  type: "rafaga";
  /** Introductory prompt text */
  prompt: string;
  /** Bold part of the prompt */
  promptBold: string;
  /** 2–8 rapid-fire items */
  items: RafagaItem[];
  /** Seconds per item before auto-advance (default: 3) */
  secondsPerItem?: number;
}

export interface DeadDropQuestion {
  type: "dead_drop";
  /** First line typed with Silkscreen typewriter effect */
  firstLine: string;
  /** Code block lines revealed one by one in Fira Code */
  codeLines: string[];
  /** Final lines typed with Silkscreen typewriter */
  lastLines: string[];
  /** Optional hourly variations. Key = hour range "HH-HH" (24h). Overrides default content. */
  hourVariations?: DeadDropVariation[];
  /** Placa de la máquina: polígrafo arriba, la máquina habla, reglas y botón. Usa title/lines/rules/speakText/button. */
  machine?: boolean;
  title?: string;
  lines?: string[];
  rules?: string[];
  speakText?: string;
  button?: string;
}

export interface DeadDropVariation {
  /** Start hour (0-23 inclusive) */
  fromHour: number;
  /** End hour (0-23 inclusive, wraps midnight if from > to) */
  toHour: number;
  /** Override firstLine */
  firstLine?: string;
  /** Override codeLines */
  codeLines?: string[];
  /** Override lastLines */
  lastLines?: string[];
}

export interface TrapQuestion {
  type: "trap";
  text: string;
  /** 2–4 options */
  options: string[];
  /** 0-based index of the correct answer */
  correctIndex: number;
  /** Tickets deducted on wrong answer */
  penalty: number;
}

export interface HotTakeQuestion {
  type: "hot_take";
  /** Statement shown with typewriter effect */
  text: string;
  /** 2–4 response options */
  options: string[];
}

export interface TrapSilentQuestion {
  type: "trap_silent";
  /** Looks like a normal choice — user doesn't know it's a trap */
  text: string;
  /** 2–4 options */
  options: string[];
  /** 0-based index of the correct answer */
  correctIndex: number;
  /** Tickets deducted silently on wrong answer */
  penalty: number;
}

// --- New _visual formats (P4) ---

export interface ChoiceEmojiQuestion {
  type: "choice_emoji";
  /** Premise text (can be empty — emojis alone are the interaction) */
  text: string;
  /** 2–3 emoji options */
  options: string[];
}

export interface ChoiceHybridQuestion {
  type: "choice_hybrid";
  /** Premise text */
  text: string;
  /** Options with emoji embedded (e.g. "Sobrevivo 😏") */
  options: string[];
}

export interface SliderEmojiQuestion {
  type: "slider_emoji";
  text: string;
  min?: number;
  max?: number;
  /** Emoji for left extreme (e.g. "🫣") */
  labelLeft: string;
  /** Emoji for right extreme (e.g. "😏") */
  labelRight: string;
}

export interface RafagaEmojiQuestion {
  type: "rafaga_emoji";
  prompt: string;
  promptBold: string;
  items: RafagaItem[];
  secondsPerItem?: number;
  /** Texto debajo de cada emoji (ej. "SÍ" / "NO"), para que se entienda qué elige cada botón. */
  labelA?: string;
  labelB?: string;
}

export interface HotTakeVisualQuestion {
  type: "hot_take_visual";
  text: string;
  options: string[];
}

export interface MediaReactionQuestion {
  type: "media_reaction";
  /** URL of the background image */
  imageUrl: string;
  /** Optional short text overlay on top of media */
  text?: string;
  /** Interaction mode: "emoji" = 2 emoji buttons, "slider" = emoji slider */
  mode: "emoji" | "slider";
  /** For mode "emoji": 2 emoji options */
  options?: string[];
  /** For mode "slider": emoji labels + range */
  labelLeft?: string;
  labelRight?: string;
  min?: number;
  max?: number;
}

// --- Ráfaga Burst (P5 - Modelo extendido) ---

export interface RafagaBurstTrigger {
  /** Tipo de disparador visual */
  type: "text" | "image" | "image_text";
  /** Texto del disparador (requerido para "text" y "image_text") */
  text?: string;
  /** URL de imagen fullscreen (requerido para "image" y "image_text") */
  imageUrl?: string;
}

export interface RafagaBurstInteraction {
  /** Tipo de interacción */
  type: "emoji_binary" | "button_binary" | "button_multi" | "slider";
  
  // Para emoji_binary
  /** Emoji opción A (requerido para emoji_binary) */
  emojiA?: string;
  /** Emoji opción B (requerido para emoji_binary) */
  emojiB?: string;
  
  // Para button_binary
  /** Texto/emoji opción A (requerido para button_binary) */
  buttonA?: string;
  /** Texto/emoji opción B (requerido para button_binary) */
  buttonB?: string;
  
  // Para button_multi: de 2 a 4 botones apilados (tier list, "mirás / no bancás / ni idea", dilemas con "me da igual").
  options?: string[];

  // Para slider
  /** Configuración del slider (requerido para slider) */
  sliderConfig?: {
    min: number;
    max: number;
    labelLeft: string;
    labelRight: string;
  };
}

export interface RafagaBurstItem {
  /** Disparador visual de la pregunta */
  trigger: RafagaBurstTrigger;
  /** Tipo de interacción para responder */
  interaction: RafagaBurstInteraction;
}

export interface RafagaBurstQuestion {
  type: "rafaga_burst";
  /** Pantalla previa customizable (se muestra antes del countdown 3-2-1) */
  preScreen: {
    /** Título principal */
    title: string;
    /** Subtítulo opcional */
    subtitle?: string;
    /** Duración en ms de la pantalla previa (default: 2500) */
    durationMs?: number;
  };
  /** La consigna, visible arriba durante toda la ráfaga (ej. "Armá tu tier list"). */
  prompt?: string;
  /** Items de la ráfaga */
  items: RafagaBurstItem[];
  /** Segundos por item antes de auto-avanzar (default: 3) */
  secondsPerItem?: number;
}

/** Pregunta por voz: se lee (y opcionalmente la dice la voz de BRUTAL) y se contesta hablando. */
export interface VoiceQuestion {
  type: "voice";
  text: string;
  /** La voz de BRUTAL la lee en voz alta (default: true). */
  speak?: boolean;
  /** Lo que dice la voz si es distinto de lo que se ve: acentos marcados, pausas, palabras escritas como suenan. */
  speakText?: string;
  /** Cómo se interpreta lo que dijo: libre, entre dos opciones, sí/no, de acuerdo o un número. */
  answerType?: "open" | "choice" | "yes_no" | "agree" | "number";
  optionA?: string;
  optionB?: string;
  /** Máximo de segundos hablando (default: 20). */
  maxSeconds?: number;
  /** Carta de la máquina: antes de hablar, el jugador marca en secreto si dice la verdad o miente. */
  detector?: boolean;
}

/** La máquina del Drop: cuántas veces hay que mentirle y qué paga. */
export interface DetectorConfig {
  lies: number;
  winTickets: number;
  loseTickets: number;
}

/** Mayor o menor: juego de cartas que multiplica los Golden Tickets de la partida. */
export interface MayorMenorQuestion {
  type: "mayor_menor";
  text?: string;
  /** Escalera de multiplicadores por acierto (default: 1.5, 2, 3, 5, 10). */
  ladder?: number[];
  /** Segundos para decidir cada carta (default: 15). */
  secondsPerCard?: number;
  /** ladder: escalera (por defecto) · multiplier: una carta que activa un multiplicador · double: doble o nada con los tickets que llevás. */
  mode?: "ladder" | "multiplier" | "double";
  /** Rango de la primera carta, ej. [6, 9]. */
  firstCard?: [number, number];
}

export type QuestionContent =
  | VoiceQuestion
  | MayorMenorQuestion
  | ChoiceQuestion
  | PredictionBetQuestion
  | MarketQuestion
  | RankingQuestion
  | ConfesionarioQuestion
  | SliderQuestion
  | BinaryMediaQuestion
  | RafagaQuestion
  | DeadDropQuestion
  | TrapQuestion
  | HotTakeQuestion
  | TrapSilentQuestion
  | ChoiceEmojiQuestion
  | ChoiceHybridQuestion
  | SliderEmojiQuestion
  | RafagaEmojiQuestion
  | HotTakeVisualQuestion
  | MediaReactionQuestion
  | RafagaBurstQuestion;

// --- Question metadata (applies to all types) ---

export interface QuestionMeta {
  /** Server-side question UUID, injected at runtime by dbToPlayableDrop. */
  id?: string;
  /** Etiqueta única de la carta (ej. "mentime-13-after"). Las reglas del perfil la usan para encontrarla. */
  label?: string;
  /** Timer in seconds. Use 0 for dead_drop (no timer shown). */
  timer: number;
  /** Reward given on completion. Omit for no reward. */
  reward?: {
    type: "coins" | "tickets";
    value: number;
  };
  /** Explicit reward for nodes aged 15-17. Minors can only receive Golden Tickets. */
  minorReward?: {
    type: "tickets";
    value: number;
  };
  /** If present, shows the ResultScreen interstitial after answering */
  result?: {
    /** Percentage to display, e.g. 73 → "73%" */
    percentage: number;
    /** Text shown below percentage, e.g. "Opina igual que vos." */
    text: string;
  };
  /** Micro-reacción propia de la carta (texto corto que flota después de responder). Sin esto, sale una del pozo. */
  reaction?: string;
  /** Signal Pair ID — links two cards that should be read together for BIC analysis */
  signalPairId?: string;
  /** Card classification for analysis. Inferred from reward type if omitted. */
  cardType?: "brand" | "culture" | "trap" | "dead_drop";
  /** Segment IDs — if set, only users in these segments see this question. Empty/undefined = all users. */
  segmentIds?: string[];
  /** Optional rule that turns this Drop answer into evidence for the node's progressive profile. */
  profileEnrichment?: {
    enabled: boolean;
    /** UUID from profile_dimensions. */
    dimensionId: string;
    /** Optional normalized labels keyed by the zero-based answer index. */
    aliases?: Record<string, string>;
  };
}

/** A single interaction in the drop sequence */
export type Question = QuestionMeta & QuestionContent;

// --- Multiplier checkpoint ---

export interface MultiplierCheckpoint {
  /** The multiplier value, e.g. 1.25 */
  multiplier: number;
  /** Display label, e.g. "x1.25" */
  label: string;
}

// --- Reveal screen config ---

export interface RevealConfig {
  /** Profile title shown on reveal. Use \n for line breaks.
   *  e.g. "Calculador\nambiguo frio" */
  title: string;
  /** Profile description text */
  description: string;
  /** Etiqueta del perfil arriba del título (default "Tu perfil"; ej. "Tu tribu"). También va en la imagen para compartir. */
  label?: string;
  /** Archetype definitions — the engine picks one based on answers */
  archetypes?: RevealArchetype[];
  /** Scoring rules mapping answers → dimension scores */
  scoring?: RevealScoringConfig;
  /** El premio que se sortea: es lo que muestra la pantalla final. */
  prize?: PrizeConfig;
}

/** Premio del sorteo (pantalla final del Drop). */
export interface PrizeConfig {
  /** Logo o foto del premio (URL). Sin imagen se muestra `title` en grande. */
  imageUrl?: string;
  title?: string;
  /** Renglones del premio, ej. ["1 FULL PASS", "2 DAY PASS"]. */
  lines?: string[];
  /** Fecha del sorteo tal como se muestra, ej. "10-12-26". */
  drawDate?: string;
  /** Cuántos tickets son una chance (default 100). */
  ticketsPerChance?: number;
}

export interface RevealArchetype {
  id: string;
  title: string;
  description: string;
  /** Formula: dimension weights. Score = sum(weight * dimensionValue) */
  formula: Record<string, number>;
}

export interface RevealScoringConfig {
  choiceScoring?: { questionIndex: number; optionScores: Record<string, number>[] }[];
  sliderScoring?: { questionIndex: number; ranges: { min: number; max: number; scores: Record<string, number> }[] }[];
  rankingScoring?: { questionIndex: number; firstPlaceScores: Record<string, number>[] }[];
  rafagaScoring?: { questionIndex: number; majorityA: Record<string, number>; majorityB: Record<string, number> }[];
  latencyScoring?: { fastThreshold: number; fastScores: Record<string, number>; slowThreshold: number; slowScores: Record<string, number> };
}

// --- The Drop ---

export interface SplashConfig {
  /** "terminal" = default typewriter mode, "image" = full-screen image/gif, "none" = sin placa: entra directo a la primera carta */
  mode: "terminal" | "image" | "none";
  /** Font family for terminal text and button. Available: Fira_Code, Silkscreen, Roboto */
  fontFamily?: string;
  /** Button text (default: "ENTRO") */
  buttonText?: string;
  /** Button background color (default: "#FFFFFF") */
  buttonBg?: string;
  /** Button text color (default: "#000000") */
  buttonTextColor?: string;
  /** Custom typewriter lines (replaces the default WARNING text) */
  typewriterLines?: string[];
  /** Custom static lines (replaces the default system lines) */
  staticLines?: string[];
  /** For mode "image": URL of the background image or GIF */
  imageUrl?: string;
  /** Modo imagen: textos sobreimpresos arriba del botón. El primero va grande; los demás, debajo. */
  overlayLines?: string[];
  /** Modo imagen: mostrar "100 tickets = 1 chance" y la fecha del sorteo (salen del premio del Drop). */
  showPrizeInfo?: boolean;
}

export interface Drop {
  /** Unique drop identifier */
  id: string;
  /** Human-readable name (for admin) */
  name: string;
  /** Schema version for future compatibility */
  version: 1;

  /** Default timeout message when timer runs out (default: "Brutal eligió por vos.") */
  timeoutMessage?: string;

  /** Multiplier checkpoints. Key = question index (0-based) after which the checkpoint triggers.
   *  Example: { "5": { multiplier: 1.25, label: "x1.25" }, "10": { multiplier: 1.5, label: "x1.50" } }
   */
  multiplierCheckpoints: Record<string, MultiplierCheckpoint>;

  /** Configuration for the final reveal screen */
  reveal: RevealConfig;

  /** Optional splash screen customization */
  splash?: SplashConfig;

  /** Drop que es una sola experiencia (Drop 03): la página que corre todas las escenas. */
  experience?: { src: string; /** Color de fondo mientras carga la página. */ background?: string };
  /** Onboarding intercalado: datos del perfil que el Drop pregunta entre escenas (age, zone, gender). */
  profileNeed?: string[];
  /** Edad ya cargada en el perfil (onboarding intercalado), para la experiencia. */
  profileAge?: number;

  /** Si el Drop tiene cartas de la máquina (voz con `detector: true`), sus reglas. */
  detector?: DetectorConfig;

  /** Optional segment restriction — only users in these segments can access the drop */
  segmentIds?: string[];

  /** The ordered sequence of interactions */
  questions: Question[];
}

/** Resultado de una predicción, para la pantalla que sigue a la carta. */
export interface MarketReveal { won: boolean; payout: number; winner: string | null; mine: string | null }
/** La pantalla de % (torta) que sigue a una carta. */
export interface ResultConfig { percentage: number; text: string; market?: MarketReveal }
