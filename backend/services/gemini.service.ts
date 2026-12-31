/**
 * Cliente de Gemini para las extracciones con IA (documentos PDF e imágenes).
 *
 * Centraliza el prompt, el parseo de la respuesta y el fallback cuando la
 * API no está disponible, para que las rutas solo se preocupen por HTTP.
 */

import { GoogleGenAI } from '@google/genai';
import { parsePadronPdfText } from '../utils/padron-pdf-format.ts';

let geminiClient: GoogleGenAI | null = null;

/** Cliente perezoso de Gemini (solo se crea cuando se usa). */
export function getGeminiClient(): GoogleGenAI {
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return geminiClient;
}

/** Quita el prefijo `data:...;base64,` de los archivos enviados por el frontend. */
export function stripBase64Prefix(fileBase64: string): string {
  return fileBase64.includes(',') ? fileBase64.split(',')[1] : fileBase64;
}

/**
 * Extrae texto de un PDF digital (texto seleccionable) usando pdf-parse.
 * Lanza error si el PDF es escaneado (sin texto) o no se puede leer.
 */
export async function extractTextFromPdf(fileBase64: string): Promise<string> {
  const cleanBase64 = stripBase64Prefix(fileBase64);
  const buffer = Buffer.from(cleanBase64, 'base64');

  const { PDFParse } = await import('pdf-parse');
  const parser = new PDFParse({ data: buffer });
  let text = '';
  try {
    const result = await parser.getText();
    text = result.text || '';
  } finally {
    await parser.destroy().catch(() => {});
  }

  if (!text.trim()) {
    throw new Error(
      'El PDF no contiene texto extraíble (parece un documento escaneado como imagen). Sube un PDF digital con texto seleccionable.'
    );
  }

  return text;
}

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

/**
 * Placa vehicular con guion (ABC-123, A1B-234, XY-12345). Se exige el guion y
 * al menos una letra para no confundirla con fechas, DNI o números de póliza.
 */
const PDF_PLATE_PATTERN =
  '(?<![A-Z0-9-])(?=[A-Z0-9-]*[A-Z])(?=[A-Z0-9-]*\\d)[A-Z0-9]{1,5}-[A-Z0-9]{1,5}(?![A-Z0-9-])';
const PDF_PLATE_REGEX = new RegExp(PDF_PLATE_PATTERN, 'g');
const PDF_PLATE_TEST = /^(?=[A-Z0-9-]*[A-Z])(?=[A-Z0-9-]*\d)[A-Z0-9]{1,5}-[A-Z0-9]{1,5}$/;
const PDF_DATE_REGEX = /(\d{1,2})[\/-](\d{1,2})[\/-](\d{2,4})/g;
const PDF_INSURERS = ['AFOCAT', 'SOAT', 'AUTOSEGURO', 'SEGURO', 'POSITIVA', 'PACIFICO', 'RIMAC', 'MAPFRE', 'PROTECTA', 'SECUREX'];

function extraerPlacas(texto: string): string[] {
  return (texto.match(PDF_PLATE_REGEX) ?? []).map((placa) => placa.replace(/\s/g, ''));
}

/**
 * Toma el último bloque alfabético con al menos dos palabras: en la nómina el
 * propietario es "NOMBRES" + "APELLIDOS" y aparece justo antes del DNI.
 */
function nombreDesdeTexto(texto: string): string {
  const soloTexto = texto
    .replace(PDF_PLATE_REGEX, ' ')
    .replace(PDF_DATE_REGEX, ' ')
    .replace(/\b\d+\b/g, ' ')
    .replace(
      /\b(EMISION|VENCIMIENTO|ENTIDAD|NUMERO|NRO|NOMBRES|APELLIDOS|CONDUCTOR|PROPIETARIO|LICENCIA|PROCEDENCIA|DNI|AFOCAT|SOAT|AUTOSEGURO|SEGURO|CAT|AFO)\b/g,
      ' '
    );

  const bloques = soloTexto
    .split(/[^A-ZÁÉÍÓÚÑÜ ]+/)
    .map((bloque) => bloque.replace(/\s+/g, ' ').trim())
    .filter((bloque) => bloque.split(' ').filter((palabra) => palabra.length > 1).length >= 2);

  return bloques[bloques.length - 1] ?? '';
}

function normalizarFechaPdf(dia: string, mes: string, anio: string): string | null {
  let year = Number(anio);
  if (year < 100) year += 2000;
  const month = Number(mes);
  const day = Number(dia);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Parte una línea visual que trae dos registros apilados (por ejemplo
 * "2 ABC-123 ... 3 DEF-456 ...") en un texto por registro.
 */
function partirRegistrosApilados(linea: string): string[] {
  const tokens = linea.split(' ');
  const inicios: number[] = [];

  for (let i = 0; i < tokens.length; i++) {
    if (!/^\d{1,3}$/.test(tokens[i])) continue;
    if (!PDF_PLATE_TEST.test(tokens[i + 1] ?? '')) continue;
    inicios.push(i);
  }

  if (inicios.length <= 1) return [linea];

  return inicios.map((inicio, indice) => {
    const fin = inicios[indice + 1] ?? tokens.length;
    return tokens.slice(inicio, fin).join(' ');
  });
}

/**
 * Agrupa el texto del PDF en registros: uno empieza con el N° de padrón
 * seguido de su placa y continúa con las líneas siguientes hasta el próximo.
 */
function dividirTextoEnRegistros(texto: string): string[] {
  const lineas = texto
    .split(/\r?\n/)
    .map((linea) => linea.replace(/\s+/g, ' ').trim())
    .filter((linea) => linea.length > 0);

  // Encabezados y pies de página que no forman parte de ningún registro.
  const esRuido = (linea: string) =>
    /^(ASOCIACI[OÓ]N DE TRANSPORTE|P[ÁA]GINA \d+ DE \d+|-- \d+ OF \d+ --|DATOS DEL VEH[IÍ]CULO|N[º°] PLACA|ENTIDAD N[ÚU]MERO)/i.test(
      linea
    );

  const registros: string[] = [];
  let actual: string | null = null;

  for (const linea of lineas) {
    if (esRuido(linea)) continue;

    const esInicio = /^\d{1,3}\s/.test(linea) && extraerPlacas(linea.slice(0, 60)).length > 0;

    if (!esInicio) {
      if (actual) actual = `${actual} ${linea}`;
      continue;
    }

    for (const parte of partirRegistrosApilados(linea)) {
      if (actual) registros.push(actual);
      actual = parte;
    }
  }

  if (actual) registros.push(actual);
  return registros;
}

/** Convierte el texto de un registro en los campos del padrón. */
function extraerCamposDeRegistro(registro: string, categoriaDocumento: string): Record<string, any> | null {
  // El PDF corta campos en varias líneas ("AUTOSEGURO/AFO" + "CAT"); al
  // unirlas se recomponen los nombres de aseguradora más comunes.
  const upper = registro
    .toUpperCase()
    .replace(/AFO\s+CAT/g, 'AFOCAT')
    .replace(/AUTOSEGURO\s*\/\s*AFOCAT/g, 'AUTOSEGURO/AFOCAT');

  const padron = upper.match(/^(\d{1,3})\b/);
  if (!padron) return null;

  const plate = extraerPlacas(upper)[0];
  if (!plate) return null;

  const fechas: string[] = [];
  for (const match of upper.matchAll(PDF_DATE_REGEX)) {
    const fecha = normalizarFechaPdf(match[1], match[2], match[3]);
    if (fecha) fechas.push(fecha);
  }

  const poliza = upper.match(/\b(\d{5,7}-\d{4})\b/)?.[1] ?? '';
  const posPlaca = upper.indexOf(plate) + plate.length;
  const posPoliza = poliza ? upper.indexOf(poliza, posPlaca) : -1;

  // La entidad queda entre la placa y el número de AFOCAT/SOAT.
  let entidad = '';
  if (posPoliza > posPlaca) {
    entidad = upper.slice(posPlaca, posPoliza).replace(/^[\s\/]+|[\s\/]+$/g, '').trim();
  }
  if (!entidad) {
    entidad = PDF_INSURERS.find((nombre) => upper.includes(nombre)) ?? '';
  }

  // A partir de la póliza vienen propietario, DNI, licencia y procedencia.
  const desdePoliza = posPoliza > 0 ? upper.slice(posPoliza + poliza.length) : upper.slice(posPlaca);

  // La licencia es alfanumérica (VM12345678, G0110293174, MPP-12345678, CF-123456).
  const licencia = desdePoliza.match(/\b[A-Z]{1,3}-?\d{5,11}\b/)?.[0] ?? '';
  const posLicencia = licencia ? desdePoliza.indexOf(licencia) : -1;
  const tramoPropietario = posLicencia >= 0 ? desdePoliza.slice(0, posLicencia) : desdePoliza;

  const dni = tramoPropietario.match(/\b\d{8}\b/)?.[0] ?? '';
  // El documento agrupa estos datos bajo "DATOS DEL CONDUCTOR": son del
  // conductor, no del propietario (que este PDF no incluye).
  const driverFullName = nombreDesdeTexto(tramoPropietario);

  // Procedencia: texto entre el N° de licencia y la primera fecha.
  let procedencia = '';
  if (posLicencia >= 0) {
    const resto = desdePoliza.slice(posLicencia + licencia.length);
    const primeraFecha = resto.search(PDF_DATE_REGEX);
    procedencia = (primeraFecha >= 0 ? resto.slice(0, primeraFecha) : resto)
      .replace(/\s+/g, ' ')
      .trim();
  }

  return {
    padronNumber: padron[1],
    plate,
    brand: '',
    modelYear: null,
    engineNumber: '',
    ownerFullName: '',
    ownerDni: '',
    ownerPhone: '',
    ownerAddress: '',
    owner2FullName: '',
    owner2Dni: '',
    owner2Phone: '',
    driverFullName,
    driverDni: dni,
    driverPhone: '',
    driverAddress: '',
    insuranceEntity: entidad,
    insurancePolicy: poliza,
    insuranceIssueDate: fechas[0] ?? '',
    insuranceExpirationDate: fechas[1] ?? '',
    inspectionCenter: '',
    inspectionCertificate: '',
    inspectionIssueDate: '',
    inspectionExpirationDate: '',
    courseCertificate: '',
    courseIssueDate: '',
    courseExpirationDate: '',
    licenseNumber: licencia,
    licenseOrigin: procedencia,
    licenseCategory: categoriaDocumento,
    licenseIssueDate: fechas[2] ?? '',
    licenseExpirationDate: fechas[3] ?? '',
    _rawLine: registro,
  };
}

/**
 * Parsea el texto extraído de un PDF de padrón vehicular y devuelve los
 * vehículos detectados. Respeta el N° de padrón exacto del documento y separa
 * las filas donde vienen dos registros apilados.
 */
export function parsePdfTextToVehicles(text: string): any[] {
  const vehicles: any[] = [];
  const vistos = new Set<string>();

  // La categoría de licencia es un dato único del documento ("CATEGORÍA: B II C").
  const categoriaDocumento =
    text.match(/categor[ií]a\s*:?\s*([ABC](?:\s*(?:-\s*)?(?:I{1,3}|IV|V))?\s*[ABC]?)/i)?.[1]
      ?.replace(/\s+/g, ' ')
      .trim()
      .toUpperCase() ?? '';

  for (const registro of dividirTextoEnRegistros(text)) {
    const vehicle = extraerCamposDeRegistro(registro, categoriaDocumento);
    if (!vehicle) continue;

    const clave = `${vehicle.padronNumber}|${vehicle.plate}`;
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    vehicles.push(vehicle);
  }

  return vehicles;
}

/**
 * Extrae vehículos de un documento oficial PDF.
 * Método principal: extracción local nativa de texto (pdf-parse) para PDFs digitales.
 * Método fallback: Gemini IA solo si el PDF es escaneado y GEMINI_API_KEY es válida.
 */
export async function extractVehiclesFromPdf(fileBase64: string): Promise<any[]> {
  // 1. Extracción local nativa: cubre los PDF digitales con texto seleccionable.
  let textoPdf: string | null = null;
  try {
    textoPdf = await extractTextFromPdf(fileBase64);
  } catch (localError: any) {
    console.warn('El PDF no tiene texto extraíble:', localError?.message);
  }

  if (textoPdf) {
    // Si el PDF lo generó la propia aplicación, se lee con su formato interno.
    const vehicles = parsePadronPdfText(textoPdf) ?? parsePdfTextToVehicles(textoPdf);
    if (vehicles.length > 0) {
      console.log(`PDF extraído localmente: ${vehicles.length} vehículos detectados.`);
      return vehicles;
    }
    // Hay texto pero no es la nómina esperada: no se inventan datos ni se
    // gasta una llamada a Gemini.
    throw new Error(
      'El PDF contiene texto pero no se reconoció ninguna fila del padrón (N° de padrón + placa). Verifica que sea la nómina oficial o corrige las filas en la vista previa.'
    );
  }

  // 2. Fallback a Gemini: solo para PDF escaneado (sin texto) y con API key.
  if (!process.env.GEMINI_API_KEY) {
    throw new Error(
      'El PDF no tiene texto extraíble (documento escaneado) y no hay GEMINI_API_KEY configurada para procesarlo con IA.'
    );
  }

  try {
    const ai = getGeminiClient();
    const cleanBase64 = stripBase64Prefix(fileBase64);
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: 'application/pdf',
              data: cleanBase64,
            },
          },
          {
            text: `Eres un extractor de datos de documentos oficiales de padrón vehicular (Resolución Municipal, Padrón Vehicular Institucional, Acta de Flota o Nómina en PDF).

EXTRAE TODOS los vehículos de la tabla, incluso si el documento tiene 70, 80 o más filas. No se te permite omitir filas por considerar que son "demasiadas".

COLUMNAS ESPERADAS (extrae cada una si está presente; si falta, usa null o ""):
- padronNumber: N° de padrón del vehículo (ej. "1", "01", "002", "145"). RESPETA el número exacto del documento; NO renumeres.
- plate: Placa del vehículo (ej. "1234-5A", "A1B-234").
- brand: Marca del vehículo (ej. "BAJAJ", "TVS", "HONDA", "WANXIN").
- modelYear: Año de modelo (entero, ej. 2021).
- engineNumber: Número de motor.
- ownerFullName: Nombres y apellidos completos del propietario titular. Si el PDF trae "NOMBRES" y "APELLIDOS" en columnas separadas, únelos con un espacio.
- ownerDni: DNI del propietario (8 dígitos). Si el PDF trae "[PENDIENTE]", "PENDIENTE", está vacío o no se lee, usa null o "" — NO rejects la fila por esto.
- ownerPhone: Celular del propietario.
- ownerAddress: Dirección del propietario.
- owner2FullName: Segundo propietario si existe.
- owner2Dni: DNI del segundo propietario.
- driverFullName: Nombres y apellidos del conductor / chofer.
- driverDni: DNI del conductor.
- driverPhone: Celular del conductor.
- driverAddress: Dirección del conductor.
- insuranceEntity: Nombre de la entidad aseguradora (AFOCAT, SOAT, La Positiva, Pacífico, etc.). Quita saltos de línea y espacios sobrantes.
- insurancePolicy: Número de póliza / certificado AFOCAT o SOAT ("NÚMERO AFOCAT/SOAT").
- insuranceIssueDate: Fecha de emisión del seguro (YYYY-MM-DD) ("EMISIÓN").
- insuranceExpirationDate: Fecha de vencimiento del seguro (YYYY-MM-DD) ("VENCIMIENTO").
- inspectionCenter: Centro CITV.
- inspectionCertificate: N° de certificado CITV.
- inspectionIssueDate: Fecha de emisión CITV (YYYY-MM-DD).
- inspectionExpirationDate: Fecha de vencimiento CITV (YYYY-MM-DD).
- courseCertificate: N° de certificado de curso vial.
- courseIssueDate: Fecha de emisión del curso (YYYY-MM-DD).
- courseExpirationDate: Fecha de vencimiento del curso (YYYY-MM-DD).
- licenseNumber: N° de licencia de conducir ("N° LICENCIA").
- licenseOrigin: Procedencia / entidad que emitió la licencia ("PROCEDENCIA").
- licenseCategory: Categoría de la licencia ("CATEGORÍA", ej. "B II C", "B", "II", "C").
- licenseIssueDate: Fecha de emisión de la licencia (YYYY-MM-DD) ("EMISIÓN LICENCIA").
- licenseExpirationDate: Fecha de vencimiento de la licencia (YYYY-MM-DD) ("VENCIMIENTO LICENCIA").

REGLAS CRÍTICAS:
1. Si una misma fila del PDF contiene DOS registros apilados (ej. N° 2 y N° 3 juntos en una sola fila visual), devuélvelos como DOS objetos separados en el array, cada uno con su propio "padronNumber" y sus datos correspondientes.
2. Normaliza textos: quita saltos de lineas (\\n) de "insuranceEntity" (AFOCAT/SOAT), colapsa espacios multiples y trim.
3. Fechas en formato YYYY-MM-DD. Si una fecha no es legible, usa null o "".
4. Devuelve UNICAMENTE un JSON valido con la clave "extractedVehicles" como array de objetos. No incluyas texto antes ni despues del JSON.

Estructura de salida:
{
  "extractedVehicles": [
    {
      "padronNumber": "01",
      "plate": "1234-5A",
      "brand": "BAJAJ",
      "modelYear": 2021,
      "ownerFullName": "JUAN PEREZ GARCIA",
      "ownerDni": "12345678",
      "insuranceEntity": "AFOCAT",
      "insurancePolicy": "P-123456",
      "insuranceExpirationDate": "2027-03-15",
      "licenseNumber": "12345678",
      "licenseOrigin": "MUNICIPALIDAD DE LIMA",
      "licenseCategory": "B II C",
      "licenseExpirationDate": "2028-12-31"
    }
  ]
}`,
          },
        ],
      },
      config: {
        responseMimeType: 'application/json',
      },
    });

    const rawText = response.text || '{}';
    const parsed = JSON.parse(rawText.trim());
    if (Array.isArray(parsed.extractedVehicles)) {
      return parsed.extractedVehicles;
    }
    if (Array.isArray(parsed)) {
      return parsed;
    }
    return [];
  } catch (geminiError: any) {
    const msg = geminiError?.message || 'Error desconocido de Gemini.';
    if (/PERMISSION_DENIED|403|API key|quota|billing/i.test(msg)) {
      throw new Error(
        `Error de permisos en Gemini API (403 PERMISSION_DENIED): ${msg}. Verifica que tu GEMINI_API_KEY este activa y tenga permiso para el modelo ${GEMINI_MODEL}.`
      );
    }
    throw new Error(`Error extrayendo vehiculos del PDF con IA: ${msg}`);
  }
}

export interface ExtractedDriver {
  fullName: string;
  dni?: string;
  passed: boolean | null;
  notes?: string;
}

/**
 * Extrae conductores y su estado de evaluación del curso de educación vial
 * a partir de una planilla o acta escaneada (PDF o imagen).
 */
export async function extractCourseDriversFromDocument(options: {
  fileBase64: string;
  mimeType?: string;
  courseYear: number;
}): Promise<ExtractedDriver[]> {
  const { fileBase64, mimeType = 'application/pdf', courseYear } = options;
  const cleanBase64 = stripBase64Prefix(fileBase64);

  try {
    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: mimeType || 'application/pdf',
              data: cleanBase64,
            },
          },
          {
            text: `Analiza esta planilla o acta fisica de asistencia y evaluacion del "Curso de Educacion Vial" para conductores de transporte para el ciclo anual ${courseYear}.
Tu objetivo es extraer la lista de todos los conductores que aparecen en el documento:
1. Nombre completo del conductor ("fullName").
2. Numero de DNI si es legible ("dni").
3. Estado de evaluacion / asistencia ("passed"):
   - true: si tiene un visto bueno (check, cruz, aspa o firma) en la casilla "PASO" / "APROBADO", o si se indico que aprobo.
   - false: si esta marcado en la casilla "NO PASO" / "DESAPROBADO", o se indico desaprobado/falto.
   - null: si las casillas estan en blanco o pendientes de evaluacion.
4. Notas o detalles relevantes ("notes").

Devuelve estrictamente un JSON con esta estructura:
{
  "extractedDrivers": [
    {
      "fullName": "JUAN PEREZ SANCHEZ",
      "dni": "12345678",
      "passed": true,
      "notes": "Aprobacion con firma registrada"
    }
  ]
}`,
          },
        ],
      },
      config: {
        responseMimeType: 'application/json',
      },
    });

    const rawText = response.text || '{}';
    const parsed = JSON.parse(rawText.trim());
    if (Array.isArray(parsed.extractedDrivers)) {
      return parsed.extractedDrivers;
    }
    if (Array.isArray(parsed)) {
      return parsed;
    }
    return [];
  } catch (geminiError: any) {
    const msg = geminiError?.message || 'Error desconocido de Gemini.';
    // Nunca se devuelven datos inventados desde la base: si la IA no puede
    // leer la planilla, la operación falla con un mensaje claro.
    throw new Error(
      `No se pudo leer la planilla del curso con IA: ${msg}. Verifica que GEMINI_API_KEY tenga permisos para el modelo ${GEMINI_MODEL} o sube un documento con texto seleccionable.`
    );
  }
}
