import { FilaGrupo, HorarioFila } from '../escaparate-grupos/horarios-grupos';
import { ClaseEscaparate } from '../escaparate-reserva.service';

/**
 * El vale «por una clase gratis» que se enseña tras pedir la clase de prueba: textos, formato y el dibujo de su imagen
 * (PNG hecho en el navegador con un `<canvas>`, sin librerías). Nada de esto guarda ni manda el nombre a ningún sitio.
 */

/** Nombre de cada clase del escaparate (los mismos de los chips «¿Qué clase te interesa?»). */
export const NOMBRES_CLASE: Readonly<Record<Exclude<ClaseEscaparate, 'nose'>, string>> = {
  'tkd-inf': 'Taekwondo infantil',
  tkd: 'Taekwondo',
  kick: 'Kickboxing Light',
  pilates: 'Pilates Balance',
  dpf: 'Defensa personal femenina',
  acondicionamiento: 'Acondicionamiento físico',
};

export const TEXTO_NOTA_VALE = 'Enséñalo en la escuela cuando vengas a probar. Sin permanencia y sin compromiso.';
export const TEXTO_SIN_HORARIO = 'Consulta el horario en moiskimdo.es';
export const NOMBRE_FICHERO_VALE = 'vale-clase-gratis-moiskimdo.png';
export const RUTA_MAKI_VALE = 'assets/media/escaparate/maki-invitar-3d.webp';

export const ANCHO_VALE = 1080;
export const ALTO_VALE = 1350;

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/** Lo que lleva escrito el vale, ya en texto. */
export interface DatosVale {
  /** Quien reserva: «Para» en el vale de un adulto, «Reserva» en el de un menor. */
  nombre: string;
  /** El hijo o hija que viene a probar; `null` si la clase es para quien reserva. */
  participante: string | null;
  clase: string;
  /** Días y horas del grupo (el texto de la home) o `TEXTO_SIN_HORARIO`. */
  horario: string;
  fecha: string;
  /** «Responsabilidad aceptada por …» (`formatearPieVale`); `null` sin número de aceptación. */
  pie: string | null;
}

/** La escuela está en Umbrete: fechas y horas del vale en hora de Madrid, esté donde esté el dispositivo. */
const ZONA_VALE = 'Europe/Madrid';

const PARTES_FECHA = new Intl.DateTimeFormat('es-ES', {
  timeZone: ZONA_VALE,
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  hourCycle: 'h23',
});

/** Día, mes (1–12), año, hora y minuto de un instante en hora de Madrid. */
function partesMadrid(fecha: Date): { dia: number; mes: number; anio: number; hora: number; minuto: number } {
  const partes: Partial<Record<Intl.DateTimeFormatPartTypes, number>> = {};
  for (const parte of PARTES_FECHA.formatToParts(fecha)) {
    if (parte.type !== 'literal') {
      partes[parte.type] = Number(parte.value);
    }
  }
  return {
    dia: partes.day ?? 0,
    mes: partes.month ?? 0,
    anio: partes.year ?? 0,
    // Algunos motores escriben la medianoche como «24» aun con h23.
    hora: (partes.hour ?? 0) % 24,
    minuto: partes.minute ?? 0,
  };
}

const dosCifras = (n: number) => String(n).padStart(2, '0');

/** «4 de diciembre de 2026», en hora de Madrid. */
export function formatearFechaVale(fecha: Date): string {
  const { dia, mes, anio } = partesMadrid(fecha);
  return `${dia} de ${MESES[mes - 1]} de ${anio}`;
}

/**
 * Pie del vale: «Responsabilidad aceptada por Ana el 07/12/2026 a las 10:30 · N.º 0007», en hora de Madrid y con el
 * número en 4 cifras como mínimo. «· N.º 0007» va unido con espacios no separables para que no se parta.
 */
export function formatearPieVale(nombre: string, numero: number, aceptadaEn: Date): string {
  const { dia, mes, anio, hora, minuto } = partesMadrid(aceptadaEn);
  const fecha = `${dosCifras(dia)}/${dosCifras(mes)}/${anio}`;
  const numeroVale = String(numero).padStart(4, '0');
  return `Responsabilidad aceptada por ${nombre} el ${fecha} a las ${dosCifras(hora)}:${dosCifras(minuto)} ·\u00a0N.º\u00a0${numeroVale}`;
}

/** Nombre de la clase pedida; «Aún no lo sé» se escribe «Por decidir». */
export function nombreClaseVale(clase: ClaseEscaparate): string {
  return clase === 'nose' ? 'Por decidir' : NOMBRES_CLASE[clase];
}

/**
 * Horario del grupo de la clase elegida, con el mismo texto que la home. Sin clase concreta («Aún no lo sé»), sin
 * horario cargado o con la carga fallida (`horarios` a `null`) se remite a la web.
 */
export function horarioVale(
  clase: ClaseEscaparate,
  horarios: Readonly<Record<FilaGrupo, HorarioFila | null>> | null,
): string {
  if (clase === 'nose') {
    return TEXTO_SIN_HORARIO;
  }
  return horarios?.[clase]?.texto || TEXTO_SIN_HORARIO;
}

/** Mide el ancho de un texto con un cuerpo (en px). */
export type MedirTexto = (texto: string, cuerpo: number) => number;

/**
 * Ajusta un texto de una línea a un ancho: baja el cuerpo de `maximo` a `minimo` y, si aún no cabe, lo corta con «…».
 */
export function ajustarTexto(
  texto: string,
  ancho: number,
  medir: MedirTexto,
  maximo: number,
  minimo: number,
): { texto: string; cuerpo: number } {
  for (let cuerpo = maximo; cuerpo >= minimo; cuerpo -= 2) {
    if (medir(texto, cuerpo) <= ancho) {
      return { texto, cuerpo };
    }
  }
  const letras = Array.from(texto);
  for (let n = letras.length - 1; n > 0; n--) {
    const corto = letras.slice(0, n).join('').trimEnd() + '…';
    if (medir(corto, minimo) <= ancho) {
      return { texto: corto, cuerpo: minimo };
    }
  }
  return { texto: '', cuerpo: minimo };
}

// Espacios por los que se puede partir una línea: todos menos el no separable.
const ESPACIOS_PARTIBLES = /[^\S\u00a0]+/;

/**
 * Parte un texto en líneas por palabras sin pasar del ancho (una palabra más larga que el ancho va sola). Nunca parte
 * por un espacio no separable.
 */
export function partirEnLineas(texto: string, ancho: number, medir: (texto: string) => number): string[] {
  const lineas: string[] = [];
  let actual = '';
  for (const palabra of texto.split(ESPACIOS_PARTIBLES).filter(Boolean)) {
    const prueba = actual ? `${actual} ${palabra}` : palabra;
    if (actual && medir(prueba) > ancho) {
      lineas.push(actual);
      actual = palabra;
    } else {
      actual = prueba;
    }
  }
  if (actual) {
    lineas.push(actual);
  }
  return lineas;
}

/**
 * Parte un horario («L y X 17:00–18:00 · M y J 18:00–19:00») en hasta `maxLineas` líneas sin pasar del ancho: junta
 * tramos enteros mientras caben, sin cortar un tramo salvo que él solo no quepa. Si aún sobran líneas, la última se
 * recorta con «…».
 */
export function partirHorario(texto: string, ancho: number, medir: (texto: string) => number, maxLineas = 3): string[] {
  const lineas: string[] = [];
  let actual = '';
  const cerrar = () => {
    if (actual) {
      lineas.push(actual);
      actual = '';
    }
  };
  for (const tramo of texto.split(' · ').map((t) => t.trim()).filter(Boolean)) {
    const prueba = actual ? `${actual} · ${tramo}` : tramo;
    if (medir(prueba) <= ancho) {
      actual = prueba;
      continue;
    }
    cerrar();
    if (medir(tramo) <= ancho) {
      actual = tramo;
    } else {
      const partes = partirEnLineas(tramo, ancho, medir);
      lineas.push(...partes.slice(0, -1));
      actual = partes[partes.length - 1] ?? '';
    }
  }
  cerrar();
  if (lineas.length <= maxLineas) {
    return lineas;
  }
  const resto = lineas.slice(maxLineas - 1).join(' · ');
  const ultima = ajustarTexto(resto, ancho, (t) => medir(t), 1, 1);
  return [...lineas.slice(0, maxLineas - 1), ultima.texto];
}

// Colores y letras del tablón (`estilos/_comun.scss`).
const AZUL = '#1f5fbf';
const NEGRO = '#121212';
const SECUNDARIO = '#3d4350';
const CORTE = '#b9c3d3';
const SEPARADOR = '#e6e8ee';
const FRANJA = ['#c8102e', '#1f5fbf', '#1e9e4a', '#ffc400'];
const TITULO = (cuerpo: number) => `800 ${cuerpo}px 'Bricolage Grotesque', sans-serif`;
const CUERPO = (peso: number, cuerpo: number) => `${peso} ${cuerpo}px Figtree, system-ui, sans-serif`;

function rectanguloRedondeado(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Dibuja el vale en un lienzo de `ANCHO_VALE`×`ALTO_VALE`: el tique blanco sobre el negro del panel de reserva, con la
 * franja azul de arriba (Maki, «Moi's Kim Do» y «Vale por una clase gratis»), el corte, las filas (el horario parte en
 * hasta tres líneas, alineadas a la derecha), la nota y el pie de la aceptación. Para un menor, «Para» pasa a
 * «Reserva» y «Participante» va justo debajo. Para que todo quepa, la franja azul cede alto (de 452 a 340 px).
 * Sin `maki` (no cargó) se dibuja igual, solo con el círculo blanco.
 */
export function dibujarVale(ctx: CanvasRenderingContext2D, datos: DatosVale, maki: CanvasImageSource | null): void {
  const W = ANCHO_VALE;
  const H = ALTO_VALE;

  // Fondo: el panel negro con su franja de cuatro colores.
  ctx.fillStyle = NEGRO;
  ctx.fillRect(0, 0, W, H);
  FRANJA.forEach((color, i) => {
    ctx.fillStyle = color;
    ctx.fillRect((W / 4) * i, 0, W / 4 + 1, 16);
  });

  // El tique, centrado en vertical: su alto sale de lo que lleva (la nota y el horario pueden ocupar varias líneas).
  const x = 72;
  const w = W - 2 * x;
  const radio = 28;
  const izquierda = x + 56;
  const derecha = x + w - 56;
  const altoLineaNota = 52;
  const cuerpoHorario = 40;
  const altoLineaHorario = 50;
  // El pie de la aceptación: gris secundario, más pequeño, bajo un separador.
  const cuerpoPie = 30;
  const altoLineaPie = 42;
  const sobrePie = 28;
  const bajoSeparadorPie = 24;
  ctx.font = CUERPO(400, 36);
  const lineasNota = partirEnLineas(TEXTO_NOTA_VALE, derecha - izquierda, (t) => ctx.measureText(t).width);
  ctx.font = CUERPO(500, cuerpoPie);
  const lineasPie = datos.pie ? partirEnLineas(datos.pie, derecha - izquierda, (t) => ctx.measureText(t).width) : [];

  // Las filas etiqueta–valor; el horario puede llevar varias líneas y su fila crece con ellas.
  const filas: Array<{ etiqueta: string; lineas: string[] | null; valor: string; alto: number }> = [
    { etiqueta: datos.participante ? 'Reserva' : 'Para', lineas: null, valor: datos.nombre, alto: 0 },
  ];
  if (datos.participante) {
    filas.push({ etiqueta: 'Participante', lineas: null, valor: datos.participante, alto: 0 });
  }
  filas.push({ etiqueta: 'Clase', lineas: null, valor: datos.clase, alto: 0 });
  ctx.font = CUERPO(500, 38);
  const anchoHorario = derecha - izquierda - ctx.measureText('Horario').width - 40;
  ctx.font = CUERPO(700, cuerpoHorario);
  const lineasHorario = partirHorario(datos.horario, anchoHorario, (t) => ctx.measureText(t).width);
  filas.push({ etiqueta: 'Horario', lineas: lineasHorario, valor: datos.horario, alto: 0 });
  filas.push({ etiqueta: 'Pedido el', lineas: null, valor: datos.fecha, alto: 0 });

  // Alto de cada fila (104 px; el horario crece con sus líneas) y lo que ocupa el tique bajo la franja azul.
  const altoPie = lineasPie.length ? sobrePie + 2 + bajoSeparadorPie + lineasPie.length * altoLineaPie : 0;
  const altoBajoFranja = (altoFila: number) => {
    for (const fila of filas) {
      fila.alto = fila.lineas ? Math.max(altoFila, altoFila - 50 + fila.lineas.length * altoLineaHorario) : altoFila;
    }
    const altoFilas = filas.reduce((suma, fila) => suma + fila.alto, 0);
    return 48 + altoFilas + 40 + lineasNota.length * altoLineaNota + altoPie + 56;
  };
  // Para que el tique quepa con 40 px de margen, cede primero la franja azul (de 452 a 340) y, si aún no cabe (menor,
  // horario de tres líneas y pie), las filas (de 104 a 84).
  const margen = 40;
  const franjaMinima = 340;
  let altoFila = 104;
  let resto = altoBajoFranja(altoFila);
  while (altoFila > 84 && franjaMinima + resto > H - 2 * margen) {
    altoFila -= 2;
    resto = altoBajoFranja(altoFila);
  }
  const alturaFranja = Math.max(franjaMinima, Math.min(452, H - 2 * margen - resto));
  const h = alturaFranja + resto;
  // Centrado (8 px por debajo, por la franja de colores de arriba) sin salirse del margen por ningún lado.
  const y = Math.max(margen, Math.min(H - margen - h, Math.round((H - h) / 2) + 8));
  const corte = y + alturaFranja;

  ctx.save();
  rectanguloRedondeado(ctx, x, y, w, h, radio);
  ctx.clip();
  ctx.fillStyle = '#fff';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = AZUL;
  ctx.fillRect(x, y, w, alturaFranja);
  ctx.restore();

  // Maki en su círculo blanco (más pequeño si la franja cede alto).
  const diametro = Math.min(248, alturaFranja - 96);
  const cx = izquierda + diametro / 2;
  const cy = y + alturaFranja / 2;
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(cx, cy, diametro / 2, 0, Math.PI * 2);
  ctx.fill();
  if (maki) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, diametro / 2 - 6, 0, Math.PI * 2);
    ctx.clip();
    const lado = diametro - 24;
    ctx.drawImage(maki, cx - lado / 2, cy - lado / 2, lado, lado);
    ctx.restore();
  }

  // «Moi's Kim Do» pequeño y el titular grande.
  const xTexto = izquierda + diametro + 44;
  const anchoTexto = derecha - xTexto;
  const cuerpoTitulo = 74;
  const altoLineaTitulo = Math.round(cuerpoTitulo * 0.98);
  ctx.font = TITULO(cuerpoTitulo);
  const lineas = partirEnLineas('Vale por una clase gratis', anchoTexto, (t) => ctx.measureText(t).width);
  const altoBloque = 34 + 20 + lineas.length * altoLineaTitulo;
  let yTexto = cy - altoBloque / 2;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.font = CUERPO(600, 34);
  ctx.fillText("Moi's Kim Do", xTexto, yTexto);
  yTexto += 34 + 20;
  ctx.fillStyle = '#fff';
  ctx.font = TITULO(cuerpoTitulo);
  for (const linea of lineas) {
    ctx.fillText(linea, xTexto, yTexto);
    yTexto += altoLineaTitulo;
  }

  // La línea de corte, con las muescas del tique a los lados.
  ctx.save();
  ctx.strokeStyle = CORTE;
  ctx.lineWidth = 4;
  ctx.setLineDash([18, 14]);
  ctx.beginPath();
  ctx.moveTo(x + 44, corte);
  ctx.lineTo(x + w - 44, corte);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = NEGRO;
  for (const mx of [x, x + w]) {
    ctx.beginPath();
    ctx.arc(mx, corte, 24, 0, Math.PI * 2);
    ctx.fill();
  }

  // Las filas etiqueta–valor.
  let yFila = corte + 48;
  ctx.textBaseline = 'middle';
  filas.forEach((fila, i) => {
    const centro = yFila + fila.alto / 2;
    ctx.textAlign = 'left';
    ctx.fillStyle = SECUNDARIO;
    ctx.font = CUERPO(500, 38);
    ctx.fillText(fila.etiqueta, izquierda, centro);
    const anchoEtiqueta = ctx.measureText(fila.etiqueta).width;

    ctx.textAlign = 'right';
    ctx.fillStyle = NEGRO;
    if (fila.lineas) {
      ctx.font = CUERPO(700, cuerpoHorario);
      const primera = centro - ((fila.lineas.length - 1) * altoLineaHorario) / 2;
      fila.lineas.forEach((linea, n) => ctx.fillText(linea, derecha, primera + n * altoLineaHorario));
    } else {
      const ajuste = ajustarTexto(
        fila.valor,
        derecha - izquierda - anchoEtiqueta - 40,
        (t, c) => {
          ctx.font = CUERPO(700, c);
          return ctx.measureText(t).width;
        },
        46,
        32,
      );
      ctx.font = CUERPO(700, ajuste.cuerpo);
      ctx.fillText(ajuste.texto, derecha, centro);
    }

    if (i < filas.length - 1) {
      ctx.fillStyle = SEPARADOR;
      ctx.fillRect(izquierda, yFila + fila.alto - 1, derecha - izquierda, 2);
    }
    yFila += fila.alto;
  });

  // La nota final.
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = SECUNDARIO;
  ctx.font = CUERPO(400, 36);
  let yNota = yFila + 40;
  for (const linea of lineasNota) {
    ctx.fillText(linea, izquierda, yNota);
    yNota += altoLineaNota;
  }

  // El pie de la aceptación, bajo un separador.
  if (lineasPie.length) {
    const ySeparador = yNota - (altoLineaNota - 36) + sobrePie;
    ctx.fillStyle = SEPARADOR;
    ctx.fillRect(izquierda, ySeparador, derecha - izquierda, 2);
    ctx.fillStyle = SECUNDARIO;
    ctx.font = CUERPO(500, cuerpoPie);
    let yPie = ySeparador + 2 + bajoSeparadorPie;
    for (const linea of lineasPie) {
      ctx.fillText(linea, izquierda, yPie);
      yPie += altoLineaPie;
    }
  }
}

function cargarImagen(ruta: string): Promise<HTMLImageElement | null> {
  return new Promise((resolver) => {
    const imagen = new Image();
    imagen.decoding = 'async';
    imagen.onload = () => resolver(imagen);
    // Sin Maki el vale sigue valiendo: se dibuja sin él.
    imagen.onerror = () => resolver(null);
    imagen.src = ruta;
  });
}

async function cargarFuentes(documento: Document): Promise<void> {
  const fuentes = documento.fonts;
  if (!fuentes) {
    return;
  }
  try {
    await Promise.all([
      fuentes.load(TITULO(74), 'Vale por una clase gratis'),
      fuentes.load(CUERPO(400, 36), 'Enséñalo'),
      fuentes.load(CUERPO(700, 46), 'Pedido'),
    ]);
    await fuentes.ready;
  } catch {
    // Si una fuente no llega, el navegador dibuja con la de reserva: mejor un vale con otra letra que ninguno.
  }
}

/** Crea el PNG del vale. Falla (promesa rechazada) si el navegador no da lienzo o no sabe sacar la imagen. */
export async function crearImagenVale(datos: DatosVale, documento: Document = document): Promise<Blob> {
  const lienzo = documento.createElement('canvas');
  lienzo.width = ANCHO_VALE;
  lienzo.height = ALTO_VALE;
  const ctx = lienzo.getContext('2d');
  if (!ctx || typeof lienzo.toBlob !== 'function') {
    throw new Error('Sin lienzo');
  }
  const [maki] = await Promise.all([cargarImagen(RUTA_MAKI_VALE), cargarFuentes(documento)]);
  dibujarVale(ctx, datos, maki);
  return new Promise<Blob>((resolver, rechazar) =>
    lienzo.toBlob((blob) => (blob ? resolver(blob) : rechazar(new Error('Sin imagen'))), 'image/png'),
  );
}

/** Descarga un `Blob` con un enlace temporal y suelta la URL al acabar. */
export function descargarBlob(blob: Blob, nombreFichero: string, documento: Document = document): void {
  const url = URL.createObjectURL(blob);
  const enlace = documento.createElement('a');
  enlace.href = url;
  enlace.download = nombreFichero;
  enlace.rel = 'noopener';
  enlace.style.display = 'none';
  documento.body.appendChild(enlace);
  try {
    enlace.click();
  } finally {
    enlace.remove();
    // Algunos navegadores leen la URL justo después del clic: se suelta en la siguiente vuelta.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
