import { expect, it } from 'vitest';
import { ImportConfirmSchema } from '../utils/validation.ts';

const parse = (modelYear: unknown) => ImportConfirmSchema.safeParse({rows: [{
  rowIndex: 1, padronNumber: '123', plate: 'ABC-123', classification: 'VALIDO',
  action: 'CREATE', issues: [], modelYear,
}]});

it('permite años ausentes en la confirmación sin aceptar años fuera de rango', () => {
  for (const year of [0, '', null, undefined, '0', 1950, '2024']) expect(parse(year).success).toBe(true);
  for (const year of [-1, 1949, 2101, 2000.5, 'abc']) expect(parse(year).success).toBe(false);
});
