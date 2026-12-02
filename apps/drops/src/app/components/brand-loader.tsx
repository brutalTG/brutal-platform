// ============================================================
// PANTALLA DE CARGA — una sola para toda la app
// ============================================================
// Amarilla, con la marca y tres tickets que se encienden: que se note que el juego está arrancando,
// no una pantalla negra muerta. Los estilos (.bl…) viven en index.html, así la versión de antes de que
// cargue la app y esta son idénticas y no hay salto entre una y otra.
// ============================================================

const TK = (
  <svg viewBox="0 0 24 16" aria-hidden="true"><path fill="currentColor" d="M1 1h22v4.5a2.5 2.5 0 0 0 0 5V15H1v-4.5a2.5 2.5 0 0 0 0-5z" /></svg>
);

export function BrandLoader({ label = "Abriendo el Drop" }: { label?: string }) {
  return (
    <div className="bl" role="status" aria-live="polite">
      <div className="bl-in">
        <div className="bl-logo">Brutal<sup>™</sup></div>
        <div className="bl-tix">{TK}{TK}{TK}</div>
        <div className="bl-msg">{label}</div>
      </div>
    </div>
  );
}
