/**
 * Resolución de conflictos de escritura (last-write-wins con auditoría).
 *
 * El cliente envía la fecha de la versión que editó. Si el servidor ya tiene
 * una versión más reciente, la escritura se descarta y se informa el conflicto
 * en lugar de sobrescribir cambios de otra sesión.
 */

export function esEscrituraObsoleta(
  clientUpdatedAt: string | Date | null | undefined,
  serverUpdatedAt: string | Date | null | undefined
): boolean {
  if (!clientUpdatedAt || !serverUpdatedAt) return false;

  const cliente = new Date(clientUpdatedAt).getTime();
  const servidor = new Date(serverUpdatedAt).getTime();
  if (Number.isNaN(cliente) || Number.isNaN(servidor)) return false;

  return cliente < servidor;
}