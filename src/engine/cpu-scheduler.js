const ALGORITHMS = new Set(['FCFS', 'SJF', 'SRTF', 'RR']);
const MAX_RR_TURNS = 5000;

function prepareProcesses(processes) {
  if (!Array.isArray(processes) || processes.length === 0) {
    throw new Error('Agrega al menos un proceso para simular.');
  }

  const ids = new Set();
  return Array.from(processes, (process, index) => {
    const { id, name, arrival, burst } = process ?? {};
    const row = index + 1;
    if ((typeof id !== 'string' || id.trim() === '') && !Number.isSafeInteger(id)) {
      throw new Error(`Proceso ${row}: el identificador no es válido.`);
    }
    if (ids.has(id)) {
      throw new Error(`Proceso ${row}: el identificador está repetido.`);
    }
    if (typeof name !== 'string' || name.trim() === '') {
      throw new Error(`Proceso ${row}: escribe un nombre.`);
    }
    if (!Number.isSafeInteger(arrival) || arrival < 0) {
      throw new Error(`Proceso ${row}: la llegada debe ser un entero mayor o igual a cero.`);
    }
    if (!Number.isSafeInteger(burst) || burst <= 0) {
      throw new Error(`Proceso ${row}: la ráfaga debe ser un entero positivo.`);
    }
    ids.add(id);
    return { id, name, arrival, burst, index, remaining: burst, firstStart: null, completion: null };
  });
}

function byArrival(a, b) {
  return a.arrival - b.arrival || a.index - b.index;
}

function shortestIndex(ready) {
  let best = 0;
  for (let i = 1; i < ready.length; i++) {
    const comparison = ready[i].remaining - ready[best].remaining || byArrival(ready[i], ready[best]);
    if (comparison < 0) best = i;
  }
  return best;
}

/**
 * Simula una CPU con una sola ráfaga por proceso, sin E/S ni costo de cambio
 * de contexto. Los intervalos de la línea de tiempo son [inicio, fin).
 * @param {{id: string|number, name: string, arrival: number, burst: number}[]} processes
 * @param {'FCFS'|'SJF'|'SRTF'|'RR'} algorithm
 * @param {number} [quantum] Obligatorio para Round Robin.
 */
export function scheduleCpu(processes, algorithm, quantum) {
  if (!ALGORITHMS.has(algorithm)) throw new Error('Selecciona un algoritmo de planificación válido.');
  const roundRobin = algorithm === 'RR';
  if (roundRobin && (!Number.isSafeInteger(quantum) || quantum <= 0)) {
    throw new Error('El quantum debe ser un entero positivo.');
  }

  const jobs = prepareProcesses(processes);
  const arrivals = [...jobs].sort(byArrival);
  const ready = [];
  const timeline = [];
  const preemptive = algorithm === 'SRTF';
  const shortest = algorithm === 'SJF' || preemptive;
  let time = 0;
  let next = 0;
  let head = 0;
  let current = null;
  let completed = 0;
  let turns = 0;

  function admitArrivals() {
    while (next < arrivals.length && arrivals[next].arrival <= time) {
      ready.push(arrivals[next++]);
    }
  }

  function advance(id, duration) {
    if (duration > Number.MAX_SAFE_INTEGER - time) {
      throw new Error('El tiempo total de la simulación supera el máximo entero seguro. Reduce los tiempos de llegada o de ráfaga.');
    }
    const end = time + duration;
    const previous = timeline.at(-1);
    if (preemptive && previous?.id === id) {
      previous.end = end;
    } else {
      timeline.push({ id, start: time, end });
    }
    time = end;
  }

  while (completed < jobs.length) {
    admitArrivals();
    if (!current && ready.length === head) {
      advance(null, arrivals[next].arrival - time);
      admitArrivals();
    }

    if (shortest) {
      const best = shortestIndex(ready);
      // Una nueva llegada solo expropia cuando tiene menos tiempo restante.
      if (!current || (ready.length > 0 && ready[best].remaining < current.remaining)) {
        const [selected] = ready.splice(best, 1);
        if (current) ready.push(current);
        current = selected;
      }
    } else {
      current = ready[head++];
    }

    if (current.firstStart === null) current.firstStart = time;
    let duration = current.remaining;
    if (roundRobin) {
      if (++turns > MAX_RR_TURNS) {
        throw new Error(`Round Robin supera ${MAX_RR_TURNS} turnos. Aumenta el quantum o reduce las ráfagas.`);
      }
      duration = Math.min(duration, quantum);
    } else if (preemptive && next < arrivals.length) {
      duration = Math.min(duration, arrivals[next].arrival - time);
    }

    advance(current.id, duration);
    current.remaining -= duration;
    if (current.remaining === 0) {
      current.completion = time;
      completed++;
      current = null;
    } else if (roundRobin) {
      // Los procesos que llegan durante el turno, incluido su fin, entran primero.
      admitArrivals();
      ready.push(current);
      current = null;
    }
  }

  return {
    timeline,
    processes: jobs.map(({ id, name, arrival, burst, completion, firstStart }) => {
      const turnaround = completion - arrival;
      const waiting = turnaround - burst;
      return { id, name, arrival, burst, completion, turnaround, lost: waiting, waiting,
        penalty: turnaround / burst, response: firstStart - arrival };
    })
  };
}
