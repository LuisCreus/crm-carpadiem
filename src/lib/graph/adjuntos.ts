// Cómo se sube un adjunto a un borrador de Outlook (sin Microsoft: solo las cuentas).
// Hasta 3 MB va de una vez; de ahí en adelante Outlook lo quiere por partes de menos de 4 MB.
export const ADJUNTO_DE_UNA_VEZ = 3 * 1024 * 1024;
export const PARTE_ADJUNTO = 10 * 327_680;

// Los trozos en los que se sube un adjunto grande: [desde, hasta) en bytes, en orden y sin huecos
export function partesDeAdjunto(total: number, parte = PARTE_ADJUNTO): { desde: number; hasta: number }[] {
  const partes: { desde: number; hasta: number }[] = [];
  for (let desde = 0; desde < total; desde += parte) partes.push({ desde, hasta: Math.min(desde + parte, total) });
  return partes;
}
