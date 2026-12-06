/**
 * Nombre de cada deporte en la web de Moiskimdo (los de Horarios de la fase 2). El área solo se ve con sesión de
 * Moiskimdo, así que los códigos son los suyos; otro código sale legible («ATLETISMO_INFANTIL» → «Atletismo infantil»).
 */
const NOMBRES_DEPORTE: Readonly<Record<string, string>> = {
  TAEKWONDO: 'Taekwondo',
  KICKBOXING: 'Kickboxing Light',
  PILATES: 'Pilates Balance',
  DEFENSA_PERSONAL_FEMENINA: 'Defensa personal femenina',
};

export function nombreDeporteArea(codigo: string | null | undefined): string {
  const clave = (codigo ?? '').trim().toUpperCase();
  if (!clave) return '';
  const nombre = NOMBRES_DEPORTE[clave];
  if (nombre) return nombre;
  const legible = clave.replace(/_/g, ' ').toLowerCase();
  return legible.charAt(0).toUpperCase() + legible.slice(1);
}
