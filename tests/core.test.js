// Pruebas del cálculo de tomas (sin navegador):  node tests/core.test.js
const assert = require('assert');
const fs = require('fs'), path = require('path');
const box = {};
new Function('self', 'window', fs.readFileSync(path.join(__dirname, '../js/core.js'), 'utf8'))(box, box);
const MS = box.MS;
const times = (m, ds) => MS.dosesForDate([m], ds).map(d => d.time);
let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok  ' + name); };

const c8 = { id: 'a', mode: 'interval', every: 8, firstTime: '06:00', start: '2026-12-01', active: true };
test('cada 8 h desde la primera toma', () => {
  assert.deepStrictEqual(times(c8, '2026-12-01'), ['06:00', '14:00', '22:00']);
  assert.deepStrictEqual(times(c8, '2026-11-30'), []);
});
test('cada 48 h y duración limitada', () => {
  const m = { ...c8, every: 48, end: '2026-12-05' };
  assert.deepStrictEqual(['01', '02', '03', '05', '07'].map(d => times(m, '2026-12-' + d).length), [1, 0, 1, 1, 0]);
});
test('formato original (horarios fijos sin mode) sigue funcionando', () => {
  const m = { id: 'v', times: ['08:00', '20:00'], days: [1], active: true };
  assert.deepStrictEqual(times(m, '2026-12-21'), ['08:00', '20:00']); // lunes
  assert.deepStrictEqual(times(m, '2026-12-22'), []);
});
test('al cambiar el horario, los días pasados conservan el anterior', () => {
  const next = { ...c8, every: 12 };
  next.versions = MS.nextVersions(c8, next, '2026-12-10');
  assert.strictEqual(times(next, '2026-12-09').length, 3);
  assert.strictEqual(times(next, '2026-12-10').length, 2);
  const again = { ...next, every: 24 };               // segundo cambio el mismo día
  again.versions = MS.nextVersions(next, again, '2026-12-10');
  assert.strictEqual(again.versions.length, 1);
  assert.strictEqual(times(again, '2026-12-09').length, 3);
  assert.strictEqual(times(again, '2026-12-10').length, 1);
});
test('pausar o eliminar no borra el historial', () => {
  const off = { ...c8, active: false };
  off.versions = MS.nextVersions(c8, off, '2026-12-10');
  assert.strictEqual(times(off, '2026-12-09').length, 3);
  assert.strictEqual(times(off, '2026-12-10').length, 0);
  const del = { ...c8, deleted: '2026-12-10' };
  assert.strictEqual(times(del, '2026-12-09').length, 3);
  assert.strictEqual(times(del, '2026-12-10').length, 0);
});
test('"cuando lo necesite" no genera horarios ni recordatorios', () => {
  assert.deepStrictEqual(times({ ...c8, mode: 'prn', times: ['08:00'] }, '2026-12-02'), []);
});
test('inventario', () => {
  const m = { ...c8, qty: 1, stock: 10, stockAt: '2026-12-02T00:00:00.000Z' };
  const it = [{ medId: 'a', status: 'taken', at: '2026-12-02T12:00:00.000Z' }, { medId: 'a', status: 'skipped', at: '2026-12-02T20:00:00.000Z' }, { medId: 'a', status: 'taken', at: '2026-12-01T12:00:00.000Z' }];
  const st = MS.medStock(m, it);
  assert.strictEqual(st.left, 9); assert.strictEqual(st.days, 3); assert.strictEqual(st.low, true);
});
test('clasificación de presión', () => {
  assert.deepStrictEqual([[115, 75], [125, 75], [132, 78], [118, 85], [142, 80], [185, 100], [85, 55]].map(x => MS.bpCategory(...x).id), ['normal', 'elev', 'h1', 'h1', 'h2', 'crisis', 'low']);
});
console.log(`\n${n} pruebas correctas`);
