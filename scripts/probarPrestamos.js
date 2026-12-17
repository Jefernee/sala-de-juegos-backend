// scripts/probarPrestamos.js — "Te deben" y "No me va a pagar" (utils/prestamos.js).
// Corre con: node --test scripts/probarPrestamos.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { agruparPrestamos, clavePersona } from '../utils/prestamos.js';

const f = (d) => new Date(`2026-11-${String(d).padStart(2, '0')}T12:00:00Z`);
const prestado = (persona, monto, d) => ({ _id: `p${d}${monto}`, tipo: 'egreso', persona, monto, fecha: f(d) });
const abono = (persona, monto, d) => ({ _id: `a${d}${monto}`, tipo: 'ingreso', persona, monto, fecha: f(d) });

// Los movimientos reales de Papi: prestó 150.000, le devolvieron 100.000.
const movsPapi = [
  prestado('Papi', 10000, 18),
  prestado('Papi', 140000, 18),
  abono('Papi', 10000, 20),
  abono('Papi', 40000, 20),
  abono('Papi', 50000, 27),
];

test('sin perdones, Papi debe 50.000', () => {
  const r = agruparPrestamos(movsPapi);
  assert.equal(r.totalTeDeben, 50000);
  assert.equal(r.personas[0].pendiente, 50000);
  assert.equal(r.personas[0].perdonado, 0);
});

test('"No me va a pagar" lo saca de Te deben y queda registrado', () => {
  const r = agruparPrestamos(movsPapi, [{ _id: 'x', persona: 'Papi', monto: 50000, fecha: f(30) }]);
  assert.equal(r.totalTeDeben, 0);
  const p = r.personas[0];
  assert.equal(p.pendiente, 0);
  assert.equal(p.perdonado, 50000);
  assert.equal(p.perdones.length, 1);
  // Lo prestado y lo abonado no cambian: solo se deja de contar lo que faltaba.
  assert.equal(p.prestado, 150000);
  assert.equal(p.abonado, 100000);
});

test('el perdón se aplica aunque el nombre venga con otra forma', () => {
  const r = agruparPrestamos(movsPapi, [{ _id: 'x', persona: ' papí ', monto: 50000, fecha: f(30) }]);
  assert.equal(r.totalTeDeben, 0);
});

test('perdonar a uno no toca lo que deben los demás', () => {
  const movs = [...movsPapi, prestado('Tobit', 30000, 21)];
  const r = agruparPrestamos(movs, [{ _id: 'x', persona: 'Papi', monto: 50000, fecha: f(30) }]);
  assert.equal(r.totalTeDeben, 30000);
  assert.equal(r.personas[0].persona, 'Tobit');
});

test('si le vuelve a prestar después del perdón, solo debe lo nuevo', () => {
  const movs = [...movsPapi, prestado('Papi', 20000, 29)];
  const r = agruparPrestamos(movs, [{ _id: 'x', persona: 'Papi', monto: 50000, fecha: f(28) }]);
  assert.equal(r.totalTeDeben, 20000);
});

test('un perdón de alguien sin préstamos se ignora', () => {
  const r = agruparPrestamos(movsPapi, [{ _id: 'x', persona: 'Nadie', monto: 5000, fecha: f(30) }]);
  assert.equal(r.totalTeDeben, 50000);
  assert.equal(r.personas.length, 1);
});

test('clavePersona ignora mayúsculas, tildes y espacios', () => {
  assert.equal(clavePersona('  Tobít  '), clavePersona('tobit'));
});
