import test from 'node:test';
import assert from 'node:assert/strict';
import { createCpuSimulation, scheduleCpu } from '../src/engine/cpu-scheduler.js';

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
  for (const arrival of [-1, 0.0005, NaN, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => scheduleCpu([job('A', arrival, 1)], 'FCFS'), /llegada/);
  }
  for (const burst of [0, -1, 0.0005, NaN, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => scheduleCpu([job('A', 0, burst)], 'SJF'), /ráfaga/);
  }
});

test('RR exige un quantum positivo con hasta tres decimales', () => {
  for (const quantum of [undefined, 0, -1, 0.0005, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => scheduleCpu(example, 'RR', quantum), /quantum (debe ser|supera)/);
  }
});

test('solo se admiten tiempos dentro del rango que conserva la resolución de milésimas', () => {
  const limit = (2 ** 52 - 1) / 1000;
  assert.deepEqual(intervals(scheduleCpu([job('A', limit - 1, 1)], 'SRTF')),
    [[null, 0, limit - 1], ['A', limit - 1, limit]]);
  assert.throws(() => scheduleCpu([job('A', limit - 1, 2)], 'SRTF'), /rango de tiempo/);
});

test('RR admite 5000 turnos y rechaza 5001', () => {
  const result = scheduleCpu([job('A', 0, 5000)], 'RR', 1);
  assert.equal(result.timeline.length, 5000);
  assert.equal(result.processes[0].completion, 5000);
  assert.throws(() => scheduleCpu([job('A', 0, 5001)], 'RR', 1), /supera 5000 turnos/);
});

test('FCFS releases CPU during I/O and accounts separately for ready wait, context and blocking', () => {
  const jobs = [{ ...job('A', 0, 1), bursts: [2, 4, 3] }, job('B', 1, 4)];
  const sim = createCpuSimulation(jobs, 'FCFS', undefined, { contextCost: 1 });
  sim.step();
  const atBlock = sim.step();
  assert.equal(atBlock.time, 2);
  assert.deepEqual(atBlock.cpu, { kind: 'context', remaining: 1 });
  assert.deepEqual(atBlock.blocked, [{ id: 'A', until: 6 }]);
  assert.deepEqual(atBlock.ready, [{ id: 'B', remaining: 4 }]);
  const result = sim.finish();
  assert.deepEqual(intervals(result), [['A', 0, 2], [null, 2, 3], ['B', 3, 7], [null, 7, 8], ['A', 8, 11]]);
  assert.deepEqual(result.timeline.filter(slice => slice.kind === 'context').map(slice => slice.start), [2, 7]);
  assert.deepEqual(metrics(result), [['A', 11, 11, 6, 2, 11 / 5, 0], ['B', 7, 6, 2, 2, 1.5, 2]]);
  assert.equal(result.processes[0].blocked, 4);
});

test('SJF compares the next CPU burst and SRTF can preempt on I/O completion', () => {
  const jobs = [{ ...job('A', 0, 1), bursts: [1, 2, 1] }, job('B', 1, 5), job('C', 4, 2)];
  assert.deepEqual(intervals(scheduleCpu(jobs, 'SJF')), [['A', 0, 1], ['B', 1, 6], ['A', 6, 7], ['C', 7, 9]]);
  assert.deepEqual(intervals(scheduleCpu(jobs, 'SRTF')), [['A', 0, 1], ['B', 1, 3], ['A', 3, 4], ['C', 4, 6], ['B', 6, 9]]);
});

test('SRTF picks from all arrivals at the end of a context switch without charging twice', () => {
  const jobs = [job('A', 0, 9), job('B', 1, 3), job('C', 3, 1)];
  const result = scheduleCpu(jobs, 'SRTF', undefined, { contextCost: 2 });
  assert.deepEqual(result.timeline.slice(0, 3), [
    { id: 'A', start: 0, end: 1 },
    { id: null, kind: 'context', start: 1, end: 3 },
    { id: 'C', start: 3, end: 4 }
  ]);
  assert.equal(result.processes[1].response, 5);
});

test('live RR arrivals precede the expired quantum and reproduce the saved workload', () => {
  const jobs = [job('A', 0, 5), job('B', 1, 3)];
  const sim = createCpuSimulation(jobs, 'RR', 2, { contextCost: 1 });
  sim.step();
  const before = sim.step();
  assert.throws(() => sim.addProcess({ ...job('C', 0, 1), bursts: [1, 2] }), /CPU/);
  assert.deepEqual(sim.snapshot(), before);
  const arrival = sim.addProcess({ ...job('C', 99, 1), bursts: [1, 2, 1] }).arrival;
  assert.equal(arrival, 2);
  assert.deepEqual(sim.snapshot().ready.map(job => job.id), ['B', 'C', 'A']);
  const result = sim.finish();
  const replay = scheduleCpu([...jobs, { ...job('C', arrival, 1), bursts: [1, 2, 1] }], 'RR', 2, { contextCost: 1 });
  assert.deepEqual(result.timeline, replay.timeline);
  assert.deepEqual(result.processes, replay.processes);
  assert.throws(() => sim.addProcess(job('D', 0, 1)), /termin/);
});

test('RR renews a lone process quantum without a switch and idle gaps stay distinct', () => {
  const result = scheduleCpu([{ ...job('A', 1, 1), bursts: [5, 3, 1] }], 'RR', 2, { contextCost: 4 });
  assert.deepEqual(intervals(result), [[null, 0, 1], ['A', 1, 3], ['A', 3, 5], ['A', 5, 6], [null, 6, 9], ['A', 9, 10]]);
  assert.equal(result.timeline.some(slice => slice.kind), false);
  assert.equal(result.processes[0].waiting, 0);
  assert.equal(result.processes[0].lost, 3);
});

test('one-unit steps and event jumps yield identical timelines and metrics', () => {
  const jobs = [
    { ...job('A', 0, 1), bursts: [4, 3, 2, 1, 1] }, job('B', 2, 4),
    { ...job('C', 3, 1), bursts: [1, 4, 2] }, job('D', 18, 2)
  ];
  for (const algorithm of ['FCFS', 'SJF', 'SRTF', 'RR']) {
    for (const contextCost of [0, 2]) {
      const sim = createCpuSimulation(jobs, algorithm, 2, { contextCost });
      let state = sim.snapshot();
      for (let step = 0; step < 60 && !state.done; step++) state = sim.step();
      assert.ok(state.done);
      assert.deepEqual({ timeline: state.timeline, processes: state.processes },
        scheduleCpu(jobs, algorithm, 2, { contextCost }));
      for (const job of state.processes) assert.equal(job.lost, job.waiting + (job.blocked ?? 0));
    }
  }
});

test('an open live session accepts jobs after idle gaps and after previously running jobs finish', () => {
  const sim = createCpuSimulation([], 'FCFS', undefined, { live: true, contextCost: 2 });
  assert.equal(sim.snapshot().cpu.kind, 'idle');
  sim.step();
  sim.step();
  assert.equal(sim.addProcess(job('A', 99, 1)).arrival, 2);
  const afterA = sim.step();
  assert.equal(afterA.processes[0].completion, 3);
  assert.equal(afterA.done, false);
  assert.equal(afterA.cpu.kind, 'idle');
  sim.step();
  assert.equal(sim.addProcess(job('B', 0, 2)).arrival, 4);
  const result = sim.finish();
  assert.equal(result.done, true);
  assert.deepEqual(intervals(result), [[null, 0, 2], ['A', 2, 3], [null, 3, 4], ['B', 4, 6]]);
  assert.deepEqual(sim.step(), result);
  assert.throws(() => sim.addProcess(job('C', 0, 1)), /termin/);
});

test('closing an empty live session preserves elapsed idle time', () => {
  const sim = createCpuSimulation([], 'FCFS', undefined, { live: true });
  sim.step();
  const result = sim.finish();
  assert.equal(result.done, true);
  assert.equal(result.time, 1);
  assert.deepEqual(intervals(result), [[null, 0, 1]]);
  assert.deepEqual(result.processes, []);
});

test('fractional quantum and arrivals share an exact RR boundary', () => {
  const result = scheduleCpu([job('A', 0, 0.3), job('B', 0.1, 0.15)], 'RR', 0.1);
  assert.deepEqual(intervals(result), [
    ['A', 0, 0.1], ['B', 0.1, 0.2], ['A', 0.2, 0.3], ['B', 0.3, 0.35], ['A', 0.35, 0.45]
  ]);
  assert.deepEqual(result.processes.map(process => [process.waiting, process.response]), [[0.15, 0], [0.1, 0]]);
});

test('SRTF keeps the current process when fractional remaining times tie', () => {
  const result = scheduleCpu([job('A', 0, 0.3), job('B', 0.1, 0.2)], 'SRTF');
  assert.deepEqual(intervals(result), [['A', 0, 0.3], ['B', 0.3, 0.5]]);
});

test('event steps expose fractional context, I/O, and live arrival times', () => {
  const a = { ...job('A', 0, 0.25), bursts: [0.25, 0.5, 0.125] };
  const sim = createCpuSimulation([a], 'FCFS', undefined, { contextCost: 0.125, live: true });
  assert.equal(sim.nextStepDuration(), 0.25);
  assert.deepEqual(sim.stepToEvent().blocked, [{ id: 'A', until: 0.75 }]);
  assert.equal(sim.addProcess(job('B', 0, 0.75)).arrival, 0.25);
  assert.equal(sim.nextStepDuration(), 0.125);
  assert.equal(sim.stepToEvent().time, 0.375);
  assert.equal(sim.stepToEvent().time, 0.75);
  const result = sim.finish();
  assert.deepEqual(intervals(result), [
    ['A', 0, 0.25], [null, 0.25, 0.375], ['B', 0.375, 1.125],
    [null, 1.125, 1.25], ['A', 1.25, 1.375]
  ]);
  assert.deepEqual(result.processes.map(process => [process.waiting, process.lost]), [[0.5, 1], [0.125, 0.125]]);
});
