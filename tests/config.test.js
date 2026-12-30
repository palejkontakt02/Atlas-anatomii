import { test, expect } from 'vitest';
import { colorFor, SYSTEMS } from '../src/config.js';

test('systems in plan order', () => {
  expect(SYSTEMS.map((s) => s.key)).toEqual(['bones', 'joints', 'muscles', 'vessels', 'nerves', 'organs']);
});
test('vessel colors: veins blue, arteries red', () => {
  expect(colorFor('vessels', 'vein', 'Left renal vein')).toBe('#3d5fa8');
  expect(colorFor('vessels', 'pulmonary vein', 'X')).toBe('#3d5fa8');
  expect(colorFor('vessels', 'artery', 'Abdominal aorta')).toBe('#c0392b');
  expect(colorFor('vessels', '', 'Superior sagittal sinus')).toBe('#3d5fa8');
});
test('tissue overrides system color', () => {
  expect(colorFor('muscles', 'tendon', 'X')).toBe('#f0e2bd');
  expect(colorFor('bones', 'cartilage', 'X')).toBe('#c6d2cf');
  expect(colorFor('muscles', 'abductor', 'X')).toBe('#b9502f');
  expect(colorFor('bones', 'bone-3', 'X')).toBe('#ecdfc0');
});
test('nerves vs brain tissue', () => {
  expect(colorFor('nerves', 'nerve-5', 'X')).toBe('#e2c044');
  expect(colorFor('nerves', 'brain-inner', 'X')).toBe('#d6b8b0');
  expect(colorFor('nerves', 'white matter', 'X')).toBe('#d6b8b0');
});

test('part decides tendon vs belly colour in muscles', () => {
  expect(colorFor('muscles', 'tendon', 'Latissimus dorsi muscle', 'tendon')).toBe('#f0e2bd');
  expect(colorFor('muscles', 'tendon', 'Latissimus dorsi muscle', 'belly')).toBe('#b9502f');
  expect(colorFor('muscles', 'adductor', 'Latissimus dorsi muscle', 'belly')).toBe('#b9502f');
});
