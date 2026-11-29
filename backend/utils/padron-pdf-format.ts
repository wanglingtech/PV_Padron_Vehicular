import { jsPDF } from 'jspdf';
import { buildPadronPdfLines, PADRON_PDF_MARKER } from '../../shared/padron-pdf-format.ts';
import type { RawExtractedVehicle } from './pdf-import-handler.ts';

/**
 * Genera el PDF del padrón en el formato interno reimportable: una línea
 * `CLAVE: valor` por campo, con el marcador en todas las páginas. Sirve para
 * exportar y volver a importar (actualizar) sin perder datos.
 */
export function generarPadronPdfImportable(vehicles: any[]): Buffer {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const lineas = buildPadronPdfLines(vehicles);

  const margenX = 12;
  const margenY = 16;
  const alto = 3.4;
  const limiteY = 282;

  doc.setFont('courier', 'normal');
  doc.setFontSize(7);

  let y = margenY;
  for (const linea of lineas) {
    if (y > limiteY) {
      doc.addPage();
      y = margenY;
    }
    doc.text(linea, margenX, y);
    y += alto;
  }

  const total = doc.getNumberOfPages();
  for (let pagina = 1; pagina <= total; pagina++) {
    doc.setPage(pagina);
    doc.setFontSize(6);
    doc.text(`${PADRON_PDF_MARKER} | pagina ${pagina}/${total}`, margenX, 8);
  }

  return Buffer.from(doc.output('arraybuffer'));
}

const CAMPOS: Record<string, keyof RawExtractedVehicle> = {
  PADRON: 'padronNumber',
  PLACA: 'plate',
  MARCA: 'brand',
  ANIO: 'modelYear',
  MOTOR: 'engineNumber',
  PROPIETARIO: 'ownerFullName',
  DNI: 'ownerDni',
  CELULAR: 'ownerPhone',
  DOMICILIO: 'ownerAddress',
  CONDUCTOR: 'driverFullName',
  DNI_CONDUCTOR: 'driverDni',
  CELULAR_CONDUCTOR: 'driverPhone',
  SEGURO_ENTIDAD: 'insuranceEntity',
  SEGURO_POLIZA: 'insurancePolicy',
  SEGURO_EMISION: 'insuranceIssueDate',
  SEGURO_VENCIMIENTO: 'insuranceExpirationDate',
  CITV_CENTRO: 'inspectionCenter',
  CITV_CERTIFICADO: 'inspectionCertificate',
  CITV_EMISION: 'inspectionIssueDate',
  CITV_VENCIMIENTO: 'inspectionExpirationDate',
  CURSO_CERTIFICADO: 'courseCertificate',
  CURSO_EMISION: 'courseIssueDate',
  CURSO_VENCIMIENTO: 'courseExpirationDate',
  LICENCIA_NUMERO: 'licenseNumber',
  LICENCIA_PROCEDENCIA: 'licenseOrigin',
  LICENCIA_CATEGORIA: 'licenseCategory',
  LICENCIA_EMISION: 'licenseIssueDate',
  LICENCIA_VENCIMIENTO: 'licenseExpirationDate',
};

/**
 * Interpreta el PDF generado por la propia aplicación. Devuelve `null` cuando
 * el texto no es de este formato, para no interferir con los PDF externos.
 */
export function parsePadronPdfText(text: string): RawExtractedVehicle[] | null {
  if (!text.includes(PADRON_PDF_MARKER)) return null;

  const registros: RawExtractedVehicle[] = [];
  let actual: RawExtractedVehicle | null = null;

  for (const linea of text.split(/\r?\n/)) {
    const limpia = linea.trim();
    if (!limpia) continue;

    if (limpia.startsWith('[REGISTRO]')) {
      if (actual) registros.push(actual);
      actual = {};
      continue;
    }

    const separador = limpia.indexOf(':');
    if (separador <= 0 || !actual) continue;

    const clave = limpia.slice(0, separador).trim().toUpperCase();
    const valor = limpia.slice(separador + 1).trim();
    const campo = CAMPOS[clave];
    if (!campo || !valor) continue;

    (actual as Record<string, unknown>)[campo] = valor;
  }

  if (actual) registros.push(actual);

  return registros.filter((registro) => registro.padronNumber && registro.plate);
}