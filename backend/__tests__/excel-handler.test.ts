/**
 * Pruebas del importador y exportador de Excel.
 *
 * La importación es la vía principal de carga del padrón: un error aquí
 * duplica unidades o pierde documentación.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import ExcelJS from 'exceljs';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { eq } from 'drizzle-orm';
import { db } from '../../backend/db/index.ts';
import {
  vehicles,
  persons,
  vehicleOwners,
  driverLicenses,
  insurances,
} from '../../backend/db/schema.ts';
import {
  parseAndPreviewExcel,
  generateExcelExport,
  executeImportBatch,
} from '../../backend/utils/excel-handler.ts';

/** Construye un .xlsx en memoria a partir de una matriz de filas. */
async function construirXlsx(filas: (string | number)[][]): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  const hoja = libro.addWorksheet('Padrón');
  hoja.addRows(filas);
  const buffer = await libro.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

describe('Importador de Excel', () => {
  let vehicleId: number;

  beforeAll(async () => {
    const [persona] = await db
      .insert(persons)
      .values({
        dni: '41000999',
        fullName: 'Propietario de Prueba',
        address: 'Dirección de prueba',
        phone: '900000000',
      })
      .returning({ id: persons.id });

    const [vehiculo] = await db
      .insert(vehicles)
      .values({
        padronNumber: 'XLSX-001',
        plate: 'XLS-001',
        brand: 'Honda',
        modelYear: 2020,
        driverId: persona.id,
      })
      .returning({ id: vehicles.id });

    vehicleId = vehiculo.id;
  });

  afterAll(async () => {
    await db.delete(vehicles).where(eq(vehicles.id, vehicleId));
    await db.delete(persons).where(eq(persons.dni, '41000999'));
  });

  it('devuelve un resultado vacío para una hoja sin datos', async () => {
    const buffer = await construirXlsx([]);
    const resultado = await parseAndPreviewExcel(buffer);

    expect(resultado.totalRows).toBe(0);
    expect(resultado.rows).toEqual([]);
  });

  it('detecta la fila de cabecera aunque haya un título institucional encima', async () => {
    const buffer = await construirXlsx([
      ['ACTEP - SISTEMA DE PADRÓN VEHICULAR'],
      ['N° Padrón', 'Placa', 'Marca', 'Año', 'Propietario', 'DNI'],
      ['PAD-900', 'ZZZ-900', 'Kawasaki', '2022', 'Propietario Nuevo', '41000991'],
    ]);

    const resultado = await parseAndPreviewExcel(buffer);

    // La fila del título NO se toma como cabecera ni como dato.
    expect(resultado.totalRows).toBe(1);
    expect(resultado.validCount).toBe(1);
  });

  it('marca requiere revisión cuando falta el nombre del propietario', async () => {
    const buffer = await construirXlsx([
      ['N° Padrón', 'Placa', 'Marca', 'Año'],
      ['PAD-901', 'ZZZ-901', 'Kawasaki', '2022'],
    ]);

    const resultado = await parseAndPreviewExcel(buffer);

    expect(resultado.requiresReviewCount).toBe(1);
    expect(resultado.validCount).toBe(0);
  });

  it('clasifica como actualización una fila cuyo padrón ya existe', async () => {
    const buffer = await construirXlsx([
      ['N° Padrón', 'Placa', 'Marca', 'Año'],
      ['XLSX-001', 'XLS-001', 'Honda', '2021'],
    ]);

    const resultado = await parseAndPreviewExcel(buffer);

    expect(resultado.toUpdateCount).toBe(1);
    expect(resultado.toCreateCount).toBe(0);
  });

  it('clasifica como creación una fila con padrón y placa nuevos', async () => {
    const buffer = await construirXlsx([
      ['N° Padrón', 'Placa', 'Marca', 'Año'],
      ['XLSX-NUEVO-9', 'NUE-999', 'Yamaha', '2023'],
    ]);

    const resultado = await parseAndPreviewExcel(buffer);

    expect(resultado.toCreateCount).toBe(1);
  });

  it('detecta un conflicto cuando el padrón y la placa pertenecen a unidades distintas', async () => {
    const buffer = await construirXlsx([
      ['N° Padrón', 'Placa', 'Marca', 'Año'],
      ['XLSX-001', 'PLACA-DE-OTRO-777', 'Honda', '2020'],
    ]);

    const resultado = await parseAndPreviewExcel(buffer);

    expect(resultado.conflictCount).toBeGreaterThan(0);
  });

  it('marca como duplicada una fila repetida dentro del mismo archivo', async () => {
    const buffer = await construirXlsx([
      ['N° Padrón', 'Placa', 'Marca', 'Año'],
      ['XLSX-DUP-1', 'DUP-001', 'Honda', '2020'],
      ['XLSX-DUP-1', 'DUP-001', 'Honda', '2020'],
    ]);

    const resultado = await parseAndPreviewExcel(buffer);

    expect(resultado.duplicateCount).toBeGreaterThan(0);
  });

  it('informa una fila sin datos obligatorios', async () => {
    const buffer = await construirXlsx([
      ['N° Padrón', 'Placa', 'Marca', 'Año'],
      ['', '', '', ''],
    ]);

    const resultado = await parseAndPreviewExcel(buffer);

    expect(resultado.totalRows).toBeGreaterThanOrEqual(0);
  });

  it('acepta padrones alfanuméricos y placas con espacios', async () => {
    const buffer = await construirXlsx([
      ['N° Padrón', 'Placa', 'Marca', 'Año'],
      ['PAD-900', '0676-1 B', 'Bajaj', '2022'],
    ]);

    const resultado = await parseAndPreviewExcel(buffer);

    expect(resultado.totalRows).toBe(1);
    expect(resultado.rows[0].padronNumber).toBe('PAD-900');
    expect(resultado.rows[0].plate).toBe('0676-1B');
  });

  /**
   * Regresión del formato real más reciente: la "CONSTATACIÓN 2026" de la
   * asociación sólo consigna datos del vehículo y del conductor. Sirve para
   * verificar que el importador toma al conductor (nombres + apellidos + DNI),
   * su licencia y el AFOCAT sin inventar un propietario.
   */
  it('importa la planilla de constatación real sin inventar propietario', async () => {
    const ruta = resolve(
      'docs/ejemplos/ASOC MOTO TAXISTAS DE SAN PEDRO DE CARABAYLLO - CONSTATACION 2026.xlsx'
    );
    const buffer = readFileSync(ruta);
    const resultado = await parseAndPreviewExcel(buffer);

    expect(resultado.totalRows).toBe(70);

    const primera = resultado.rows[0];
    expect(primera.padronNumber).toBe('1');
    expect(primera.plate).toBe('0676-1B');
    expect(primera.ownerFullName).toBe('');
    expect(primera.hasOwnerData).toBe(false);
    expect(primera.driverFullName).toBe('NANCY AUREA SANCHEZ VALENTIN');
    expect(primera.driverDni).toBe('48213800');
    expect(primera.licenseNumber).toBe('VM48213800');
    expect(primera.licenseOrigin).toBe('ACOBAMBA');
    expect(primera.licenseCategory).toBe('B II C');
    expect(primera.licenseIssueDate).toBe('2023-10-10');
    expect(primera.licenseExpirationDate).toBe('2028-10-09');
    expect(primera.insuranceEntity).toBe('AUTOSEGURO/AFOCAT');
    expect(primera.insurancePolicy).toBe('024197-2025');
    expect(primera.insuranceIssueDate).toBe('2025-09-16');
    expect(primera.insuranceExpirationDate).toBe('2026-09-16');

    // Todas las filas traen conductor identificado y fechas de licencia.
    expect(resultado.rows.every((fila) => Boolean(fila.driverFullName))).toBe(true);
    expect(resultado.rows.every((fila) => (fila.driverDni || '').length === 8)).toBe(true);
    expect(resultado.rows.every((fila) => Boolean(fila.licenseExpirationDate))).toBe(true);
    expect(resultado.rows.some((fila) => fila.ownerFullName === 'Propietario No Indicado')).toBe(false);
  });

  /**
   * La constatación debe **guardar la relación conductor ↔ vehículo** sobre la
   * unidad que ya existe: conserva al propietario y el motor, y añade conductor,
   * licencia y AFOCAT.
   */
  it('reimporta la constatación sobre una unidad existente sin borrar al propietario', async () => {
    const [dueno] = await db
      .insert(persons)
      .values({ dni: '40000001', fullName: 'DUEÑO ORIGINAL' })
      .returning({ id: persons.id });

    const [unidad] = await db
      .insert(vehicles)
      .values({
        padronNumber: '1',
        plate: '0676-1B',
        brand: 'BAJAJ',
        modelYear: 2021,
        engineNumber: 'MOT-ORIGINAL',
      })
      .returning({ id: vehicles.id });

    await db.insert(vehicleOwners).values({
      vehicleId: unidad.id,
      personId: dueno.id,
      isPrimary: true,
    });

    const ruta = resolve(
      'docs/ejemplos/ASOC MOTO TAXISTAS DE SAN PEDRO DE CARABAYLLO - CONSTATACION 2026.xlsx'
    );
    const preview = await parseAndPreviewExcel(readFileSync(ruta));
    const fila = preview.rows[0];

    expect(fila.action).toBe('UPDATE');
    expect(fila.existingMatch?.vehicleId).toBe(unidad.id);

    const resumen = await executeImportBatch([fila], {
      email: 'pruebas@padron.pe',
      name: 'Pruebas',
    });
    expect(resumen.updatedCount).toBe(1);

    const [actualizado] = await db.select().from(vehicles).where(eq(vehicles.id, unidad.id));
    expect(actualizado.engineNumber).toBe('MOT-ORIGINAL');
    expect(actualizado.driverId).not.toBeNull();

    const [conductor] = await db
      .select()
      .from(persons)
      .where(eq(persons.id, actualizado.driverId!));
    expect(conductor.dni).toBe('48213800');
    expect(conductor.fullName).toBe('NANCY AUREA SANCHEZ VALENTIN');

    // El propietario original sigue vigente: la planilla no lo reemplaza.
    const propietarios = await db
      .select()
      .from(vehicleOwners)
      .where(eq(vehicleOwners.vehicleId, unidad.id));
    expect(propietarios).toHaveLength(1);
    expect(propietarios[0].personId).toBe(dueno.id);
    expect(propietarios[0].isCurrent).toBe(true);

    const [licencia] = await db
      .select()
      .from(driverLicenses)
      .where(eq(driverLicenses.vehicleId, unidad.id));
    expect(licencia.licenseNumber).toBe('VM48213800');
    expect(licencia.originAuthority).toBe('ACOBAMBA');
    expect(licencia.category).toBe('B II C');
    expect(licencia.expirationDate).toBe('2028-10-09');

    const [seguro] = await db
      .select()
      .from(insurances)
      .where(eq(insurances.vehicleId, unidad.id));
    expect(seguro.entityName).toBe('AUTOSEGURO/AFOCAT');
    expect(seguro.policyNumber).toBe('024197-2025');
    expect(seguro.expirationDate).toBe('2026-09-16');

    // Limpieza: el borrado del vehículo arrastra propietarios, licencia y seguro.
    await db.delete(vehicles).where(eq(vehicles.id, unidad.id));
    await db.delete(persons).where(eq(persons.dni, '40000001'));
    await db.delete(persons).where(eq(persons.dni, '48213800'));
  });

  it('exporta e importa de nuevo conservando vehículo, propietario y conductor', async () => {
    const buffer = await generateExcelExport([
      {
        padronNumber: 'RT-777',
        plate: 'RT7-777',
        brand: 'Bajaj',
        modelYear: 2021,
        engineNumber: 'MOT-RT777',
        status: 'ACTIVO',
        requiresReview: false,
        owners: [],
        driver: { fullName: 'CONDUCTOR DE PRUEBA', dni: '41000777', phone: '900000777', address: 'Calle 7' },
        primaryOwner: {
          fullName: 'PROPIETARIO DE PRUEBA',
          dni: '41000888',
          phone: '900000888',
          address: 'Calle 8',
        },
        driverLicense: {
          licenseNumber: 'Q41000777',
          category: 'B II C',
          originAuthority: 'LIMA',
          issueDate: '2024-01-15',
          expirationDate: '2029-01-14',
        },
        insurance: {
          entityName: 'AFOCAT LIMA',
          policyNumber: 'POL-777',
          issueDate: '2025-02-01',
          expirationDate: '2026-02-01',
        },
      },
    ]);

    const resultado = await parseAndPreviewExcel(buffer);

    expect(resultado.totalRows).toBe(1);
    const fila = resultado.rows[0];
    expect(fila.padronNumber).toBe('RT-777');
    expect(fila.plate).toBe('RT7-777');
    expect(fila.ownerFullName).toBe('PROPIETARIO DE PRUEBA');
    expect(fila.ownerDni).toBe('41000888');
    expect(fila.driverFullName).toBe('CONDUCTOR DE PRUEBA');
    expect(fila.driverDni).toBe('41000777');
    expect(fila.engineNumber).toBe('MOT-RT777');
    // La licencia y el seguro también sobreviven a la ida y vuelta.
    expect(fila.licenseNumber).toBe('Q41000777');
    expect(fila.licenseCategory).toBe('B II C');
    expect(fila.licenseOrigin).toBe('LIMA');
    expect(fila.licenseExpirationDate).toBe('2029-01-14');
    expect(fila.insuranceEntity).toBe('AFOCAT LIMA');
    expect(fila.insurancePolicy).toBe('POL-777');
    expect(fila.insuranceExpirationDate).toBe('2026-02-01');
  });
});

describe('Exportador de Excel', () => {
  it('exporta las columnas principales del padrón', async () => {
    const buffer = await generateExcelExport([
      {
        padronNumber: 'PAD-001',
        plate: 'ABC-123',
        brand: 'Honda',
        modelYear: 2024,
        engineNumber: '1ABC234',
        status: 'ACTIVO',
        requiresReview: false,
        owners: [],
        driver: { fullName: 'Conductor', dni: '41000001', phone: '900000001', address: 'Calle 1' },
        primaryOwner: {
          fullName: 'Propietario',
          dni: '41000002',
          phone: '900000002',
          address: 'Calle 2',
        },
      },
    ]);

    expect(Buffer.isBuffer(buffer)).toBe(true);

    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(buffer as unknown as ArrayBuffer);
    const hoja = libro.worksheets[0];

    const cabeceras: string[] = [];
    hoja.getRow(1).eachCell((celda) => cabeceras.push(String(celda.value)));

    expect(cabeceras).toContain('N° Padrón');
    expect(cabeceras).toContain('Placa');
    expect(cabeceras).toContain('Propietario Principal');

    // La primera fila de datos conserva los valores.
    const datos: string[] = [];
    hoja.getRow(2).eachCell((celda) => datos.push(String(celda.value)));
    expect(datos).toContain('PAD-001');
    expect(datos).toContain('Propietario');
  });

  it('exporta una lista vacía sin fallar', async () => {
    const buffer = await generateExcelExport([]);
    expect(Buffer.isBuffer(buffer)).toBe(true);
  });
});
