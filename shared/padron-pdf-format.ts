/**
 * Formato de intercambio del padrón en PDF.
 *
 * El PDF se dibuja con una línea `CLAVE: valor` por campo, bajo un marcador
 * fijo. Así el texto extraído se puede volver a importar sin ambigüedad y sin
 * depender de columnas, algo que la tabla visual del reporte no permite.
 */

export const PADRON_PDF_MARKER = 'PADRON VEHICULAR - FORMATO INTERNO v1';

/** Límite de caracteres por valor: evita que jsPDF parta la línea al dibujar. */
const MAX_VALOR = 100;

const txt = (valor: unknown): string =>
  String(valor ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_VALOR);

/**
 * Genera las líneas del PDF reimportable a partir de los vehículos que expone
 * la API (con owners, driver, insurance, technicalInspection, etc.).
 */
export function buildPadronPdfLines(vehiclesList: any[]): string[] {
  const lines: string[] = [PADRON_PDF_MARKER];

  for (const v of vehiclesList) {
    const owner =
      v.primaryOwner || (Array.isArray(v.owners) ? v.owners.find((o: any) => o.isPrimary) || v.owners[0] : null);

    lines.push('[REGISTRO]');
    lines.push(`PADRON: ${txt(v.padronNumber)}`);
    lines.push(`PLACA: ${txt(v.plate)}`);
    lines.push(`MARCA: ${txt(v.brand)}`);
    lines.push(`ANIO: ${txt(v.modelYear || '')}`);
    lines.push(`MOTOR: ${txt(v.engineNumber || '')}`);
    lines.push(`PROPIETARIO: ${txt(owner?.fullName || '')}`);
    lines.push(`DNI: ${txt(owner?.dni || '')}`);
    lines.push(`CELULAR: ${txt(owner?.phone || '')}`);
    lines.push(`DOMICILIO: ${txt(owner?.address || '')}`);
    lines.push(`CONDUCTOR: ${txt(v.driver?.fullName || '')}`);
    lines.push(`DNI_CONDUCTOR: ${txt(v.driver?.dni || '')}`);
    lines.push(`CELULAR_CONDUCTOR: ${txt(v.driver?.phone || '')}`);
    lines.push(`SEGURO_ENTIDAD: ${txt(v.insurance?.entityName || '')}`);
    lines.push(`SEGURO_POLIZA: ${txt(v.insurance?.policyNumber || '')}`);
    lines.push(`SEGURO_EMISION: ${txt(v.insurance?.issueDate || '')}`);
    lines.push(`SEGURO_VENCIMIENTO: ${txt(v.insurance?.expirationDate || '')}`);
    lines.push(`CITV_CENTRO: ${txt(v.technicalInspection?.centerName || '')}`);
    lines.push(`CITV_CERTIFICADO: ${txt(v.technicalInspection?.certificateNumber || '')}`);
    lines.push(`CITV_EMISION: ${txt(v.technicalInspection?.issueDate || '')}`);
    lines.push(`CITV_VENCIMIENTO: ${txt(v.technicalInspection?.expirationDate || '')}`);
    lines.push(`CURSO_CERTIFICADO: ${txt(v.roadSafetyCourse?.certificateNumber || '')}`);
    lines.push(`CURSO_EMISION: ${txt(v.roadSafetyCourse?.issueDate || '')}`);
    lines.push(`CURSO_VENCIMIENTO: ${txt(v.roadSafetyCourse?.expirationDate || '')}`);
    lines.push(`LICENCIA_NUMERO: ${txt(v.driverLicense?.licenseNumber || '')}`);
    lines.push(`LICENCIA_PROCEDENCIA: ${txt(v.driverLicense?.originAuthority || '')}`);
    lines.push(`LICENCIA_CATEGORIA: ${txt(v.driverLicense?.category || '')}`);
    lines.push(`LICENCIA_EMISION: ${txt(v.driverLicense?.issueDate || '')}`);
    lines.push(`LICENCIA_VENCIMIENTO: ${txt(v.driverLicense?.expirationDate || '')}`);
  }

  return lines;
}