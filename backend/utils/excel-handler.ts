import ExcelJS from 'exceljs';
import { and, eq, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { persons, vehicleDrivers, vehicleOwners, vehicles, auditLogs } from '../db/schema.ts';
import { createVehicle, updateVehicle } from '../db/vehicles.ts';
import {
  ExcelImportRow,
  ImportIssue,
  ImportPreviewResult,
  ImportRowClassification,
} from '../../frontend/src/types/index.ts';

// Diccionario exhaustivo de sinónimos de encabezados
const HEADER_SYNONYMS: Record<string, string[]> = {
  padronNumber: ['n° padrón', 'n° padron', 'nro padron', 'nro. padron', 'padron', 'padrón', 'n padron', 'padron n°', 'numero padron', 'n_padron'],
  plate: ['placa', 'n° placa', 'nro placa', 'placa de rodaje', 'placa rodaje', 'matricula', 'n_placa'],
  brand: ['marca', 'marca vehiculo', 'marca del vehiculo', 'marca de la moto'],
  modelYear: ['año', 'anio', 'año modelo', 'modelo año', 'ano fabricacion', 'año fab.', 'año fabricacion'],
  engineNumber: ['n° motor', 'nro motor', 'motor', 'numero de motor', 'n_motor'],

  // Propietario 1
  ownerFullName: [
    'propietario',
    'nombre propietario',
    'apellidos y nombres propietario',
    'propietario principal',
    'datos del propietario',
    'nom propietario',
    'apellidos y nombres',
    'nombres y apellidos',
    'nombre completo',
    'titular',
  ],
  ownerDni: ['dni propietario', 'dni', 'd.n.i.', 'd.n.i propietario', 'doc identidad propietario', 'dni_propietario'],
  ownerPhone: ['celular del propietario', 'celular propietario', 'celular', 'telefono', 'teléfono', 'cel. propietario', 'telefono propietario'],
  ownerAddress: ['domicilio propietario', 'domicilio', 'direccion', 'dirección', 'direccion propietario', 'dir. propietario'],

  // Propietario 2
  owner2FullName: ['segundo propietario', 'co-propietario', 'copropietario', 'propietario 2', 'apellidos y nombres copropietario'],
  owner2Dni: ['dni copropietario', 'dni segundo propietario', 'dni co-propietario', 'dni propietario 2'],
  owner2Phone: ['celular copropietario', 'telefono copropietario'],

  // Conductor
  driverFullName: ['apellidos y nombres del conductor', 'apellidos y nombres conductor', 'nombres y apellidos del conductor', 'nombre conductor', 'conductor', 'chofer', 'nom conductor'],
  // Planillas de constatación que separan nombres y apellidos en dos columnas.
  driverFirstName: ['nombres del conductor', 'nombre del conductor', 'nombres'],
  driverLastName: ['apellidos del conductor', 'apellido del conductor', 'apellidos'],
  driverDni: ['dni conductor', 'dni chofer', 'd.n.i conductor', 'doc conductor', 'dni_conductor'],
  driverPhone: ['celular conductor', 'cel. conductor', 'telefono conductor'],
  driverAddress: ['domicilio conductor', 'direccion conductor', 'dir conductor'],

  // Seguro (AFOCAT / SOAT)
  insuranceEntity: ['afocat / soat', 'entidad afocat/soat', 'entidad prestadora', 'entidad aseguradora', 'entidad seguro', 'empresa seguro', 'tipo seguro', 'entidad', 'afocat', 'soat', 'seguro'],
  insurancePolicy: ['numero afocat', 'numero del afocat', 'n° afocat', 'numero de afocat', 'n° de afocat', 'n° afocat/soat', 'n° afocat soat', 'numero afocat soat', 'número afocat soat', 'numero de afocat/soat', 'n° poliza', 'poliza', 'póliza', 'nro poliza', 'cert seguro', 'certificado afocat soat'],
  insuranceIssueDate: ['emisión afocat/soat', 'emision afocat/soat', 'f. emision seguro', 'emision seguro', 'fecha emision soat'],
  insuranceExpirationDate: ['vencimiento afocat/soat', 'vcto afocat/soat', 'vencimiento seguro', 'f. vencimiento seguro', 'fecha caducidad soat', 'vence seguro', 'vence afocat'],

  // Revisión Técnica (CITV)
  inspectionCenter: ['centro citv', 'citv', 'planta citv', 'centro de inspeccion', 'empresa rt'],
  inspectionCertificate: ['certificado rt', 'n° certificado rt', 'cert rt', 'nro certificado rt', 'revision tecnica'],
  inspectionIssueDate: ['emisión rt', 'emision rt', 'f. emision rt', 'fecha emision rt'],
  inspectionExpirationDate: ['vencimiento rt', 'vcto rt', 'vencimiento revision', 'f. vencimiento rt', 'vence rt'],

  // Curso Educación Vial
  courseCertificate: ['certificado curso', 'n° curso vial', 'curso educacion vial', 'cert. curso', 'curso vial'],
  courseIssueDate: ['emisión curso', 'emision curso', 'f. emision curso', 'fecha emision curso'],
  courseExpirationDate: ['vencimiento curso', 'vcto curso', 'f. vencimiento curso', 'vence curso vial', 'vence curso'],

  // Licencia de Conducir (B-II-C)
  licenseNumber: ['n° licencia de conducir', 'n° licencia', 'n° licencia b-ii-c', 'licencia b-ii-c', 'nro licencia', 'numero licencia', 'licencia conducir', 'licencia'],
  licenseOrigin: ['procedencia de licencia', 'procedencia licencia', 'municipalidad licencia', 'origen licencia', 'entidad licencia', 'procedencia'],
  licenseCategory: ['licencia de conducir cat', 'categoria de licencia', 'categoria licencia', 'cat licencia', 'clase de licencia', 'categoria', 'categoría'],
  licenseIssueDate: ['emisión licencia', 'emision licencia', 'f. emision licencia', 'fecha emision licencia'],
  licenseExpirationDate: ['vencimiento licencia', 'vcto licencia', 'f. vencimiento licencia', 'vence licencia'],
};

// Normalizar y limpiar textos de cabecera
function cleanHeader(rawHeader: string): string {
  return rawHeader
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    // "Nº" y "N°" son el mismo encabezado; se unifican antes de comparar.
    .replace(/[º°]/g, 'o')
    .replace(/[_\-\/\.\,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Deja sólo dígitos, completa el cero perdido en celdas numéricas y corta en 8. */
function normalizarDni(valor: string): string {
  const digitos = valor.replace(/\D/g, '');
  // Excel guarda 01234567 como número y lo convierte en 1234567.
  if (digitos.length === 7) return `0${digitos}`;
  return digitos.length > 8 ? digitos.slice(0, 8) : digitos;
}

// Analizar fechas con soporte de serial Excel, formato ISO, DD/MM/YYYY y preservación del valor original
export function parseDateFlexible(val: any): { parsed?: string; raw: string; isValid: boolean } {
  if (val === null || val === undefined || String(val).trim() === '') {
    return { raw: '', isValid: true };
  }

  // Algunas planillas traen la fecha con espacios dentro ("1 6/09/2025").
  const rawStr = String(val)
    .trim()
    .replace(/(\d)\s+(\d)/g, '$1$2')
    .replace(/\s*([\/\-])\s*/g, '$1');

  // Algunas celdas llegan como fecha ISO completa ("2023-02-03T00:00:00.000Z").
  const soloFecha = rawStr.replace(/T.*$/, '');

  // 1. Número serial de Excel (ej: 44927)
  if (typeof val === 'number' || (/^\d{5}$/.test(soloFecha) && Number(soloFecha) > 20000 && Number(soloFecha) < 70000)) {
    const num = Number(val);
    const date = new Date(Math.round((num - 25569) * 86400 * 1000));
    if (!isNaN(date.getTime())) {
      const year = date.getUTCFullYear();
      const month = String(date.getUTCMonth() + 1).padStart(2, '0');
      const day = String(date.getUTCDate()).padStart(2, '0');
      return { parsed: `${year}-${month}-${day}`, raw: rawStr, isValid: true };
    }
  }

  // 2. Formato DD/MM/YYYY o DD-MM-YYYY
  const dmyMatch = soloFecha.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (dmyMatch) {
    let year = Number(dmyMatch[3]);
    if (year < 100) year += 2000;
    const month = Number(dmyMatch[2]);
    const day = Number(dmyMatch[1]);

    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const testDate = new Date(year, month - 1, day);
      if (testDate.getFullYear() === year && testDate.getMonth() === month - 1 && testDate.getDate() === day) {
        const mStr = String(month).padStart(2, '0');
        const dStr = String(day).padStart(2, '0');
        return { parsed: `${year}-${mStr}-${dStr}`, raw: rawStr, isValid: true };
      }
    }
  }

  // 3. Formato YYYY-MM-DD
  const ymdMatch = soloFecha.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (ymdMatch) {
    const year = Number(ymdMatch[1]);
    const month = Number(ymdMatch[2]);
    const day = Number(ymdMatch[3]);

    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const testDate = new Date(year, month - 1, day);
      if (testDate.getFullYear() === year && testDate.getMonth() === month - 1 && testDate.getDate() === day) {
        const mStr = String(month).padStart(2, '0');
        const dStr = String(day).padStart(2, '0');
        return { parsed: `${year}-${mStr}-${dStr}`, raw: rawStr, isValid: true };
      }
    }
  }

  // Si no calza, se marca como no válida pero se conserva el rawStr
  return { raw: rawStr, isValid: false };
}

interface HeaderCell {
  index: number;
  /** Texto no vacío más cercano a la primera fila de datos. */
  label: string;
  /** Texto acumulado de la banda de cabecera (soporta 2 niveles). */
  band: string;
}

// En el padrón real, las columnas "EMISIÓN" y "VENCIMIENTO" se repiten: una
// para el seguro (AFOCAT/SOAT) y otra para la licencia. Se resuelven por
// posición respecto a la columna que abre el bloque de licencia.
const GENERIC_EMISSION_LABELS = new Set(['emision', 'fecha emision', 'fecha de emision', 'emision fecha']);
const GENERIC_EXPIRY_LABELS = new Set([
  'vencimiento',
  'venc',
  'fecha vencimiento',
  'fecha de vencimiento',
  'vcto',
  'fecha vcto',
  'vence',
]);

/**
 * Mapea cada campo canónico a su columna (índice) en la hoja.
 *
 * Se usa el índice y no el nombre de la cabecera porque los archivos reales
 * traen cabeceras repetidas ("EMISIÓN", "VENCIMIENTO"): con nombres, la
 * segunda columna pisaba a la primera y el seguro terminaba con las fechas de
 * la licencia. Cuando una etiqueta puede pertenecer a varios campos gana el
 * sinónimo más específico (el más largo).
 */
function buildHeaderMapping(headerCells: HeaderCell[]): Record<string, number> {
  const mapping: Record<string, number> = {};
  const candidates = new Map<string, number[]>();
  const genericEmissions: number[] = [];
  const genericExpiries: number[] = [];

  for (const cell of headerCells) {
    const label = cleanHeader(cell.label);
    const band = cleanHeader(cell.band);
    if (!label && !band) continue;

    if (GENERIC_EMISSION_LABELS.has(label)) {
      genericEmissions.push(cell.index);
      continue;
    }
    if (GENERIC_EXPIRY_LABELS.has(label)) {
      genericExpiries.push(cell.index);
      continue;
    }

    // La banda sólo se usa cuando la celda más cercana está vacía (cabecera
    // combinada); si no, contaminaría columnas vecinas del mismo grupo.
    const texts = label ? [label] : [band];

    let best: { key: string; score: number; length: number } | null = null;
    for (const [canonicalKey, synonyms] of Object.entries(HEADER_SYNONYMS)) {
      for (const syn of synonyms) {
        const cleanSyn = cleanHeader(syn);
        if (!cleanSyn) continue;
        for (const text of texts) {
          const exact = text === cleanSyn;
          const startsWith = !exact && text.startsWith(cleanSyn);
          if (!exact && !startsWith && !text.includes(cleanSyn)) continue;
          // Coincidir con el inicio de la etiqueta distingue "CONDUCTOR
          // (Apellidos y Nombres)" de "PROPIETARIO (Apellidos y Nombres)".
          const score = exact ? 3 : startsWith ? 2 : 1;
          if (!best || score > best.score || (score === best.score && cleanSyn.length > best.length)) {
            best = { key: canonicalKey, score, length: cleanSyn.length };
          }
        }
      }
    }

    if (!best) continue;
    const columnas = candidates.get(best.key) ?? [];
    columnas.push(cell.index);
    candidates.set(best.key, columnas);
  }

  for (const [key, columnas] of candidates) {
    mapping[key] = columnas[0];
  }

  // Nombre, DNI, domicilio y celular se repiten para propietario y conductor;
  // el grupo de cabecera ("DATOS DEL CONDUCTOR") decide cuál es cuál.
  const paresPropietarioConductor: Array<[string, string]> = [
    ['ownerFullName', 'driverFullName'],
    ['ownerDni', 'driverDni'],
    ['ownerAddress', 'driverAddress'],
    ['ownerPhone', 'driverPhone'],
  ];

  for (const [ownerKey, driverKey] of paresPropietarioConductor) {
    if (mapping[driverKey] !== undefined) continue;
    const columnas = candidates.get(ownerKey) ?? [];
    const columnaConductor = columnas.find(
      (columna) =>
        columna !== mapping[ownerKey] && cleanHeader(headerCells[columna]?.band ?? '').includes('conductor')
    );
    if (columnaConductor !== undefined) mapping[driverKey] = columnaConductor;
  }

  // Cuando la hoja sólo consigna al conductor (planillas de constatación), su
  // DNI no debe guardarse como DNI del propietario.
  const esColumnaDelConductor = (columna: number): boolean => {
    const banda = cleanHeader(headerCells[columna]?.band ?? '');
    return banda.includes('conductor') && !banda.includes('propietario');
  };

  if (mapping.ownerDni !== undefined && esColumnaDelConductor(mapping.ownerDni)) {
    mapping.driverDni = mapping.ownerDni;
    delete mapping.ownerDni;
  }

  // Las fechas genéricas ("EMISIÓN", "VENCIMIENTO") se repiten para seguro,
  // revisión técnica, curso y licencia: la banda de la cabecera dice a cuál
  // bloque pertenece cada columna.
  const clasificarBanda = (banda: string): string | null => {
    if (/afocat|soat|seguro/.test(banda)) return 'insurance';
    if (/revision tecnica|citv|\brt\b/.test(banda)) return 'inspection';
    if (/curso/.test(banda)) return 'course';
    if (/licencia/.test(banda)) return 'license';
    return null;
  };

  const asignarSiVacio = (key: string, columna: number) => {
    if (mapping[key] === undefined) mapping[key] = columna;
  };

  const asignarFecha = (columna: number, tipo: 'emision' | 'vencimiento') => {
    const grupo = clasificarBanda(cleanHeader(headerCells[columna]?.band ?? ''));
    const sufijo = tipo === 'emision' ? 'IssueDate' : 'ExpirationDate';

    if (grupo === 'insurance') asignarSiVacio(`insurance${sufijo}`, columna);
    else if (grupo === 'inspection') asignarSiVacio(`inspection${sufijo}`, columna);
    else if (grupo === 'course') asignarSiVacio(`course${sufijo}`, columna);
    else if (grupo === 'license') asignarSiVacio(`license${sufijo}`, columna);
  };

  for (const columna of genericEmissions) asignarFecha(columna, 'emision');
  for (const columna of genericExpiries) asignarFecha(columna, 'vencimiento');

  // Sin banda reconocible: la primera columna genérica se toma como seguro y
  // la última como licencia (orden habitual del padrón).
  const asignarSinGrupo = (columnas: number[], tipo: 'emision' | 'vencimiento') => {
    const pendientes = columnas.filter(
      (columna) => clasificarBanda(cleanHeader(headerCells[columna]?.band ?? '')) === null
    );
    if (pendientes.length === 0) return;

    const sufijo = tipo === 'emision' ? 'IssueDate' : 'ExpirationDate';
    asignarSiVacio(`insurance${sufijo}`, pendientes[0]);
    if (pendientes.length > 1) asignarSiVacio(`license${sufijo}`, pendientes[pendientes.length - 1]);
  };

  asignarSinGrupo(genericEmissions, 'emision');
  asignarSinGrupo(genericExpiries, 'vencimiento');

  return mapping;
}

/**
 * Convierte el valor de una celda de ExcelJS a un primitivo manejable.
 *
 * ExcelJS devuelve objetos para texto enriquecido, hipervínculos, fórmulas y
 * errores; aquí se extrae el valor textual o numérico subyacente. Las fechas
 * se normalizan a ISO (AAAA-MM-DD) para que el resto del importador las lea
 * igual que las celdas de texto.
 */
function celdaAPrimitivo(value: unknown): unknown {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);

  if (typeof value === 'object') {
    const obj = value as Record<string, any>;
    if (Array.isArray(obj.richText)) {
      return obj.richText.map((part: any) => part?.text ?? '').join('');
    }
    if (typeof obj.text === 'string') return obj.text;
    if ('result' in obj) return celdaAPrimitivo(obj.result);
    if (typeof obj.hyperlink === 'string') return obj.text ?? obj.hyperlink;
    if ('error' in obj) return '';
  }

  return value;
}

/** Convierte la primera hoja del libro en una matriz de filas y columnas. */
function hojaAMatriz(worksheet: ExcelJS.Worksheet): any[][] {
  const filas: any[][] = [];
  const total = worksheet.actualRowCount;

  for (let numeroFila = 1; numeroFila <= total; numeroFila++) {
    const row = worksheet.getRow(numeroFila);
    // `row.values` es un array con índice base 1; el índice 0 siempre está vacío.
    const valores = Array.isArray(row.values) ? row.values.slice(1) : [];
    filas.push(valores.map(celdaAPrimitivo));
  }

  return filas;
}

function parsearReferencia(referencia: string): { fila: number; columna: number } {
  const match = /^([A-Z]+)(\d+)$/.exec(referencia);
  if (!match) return { fila: 0, columna: 0 };

  let columna = 0;
  for (const letra of match[1]) columna = columna * 26 + (letra.charCodeAt(0) - 64);
  return { fila: Number(match[2]), columna };
}

/**
 * Copia el texto de cada celda combinada a todo su rango. ExcelJS sólo
 * devuelve el valor en la celda superior izquierda, y sin esto las cabeceras
 * de grupo ("AFOCAT / SOAT", "DATOS DEL CONDUCTOR") no llegan a las columnas
 * que agrupan.
 */
function expandirCeldasCombinadas(worksheet: ExcelJS.Worksheet, sheetArray: any[][]): void {
  const merges = (worksheet.model.merges ?? []) as string[];

  for (const rango of merges) {
    const [inicio, fin] = rango.split(':');
    const desde = parsearReferencia(inicio);
    const hasta = parsearReferencia(fin);
    if (!desde.fila || !hasta.fila) continue;

    const valor = sheetArray[desde.fila - 1]?.[desde.columna - 1];
    if (valor === undefined || valor === '') continue;

    for (let fila = desde.fila; fila <= hasta.fila; fila++) {
      const valores = sheetArray[fila - 1];
      if (!valores) continue;
      for (let columna = desde.columna; columna <= hasta.columna; columna++) {
        if (valores[columna - 1] === undefined || valores[columna - 1] === '') {
          valores[columna - 1] = valor;
        }
      }
    }
  }
}

/**
 * Construye la banda de cabecera de cada columna con las filas anteriores al
 * primer registro. `label` es la celda con texto más cercana a los datos y
 * `band` el texto acumulado, útil cuando la cabecera está combinada en dos
 * niveles y la celda inferior queda vacía por la combinación.
 */
function buildHeaderCells(sheetArray: any[][], dataStartRowIndex: number): HeaderCell[] {
  const desde = Math.max(0, dataStartRowIndex - 3);
  const filasDatos = sheetArray.slice(dataStartRowIndex, dataStartRowIndex + 5);
  const columnCount = filasDatos.reduce((maximo, fila) => Math.max(maximo, fila?.length ?? 0), 0);

  const cells: HeaderCell[] = [];
  for (let c = 0; c < columnCount; c++) {
    const textos: string[] = [];
    for (let r = dataStartRowIndex - 1; r >= desde; r--) {
      const valor = String(sheetArray[r]?.[c] ?? '').trim();
      if (valor) textos.push(valor);
    }
    cells.push({ index: c, label: textos[0] ?? '', band: textos.join(' ') });
  }

  return cells;
}

// 1. Análisis y Previsualización Robusta de Excel
export async function parseAndPreviewExcel(fileBuffer: Buffer): Promise<ImportPreviewResult> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(fileBuffer as unknown as ArrayBuffer);
  const worksheet = workbook.worksheets[0];

  if (!worksheet) {
    return {
      totalRows: 0,
      validCount: 0,
      requiresReviewCount: 0,
      duplicateCount: 0,
      conflictCount: 0,
      formatErrorCount: 0,
      toCreateCount: 0,
      toUpdateCount: 0,
      rows: [],
    };
  }

  // Convertir a matriz de filas crudas para detectar cabeceras compuestas si existen
  const sheetArray: any[][] = hojaAMatriz(worksheet);
  expandirCeldasCombinadas(worksheet, sheetArray);
  if (sheetArray.length === 0) {
    return {
      totalRows: 0,
      validCount: 0,
      requiresReviewCount: 0,
      duplicateCount: 0,
      conflictCount: 0,
      formatErrorCount: 0,
      toCreateCount: 0,
      toUpdateCount: 0,
      rows: [],
    };
  }

  /**
   * Detecta la primera fila de datos reales. El archivo de la asociación trae
   * de una a siete filas de títulos institucionales y cabeceras combinadas en
   * dos niveles; los registros se reconocen porque la fila trae un N° de
   * padrón entero y una placa vehicular, y la siguiente mantiene el formato de
   * placa en la misma columna. Todo lo anterior se descarta como cabecera.
   */
  const PLATE_REGEX = /^(?=[A-Z0-9-]*[A-Z])(?=[A-Z0-9-]*\d)[A-Z0-9]{1,5}-[A-Z0-9]{1,5}$/;
  const PADRON_REGEX = /^\d{1,4}$/;
  const isPadronValue = (valor: string) =>
    PADRON_REGEX.test(valor) && Number(valor) >= 1 && Number(valor) <= 2000;

  const normalizarPlaca = (valor: unknown): string =>
    String(valor ?? '')
      .replace(/\s+/g, '')
      .toUpperCase();

  const esFilaConPlaca = (cells: string[]): boolean =>
    cells.some((celda) => PLATE_REGEX.test(normalizarPlaca(celda)));

  let dataStartRowIndex = -1;
  let padronColumnHint = -1;

  for (let r = 0; r < sheetArray.length; r++) {
    const cells = (sheetArray[r] || []).map((c) => String(c ?? '').trim().toUpperCase());
    if (cells.filter(Boolean).length < 3) continue;

    // Basta con que la fila tenga una placa: el N.º de padrón puede ser
    // numérico (padrón oficial) o alfanumérico ("PAD-900", "XLSX-001").
    if (!esFilaConPlaca(cells)) continue;

    // La fila siguiente debe repetir el formato de placa: así se descartan
    // títulos que casualmente mezclan números con texto tipo placa.
    const nextCells = (sheetArray[r + 1] || []).map((c) => String(c ?? '').trim().toUpperCase());
    if (nextCells.some((c) => c !== '') && !esFilaConPlaca(nextCells)) continue;

    dataStartRowIndex = r;
    // Pista para el respaldo: primera columna numérica de padrón válida.
    padronColumnHint = cells.findIndex((c) => isPadronValue(c));
    break;
  }

  if (dataStartRowIndex === -1) {
    return {
      totalRows: 0,
      validCount: 0,
      requiresReviewCount: 0,
      duplicateCount: 0,
      conflictCount: 0,
      formatErrorCount: 0,
      toCreateCount: 0,
      toUpdateCount: 0,
      rows: [],
    };
  }

  const headerCells = buildHeaderCells(sheetArray, dataStartRowIndex);
  const headerMap = buildHeaderMapping(headerCells);

  // La categoría de licencia suele venir fija en la cabecera combinada
  // ("LICENCIA DE CONDUCIR CATEGORIA : B II C") en vez de en una columna.
  let categoriaLicenciaPorDefecto = '';
  for (const cell of headerCells) {
    const categoria = cell.band.match(/categor[ií]a\s*:?\s*([ABC](?:\s*(?:-\s*)?(?:I{1,3}|IV|V))?\s*[ABC]?)/i);
    if (categoria) {
      categoriaLicenciaPorDefecto = categoria[1].replace(/\s+/g, ' ').trim().toUpperCase();
      break;
    }
  }
  const rawRows = sheetArray.slice(dataStartRowIndex);
  const columnCount = headerCells.length;

  const valuesOfColumn = (column: number) =>
    rawRows.slice(0, 10).map((row) => String(row?.[column] ?? '').trim().toUpperCase());

  // Fallback: si la cabecera no alcanzó para mapear padrón o placa, se
  // detectan por contenido (secuencia 1, 2, 3... y formato de placa).
  if (headerMap.padronNumber === undefined) {
    let bestColumn = padronColumnHint;
    let bestScore = 0;
    for (let c = 0; c < columnCount; c++) {
      const valores = valuesOfColumn(c);
      const score = valores.reduce((total, valor, i) => (Number(valor) === i + 1 ? total + 1 : total), 0);
      if (score > bestScore) {
        bestScore = score;
        bestColumn = c;
      }
    }
    if (bestColumn >= 0 && bestScore >= 2) headerMap.padronNumber = bestColumn;
  }

  if (headerMap.plate === undefined) {
    let bestColumn = -1;
    let bestScore = 0;
    for (let c = 0; c < columnCount; c++) {
      const score = valuesOfColumn(c).filter((valor) => PLATE_REGEX.test(normalizarPlaca(valor))).length;
      if (score > bestScore) {
        bestScore = score;
        bestColumn = c;
      }
    }
    if (bestColumn >= 0 && bestScore >= 2) headerMap.plate = bestColumn;
  }

  // Consultar vehículos existentes en la base de datos para clasificación
  const existingVehicles = await db.query.vehicles.findMany({
    columns: { id: true, padronNumber: true, plate: true },
  });

  const dbPadronMap = new Map<string, { id: number; plate: string }>();
  const dbPlateMap = new Map<string, { id: number; padronNumber: string }>();

  for (const ev of existingVehicles) {
    dbPadronMap.set(ev.padronNumber.toUpperCase(), { id: ev.id, plate: ev.plate });
    dbPlateMap.set(ev.plate.toUpperCase(), { id: ev.id, padronNumber: ev.padronNumber });
  }

  const seenInFilePadrones = new Map<string, number>();
  const seenInFilePlates = new Map<string, number>();

  const rows: ExcelImportRow[] = [];
  let validCount = 0;
  let requiresReviewCount = 0;
  let duplicateCount = 0;
  let conflictCount = 0;
  let formatErrorCount = 0;
  let toCreateCount = 0;
  let toUpdateCount = 0;

  for (let idx = 0; idx < rawRows.length; idx++) {
    const rawRow = rawRows[idx];
    if (!rawRow || rawRow.length === 0) continue;

    // Descartar filas totalmente vacías
    const hasAnyContent = rawRow.some((val) => val !== null && val !== undefined && String(val).trim() !== '');
    if (!hasAnyContent) continue;

    const getRaw = (canonicalKey: string): unknown => {
      const col = headerMap[canonicalKey];
      return col === undefined ? undefined : rawRow[col];
    };

    const getVal = (canonicalKey: string): string => {
      const valor = getRaw(canonicalKey);
      return valor === null || valor === undefined ? '' : String(valor).replace(/\s+/g, ' ').trim();
    };

    // Datos crudos de la fila para trazabilidad de la importación.
    const rowObj: Record<string, any> = {};
    headerCells.forEach((cell) => {
      const clave = cell.label || `COL_${cell.index + 1}`;
      rowObj[rowObj[clave] === undefined ? clave : `${clave} (col ${cell.index + 1})`] = rawRow[cell.index] ?? '';
    });

    const padron = getVal('padronNumber').toUpperCase();
    const plate = getVal('plate').toUpperCase().replace(/[^A-Z0-9\-]/g, '');
    const brand = getVal('brand');
    const yearRaw = Number(getVal('modelYear'));
    const modelYear = Number.isInteger(yearRaw) && yearRaw >= 1950 && yearRaw <= 2100 ? yearRaw : 0;
    const engineNumber = getVal('engineNumber');

    // Propietarios
    const ownerFullName = getVal('ownerFullName');
    const ownerDni = normalizarDni(getVal('ownerDni'));
    const ownerPhone = getVal('ownerPhone');
    const ownerAddress = getVal('ownerAddress');

    const owner2FullName = getVal('owner2FullName');
    const owner2Dni = normalizarDni(getVal('owner2Dni'));
    const owner2Phone = getVal('owner2Phone');

    // Conductor
    let driverFullName = getVal('driverFullName');
    if (!driverFullName) {
      // Planillas con columnas separadas de nombres y apellidos.
      driverFullName = [getVal('driverFirstName'), getVal('driverLastName')]
        .filter(Boolean)
        .join(' ')
        .trim();
    }
    const driverDni = normalizarDni(getVal('driverDni'));
    const driverPhone = getVal('driverPhone');
    const driverAddress = getVal('driverAddress');

    // Documentación con evaluación flexible de fechas
    const insuranceEntity = getVal('insuranceEntity').replace(/\bAFO\s+CAT\b/gi, 'AFOCAT');
    const insurancePolicy = getVal('insurancePolicy');
    const insIssue = parseDateFlexible(getRaw('insuranceIssueDate'));
    const insExp = parseDateFlexible(getRaw('insuranceExpirationDate'));

    const inspectionCenter = getVal('inspectionCenter');
    const inspectionCertificate = getVal('inspectionCertificate');
    const citvIssue = parseDateFlexible(getRaw('inspectionIssueDate'));
    const citvExp = parseDateFlexible(getRaw('inspectionExpirationDate'));

    const courseCertificate = getVal('courseCertificate');
    const courseIssue = parseDateFlexible(getRaw('courseIssueDate'));
    const courseExp = parseDateFlexible(getRaw('courseExpirationDate'));

    const licenseNumber = getVal('licenseNumber').replace(/\s+/g, '');
    const licenseOrigin = getVal('licenseOrigin');
    const licenseCategory = getVal('licenseCategory') || categoriaLicenciaPorDefecto;
    const licIssue = parseDateFlexible(getRaw('licenseIssueDate'));
    const licExp = parseDateFlexible(getRaw('licenseExpirationDate'));

    // Omitir filas sin datos identificatorios
    if (!padron && !plate && !ownerFullName && !ownerDni) {
      continue;
    }

    const issues: ImportIssue[] = [];
    const rowIndex = idx + 1;

    // 1. Validaciones estructurales de campos obligatorios
    if (!padron) {
      issues.push({
        field: 'padronNumber',
        message: 'N.º de Padrón no especificado en la fila.',
        severity: 'error',
      });
    }

    if (!plate) {
      issues.push({
        field: 'plate',
        message: 'Placa del vehículo no especificada.',
        severity: 'error',
      });
    }

    if (!ownerFullName) {
      const hayDatosDelConductor =
        headerMap.driverFullName !== undefined || headerMap.driverDni !== undefined;
      const sinDatosPropietario =
        hayDatosDelConductor &&
        headerMap.ownerFullName === undefined &&
        headerMap.ownerDni === undefined;
      issues.push({
        field: 'ownerFullName',
        message: sinDatosPropietario
          ? 'La planilla sólo consigna al conductor; el propietario se completa al importar el padrón o al editar la unidad.'
          : 'Nombre del propietario no indicado.',
        severity: sinDatosPropietario ? 'info' : 'warning',
      });
    }

    if (ownerDni && ownerDni.length !== 8) {
      issues.push({
        field: 'ownerDni',
        message: `DNI de propietario no cuenta con 8 dígitos ("${ownerDni}").`,
        severity: 'warning',
        rawValue: ownerDni,
      });
    }

    if (driverDni && driverDni.length !== 8) {
      issues.push({
        field: 'driverDni',
        message: `DNI del conductor ("${driverDni}") no posee 8 dígitos.`,
        severity: 'info',
        rawValue: driverDni,
      });
    }

    // Validar coherencia de fechas y formato
    if (!insExp.isValid && insExp.raw) {
      issues.push({
        field: 'insuranceExpirationDate',
        message: `Fecha de vencimiento de seguro no legible ("${insExp.raw}"). Se preservó para revisión.`,
        severity: 'warning',
        rawValue: insExp.raw,
      });
    }
    if (insIssue.parsed && insExp.parsed && insExp.parsed < insIssue.parsed) {
      issues.push({
        field: 'insuranceExpirationDate',
        message: 'Fecha de vencimiento del seguro es anterior a su emisión.',
        severity: 'warning',
      });
    }

    if (!citvExp.isValid && citvExp.raw) {
      issues.push({
        field: 'inspectionExpirationDate',
        message: `Fecha de vencimiento CITV no legible ("${citvExp.raw}"). Se preservó para revisión.`,
        severity: 'warning',
        rawValue: citvExp.raw,
      });
    }

    if (!courseExp.isValid && courseExp.raw) {
      issues.push({
        field: 'courseExpirationDate',
        message: `Fecha de vencimiento de Curso Vial no legible ("${courseExp.raw}").`,
        severity: 'warning',
        rawValue: courseExp.raw,
      });
    }

    if (!licExp.isValid && licExp.raw) {
      issues.push({
        field: 'licenseExpirationDate',
        message: `Fecha de vencimiento de Licencia no legible ("${licExp.raw}").`,
        severity: 'warning',
        rawValue: licExp.raw,
      });
    }

    // Clasificación diagnóstica (VALIDO, REQUIERE_REVISION, DUPLICADO, CONFLICTO, ERROR_FORMATO)
    let classification: ImportRowClassification = 'VALIDO';
    let action: 'CREATE' | 'UPDATE' | 'SKIP' | 'REVIEW' = 'CREATE';
    let existingMatch: ExcelImportRow['existingMatch'] = undefined;

    const hasCriticalErrors = issues.some((iss) => iss.severity === 'error');

    if (hasCriticalErrors) {
      classification = 'ERROR_FORMATO';
      action = 'SKIP';
      formatErrorCount++;
    } else {
      // Verificar duplicidad en el mismo archivo
      if (seenInFilePadrones.has(padron)) {
        issues.push({
          field: 'padronNumber',
          message: `El padrón "${padron}" aparece repetido en la fila ${seenInFilePadrones.get(padron)} del mismo archivo.`,
          severity: 'error',
        });
        classification = 'DUPLICADO';
        action = 'SKIP';
      }
      if (seenInFilePlates.has(plate)) {
        issues.push({
          field: 'plate',
          message: `La placa "${plate}" aparece repetida en la fila ${seenInFilePlates.get(plate)} del mismo archivo.`,
          severity: 'error',
        });
        classification = 'DUPLICADO';
        action = 'SKIP';
      }

      seenInFilePadrones.set(padron, rowIndex);
      seenInFilePlates.set(plate, rowIndex);

      // Si no fue descartado por duplicidad interna en el archivo, verificar contra la Base de Datos
      if (classification !== 'DUPLICADO') {
        const dbPadronMatch = dbPadronMap.get(padron);
        const dbPlateMatch = dbPlateMap.get(plate);

        if (dbPadronMatch && dbPlateMatch && dbPadronMatch.id === dbPlateMatch.id) {
          // Ambos coinciden con el mismo vehículo: Actualización / Re-importación idempotente
          classification = 'DUPLICADO';
          action = 'UPDATE';
          existingMatch = {
            vehicleId: dbPadronMatch.id,
            matchedBy: 'both',
          };
          issues.push({
            field: 'vehicle',
            message: `El vehículo con Padrón "${padron}" y Placa "${plate}" ya existe en el sistema (#${dbPadronMatch.id}). Se actualizarán sus datos.`,
            severity: 'info',
          });
          duplicateCount++;
          toUpdateCount++;
        } else if (dbPadronMatch && (!dbPlateMatch || dbPadronMatch.plate !== plate)) {
          // Conflicto: El padrón ya pertenece a OTRA placa
          classification = 'CONFLICTO';
          action = 'REVIEW';
          existingMatch = {
            vehicleId: dbPadronMatch.id,
            matchedBy: 'padron',
            conflictingPlate: dbPadronMatch.plate,
          };
          issues.push({
            field: 'padronNumber',
            message: `Conflicto: El N.º de padrón "${padron}" ya está asignado al vehículo con Placa "${dbPadronMatch.plate}".`,
            severity: 'error',
          });
          conflictCount++;
        } else if (dbPlateMatch && (!dbPadronMatch || dbPlateMatch.padronNumber !== padron)) {
          // Conflicto: La placa ya está registrada con OTRO padrón
          classification = 'CONFLICTO';
          action = 'REVIEW';
          existingMatch = {
            vehicleId: dbPlateMatch.id,
            matchedBy: 'plate',
            conflictingPadron: dbPlateMatch.padronNumber,
          };
          issues.push({
            field: 'plate',
            message: `Conflicto: La placa "${plate}" ya está registrada con el Padrón "${dbPlateMatch.padronNumber}".`,
            severity: 'error',
          });
          conflictCount++;
        } else {
          // Es un registro nuevo
          if (issues.some((iss) => iss.severity === 'warning')) {
            classification = 'REQUIERE_REVISION';
            action = 'CREATE';
            requiresReviewCount++;
            toCreateCount++;
          } else {
            classification = 'VALIDO';
            action = 'CREATE';
            validCount++;
            toCreateCount++;
          }
        }
      } else {
        duplicateCount++;
      }
    }

    rows.push({
      rowIndex,
      padronNumber: padron,
      plate,
      brand,
      modelYear,
      engineNumber: engineNumber || undefined,
      ownerFullName,
      ownerDni,
      hasOwnerData: Boolean(
        ownerFullName ||
          ownerDni ||
          ownerPhone ||
          ownerAddress ||
          owner2FullName ||
          owner2Dni ||
          owner2Phone
      ),
      ownerPhone: ownerPhone || undefined,
      ownerAddress: ownerAddress || undefined,
      owner2FullName: owner2FullName || undefined,
      owner2Dni: owner2Dni || undefined,
      owner2Phone: owner2Phone || undefined,
      driverFullName: driverFullName || undefined,
      driverDni: driverDni || undefined,
      driverPhone: driverPhone || undefined,
      driverAddress: driverAddress || undefined,
      insuranceEntity,
      insurancePolicy: insurancePolicy || undefined,
      insuranceIssueDate: insIssue.parsed,
      insuranceExpirationDate: insExp.parsed,
      inspectionCenter,
      inspectionCertificate: inspectionCertificate || undefined,
      inspectionIssueDate: citvIssue.parsed,
      inspectionExpirationDate: citvExp.parsed,
      courseCertificate: courseCertificate || undefined,
      courseIssueDate: courseIssue.parsed,
      courseExpirationDate: courseExp.parsed,
      licenseNumber: licenseNumber || undefined,
      licenseOrigin: licenseOrigin || undefined,
      licenseCategory: licenseCategory || undefined,
      licenseIssueDate: licIssue.parsed,
      licenseExpirationDate: licExp.parsed,
      classification,
      action,
      issues,
      rawData: rowObj,
      existingMatch,
    });
  }

  return {
    totalRows: rows.length,
    validCount,
    requiresReviewCount,
    duplicateCount,
    conflictCount,
    formatErrorCount,
    toCreateCount,
    toUpdateCount,
    rows,
  };
}

// 2. Ejecutar Importación en Lote Idempotente con Clasificación y Vínculo a Personas
export async function executeImportBatch(
  rowsToImport: ExcelImportRow[],
  user: { email: string; name: string }
): Promise<{
  importedCount: number;
  updatedCount: number;
  reviewCount: number;
  skippedCount: number;
}> {
  let importedCount = 0;
  let updatedCount = 0;
  let reviewCount = 0;
  let skippedCount = 0;

  const batchId = `BATCH-${Date.now()}`;

  for (const row of rowsToImport) {
    // Si la fila tiene conflicto grave o error de formato, omitir
    if (row.classification === 'ERROR_FORMATO' || (row.classification === 'CONFLICTO' && row.action === 'SKIP')) {
      skippedCount++;
      continue;
    }

    const padron = (row.padronNumber || '').trim().toUpperCase();
    const plate = (row.plate || '').trim().toUpperCase();

    if (!padron || !plate) {
      skippedCount++;
      continue;
    }

    const requiresReview = row.classification === 'REQUIERE_REVISION' || row.classification === 'CONFLICTO';
    const reviewNotes = row.issues.length > 0
      ? `Importación (${batchId}): ${row.issues.map((i) => i.message).join(' | ')}`
      : undefined;

    // Construir lista de propietarios. Las planillas de constatación sólo
    // consignan al conductor: en ese caso no se envía lista para no borrar a
    // los propietarios que ya existen (la actualización es no destructiva).
    const ownersList: Array<{
      fullName: string;
      dni: string;
      phone?: string;
      address?: string;
      isPrimary: boolean;
    }> = [];
    if (row.hasOwnerData !== false && row.ownerFullName) {
      ownersList.push({
        fullName: row.ownerFullName.trim(),
        dni: row.ownerDni?.trim() || '00000000',
        phone: row.ownerPhone?.trim() || undefined,
        address: row.ownerAddress?.trim() || undefined,
        isPrimary: true,
      });
    }
    if (row.hasOwnerData !== false && row.owner2FullName) {
      ownersList.push({
        fullName: row.owner2FullName.trim(),
        dni: row.owner2Dni?.trim() || '00000000',
        phone: row.owner2Phone?.trim() || undefined,
        isPrimary: false,
      });
    }

    const vehicleData = {
      padronNumber: padron,
      plate,
      brand: (row.brand || '').trim().toUpperCase(),
      modelYear: row.modelYear || 0,
      engineNumber: row.engineNumber?.trim() || undefined,
      requiresReview,
      reviewNotes,
      importSource: 'EXCEL',
      importBatchId: batchId,
      importNotes: row.issues.map((i) => i.message).join('; ') || null,
      importRawData: JSON.stringify(row.rawData),
      owners: ownersList.length > 0 ? ownersList : undefined,
      driver:
        row.driverDni && row.driverFullName
          ? {
              fullName: row.driverFullName.trim(),
              dni: row.driverDni.trim(),
              phone: row.driverPhone?.trim(),
              address: row.driverAddress?.trim(),
            }
          : undefined,
      insurance:
        row.insuranceEntity || row.insurancePolicy
          ? {
              entityName: row.insuranceEntity?.trim() || 'AFOCAT',
              policyNumber: row.insurancePolicy?.trim(),
              issueDate: row.insuranceIssueDate,
              expirationDate: row.insuranceExpirationDate,
            }
          : undefined,
      technicalInspection:
        row.inspectionCertificate || row.inspectionCenter || row.inspectionExpirationDate
          ? {
              centerName: row.inspectionCenter?.trim() || undefined,
              certificateNumber: row.inspectionCertificate?.trim(),
              issueDate: row.inspectionIssueDate,
              expirationDate: row.inspectionExpirationDate,
            }
          : undefined,
      roadSafetyCourse:
        row.courseCertificate || row.courseIssueDate || row.courseExpirationDate
          ? {
              certificateNumber: row.courseCertificate?.trim(),
              issueDate: row.courseIssueDate,
              expirationDate: row.courseExpirationDate,
            }
          : undefined,
      driverLicense:
        row.licenseNumber || row.licenseExpirationDate
          ? {
              licenseNumber: row.licenseNumber?.trim(),
              originAuthority: row.licenseOrigin?.trim(),
              category: row.licenseCategory?.trim(),
              issueDate: row.licenseIssueDate,
              expirationDate: row.licenseExpirationDate,
            }
          : undefined,
    };

    try {
      if (row.action === 'UPDATE' && row.existingMatch?.vehicleId) {
        await updateVehicle(row.existingMatch.vehicleId, vehicleData, user);
        updatedCount++;
      } else {
        await createVehicle(vehicleData, user);
        if (requiresReview) {
          reviewCount++;
        } else {
          importedCount++;
        }
      }
    } catch (err) {
      console.error(`Error importando fila padrón ${padron}:`, err);
      skippedCount++;
    }
  }

  return { importedCount, updatedCount, reviewCount, skippedCount };
}

// 3. Exportación a Excel con todas las columnas canónicas del padrón
export async function generateExcelExport(vehiclesList: any[], format: 'xlsx' | 'csv' = 'xlsx'): Promise<Buffer> {
  const flatten = (v: any) => ({
    'N° Padrón': v.padronNumber,
    'Placa': v.plate,
    'Marca': v.brand,
    'Año': v.modelYear || '',
    'N° Motor': v.engineNumber || '',
    'Estado Operativo': v.status || 'ACTIVO',
    'Estado Documental': v.overallStatus?.label || '',
    'Requiere Revisión': v.requiresReview ? 'SÍ' : 'NO',
    'Notas Revisión': v.reviewNotes || '',

    // Propietario
    'Propietario Principal': v.primaryOwner?.fullName || '',
    'DNI Propietario': v.primaryOwner?.dni || '',
    'Celular Propietario': v.primaryOwner?.phone || '',
    'Domicilio Propietario': v.primaryOwner?.address || '',
    'Otros Propietarios':
      v.owners
        ?.filter((o: any) => !o.isPrimary)
        .map((o: any) => `${o.fullName} (${o.dni})`)
        .join(', ') || '',

    // Conductor
    'Conductor': v.driver?.fullName || '',
    'DNI Conductor': v.driver?.dni || '',
    'Celular Conductor': v.driver?.phone || '',
    'Domicilio Conductor': v.driver?.address || '',

    // AFOCAT / SOAT
    'Entidad AFOCAT/SOAT': v.insurance?.entityName || '',
    'N° AFOCAT/SOAT': v.insurance?.policyNumber || '',
    'Emisión AFOCAT/SOAT': v.insurance?.issueDate || '',
    'Vencimiento AFOCAT/SOAT': v.insurance?.expirationDate || '',
    'Estado AFOCAT/SOAT': v.insuranceEvaluation?.label || '',

    // Revisión Técnica
    'Centro CITV': v.technicalInspection?.centerName || '',
    'N° Certificado RT': v.technicalInspection?.certificateNumber || '',
    'Emisión RT': v.technicalInspection?.issueDate || '',
    'Vencimiento RT': v.technicalInspection?.expirationDate || '',
    'Estado RT': v.technicalInspectionEvaluation?.label || '',

    // Curso Vial
    'N° Certificado Curso': v.roadSafetyCourse?.certificateNumber || '',
    'Emisión Curso': v.roadSafetyCourse?.issueDate || '',
    'Vencimiento Curso': v.roadSafetyCourse?.expirationDate || '',
    'Estado Curso': v.roadSafetyCourseEvaluation?.label || '',

    // Licencia
    'N° Licencia B-II-C': v.driverLicense?.licenseNumber || '',
    'Categoría Licencia': v.driverLicense?.category || '',
    'Procedencia Licencia': v.driverLicense?.originAuthority || '',
    'Emisión Licencia': v.driverLicense?.issueDate || '',
    'Vencimiento Licencia': v.driverLicense?.expirationDate || '',
    'Estado Licencia': v.driverLicenseEvaluation?.label || '',
  });
  const flatData = vehiclesList.map(flatten);
  const encabezados = Object.keys(flatData[0] ?? flatten({}));
  if (format === 'csv') {
    const escape = (value: unknown) => {
      const text = String(value ?? '').replace(/"/g, '""');
      return `"${/^\s*[=+\-@]/.test(text) ? "'" : ''}${text}"`;
    };
    const lines = [encabezados, ...flatData.map(row => Object.values(row))];
    return Buffer.from('\uFEFF' + lines.map(line => line.map(escape).join(',')).join('\r\n'));
  }
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Padrón Vehicular');

  if (encabezados.length) {
    worksheet.columns = encabezados.map((nombre) => ({
      header: nombre,
      key: nombre,
      // Ancho legible sin llegar a ocupar toda la pantalla.
      width: Math.min(42, Math.max(14, nombre.length + 4)),
    }));
    worksheet.addRows(flatData);
    worksheet.getRow(1).font = { bold: true };
    worksheet.views = [{ state: 'frozen', ySplit: 1 }];
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
