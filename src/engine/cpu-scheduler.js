const ALGORITHMS = new Set(['FCFS', 'SJF', 'SRTF', 'RR']);
const MAX_RR_TURNS = 5000;

const TICKS_PER_UNIT = 1000;
// Limit the range so each tick can also be distinguished in numeric results.
const MAX_TICKS = 2 ** 52 - 1;
const toUnits = ticks => ticks / TICKS_PER_UNIT;
const optionalUnits = ticks => ticks === null ? null : toUnits(ticks);

function toTicks(value, label, allowZero = true) {
  const ticks = Math.round(value * TICKS_PER_UNIT);
  if (!Number.isFinite(value) || ticks < (allowZero ? 0 : 1) || toUnits(ticks) !== value) {
    const range = allowZero ? 'mayor o igual a cero' : 'positivo';
    throw new Error(`${label} debe ser un número ${range} con hasta tres decimales.`);
  }
  if (ticks > MAX_TICKS) throw new Error(`${label} supera el rango de tiempo de la simulación.`);
  return ticks;
}

function addTime(start, duration) {
  if (duration > MAX_TICKS - start) {
    throw new Error('El tiempo total de la simulación supera el rango de tiempo admitido. Reduce las duraciones.');
  }
  return start + duration;
}

function makeJob(process, index, ids, arrivalTicks) {
  const { id, name, arrival, burst, bursts } = process ?? {};
  const label = `Proceso ${index + 1}`;
  if ((typeof id !== 'string' || id.trim() === '') && !Number.isSafeInteger(id)) {
    throw new Error(`${label}: el identificador no es v\u00e1lido.`);
  }
  if (ids.has(id)) throw new Error(`${label}: el identificador est\u00e1 repetido.`);
  if (typeof name !== 'string' || name.trim() === '') throw new Error(`${label}: escribe un nombre.`);
  const start = arrivalTicks ?? toTicks(arrival, `${label}: la llegada`);
  const phases = bursts ?? [burst];
  if (!Array.isArray(phases) || phases.length % 2 !== 1) {
    throw new Error(`${label}: usa una secuencia CPU / E/S / CPU que empiece y termine en CPU.`);
  }
  let cpuTotal = 0;
  const durations = Array.from(phases, (duration, i) => {
    const ticks = toTicks(duration, `${label}: la r\u00e1faga de ${i % 2 === 0 ? 'CPU' : 'E/S'}`, false);
    if (i % 2 === 0) cpuTotal = addTime(cpuTotal, ticks);
    return ticks;
  });
  ids.add(id);
  return {
    id, name, arrival: start, burst: cpuTotal, durations, index, phase: 0, remaining: durations[0],
    readySince: start, firstStart: null, completion: null, waiting: 0, blocked: 0
  };
}

function byReadyTime(a, b) {
  return a.readySince - b.readySince || a.index - b.index;
}

function shortestFirst(a, b) {
  return a.remaining - b.remaining || a.arrival - b.arrival || a.index - b.index;
}

function processMetrics(job) {
  const { id, name, arrival, burst, completion, firstStart, waiting, blocked } = job;
  const turnaround = completion === null ? null : completion - arrival;
  return {
    id, name, arrival: toUnits(arrival), burst: toUnits(burst),
    completion: optionalUnits(completion), turnaround: optionalUnits(turnaround),
    lost: turnaround === null ? null : toUnits(turnaround - burst),
    waiting: completion === null ? null : toUnits(waiting),
    penalty: turnaround === null ? null : turnaround / burst,
    response: firstStart === null ? null : toUnits(firstStart - arrival),
    ...(job.durations.length > 1 ? { blocked: toUnits(blocked) } : {})
  };
}

/**
 * Una CPU. Las fases alternan CPU y E/S y terminan en CPU. La E/S transcurre
 * en paralelo y su duraci\u00f3n incluye toda la espera hasta el desbloqueo.
 * Los intervalos son [inicio, fin). Las llegadas y desbloqueos simult\u00e1neos
 * se ordenan por alta, antes de reencolar un quantum vencido.
 */
export function createCpuSimulation(processes, algorithm, quantum, { contextCost = 0, live = false } = {}) {
  if (!ALGORITHMS.has(algorithm)) throw new Error('Selecciona un algoritmo de planificaci\u00f3n v\u00e1lido.');
  const rr = algorithm === 'RR';
  const srtf = algorithm === 'SRTF';
  const shortest = srtf || algorithm === 'SJF';
  const quantumTicks = rr ? toTicks(quantum, 'El quantum', false) : 0;
  const contextTicks = toTicks(contextCost, 'El costo de contexto');
  if (!Array.isArray(processes) || (!live && processes.length === 0)) {
    throw new Error('Agrega al menos un proceso para simular.');
  }

  const ids = new Set();
  const jobs = Array.from(processes, (process, index) => makeJob(process, index, ids));
  const pending = [...jobs].sort(byReadyTime).reverse();
  const ready = [];
  const timeline = [];
  let time = 0;
  let current = null;
  let outgoing = null;
  let expired = null;
  let switchLeft = 0;
  let quantumLeft = 0;
  let completed = 0;
  let closed = false;
  let turns = 0;
  let newTurn = false;

  function enqueueEvent(job) {
    let low = 0;
    let high = pending.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (byReadyTime(pending[mid], job) > 0) low = mid + 1;
      else high = mid;
    }
    pending.splice(low, 0, job);
  }

  function admit() {
    while (pending.length && pending.at(-1).readySince <= time) ready.push(pending.pop());
    if (expired) {
      ready.push(expired);
      expired = null;
    }
  }

  function bestIndex(queue) {
    let best = 0;
    if (shortest) {
      for (let i = 1; i < queue.length; i++) {
        if (shortestFirst(queue[i], queue[best]) < 0) best = i;
      }
    }
    return best;
  }

  function record(id, duration, { context = false, split = false } = {}) {
    const end = addTime(time, duration);
    const last = timeline.at(-1);
    if (last && last.id === id && Boolean(last.kind) === context && !split) {
      last.end = end;
    } else {
      timeline.push({ id, start: time, end, ...(context ? { kind: 'context' } : {}) });
    }
    time = end;
  }

  function leaveCpu() {
    outgoing = current;
    current = null;
  }

  function decide() {
    admit();
    if (switchLeft) return;
    const best = ready[bestIndex(ready)];
    if (current && (!srtf || !best || best.remaining >= current.remaining)) return;
    if (current) {
      current.readySince = time;
      ready.push(current);
      leaveCpu();
    }
    if (!best) {
      outgoing = null;
      return;
    }
    if (contextTicks && outgoing && outgoing !== best) {
      switchLeft = contextTicks;
      return;
    }
    if (rr && ++turns > MAX_RR_TURNS) {
      throw new Error(`Round Robin supera ${MAX_RR_TURNS} turnos. Aumenta el quantum o reduce las r\u00e1fagas.`);
    }
    ready.splice(ready.indexOf(best), 1);
    current = best;
    current.waiting += time - current.readySince;
    current.firstStart ??= time;
    quantumLeft = quantumTicks;
    newTurn = true;
    outgoing = null;
  }

  function runCpu(duration) {
    const endsBurst = duration === current.remaining;
    const io = endsBurst ? current.durations[current.phase + 1] : undefined;
    const unblockAt = io === undefined ? null : addTime(addTime(time, duration), io);
    record(current.id, duration, { split: newTurn });
    newTurn = false;
    current.remaining -= duration;
    if (rr) quantumLeft -= duration;
    if (endsBurst) {
      if (io === undefined) {
        current.completion = time;
        completed++;
      } else {
        current.phase += 2;
        current.remaining = current.durations[current.phase];
        current.blocked += io;
        current.readySince = unblockAt;
        enqueueEvent(current);
      }
      leaveCpu();
    } else if (rr && quantumLeft === 0) {
      current.readySince = time;
      expired = current;
      leaveCpu();
    }
  }

  function isDone() {
    return closed || (!live && completed === jobs.length);
  }

  function advance(limit, keepOpen = false) {
    while (time < limit && (keepOpen || completed < jobs.length)) {
      decide();
      const nextEvent = pending.at(-1)?.readySince ?? Infinity;
      const window = Math.min(limit, nextEvent) - time;
      if (switchLeft) {
        const duration = Math.min(window, switchLeft);
        record(null, duration, { context: true });
        switchLeft -= duration;
        if (!switchLeft) outgoing = null;
      } else if (current) {
        runCpu(Math.min(window, current.remaining, rr ? quantumLeft : Infinity));
      } else {
        record(null, window);
      }
    }
  }

  function inspectState() {
    const queue = [...ready];
    const blocked = [];
    const future = [];
    for (let i = pending.length - 1; i >= 0; i--) {
      const job = pending[i];
      if (job.readySince <= time) queue.push(job);
      else if (job.phase > 0) blocked.push({ id: job.id, until: job.readySince });
      else future.push({ id: job.id, until: job.readySince });
    }
    if (expired) queue.push(expired);
    const best = queue[bestIndex(queue)];
    const interrupted = current && srtf && best && best.remaining < current.remaining;
    const next = current && !interrupted ? current : best;
    const previous = interrupted ? current : outgoing;
    const switching = switchLeft || (next && previous && next !== previous ? contextTicks : 0);
    if (interrupted) queue.push(current);
    const cpu = switching ? { kind: 'context', remaining: switching }
      : next ? { kind: 'process', id: next.id, remaining: next.remaining, quantumLeft: rr ? (next === current ? quantumLeft : quantumTicks) : null }
      : { kind: isDone() ? 'done' : 'idle' };
    if (shortest) queue.sort(shortestFirst);
    return { cpu, queue, blocked, future };
  }

  function snapshot() {
    const { cpu, queue, blocked, future } = inspectState();
    const formatEvent = ({ id, until }) => ({ id, until: toUnits(until) });
    const cpuView = { ...cpu };
    if (cpu.remaining !== undefined) cpuView.remaining = toUnits(cpu.remaining);
    if (cpu.quantumLeft !== undefined) cpuView.quantumLeft = optionalUnits(cpu.quantumLeft);
    return {
      time: toUnits(time), done: isDone(), cpu: cpuView,
      ready: queue.filter(job => cpu.kind !== 'process' || job.id !== cpu.id)
        .map(job => ({ id: job.id, remaining: toUnits(job.remaining) })),
      blocked: blocked.map(formatEvent), future: future.map(formatEvent),
      timeline: timeline.map(slice => ({ ...slice, start: toUnits(slice.start), end: toUnits(slice.end) })),
      processes: jobs.map(processMetrics)
    };
  }

  function nextStepTicks() {
    const { cpu, blocked, future } = inspectState();
    return Math.min(
      TICKS_PER_UNIT, cpu.remaining ?? Infinity, cpu.quantumLeft ?? Infinity,
      (blocked[0]?.until ?? Infinity) - time, (future[0]?.until ?? Infinity) - time
    );
  }

  return {
    snapshot,
    step() {
      if (!isDone()) advance(addTime(time, TICKS_PER_UNIT), live);
      return snapshot();
    },
    nextStepDuration() {
      return isDone() ? 0 : toUnits(nextStepTicks());
    },
    stepToEvent() {
      if (!isDone()) advance(addTime(time, nextStepTicks()), live);
      return snapshot();
    },
    finish() {
      if (!isDone()) advance(Infinity);
      closed = true;
      return snapshot();
    },
    addProcess(process) {
      if (isDone()) throw new Error('La simulaci\u00f3n ya termin\u00f3.');
      const job = makeJob(process, jobs.length, ids, time);
      jobs.push(job);
      enqueueEvent(job);
      return { id: job.id, arrival: toUnits(time) };
    }
  };
}

export function scheduleCpu(processes, algorithm, quantum, options) {
  const { timeline, processes: results } = createCpuSimulation(processes, algorithm, quantum, options).finish();
  return { timeline, processes: results };
}
