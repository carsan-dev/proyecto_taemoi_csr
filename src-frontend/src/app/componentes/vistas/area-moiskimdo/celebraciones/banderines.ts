const COLORES = ['#c8102e', '#ffc400', '#ffffff', '#1e9e4a', '#f5921e', '#e8527a'] as const;

export interface TramoBanderines {
  readonly x: number;
  readonly ancho: number;
  /** La cuerda, con su comba. */
  readonly cuerda: string;
  readonly banderines: readonly { readonly sitio: string; readonly color: string }[];
}

/** Reparto de los banderines en un ancho: 2 tramos en el móvil, 3 en tableta y 5 en escritorio. */
export function tramosBanderines(total: number): TramoBanderines[] {
  if (total <= 0) return [];
  const margen = 14;
  const n = total < 600 ? 2 : total < 960 ? 3 : 5;
  const w = (total - 2 * margen) / n;
  const k = Math.max(4, Math.round(w / 33));
  return Array.from({ length: n }, (_, i) => {
    const comba = i % 2 ? 30 : 36;
    return {
      x: margen + i * w,
      ancho: w,
      cuerda: `M0 6Q${w / 2} ${6 + comba} ${w} 6`,
      banderines: Array.from({ length: k }, (_b, j) => {
        const t = (j + 0.5) / k;
        const y = 6 + 2 * comba * t * (1 - t);
        const giro = (Math.atan2(2 * comba * (1 - 2 * t), w) * 180) / Math.PI;
        return {
          sitio: `translate(${(t * w).toFixed(1)} ${y.toFixed(1)}) rotate(${giro.toFixed(1)})`,
          color: COLORES[(i * k + j) % COLORES.length],
        };
      }),
    };
  });
}
