/**
 * Genera datos de demostración realistas para capturar los prototipos de UI.
 *
 * IMPORTANTE: este script escribe SOLO en la base de prototipos
 * (`padron_vehicular_proto`), nunca en `padron_vehicular`.
 * Si la base destino no termina en `_proto`, aborta.
 */
import 'dotenv/config';
import { Pool } from 'pg';

const TARGET_DB = process.env.PROTO_DB_NAME ?? 'padron_vehicular_proto';

if (!TARGET_DB.endsWith('_proto')) {
  console.error(`ABORTA: "${TARGET_DB}" no termina en _proto.`);
  process.exit(1);
}

const pool = new Pool({
  host: process.env.SQL_HOST,
  port: Number(process.env.SQL_PORT || 5432),
  user: process.env.SQL_USER,
  password: process.env.SQL_PASSWORD,
  database: TARGET_DB,
});

const NOMBRES = [
  'Juan Carlos Quispe Mamani', 'María Elena Rojas Vargas', 'Pedro Antonio Salazar Ramírez',
  'Ana Lucía Fernández Torres', 'Jorge Luis Paredes Huamán', 'Rosa Isabel Yupanqui Ccahuana',
  'Luis Alberto Chávez Villanueva', 'Carmen Rosa Ataucuchi Guerrero', 'Jorge Enrique Palomino Soto',
  'Silvia Marlene Condori Apaza', 'Fredy Rolando Ticona Nina', 'Gladys Beatriz Ccahuana Mamani',
  'Héctor Hugo Nina Quispe', 'Norma Luz Huamán Ramirez', 'Wilson Armando Gonzales Peña',
  'Miriam Amparo Zevallos Ramos', 'Óscar Raúl Anyarín Maximiliano', 'Katherine Pilar Meza Salazar',
  'Édgar Luis Núñez Oblitas', 'Rocío del Carmen Huamaní Ayala',
];

const APELLIDOS = ['Quispe', 'Rojas', 'Salazar', 'Fernández', 'Paredes', 'Yupanqui', 'Chávez', 'Ataucuchi', 'Palomino', 'Condori'];
const MARCAS = ['BAJAJ', 'TVS', 'HONDA', 'WANXIN', 'ZONGSHEN', 'SUZUKI', 'YAMAHA', 'BAJAJ'];
const MODELOS = ['Torito 205', 'King Deluxe', 'CG 150', 'WX 150', 'ZS 150', 'GN 125', 'FZ 150', 'RE 205'];
const COLOR = ['Negro', 'Blanco', 'Azul', 'Rojo', 'Gris', 'Verde'];

/** DNIs de demostración, todos distintos y con formato peruano de 8 dígitos. */
const DNIS = [
  '45892147', '41234567', '73456789', '70123456', '44567891',
  '72345678', '40987654', '75678912', '43123456', '76891234',
  '45789123', '71987654', '42345678', '74567890', '46901234',
  '73210987', '48765432', '70123987', '45678901', '72340987',
];

/** Teléfonos móviles de demostración con formato de 9 dígitos. */
const TELEFONOS = [
  '987 654 321', '912 345 678', '956 781 234', '934 567 890', '978 123 456',
  '945 678 901', '913 579 246', '967 890 123', '928 135 790', '956 802 468',
  '934 681 357', '987 246 810', '915 730 246', '968 314 792', '941 628 573',
  '926 481 753', '953 862 147', '918 247 635', '976 135 428', '942 579 864',
];

const rnd = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];
const dni = (i: number) => DNIS[i % DNIS.length];
const telefono = (i: number) => TELEFONOS[i % TELEFONOS.length];

/** Fecha ISO desplazada ±días respecto de hoy. */
const fecha = (offsetDays: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
};

async function main() {
  // Limpiar en orden inverso de dependencias
  await pool.query(`
    TRUNCATE TABLE
      audit_logs, padron_change_requests, vehicle_padron_history, driver_licenses,
      road_safety_courses, technical_inspections, insurances, vehicle_drivers,
      vehicle_owners, vehicles, persons, portal_events, portal_posts
    RESTART IDENTITY CASCADE
  `);

  // ---------- Personas ----------
  const personRows = NOMBRES.map((fullName, i) => ({
    dni: dni(i),
    full_name: fullName,
    address: `${['Av.', 'Jr.', 'Mz.', 'Calle'][i % 4]} ${rnd(APELLIDOS)} ${100 + i * 7}, San Juan de Lurigancho`,
    phone: telefono(i),
    status: i % 17 === 0 ? 'INACTIVO' : 'ACTIVO',
    created_at: new Date(Date.now() - (400 - i * 10) * 86400000),
  }));
  const pRes = await pool.query(
    `INSERT INTO persons (dni, full_name, address, phone, status, created_at)
     SELECT * FROM UNNEST($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::timestamptz[])
     RETURNING id`,
    [
      personRows.map((p) => p.dni),
      personRows.map((p) => p.full_name),
      personRows.map((p) => p.address),
      personRows.map((p) => p.phone),
      personRows.map((p) => p.status),
      personRows.map((p) => p.created_at),
    ]
  );
  const personIds: number[] = pRes.rows.map((r) => r.id);
  console.log(`personas: ${personIds.length}`);

  // ---------- Vehículos ----------
  const vehicleRows = Array.from({ length: 24 }, (_, i) => ({
    padron_number: `PAD-${String(i + 1).padStart(3, '0')}`,
    plate: `${['ABC', 'DEF', 'GHI', 'JKL', 'MNO', 'PQR'][i % 6]}-${100 + i * 3}${i % 10}`,
    brand: MARCAS[i % MARCAS.length],
    model_year: 2018 + (i % 8),
    engine_number: `1${String(20000000 + i * 5431).slice(0, 7)}`,
    driver_id: i % 3 === 0 ? null : personIds[i % personIds.length],
    status: i === 20 ? 'RETIRADO' : i % 13 === 0 ? 'INACTIVO' : 'ACTIVO',
    requires_review: i === 7 || i === 15,
    created_at: new Date(Date.now() - (380 - i * 12) * 86400000),
  }));

  // Unidad de demostración del Portal del Operario: coincide con la ficha
  // precargada (PAD-004, placa 7421-5B, conductor Juan Quispe, DNI 45892147).
  vehicleRows[3] = {
    ...vehicleRows[3],
    padron_number: 'PAD-004',
    plate: '7421-5B',
    brand: 'BAJAJ',
    model_year: 2023,
    driver_id: personIds[0],
    status: 'ACTIVO',
    requires_review: false,
    created_at: new Date(Date.now() - 120 * 86400000),
  };
  const vRes = await pool.query(
    `INSERT INTO vehicles (padron_number, plate, brand, model_year, engine_number, driver_id, status, requires_review, created_at)
     SELECT * FROM UNNEST($1::text[], $2::text[], $3::text[], $4::int[], $5::text[], $6::int[], $7::text[], $8::bool[], $9::timestamptz[])
     RETURNING id`,
    [
      vehicleRows.map((v) => v.padron_number),
      vehicleRows.map((v) => v.plate),
      vehicleRows.map((v) => v.brand),
      vehicleRows.map((v) => v.model_year),
      vehicleRows.map((v) => v.engine_number),
      vehicleRows.map((v) => v.driver_id),
      vehicleRows.map((v) => v.status),
      vehicleRows.map((v) => v.requires_review),
      vehicleRows.map((v) => v.created_at),
    ]
  );
  const vehicleIds: number[] = vRes.rows.map((r) => r.id);
  console.log(`vehiculos: ${vehicleIds.length}`);

  // ---------- Propietarios ----------
  const ownerRows = vehicleIds.map((vid, i) => ({
    vehicle_id: vid,
    person_id: personIds[i % personIds.length],
    is_primary: true,
    is_current: true,
    valid_from: fecha(-400 + i * 10),
  }));

  // Algunas unidades tienen copropietario (familiar o socio).
  const coOwnerRows = vehicleIds
    .map((vid, i) => ({ vid, i }))
    .filter(({ i }) => i % 4 === 1)
    .map(({ vid, i }) => ({
      vehicle_id: vid,
      person_id: personIds[(i + 7) % personIds.length],
      is_primary: false,
      is_current: true,
      valid_from: fecha(-300 + i * 10),
    }));

  const allOwnerRows = [...ownerRows, ...coOwnerRows];
  await pool.query(
    `INSERT INTO vehicle_owners (vehicle_id, person_id, is_primary, is_current, valid_from)
     SELECT * FROM UNNEST($1::int[], $2::int[], $3::bool[], $4::bool[], $5::text[])`,
    [
      allOwnerRows.map((o) => o.vehicle_id),
      allOwnerRows.map((o) => o.person_id),
      allOwnerRows.map((o) => o.is_primary),
      allOwnerRows.map((o) => o.is_current),
      allOwnerRows.map((o) => o.valid_from),
    ]
  );

  // ---------- Conductores históricos ----------
  await pool.query(
    `INSERT INTO vehicle_drivers (vehicle_id, person_id, is_current, valid_from, valid_until)
     SELECT * FROM UNNEST($1::int[], $2::int[], $3::bool[], $4::text[], $5::text[])`,
    [
      vehicleIds.slice(0, 10),
      personIds.slice(10, 20),
      vehicleIds.slice(0, 10).map(() => false),
      vehicleIds.slice(0, 10).map((_, i) => fecha(-500 + i * 20)),
      vehicleIds.slice(0, 10).map((_, i) => fecha(-300 + i * 20)),
    ]
  );

  // ---------- Documentos (mezcla realista de vigentes, por vencer y vencidos) ----------
  // Cada tipo de documento usa un calendario distinto para que la semaforización
  // y los filtros de vencimientos no queden todos con la misma fecha.
  const EXPIRY_OFFSETS = {
    insurance: [18, 7, 60, 27, -12, 90, 3, 150, 22, -6, 45, 11, 120, 30, -20, 75, 5, 210, 28, 14, -3, 50, 9, 180],
    citv: [2, -8, 45, 2, 70, 6, -18, 120, 26, 4, 55, 13, -2, 34, 90, 20, 8, 160, 29, -12, 40, 3, 60, 25],
    license: [400, 30, 180, 285, 600, 45, 12, 365, 25, 90, -25, 500, 18, 240, 60, 5, 730, 32, 150, 20, -5, 300, 40, 90],
    course: [60, -5, 200, 133, 90, 7, 30, -3, 120, 14, 45, 4, 300, 21, -20, 80, 2, 180, 10, 55, -8, 150, 25, 9],
  } as const;

  const documents = vehicleIds.map((vid, i) => ({
    vid,
    i,
    insuranceExpiration: fecha(EXPIRY_OFFSETS.insurance[i % 24]),
    citvExpiration: fecha(EXPIRY_OFFSETS.citv[i % 24]),
    licenseExpiration: fecha(EXPIRY_OFFSETS.license[i % 24]),
    courseExpiration: fecha(EXPIRY_OFFSETS.course[i % 24]),
  }));

  await pool.query(
    `INSERT INTO insurances (vehicle_id, entity_name, policy_number, issue_date, expiration_date, is_current)
     SELECT * FROM UNNEST($1::int[], $2::text[], $3::text[], $4::text[], $5::text[], $6::bool[])`,
    [
      documents.map((d) => d.vid),
      documents.map((d) => ['SOAT Rimac', 'AFOCAT Regional', 'SOAT Pacífico', 'AFOCAT Lima Norte'][d.i % 4]),
      documents.map((d) => (d.i === 3 ? 'AF-2026-98124' : `AF-2026-${1000 + d.i * 7}`)),
      documents.map((d) => fecha(EXPIRY_OFFSETS.insurance[d.i % 24] - 365)),
      documents.map((d) => d.insuranceExpiration),
      documents.map(() => true),
    ]
  );
  await pool.query(
    `INSERT INTO technical_inspections (vehicle_id, center_name, certificate_number, issue_date, expiration_date, is_current)
     SELECT * FROM UNNEST($1::int[], $2::text[], $3::text[], $4::text[], $5::text[], $6::bool[])`,
    [
      documents.map((d) => d.vid),
      documents.map((d) => ['Inspectorio Autorizado San Juan', 'CITV La Victoria', 'Planta MTC Ate'][d.i % 3]),
      documents.map((d) => (d.i === 3 ? 'RT-2025-08492' : `CITV-2026-${200 + d.i * 3}`)),
      documents.map((d) => fecha(EXPIRY_OFFSETS.citv[d.i % 24] - 180)),
      documents.map((d) => d.citvExpiration),
      documents.map(() => true),
    ]
  );
  await pool.query(
    `INSERT INTO road_safety_courses (vehicle_id, person_id, certificate_number, issue_date, expiration_date, is_current)
     SELECT * FROM UNNEST($1::int[], $2::int[], $3::text[], $4::text[], $5::text[], $6::bool[])`,
    [
      documents.map((d) => d.vid),
      documents.map((d) => (d.i === 3 ? personIds[0] : personIds[d.vid % personIds.length])),
      documents.map((d) => `CSV-2026-${1000 + d.i * 4}`),
      documents.map((d) => fecha(EXPIRY_OFFSETS.course[d.i % 24] - 365)),
      documents.map((d) => d.courseExpiration),
      documents.map(() => true),
    ]
  );
  await pool.query(
    `INSERT INTO driver_licenses (vehicle_id, person_id, license_number, origin_authority, issue_date, expiration_date, is_current)
     SELECT * FROM UNNEST($1::int[], $2::int[], $3::text[], $4::text[], $5::text[], $6::text[], $7::bool[])`,
    [
      documents.map((d) => d.vid),
      documents.map((d) => (d.i === 3 ? personIds[0] : personIds[d.vid % personIds.length])),
      documents.map((d) => (d.i === 3 ? 'Q45892147' : `L-${d.vid}-${rnd(['BII', 'BIII', 'C'])}`)),
      documents.map((d) => (d.i === 3 ? 'MTC / Municipalidad Lima' : 'Municipalidad de San Juan de Lurigancho')),
      documents.map((d) => fecha(EXPIRY_OFFSETS.license[d.i % 24] - 1825)),
      documents.map((d) => d.licenseExpiration),
      documents.map(() => true),
    ]
  );

  // ---------- Historial de padrón ----------
  await pool.query(
    `INSERT INTO vehicle_padron_history (vehicle_id, previous_padron, new_padron, change_type, reason, authorized_by, changed_by_user_name, effective_date, created_at)
     SELECT * FROM UNNEST($1::int[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::text[], $9::timestamptz[])`,
    [
      vehicleIds.slice(0, 6),
      vehicleIds.slice(0, 6).map((_, i) => `PAD-1${String(i).padStart(2, '0')}`),
      vehicleIds.slice(0, 6).map((_, i) => `PAD-${String(i + 1).padStart(3, '0')}`),
      ['CHANGE', 'SWAP', 'CHANGE', 'REASSIGNMENT', 'CHANGE', 'SWAP'].slice(0, 6),
      [
        'Renovación de padrón por cambio de propietario',
        'Intercambio de unidades por inoperatividad',
        'Corrección de datos de ownership',
        'Reasignación por retiro de unidad anterior',
        'Actualización de titular',
        'Intercambio por decisión de gerencia',
      ].slice(0, 6),
      vehicleIds.slice(0, 6).map(() => 'Lucía Torres (Gerente General)'),
      vehicleIds.slice(0, 6).map(() => 'Carlos Mendoza (Administrador)'),
      vehicleIds.slice(0, 6).map((_, i) => fecha(-200 + i * 15)),
      vehicleIds.slice(0, 6).map((_, i) => new Date(Date.now() - (200 - i * 15) * 86400000)),
    ]
  );

  // ---------- Solicitudes de cambio de padrón ----------
  await pool.query(
    `INSERT INTO padron_change_requests (source_vehicle_id, target_vehicle_id, requested_padron, request_type, status, reason, requested_by_name, requested_by_email, reviewed_by_name, created_at)
     SELECT * FROM UNNEST($1::int[], $2::int[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::text[], $9::text[], $10::timestamptz[])`,
    [
      [vehicleIds[1], vehicleIds[2], vehicleIds[3]],
      [vehicleIds[4], null, vehicleIds[5]],
      [vehicleIds[6], vehicleIds[7], vehicleIds[8]],
      ['CHANGE', 'SWAP', 'CHANGE'],
      ['PENDIENTE', 'APROBADA', 'RECHAZADA'],
      [
        'Solicitud de cambio de titular por venta de la unidad',
        'Intercambio de unidad por inoperatividad',
        'Corrección de número de padrón en documento oficial',
      ],
      ['Juan Quispe (Operario Padrón 04)', 'Jorge Paredes (Registrador)', 'Pedro Salazar (Fiscalizador)'],
      ['operador@transporte.pe', 'registro@transporte.pe', 'fiscalizacion@transporte.pe'],
      [null, 'Lucía Torres (Gerente General)', 'Carlos Mendoza (Administrador)'],
      [new Date(Date.now() - 3 * 86400000), new Date(Date.now() - 12 * 86400000), new Date(Date.now() - 25 * 86400000)],
    ]
  );

  // ---------- Auditoría ----------
  const auditUsers = [
    { name: 'Carlos Mendoza (Administrador)', email: 'admin@transporte.pe' },
    { name: 'Lucía Torres (Gerente General)', email: 'gerencia@transporte.pe' },
    { name: 'María Fernández (Secretaria)', email: 'secretaria@transporte.pe' },
    { name: 'Jorge Paredes (Registrador)', email: 'registro@transporte.pe' },
    { name: 'Pedro Salazar (Fiscalizador)', email: 'fiscalizacion@transporte.pe' },
  ];

  const auditEntities = ['vehicles', 'persons', 'insurances', 'technical_inspections', 'road_safety_courses', 'vehicle_padron_history'];
  const auditFieldsByEntity: Record<string, string[]> = {
    vehicles: ['plate', 'brand', 'modelYear', 'engineNumber', 'status', 'padronNumber'],
    persons: ['ownerFullName', 'ownerDni', 'role', 'isActive'],
    insurances: ['policyNumber', 'entityName', 'expirationDate'],
    technical_inspections: ['certificateNumber', 'centerName', 'expirationDate'],
    road_safety_courses: ['certificateNumber', 'expirationDate', 'isCurrent'],
    vehicle_padron_history: ['padronNumber', 'withdrawalReason'],
  };

  const auditNewValues: Record<string, string[]> = {
    plate: ['7421-5B', 'ABC-1548', 'MNO-1486', 'PQR-1693', 'JKL-1631'],
    brand: ['BAJAJ', 'TVS', 'HONDA', 'WANXIN'],
    modelYear: ['2023', '2024', '2025'],
    engineNumber: ['1BZJDH240118', '1BZJDH240227', '162FMJ2025'],
    status: ['ACTIVO', 'INACTIVO', 'RETIRADO'],
    padronNumber: ['PAD-004', 'PAD-012', 'PAD-024', 'PAD-031'],
    ownerFullName: ['JUAN CARLOS QUISPE MAMANI', 'MARÍA ELENA ROJAS VARGAS', 'LUIS ALBERTO CHÁVEZ VILLANUEVA'],
    ownerDni: ['45892147', '41234567', '43123456'],
    role: ['operator', 'registrador', 'fiscalizador'],
    isActive: ['true', 'false'],
    policyNumber: ['AF-2026-98124', 'AF-2026-1042', 'AF-2026-1078'],
    entityName: ['AFOCAT Regional', 'SOAT Rimac', 'SOAT Pacífico'],
    expirationDate: ['2026-12-15', '2027-08-30', '2026-11-20', '2027-03-31'],
    certificateNumber: ['RT-2025-08492', 'CITV-2026-242', 'CSV-2026-1044'],
    centerName: ['Inspectorio Autorizado San Juan', 'Planta MTC Ate'],
    isCurrent: ['true'],
    withdrawalReason: ['Cambio de titularidad', 'Unidad inhabilitada para el servicio'],
  };

  const auditOldValues: Record<string, string[]> = {
    plate: ['ABC-1548', 'MNO-1486', 'PQR-1693', 'JKL-1631'],
    brand: ['HONDA', 'TVS', 'ZONGSHEN'],
    modelYear: ['2019', '2021', '2022'],
    engineNumber: ['162FMJ2021', '1BZJDH220915'],
    status: ['ACTIVO', 'INACTIVO'],
    padronNumber: ['PAD-003', 'PAD-011', 'PAD-020'],
    ownerFullName: ['PEDRO ANTONIO SALAZAR RAMÍREZ', 'ANA LUCÍA FERNÁNDEZ TORRES'],
    ownerDni: ['41000013', '41234567'],
    role: ['operator', 'secretaria'],
    isActive: ['true', 'false'],
    policyNumber: ['AF-2025-98124', 'AF-2025-1042'],
    entityName: ['SOAT Rimac', 'AFOCAT Lima Norte'],
    expirationDate: ['2026-08-15', '2026-06-30', '2026-10-20'],
    certificateNumber: ['RT-2024-07311', 'CITV-2025-198'],
    centerName: ['Planta MTC Ate'],
    isCurrent: ['false'],
    withdrawalReason: ['Retiro temporal por mantenimiento'],
  };

  const auditRows = Array.from({ length: 60 }, (_, i) => {
    const entity = auditEntities[i % auditEntities.length];
    const fields = auditFieldsByEntity[entity];
    const field = fields[i % fields.length];
    const action = i % 10 < 2 ? 'CREATE' : i % 10 === 9 ? 'DELETE' : 'UPDATE';
    const user = auditUsers[i % auditUsers.length];
    const newer = auditNewValues[field] ?? ['Valor actualizado'];
    const older = auditOldValues[field] ?? ['Valor anterior'];
    return {
      vehicle_id: vehicleIds[(i + 3) % vehicleIds.length],
      padron_number: vehicleRows[(i + 3) % vehicleRows.length].padron_number,
      entity,
      entity_id: String(vehicleIds[(i + 3) % vehicleIds.length]),
      action,
      field_name: field,
      old_value: action === 'CREATE' ? null : older[i % older.length],
      new_value: action === 'DELETE' ? null : newer[i % newer.length],
      reason: action === 'DELETE' ? 'Retiro autorizado por la Junta Directiva' : i % 7 === 0 ? 'Corrección solicitada por el asociado' : null,
      ip_address: `192.168.1.${20 + (i % 60)}`,
      user_email: user.email,
      user_name: user.name,
      created_at: new Date(Date.now() - i * 11 * 3600000),
    };
  });
  await pool.query(
    `INSERT INTO audit_logs (vehicle_id, padron_number, entity, entity_id, action, field_name, old_value, new_value, reason, ip_address, user_email, user_name, created_at)
     SELECT * FROM UNNEST($1::int[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::text[], $9::text[], $10::text[], $11::text[], $12::text[], $13::timestamptz[])`,
    [
      auditRows.map((a) => a.vehicle_id),
      auditRows.map((a) => a.padron_number),
      auditRows.map((a) => a.entity),
      auditRows.map((a) => a.entity_id),
      auditRows.map((a) => a.action),
      auditRows.map((a) => a.field_name),
      auditRows.map((a) => a.old_value),
      auditRows.map((a) => a.new_value),
      auditRows.map((a) => a.reason),
      auditRows.map((a) => a.ip_address),
      auditRows.map((a) => a.user_email),
      auditRows.map((a) => a.user_name),
      auditRows.map((a) => a.created_at),
    ]
  );

  // ---------- Portal (cartelera + agenda) ----------
  const posts = [
    ['¡Gran 35° Aniversario Institucional!', 'Tres décadas y media transportando desarrollo para San Juan de Lurigancho', 'Festividades', 'amber', '35° ANIVERSARIO 2026', true, 0, 'https://images.unsplash.com/photo-1511578314322-379afb476865?auto=format&fit=crop&w=1400&q=80'],
    ['Convocatoria a Magna Asamblea General Ordinaria', 'Aprobación de balances y plan de renovación de flota 2026-2027', 'Asambleas', 'rose', 'ASAMBLEA OBLIGATORIA', true, 1, 'https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?auto=format&fit=crop&w=1400&q=80'],
    ['Campaña Navideña y Empadronamiento de Canastas', 'Registro de canastas familiares para socios y conductores', 'Festividades', 'emerald', 'NAVIDAD INSTITUCIONAL', true, 2, 'https://images.unsplash.com/photo-1512389142860-9c449e58a543?auto=format&fit=crop&w=1400&q=80'],
    ['Directiva N° 004-2026: Actualización de SOAT/AFOCAT', 'Cronograma oficial de regularización documentaria', 'Normativa', 'blue', 'DIRECTIVA OFICIAL', false, 3, 'https://images.unsplash.com/photo-1450101499163-c8848c66ca85?auto=format&fit=crop&w=1400&q=80'],
    ['Video Instructivo: Curso de Seguridad Vial Anual', 'Temario y pasos para aprobar la capacitación obligatoria', 'Capacitación', 'indigo', 'VIDEO INSTRUCTIVO', false, 4, 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=1400&q=80'],
    ['Nuevo Horario de atención en Secretaría General', 'Atención al asociado de lunes a sábado en horario corrido', 'Comunicado', 'purple', 'NUEVO HORARIO', false, 5, 'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=1400&q=80'],
  ];
  await pool.query(
    `INSERT INTO portal_posts (title, subtitle, content, type, category, badge_text, badge_color, start_date, end_date, is_active, is_hero_carousel, order_index, author_name, media_url, created_at)
     SELECT * FROM UNNEST($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::text[], $9::text[], $10::bool[], $11::bool[], $12::int[], $13::text[], $14::text[], $15::timestamptz[])`,
    [
      posts.map((p) => p[0] as string),
      posts.map((p) => p[1] as string),
      posts.map((p) => `La Junta Directiva informa a todos los asociados sobre las disposiciones adoptadas y los plazos correspondientes. Documento disponible en Secretaría General con copia de DNI vigente.`),
      ['image', 'notice', 'image', 'pdf', 'video', 'notice'].slice(0, 6),
      posts.map((p) => p[2] as string),
      posts.map((p) => p[4] as string),
      posts.map((p) => p[3] as string),
      posts.map(() => fecha(-60)),
      posts.map(() => fecha(90)),
      posts.map(() => true),
      posts.map((p) => p[5] as boolean),
      posts.map((p) => p[6] as number),
      posts.map(() => 'Administración Central'),
      posts.map((p) => p[7] as string),
      posts.map(() => new Date(Date.now() - 20 * 86400000)),
    ]
  );

  const events = [
    ['Magna Asamblea General Ordinaria', 'asamblea', 12, '18:00', 'Auditorio Principal ACTEM'],
    ['Reunión de Junta Directiva', 'reunion', 5, '17:30', 'Sala de Offices'],
    ['Capacitación: Manejo Defensivo', 'capacitacion', 21, '09:00', 'Aula de la Escuela de Curso Vial'],
    ['Operativo de fiscalización vehicular', 'operativo', 3, '08:00', 'Puesto de control - Av. Los Ollivos'],
    ['Día del Transportista', 'festividad', 30, '12:00', 'Plaza Central del Sector'],
    ['Entrega de canastas navideñas', 'asamblea', 45, '10:00', 'Local de Secretaría General'],
  ];
  await pool.query(
    `INSERT INTO portal_events (title, type, event_date, event_time, location, description, status, is_active, order_index, created_at)
     SELECT * FROM UNNEST($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::bool[], $9::int[], $10::timestamptz[])`,
    [
      events.map((e) => e[0] as string),
      events.map((e) => e[1] as string),
      events.map((e) => fecha(e[2] as number)),
      events.map((e) => e[3] as string),
      events.map((e) => e[4] as string),
      events.map((e) => `Detalle de la actividad programada: ${e[0]}. Se solicita la asistencia de todos los asociados empadronados.`),
      ['upcoming', 'upcoming', 'upcoming', 'upcoming', 'upcoming', 'upcoming'],
      events.map(() => true),
      events.map((_, i) => i),
      events.map(() => new Date()),
    ]
  );

  console.log('OK: datos de prototipo generados.');
  await pool.end();
}

main().catch(async (e) => {
  console.error('ERROR:', e.message);
  await pool.end();
  process.exit(1);
});
