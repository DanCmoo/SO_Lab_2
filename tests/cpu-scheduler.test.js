import test from 'node:test';
import assert from 'node:assert/strict';
import { scheduleCpu } from '../src/engine/cpu-scheduler.js';

const job = (id, arrival, burst, name = id) => ({ id, name, arrival, burst });
const example = [job('A', 0, 5), job('B', 1, 3), job('C', 2, 1)];
const intervals = result => result.timeline.map(({ id, start, end }) => [id, start, end]);
const metrics = result => result.processes.map(
  ({ id, completion, turnaround, lost, waiting, penalty, response }) =>
    [id, completion, turnaround, lost, waiting, penalty, response]
);

const examples = [
  ['FCFS', [['A', 0, 5], ['B', 5, 8], ['C', 8, 9]],
    [['A', 5, 5, 0, 0, 1, 0], ['B', 8, 7, 4, 4, 7 / 3, 4], ['C', 9, 7, 6, 6, 7, 6]]],
  ['SJF', [['A', 0, 5], ['C', 5, 6], ['B', 6, 9]],
    [['A', 5, 5, 0, 0, 1, 0], ['B', 9, 8, 5, 5, 8 / 3, 5], ['C', 6, 4, 3, 3, 4, 3]]],
  ['SRTF', [['A', 0, 1], ['B', 1, 2], ['C', 2, 3], ['B', 3, 5], ['A', 5, 9]],
    [['A', 9, 9, 4, 4, 9 / 5, 0], ['B', 5, 4, 1, 1, 4 / 3, 0], ['C', 3, 1, 0, 0, 1, 0]]],
  ['RR', [['A', 0, 2], ['B', 2, 4], ['C', 4, 5], ['A', 5, 7], ['B', 7, 8], ['A', 8, 9]],
    [['A', 9, 9, 4, 4, 9 / 5, 0], ['B', 8, 7, 4, 4, 7 / 3, 1], ['C', 5, 3, 2, 2, 3, 2]]]
];

for (const [algorithm, expectedTimeline, expectedMetrics] of examples) {
  test(`Caso de sustentación: ${algorithm} calcula turnos y métricas por proceso`, () => {
    const result = scheduleCpu(example, algorithm, 2);
    assert.deepEqual(intervals(result), expectedTimeline);
    assert.deepEqual(metrics(result), expectedMetrics);
  });

  test(`${algorithm} registra ociosidad inicial e intermedia con entradas fuera de orden`, () => {
    const result = scheduleCpu([job('B', 8, 1), job('A', 3, 2)], algorithm, 2);
    assert.deepEqual(intervals(result), [[null, 0, 3], ['A', 3, 5], [null, 5, 8], ['B', 8, 9]]);
    assert.deepEqual(metrics(result), [['B', 9, 1, 0, 0, 1, 0], ['A', 5, 2, 0, 0, 1, 0]]);
  });

  test(`${algorithm} resuelve llegadas y ráfagas iguales por orden de captura`, () => {
    const jobs = [job('B', 0, 2, 'Editor'), job('A', 0, 2, 'Editor')];
    const result = scheduleCpu(jobs, algorithm, 2);
    assert.deepEqual(intervals(result), [['B', 0, 2], ['A', 2, 4]]);
    assert.deepEqual(result.processes.map(({ id, name }) => [id, name]), [['B', 'Editor'], ['A', 'Editor']]);
  });
}

test('SRTF mantiene el proceso actual cuando la ráfaga entrante iguala su tiempo restante', () => {
  const result = scheduleCpu([job('A', 0, 4), job('B', 2, 2)], 'SRTF');
  assert.deepEqual(intervals(result), [['A', 0, 4], ['B', 4, 6]]);
  assert.equal(result.processes[1].response, 2);
});

test('SJF y SRTF prefieren la llegada anterior cuando hay empate en la cola', () => {
  const jobs = [job('C', 2, 3), job('A', 0, 2), job('B', 1, 3)];
  for (const algorithm of ['SJF', 'SRTF']) {
    assert.deepEqual(intervals(scheduleCpu(jobs, algorithm)), [['A', 0, 2], ['B', 2, 5], ['C', 5, 8]]);
  }
});

test('RR con quantum igual o superior a la ráfaga mayor coincide con FCFS', () => {
  const fcfs = scheduleCpu(example, 'FCFS');
  assert.deepEqual(scheduleCpu(example, 'RR', 5), fcfs);
  assert.deepEqual(scheduleCpu(example, 'RR', 10), fcfs);
});

test('RR conserva turnos consecutivos del único proceso y su última fracción de quantum', () => {
  const result = scheduleCpu([job('A', 3, 5)], 'RR', 2);
  assert.deepEqual(intervals(result), [[null, 0, 3], ['A', 3, 5], ['A', 5, 7], ['A', 7, 8]]);
  assert.deepEqual(metrics(result), [['A', 8, 5, 0, 0, 1, 0]]);
});

test('la simulación preserva las entradas para repetir o comparar algoritmos', () => {
  const jobs = Object.freeze(example.map(process => Object.freeze({ ...process })));
  const first = scheduleCpu(jobs, 'SRTF');
  scheduleCpu(jobs, 'RR', 1);
  assert.deepEqual(scheduleCpu(jobs, 'SRTF'), first);
  assert.deepEqual(jobs, example);
});

test('rechaza cargas vacías, algoritmos inválidos e identificadores sin valor o repetidos', () => {
  assert.throws(() => scheduleCpu([], 'FCFS'), /al menos un proceso/);
  assert.throws(() => scheduleCpu(example, 'FIFO'), /algoritmo/);
  assert.throws(() => scheduleCpu([job('', 0, 1, 'Editor')], 'FCFS'), /identificador no es válido/);
  assert.throws(() => scheduleCpu([example[0], example[0]], 'SJF'), /identificador está repetido/);
  assert.throws(() => scheduleCpu([job('A', 0, 1, ' ')], 'SJF'), /escribe un nombre/);
});

test('rechaza llegadas y ráfagas inválidas', () => {
  for (const arrival of [-1, 0.5, NaN, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => scheduleCpu([job('A', arrival, 1)], 'FCFS'), /llegada/);
  }
  for (const burst of [0, -1, 0.5, NaN, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => scheduleCpu([job('A', 0, burst)], 'SJF'), /ráfaga/);
  }
});

test('RR exige un quantum entero positivo', () => {
  for (const quantum of [undefined, 0, -1, 1.5, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => scheduleCpu(example, 'RR', quantum), /quantum debe ser un entero positivo/);
  }
});

test('solo se admiten tiempos de finalización dentro del rango de enteros seguros', () => {
  const limit = Number.MAX_SAFE_INTEGER;
  assert.deepEqual(intervals(scheduleCpu([job('A', limit - 1, 1)], 'SRTF')),
    [[null, 0, limit - 1], ['A', limit - 1, limit]]);
  assert.throws(() => scheduleCpu([job('A', limit - 1, 2)], 'SRTF'), /máximo entero seguro/);
});

test('RR admite 5000 turnos y rechaza 5001', () => {
  const result = scheduleCpu([job('A', 0, 5000)], 'RR', 1);
  assert.equal(result.timeline.length, 5000);
  assert.equal(result.processes[0].completion, 5000);
  assert.throws(() => scheduleCpu([job('A', 0, 5001)], 'RR', 1), /supera 5000 turnos/);
});
