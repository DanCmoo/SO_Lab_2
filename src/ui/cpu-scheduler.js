import { scheduleCpu } from '../engine/cpu-scheduler.js';

const form = document.querySelector('#scheduler-form');
const rows = document.querySelector('#scheduler-processes');
const algorithm = document.querySelector('#scheduler-algorithm');
const quantum = document.querySelector('#scheduler-quantum');
const quantumField = document.querySelector('#scheduler-quantum-field');
const hint = document.querySelector('#scheduler-algorithm-hint');
const error = document.querySelector('#scheduler-error');
const status = document.querySelector('#scheduler-status');
const result = document.querySelector('#scheduler-result');
const timeline = document.querySelector('#scheduler-timeline');
const metrics = document.querySelector('#scheduler-metrics');
const averages = document.querySelector('#scheduler-averages');

const descriptions = {
  FCFS: 'Atiende la cola por orden de llegada. Cada proceso se ejecuta hasta terminar.',
  SJF: 'Elige la ráfaga más corta entre los procesos listos y la ejecuta hasta terminar.',
  SRTF: 'Interrumpe el proceso actual si llega otro con una ráfaga menor que el tiempo restante.',
  RR: 'Cada proceso recibe hasta un quantum. Si aún tiene trabajo, vuelve al final de la cola.'
};
const metricKeys = ['turnaround', 'lost', 'waiting', 'penalty', 'response'];
const decimal = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });
const exampleProcesses = [
  { name: 'A', arrival: 0, burst: 5 },
  { name: 'B', arrival: 1, burst: 3 },
  { name: 'C', arrival: 2, burst: 1 }
];
const exampleAlgorithm = 'FCFS';
const exampleQuantum = 2;
let nextId = 1;

function addProcess({ name, arrival = 0, burst = 1 } = {}) {
  const id = nextId++;
  const row = rows.insertRow();
  row.dataset.id = id;
  appendCell(row, `P${id}`, true);

  function addInput(field, label, value, type, min) {
    const input = document.createElement('input');
    input.type = type;
    input.dataset.field = field;
    input.value = value;
    input.required = true;
    input.setAttribute('aria-label', `${label} del proceso ${id}`);
    if (type === 'number') {
      input.min = min;
      input.step = '1';
    } else {
      input.maxLength = 32;
    }
    row.insertCell().append(input);
    return input;
  }

  const nameInput = addInput('name', 'Nombre', name ?? `P${id}`, 'text');
  addInput('arrival', 'Llegada', arrival, 'number', 0);
  addInput('burst', 'Ráfaga', burst, 'number', 1);

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.textContent = 'Quitar';
  remove.setAttribute('aria-label', `Quitar proceso ${id}`);
  remove.addEventListener('click', () => {
    const neighbor = row.nextElementSibling ?? row.previousElementSibling;
    row.remove();
    invalidate();
    const focusTarget = neighbor?.querySelector('button') ?? document.querySelector('#scheduler-add');
    focusTarget.focus();
  });
  row.insertCell().append(remove);
  return nameInput;
}

function invalidate() {
  error.textContent = '';
  result.hidden = true;
  status.textContent = 'Pulsa Simular para calcular los resultados con los datos actuales.';
}

function updateAlgorithm() {
  const roundRobin = algorithm.value === 'RR';
  quantumField.hidden = !roundRobin;
  quantum.disabled = !roundRobin;
  hint.textContent = descriptions[algorithm.value];
}

function appendCell(row, value, heading = false) {
  const cell = document.createElement(heading ? 'th' : 'td');
  if (heading) cell.scope = 'row';
  cell.textContent = value;
  row.append(cell);
}

function render({ timeline: intervals, processes }) {
  const byId = new Map(processes.map((process, index) => [
    process.id, { label: `P${process.id} · ${process.name}`, color: (index % 6) + 1 }
  ]));
  const slices = document.createDocumentFragment();
  for (const { id, start, end } of intervals) {
    const slice = document.createElement('li');
    const process = byId.get(id);
    slice.className = process ? 'scheduler-slice' : 'scheduler-slice is-idle';
    slice.style.setProperty('--slice-span', end - start);
    if (process) {
      slice.style.setProperty('--slice-fg', `var(--color-prog-${process.color})`);
      slice.style.setProperty('--slice-bg', `var(--color-prog-${process.color}-bg)`);
    }
    const range = document.createElement('small');
    range.textContent = `${start} → ${end}`;
    slice.append(process?.label ?? 'CPU ociosa', range);
    slices.append(slice);
  }
  timeline.replaceChildren(slices);
  metrics.replaceChildren();
  for (const process of processes) {
    const row = metrics.insertRow();
    appendCell(row, byId.get(process.id).label, true);
    for (const key of ['arrival', 'burst', 'completion', ...metricKeys]) {
      appendCell(row, key === 'penalty' ? decimal.format(process[key]) : process[key]);
    }
  }

  averages.replaceChildren();
  const averageRow = averages.insertRow();
  appendCell(averageRow, 'Promedios', true);
  averageRow.firstElementChild.colSpan = 4;
  for (const key of metricKeys) {
    const average = processes.reduce((sum, process) => sum + process[key] / processes.length, 0);
    appendCell(averageRow, decimal.format(average));
  }
  result.hidden = false;
  const method = algorithm.value === 'RR' ? `RR (quantum ${quantum.valueAsNumber})` : algorithm.value;
  status.textContent = `${method} · ${processes.length} procesos · Fin en t = ${intervals.at(-1).end}.`;
}

function readProcesses() {
  return Array.from(rows.rows, row => ({
    id: row.dataset.id,
    name: row.querySelector('[data-field="name"]').value.trim(),
    arrival: row.querySelector('[data-field="arrival"]').valueAsNumber,
    burst: row.querySelector('[data-field="burst"]').valueAsNumber
  }));
}

function simulate({ focusResults = false } = {}) {
  error.textContent = '';
  try {
    render(scheduleCpu(readProcesses(), algorithm.value, quantum.valueAsNumber));
    if (focusResults) document.querySelector('#scheduler-result-heading').focus();
  } catch (failure) {
    result.hidden = true;
    status.textContent = '';
    error.textContent = failure.message;
  }
}

function loadExample() {
  rows.replaceChildren();
  nextId = 1;
  exampleProcesses.forEach(process => addProcess(process));
  algorithm.value = exampleAlgorithm;
  quantum.value = exampleQuantum;
  updateAlgorithm();
  simulate();
}

function restoreExample() {
  const current = readProcesses();
  const changed = algorithm.value !== exampleAlgorithm
    || quantum.valueAsNumber !== exampleQuantum
    || current.length !== exampleProcesses.length
    || exampleProcesses.some(({ name, arrival, burst }, index) =>
      current[index].name !== name || current[index].arrival !== arrival || current[index].burst !== burst
    );
  if (changed && !window.confirm('¿Restaurar el ejemplo? Se reemplazarán los procesos y la configuración actuales.')) {
    return;
  }
  loadExample();
}

document.querySelector('#scheduler-add').addEventListener('click', () => {
  addProcess().focus();
  invalidate();
});
document.querySelector('#scheduler-example').addEventListener('click', restoreExample);
algorithm.addEventListener('change', updateAlgorithm);
form.addEventListener('input', invalidate);
form.addEventListener('submit', event => {
  event.preventDefault();
  simulate({ focusResults: matchMedia('(max-width: 850px)').matches });
});

loadExample();
