import { initMemory } from '../app.js';
import './cpu-scheduler.js';

const tabs = [...document.querySelectorAll('.app-tabs [role="tab"]')];
let memoryStarted = false;

function showModule() {
  const module = location.hash === '#memoria' ? 'memoria' : 'cpu';
  const previousTab = tabs.find(tab => tab.getAttribute('aria-selected') === 'true');
  const previousPanel = document.getElementById(previousTab.getAttribute('aria-controls'));
  const moveFocus = previousTab === document.activeElement || previousPanel.contains(document.activeElement);

  for (const tab of tabs) {
    const selected = tab.id === `tab-${module}`;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    document.getElementById(tab.getAttribute('aria-controls')).hidden = !selected;
    if (selected && moveFocus) tab.focus();
  }

  if (module === 'memoria' && !memoryStarted) {
    memoryStarted = true;
    initMemory();
  }
}

function selectTab(tab) {
  const hash = `#${tab.id.slice('tab-'.length)}`;
  if (location.hash !== hash) history.replaceState(null, '', hash);
  showModule();
}

for (const [index, tab] of tabs.entries()) {
  tab.addEventListener('click', () => selectTab(tab));
  tab.addEventListener('keydown', event => {
    let next;
    switch (event.key) {
      case 'ArrowLeft': next = (index - 1 + tabs.length) % tabs.length; break;
      case 'ArrowRight': next = (index + 1) % tabs.length; break;
      case 'Home': next = 0; break;
      case 'End': next = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    selectTab(tabs[next]);
  });
}

window.addEventListener('hashchange', showModule);
showModule();
