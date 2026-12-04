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
};

export const TEXTO_NOTA_VALE = 'Enséñalo en la escuela el día de tu clase. Sin permanencia y sin compromiso.';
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
  nombre: string;
  clase: string;
  fecha: string;
}

/** «4 de diciembre de 2026», con la fecha local del dispositivo. */
export function formatearFechaVale(fecha: Date): string {
  return `${fecha.getDate()} de ${MESES[fecha.getMonth()]} de ${fecha.getFullYear()}`;
}

/** Nombre de la clase pedida; «Aún no lo sé» se escribe «Por decidir». */
export function nombreClaseVale(clase: ClaseEscaparate): string {
  return clase === 'nose' ? 'Por decidir' : NOMBRES_CLASE[clase];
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

/** Parte un texto en líneas por palabras sin pasar del ancho (una palabra más larga que el ancho va sola). */
export function partirEnLineas(texto: string, ancho: number, medir: (texto: string) => number): string[] {
  const lineas: string[] = [];
  let actual = '';
  for (const palabra of texto.split(/\s+/).filter(Boolean)) {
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
 * franja azul de arriba (Maki, «Moi's Kim Do» y «Vale por una clase gratis»), el corte y las tres filas.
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

  // El tique, centrado en vertical: su alto sale de lo que lleva (la nota puede ocupar una o dos líneas).
  const x = 72;
  const w = W - 2 * x;
  const radio = 28;
  const alturaFranja = 452;
  const izquierda = x + 56;
  const derecha = x + w - 56;
  const altoFila = 122;
  const altoLineaNota = 52;
  ctx.font = CUERPO(400, 36);
  const lineasNota = partirEnLineas(TEXTO_NOTA_VALE, derecha - izquierda, (t) => ctx.measureText(t).width);
  const h = alturaFranja + 48 + 3 * altoFila + 40 + lineasNota.length * altoLineaNota + 64;
  const y = Math.max(56, Math.round((H - h) / 2) + 8);
  const corte = y + alturaFranja;

  ctx.save();
  rectanguloRedondeado(ctx, x, y, w, h, radio);
  ctx.clip();
  ctx.fillStyle = '#fff';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = AZUL;
  ctx.fillRect(x, y, w, alturaFranja);
  ctx.restore();

  // Maki en su círculo blanco.
  const diametro = 248;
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

  // Las tres filas etiqueta–valor.
  const filas: Array<[string, string]> = [
    ['Para', datos.nombre],
    ['Clase', datos.clase],
    ['Pedido el', datos.fecha],
  ];
  let yFila = corte + 48;
  ctx.textBaseline = 'middle';
  filas.forEach(([etiqueta, valor], i) => {
    const centro = yFila + altoFila / 2;
    ctx.textAlign = 'left';
    ctx.fillStyle = SECUNDARIO;
    ctx.font = CUERPO(500, 38);
    ctx.fillText(etiqueta, izquierda, centro);
    const anchoEtiqueta = ctx.measureText(etiqueta).width;

    const hueco = derecha - izquierda - anchoEtiqueta - 40;
    const ajuste = ajustarTexto(
      valor,
      hueco,
      (t, c) => {
        ctx.font = CUERPO(700, c);
        return ctx.measureText(t).width;
      },
      46,
      32,
    );
    ctx.textAlign = 'right';
    ctx.fillStyle = NEGRO;
    ctx.font = CUERPO(700, ajuste.cuerpo);
    ctx.fillText(ajuste.texto, derecha, centro);

    if (i < filas.length - 1) {
      ctx.fillStyle = SEPARADOR;
      ctx.fillRect(izquierda, yFila + altoFila - 1, derecha - izquierda, 2);
    }
    yFila += altoFila;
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
