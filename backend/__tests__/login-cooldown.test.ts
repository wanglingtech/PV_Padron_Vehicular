import { expect, it } from 'vitest';
import { createCooldown } from '../services/login-cooldown.ts';

it('limita la combinación correo y red, sin extender el bloqueo al reintentar', () => {
  let time = 0;
  const c = createCooldown(3, 30, () => time);
  const key = c.key('ip', 'A@example.org');
  c.fail(key);
  c.fail(key);
  expect(c.remaining(key)).toBe(0);
  c.fail(c.key('ip','a@example.org'));
  expect(c.remaining(key)).toBe(30);
  expect(c.remaining(c.key('ip','b@example.org'))).toBe(0);
  time += 10000;
  c.fail(key);
  expect(c.remaining(key)).toBe(20);
  time += 20000;
  expect(c.remaining(key)).toBe(0);
  c.fail(key);
  c.clear(key);
  c.fail(key);
  c.fail(key);
  expect(c.remaining(key)).toBe(0);
});
