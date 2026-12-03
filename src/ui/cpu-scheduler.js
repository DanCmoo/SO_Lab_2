import { createCpuSimulation } from '../engine/cpu-scheduler.js';

const get = id => document.getElementById(`scheduler-${id}`);
const form = get('form');
const config = get('config');
const rows = get('processes');
const algorithm = get('algorithm');
const quantum = get('quantum');
const context = get('context');
const liveForm = get('live-form');
const speed = get('speed');
const error = get('error');
const status = get('status');
const timeline = get('timeline');
const metrics = get('metrics');
const averages = get('averages');

const descriptions = {
  FCFS: 'Atiende por orden de entrada a la cola de listos. Ejecuta la r\u00e1faga de CPU hasta terminarla.',
  SJF: 'Cuando la CPU queda disponible, elige la r\u00e1faga de CPU m\u00e1s corta entre los procesos listos.',
  SRTF: 'Interrumpe si un proceso queda listo con una r\u00e1faga menor que el tiempo restante de la actual.',
  RR: 'Cada proceso recibe hasta un quantum. Si lo agota y sigue listo, vuelve al final de la cola.'
};
const metricKeys = ['turnaround', 'lost', 'waiting', 'penalty', 'response', 'blocked'];
const decimal = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });
const formatTime = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 3, useGrouping: false }).format;
const example = [
  { name: 'A', arrival: 0, bursts: '5' },
  { name: 'B', arrival: 1, bursts: '3' },
  { name: 'C', arrival: 2, bursts: '1' }
];

let nextId = 1;
let simulation = null;
let timer = null;
let faulted = false;
let finished = false;

function appendCell(row, value, heading = false) {
  const cell = document.createElement(heading ? 'th' : 'td');
  if (heading) cell.scope = 'row';
  cell.textContent = value;
  row.append(cell);
}

function addRow({ id = String(nextId++), name = `P${id}`, arrival = 0, bursts = '1' } = {}) {
  const row = rows.insertRow();
  row.dataset.id = id;
  appendCell(row, `P${id}`, true);

  function addInput(field, label, value, type = 'text') {
    const input = document.createElement('input');
    input.dataset.field = field;
    input.type = type;
    input.value = value;
    input.required = true;
    input.setAttribute('aria-label', `${label} del proceso ${id}`);
    if (type === 'number') {
      input.min = '0';
      input.step = '0.001';
    } else if (field === 'name') {
      input.maxLength = 32;
    } else {
      input.setAttribute('aria-describedby', 'scheduler-input-hint');
    }
    row.insertCell().append(input);
    return input;
  }

  const nameInput = addInput('name', 'Nombre', name);
  addInput('arrival', 'Llegada', arrival, 'number');
  addInput('bursts', 'CPU / E/S', bursts);

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.textContent = 'Quitar';
  remove.setAttribute('aria-label', `Quitar proceso ${id}`);
  remove.addEventListener('click', () => {
    const neighbor = row.nextElementSibling ?? row.previousElementSibling;
    row.remove();
    clearError();
    (neighbor?.querySelector('button') ?? get('add')).focus();
  });
  row.insertCell().append(remove);
  return nameInput;
}

function readInputs() {
  return Array.from(rows.rows, row => ({
    id: row.dataset.id,
    name: row.querySelector('[data-field="name"]').value.trim(),
    arrival: row.querySelector('[data-field="arrival"]').valueAsNumber,
    bursts: row.querySelector('[data-field="bursts"]').value.trim()
  }));
}

function parseBursts(value) {
  return value.split('/').map(part => {
    const duration = part.trim().replace(',', '.');
    if (/^\d+(?:\.\d{1,3})?$/.test(duration)) return Number(duration);
    return NaN;
  });
}

function clearError() {
  error.textContent = '';
}

function updateAlgorithm() {
  const rr = algorithm.value === 'RR';
  get('quantum-field').hidden = !rr;
  quantum.disabled = !rr;
  get('algorithm-hint').textContent = descriptions[algorithm.value];
}

function renderTimeline(intervals, byId) {
  get('timeline-empty').hidden = intervals.length > 0;
  // Solo se agregan tramos nuevos. El último puede alargarse en cada paso.
  for (let i = Math.max(0, timeline.children.length - 1); i < intervals.length; i++) {
    const { id, start, end, kind } = intervals[i];
    const process = byId.get(id);
    let slice = timeline.children[i];
    if (!slice) {
      slice = document.createElement('li');
      slice.className = `scheduler-slice${kind === 'context' ? ' is-context' : process ? '' : ' is-idle'}`;
      if (process) {
        slice.style.setProperty('--slice-fg', `var(--color-prog-${process.color})`);
        slice.style.setProperty('--slice-bg', `var(--color-prog-${process.color}-bg)`);
      }
      slice.append(process?.label ?? (kind === 'context' ? 'Cambio de contexto' : 'CPU ociosa'), document.createElement('small'));
      timeline.append(slice);
    }
    slice.style.setProperty('--slice-span', end - start);
    slice.lastElementChild.textContent = `${formatTime(start)} \u2192 ${formatTime(end)}`;
  }
}

function renderMetrics(processes, byId, done) {
  metrics.replaceChildren();
  for (const process of processes) {
    const row = metrics.insertRow();
    appendCell(row, byId.get(process.id).label, true);
    for (const key of ['arrival', 'burst', 'completion', ...metricKeys]) {
      let value = process[key];
      if (key === 'blocked') value = process.completion === null ? null : value ?? 0;
      const format = key === 'penalty' ? decimal.format : formatTime;
      appendCell(row, value == null ? '\u2014' : format(value));
    }
  }
  averages.replaceChildren();
  if (!done || processes.length === 0) return;
  const row = averages.insertRow();
  appendCell(row, 'Promedios', true);
  row.firstElementChild.colSpan = 4;
  for (const key of metricKeys) {
    const average = processes.reduce((sum, process) => sum + (process[key] ?? 0) / processes.length, 0);
    appendCell(row, key === 'penalty' ? decimal.format(average) : formatTime(average));
  }
}

function processCard(process, detail, tag = 'li') {
  const card = document.createElement(tag);
  card.className = 'scheduler-process-card';
  card.style.setProperty('--process-color', `var(--color-prog-${process.color})`);
  card.style.setProperty('--process-bg', `var(--color-prog-${process.color}-bg)`);
  const name = document.createElement('strong');
  name.textContent = process.label;
  const note = document.createElement('small');
  note.textContent = detail;
  card.append(name, note);
  return card;
}

function renderLane(lane, jobs, byId, describe) {
  const list = get(lane);
  const cards = document.createDocumentFragment();
  for (const job of jobs) cards.append(processCard(byId.get(job.id), describe(job)));
  list.replaceChildren(cards);
  list.hidden = jobs.length === 0;
  get(`${lane}-empty`).hidden = jobs.length > 0;
}

function renderBoard({ time, cpu, ready, blocked, future, processes }, byId) {
  get('clock').textContent = `t = ${formatTime(time)}`;
  const cpuSlot = get('cpu');
  if (cpu.kind === 'process') {
    const quantum = cpu.quantumLeft === null ? '' : ` · quantum: ${formatTime(cpu.quantumLeft)} u.`;
    cpuSlot.replaceChildren(processCard(byId.get(cpu.id), `Ráfaga restante: ${formatTime(cpu.remaining)} u.${quantum}`, 'div'));
  } else {
    const state = document.createElement('p');
    state.className = cpu.kind === 'context' ? 'scheduler-context-status' : 'scheduler-empty';
    state.textContent = {
      idle: 'CPU ociosa',
      done: 'Simulación terminada',
      context: `Cambio de contexto · faltan ${formatTime(cpu.remaining)} u.`
    }[cpu.kind];
    cpuSlot.replaceChildren(state);
  }

  get('ready-count').textContent = ready.length;
  renderLane('ready', ready, byId, job => `${formatTime(job.remaining)} u. de CPU restantes`);
  renderLane('blocked', blocked, byId, job => `Vuelve a listos en t = ${formatTime(job.until)} · faltan ${formatTime(job.until - time)} u.`);
  renderLane('future', future, byId, job => `Entra en t = ${formatTime(job.until)} · faltan ${formatTime(job.until - time)} u.`);
  const completed = processes.filter(process => process.completion !== null)
    .sort((a, b) => a.completion - b.completion);
  renderLane('completed', completed, byId, job => `Terminó en t = ${formatTime(job.completion)}`);
}

function render(snapshot) {
  const { done, processes } = snapshot;
  finished = done;
  const byId = new Map(processes.map((process, index) => [
    process.id, { label: `P${process.id} · ${process.name}`, color: (index % 6) + 1 }
  ]));
  renderBoard(snapshot, byId);
  renderTimeline(snapshot.timeline, byId);
  renderMetrics(processes, byId, done);
  updateControls();
}

function updateControls() {
  const active = simulation && !finished && !faulted;
  const playing = timer !== null;
  config.disabled = Boolean(simulation);
  liveForm.hidden = !active;
  get('live-name').placeholder = `P${nextId}`;
  get('play').textContent = playing ? 'Pausar' : 'Reanudar';
  get('play').disabled = !active;
  get('step').disabled = !active || playing;
  get('finish').disabled = !active;
  get('edit').disabled = !simulation;
  get('metrics-panel').hidden = !simulation;
  speed.disabled = !active;
  const method = algorithm.value === 'RR' ? `RR (quantum ${formatTime(quantum.valueAsNumber)})` : algorithm.value;
  const state = !simulation ? 'Pulsa Simular o Iniciar en pausa.'
    : faulted ? 'Ejecuci\u00f3n detenida. Vuelve a configuración para iniciar otra corrida.'
    : `${method} \u00b7 ${finished ? 'Finalizada' : playing ? 'En ejecuci\u00f3n' : 'En pausa'}`;
  if (status.textContent !== state) status.textContent = state;
}

function stopTimer() {
  clearTimeout(timer);
  timer = null;
}

function progress(action) {
  try {
    render(simulation[action]());
  } catch (failure) {
    faulted = true;
    error.textContent = failure.message;
    updateControls();
  }
}

function play() {
  stopTimer();
  timer = setTimeout(() => {
    progress('stepToEvent');
    if (!finished && !faulted) {
      play();
    } else {
      stopTimer();
      updateControls();
    }
  }, simulation.nextStepDuration() * 1000 / Number(speed.value));
  updateControls();
}

function edit() {
  stopTimer();
  simulation = null;
  finished = faulted = false;
  clearError();
  renderPreview();
}

function startSimulation(autoplay) {
  if (simulation) return;
  clearError();
  try {
    const inputs = readInputs().map(process => ({ ...process, bursts: parseBursts(process.bursts) }));
    simulation = createCpuSimulation(inputs, algorithm.value, quantum.valueAsNumber, {
      contextCost: context.valueAsNumber, live: true
    });
    get('live-name').value = '';
    get('live-bursts').value = '1';
    render(simulation.snapshot());
    if (autoplay) play();
    get('result-heading').focus();
  } catch (failure) {
    error.textContent = failure.message;
  }
}

function loadExample() {
  rows.replaceChildren();
  nextId = 1;
  example.forEach(process => addRow(process));
  algorithm.value = 'FCFS';
  quantum.value = '2';
  context.value = '0';
  updateAlgorithm();
  clearError();
}

get('add').addEventListener('click', () => {
  clearError();
  addRow().focus();
});
get('example').addEventListener('click', () => {
  const inputs = readInputs();
  const changed = algorithm.value !== 'FCFS' || quantum.valueAsNumber !== 2 || context.valueAsNumber !== 0
    || inputs.length !== example.length
    || example.some((process, i) => Object.keys(process).some(key => process[key] !== inputs[i][key]));
  if (!changed || window.confirm('¿Restaurar el ejemplo? Se reemplazará la carga actual.')) loadExample();
});
algorithm.addEventListener('change', updateAlgorithm);
form.addEventListener('input', clearError);
form.addEventListener('submit', event => {
  event.preventDefault();
  startSimulation(event.submitter !== get('manual'));
});
liveForm.addEventListener('input', clearError);
liveForm.addEventListener('submit', event => {
  event.preventDefault();
  if (!simulation || finished || faulted) return;
  const name = get('live-name').value.trim() || `P${nextId}`;
  const bursts = get('live-bursts').value.trim();
  try {
    clearError();
    const { id, arrival } = simulation.addProcess({ id: String(nextId), name, bursts: parseBursts(bursts) });
    nextId++;
    addRow({ id, name, arrival, bursts });
    render(simulation.snapshot());
    if (timer !== null) play();
    get('live-name').value = '';
    get('live-name').focus();
  } catch (failure) {
    error.textContent = failure.message;
  }
});
get('play').addEventListener('click', () => {
  if (timer !== null) {
    stopTimer();
    updateControls();
  } else play();
});
get('step').addEventListener('click', () => progress('stepToEvent'));
get('finish').addEventListener('click', () => {
  stopTimer();
  progress('finish');
  updateControls();
});
get('edit').addEventListener('click', () => {
  edit();
  form.querySelector('button[type="submit"]').focus();
});
speed.addEventListener('change', () => {
  if (timer !== null) play();
});
new MutationObserver(() => {
  if (document.getElementById('panel-cpu').hidden && timer !== null) {
    stopTimer();
    updateControls();
  }
}).observe(document.getElementById('panel-cpu'), { attributes: true, attributeFilter: ['hidden'] });

function renderPreview() {
  timeline.replaceChildren();
  render({
    time: 0, done: false, cpu: { kind: 'idle' },
    ready: [], blocked: [], future: [], processes: [], timeline: []
  });
}

loadExample();
renderPreview();
