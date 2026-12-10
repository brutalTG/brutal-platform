// ============================================================
// /bases — Bases y condiciones del sorteo
// TEXTO PROVISORIO: Nacho pasa el definitivo. Revisarlo con un abogado antes de lanzar el sorteo
// (sorteos sin obligación de compra; Ley 25.326 de datos personales).
// ============================================================

export const SECTIONS: { title: string; body: string[] }[] = [
  {
    title: "Organizador",
    body: ["El sorteo lo organiza BRUTAL (brutal.lat). Contacto: el WhatsApp de BRUTAL, +54 9 11 3189-7653."],
  },
  {
    title: "Quién puede participar",
    body: [
      "Personas de 18 años o más que vivan en la República Argentina.",
      "Participar es gratis. No hay que comprar nada ni pagar nada para jugar ni para participar del sorteo.",
    ],
  },
  {
    title: "Cómo se participa",
    body: [
      "Jugando los Drops de BRUTAL sumás Golden Tickets. Cada 100 Golden Tickets equivalen a una chance en el sorteo, salvo que el Drop indique otra cantidad.",
      "Para que los tickets cuenten tenés que reclamarlos por WhatsApp desde la pantalla final del Drop. Los tickets que no se reclaman no participan.",
      "Por cada amigo que juegue un Drop con tu link y reclame sus tickets, sumás los tickets extra que indica la pantalla final.",
    ],
  },
  {
    title: "Premios y fecha del sorteo",
    body: [
      "El premio y la fecha del sorteo son los que se muestran en la pantalla final de cada Drop.",
      "Sorteo del 10 de diciembre de 2026: 3 ganadores. Cada uno gana un pase diario (entrada para un día, a elección del ganador) para Lollapalooza Argentina 2027, que se hace el 12, 13 y 14 de marzo de 2027 en el Hipódromo de San Isidro.",
      "El premio es solo la entrada. No incluye traslados, alojamiento ni ningún otro gasto.",
      "BRUTAL compra la entrada con los datos del ganador y se la envía por mail o WhatsApp.",
      "El premio no se puede cambiar por dinero ni por otro premio.",
    ],
  },
  {
    title: "Ganadores",
    body: [
      "El sorteo se hace entre todas las chances acumuladas hasta la fecha del sorteo, con una plataforma externa de sorteos que publica un link público con el resultado.",
      "Cada chance es una participación: quien tiene más chances aparece más veces en la lista. En la lista cada participante figura con su apodo y su código (el que aparece al final de su link para invitar), sin teléfonos ni otros datos.",
      "Se sortean 3 ganadores y 5 suplentes, en ese orden. Cada persona puede ganar un solo premio: si sale de nuevo alguien que ya salió, se toma el siguiente.",
      "No participan las personas del equipo de BRUTAL.",
      "Avisamos a quien gane por el mismo número de WhatsApp con el que reclamó los tickets. Tiene 3 días corridos para responder. Si no responde, o no cumple las condiciones, el premio pasa al primer suplente disponible, y así en orden.",
      "Quien gane puede tener que mostrar un documento para confirmar su edad e identidad.",
    ],
  },
  {
    title: "Lo que nunca te vamos a pedir",
    body: ["BRUTAL no vende nada y nunca te va a pedir datos de tarjeta de crédito, claves ni pagos para participar ni para recibir un premio."],
  },
  {
    title: "Tus datos",
    body: [
      "Los datos que nos das se usan como se explica en la política de privacidad (brutal.lat/privacidad). Podés pedir ver, corregir o borrar tus datos escribiendo al WhatsApp de BRUTAL.",
    ],
  },
  {
    title: "Cambios",
    body: ["BRUTAL puede modificar estas bases por causas justificadas, avisándolo en este mismo lugar."],
  },
];

/** El texto de las bases (lo usan la página /bases y el popup). */
export function BasesContent() {
  return (
    <>
      {SECTIONS.map((s) => (
        <section key={s.title} className="mb-7">
          <h2 className="mb-2 font-['Roboto'] text-[18px] font-extrabold">{s.title}</h2>
          {s.body.map((p) => (
            <p key={p} className="mb-2 font-['Roboto'] text-[16px] leading-relaxed text-white/85">{p}</p>
          ))}
        </section>
      ))}
    </>
  );
}

export default function BasesPage() {
  return (
    <div className="min-h-dvh bg-black px-5 py-10 text-white">
      <div className="mx-auto w-full max-w-[560px]">
        <p className="mb-8 font-['Silkscreen'] text-[11px] tracking-widest text-white/40">BRUTAL////////////////</p>
        <h1 className="mb-2 font-['Silkscreen'] text-[26px] leading-tight">BASES Y CONDICIONES</h1>
        <p className="mb-10 font-['Fira_Code'] text-[12px] text-white/50">Versión del 10 de diciembre de 2026</p>
        <BasesContent />
      </div>
    </div>
  );
}
