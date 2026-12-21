import {
  getHistory,
  clearHistory,
  HISTORY_LIMIT,
  formatDuration,
  formatDateTime,
  formatTypeLabel
} from './shared/history.js';

const container    = document.getElementById('historyContainer'),
      summaryRow   = document.getElementById('summaryRow'),
      searchBox    = document.getElementById('searchBox'),
      clearBtn     = document.getElementById('clearBtn'),
      filterChips = Array.from(document.querySelectorAll('.filter-chip'));

let allHistory = [];
let currentFilter = 'all';
let currentSearch = '';

function statusInfo(status) {
  switch (status) {
    case 'error':
      return { label: 'ERROR', badge: 'badge error' };
    case 'running':
      return { label: 'RUNNING', badge: 'badge warn' };
    default:
      return { label: 'OK', badge: 'badge success' };
  }
}

function escapeLine(text) {
  return (text || '').split('\n')[0] || '(empty)';
}

function buildRunElement(run, index) {
  const info = statusInfo(run.status);
  const runEl = document.createElement('div');
  runEl.className = `run fade-up ${run.status}`;
  runEl.dataset.index = String(index);

  const head = document.createElement('div');
  head.className = 'run-head';

  const runNumber = document.createElement('span');
  runNumber.className = 'run-number';
  runNumber.innerText = `#${index + 1}`;

  const badge = document.createElement('span');
  badge.className = info.badge;
  badge.innerText = info.label;

  const cmd = document.createElement('span');
  cmd.className = 'run-cmd';
  cmd.innerText = escapeLine(run.cmd);
  cmd.title = run.cmd || '';

  const when = document.createElement('span');
  when.className = 'run-when';
  when.innerText = formatDateTime(run.startedAt);

  const chevron = document.createElement('span');
  chevron.className = 'chevron';
  chevron.innerText = '▶';

  head.append(runNumber, badge, cmd, when, chevron);

  const body = document.createElement('div');
  body.className = 'run-body';

  // grade de metadados
  const meta = document.createElement('div');
  meta.className = 'run-meta';

  const metaItems = [
    ['Type', formatTypeLabel(run.type)],
    ['Started', formatDateTime(run.startedAt)],
    ['Finished', run.finishedAt ? formatDateTime(run.finishedAt) : '—'],
    ['Duration', formatDuration(run.durationMs)]
  ];

  if (run.type === 'vmshell') {
    metaItems.push(['VM', run.vmName || '—']);
    metaItems.push(['Container', run.containerName || '—']);
  }

  if (run.userName) {
    metaItems.push(['Run as user', run.userName]);
  }

  metaItems.forEach(([label, value]) => {
    const box = document.createElement('div');
    box.className = 'meta-box';
    const labelEl = document.createElement('span');
    labelEl.className = 'label';
    labelEl.innerText = label;
    const valueEl = document.createElement('span');
    valueEl.className = 'value';
    valueEl.innerText = value;
    box.append(labelEl, valueEl);
    meta.appendChild(box);
  });

  body.appendChild(meta);

  // comando executado
  const cmdLabel = document.createElement('div');
  cmdLabel.className = 'section-label';
  cmdLabel.innerText = 'Command';
  const cmdPreview = document.createElement('div');
  cmdPreview.className = 'cmd-preview';
  cmdPreview.innerText = run.cmd || '(empty)';
  body.append(cmdLabel, cmdPreview);

  // erro, quando houver
  if (run.error) {
    const errLabel = document.createElement('div');
    errLabel.className = 'section-label';
    errLabel.innerText = 'Error';
    const errBox = document.createElement('div');
    errBox.className = 'error-box';
    errBox.innerText = run.error;
    body.append(errLabel, errBox);
  }

  // saída capturada
  if (run.output) {
    const outLabel = document.createElement('div');
    outLabel.className = 'section-label';
    outLabel.innerText = 'Output';
    const outBox = document.createElement('div');
    outBox.className = 'output-box';
    outBox.innerText = run.output;
    body.append(outLabel, outBox);
  }

  // ações
  const actions = document.createElement('div');
  actions.className = 'run-actions';

  const copyBtn = document.createElement('button');
  copyBtn.className = 'btn-sm';
  copyBtn.innerText = 'Copy output';
  copyBtn.onclick = event => {
    event.stopPropagation();
    const text = [run.cmd, run.error ? `Error: ${run.error}` : '', run.output].filter(Boolean).join('\n');
    navigator.clipboard?.writeText(text).then(() => {
      copyBtn.innerText = 'Copied!';
      setTimeout(() => (copyBtn.innerText = 'Copy output'), 1200);
    }).catch(() => {});
  };

  actions.appendChild(copyBtn);
  body.appendChild(actions);

  head.onclick = () => runEl.classList.toggle('open');
  runEl.append(head, body);

  return runEl;
}

function renderSummary() {
  const total = allHistory.length;
  const successCount = allHistory.filter(r => r.status === 'success').length;
  const errorCount = allHistory.filter(r => r.status === 'error').length;

  summaryRow.innerHTML = '';
  [
    [`${total} recorded`, 'badge neutral', false],
    [`${successCount} succeeded`, 'badge success', true],
    [`${errorCount} failed`, 'badge error', true],
    [`Limit: ${HISTORY_LIMIT}`, 'badge neutral', false]
  ].forEach(([text, className, withDot]) => {
    const el = document.createElement('span');
    el.className = className;
    if (withDot) {
      const dot = document.createElement('span');
      dot.className = 'dot';
      el.appendChild(dot);
    }
    el.appendChild(document.createTextNode(text));
    summaryRow.appendChild(el);
  });
}

function render() {
  renderSummary();
  container.innerHTML = '';

  const filtered = allHistory.filter(run => {
    if (currentFilter !== 'all' && run.status !== currentFilter) return false;
    if (currentSearch && !(run.cmd || '').toLowerCase().includes(currentSearch)) return false;
    return true;
  });

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    const emoji = document.createElement('span');
    emoji.className = 'emoji';
    emoji.innerText = '🗂️';
    const text = document.createElement('span');
    text.innerText = allHistory.length === 0
      ? 'No executions recorded yet.'
      : 'No executions match the current filter.';
    empty.append(emoji, text);
    container.appendChild(empty);
    return;
  }

  filtered.forEach((run, index) => {
    container.appendChild(buildRunElement(run, index));
  });
}

filterChips.forEach(chip => {
  chip.onclick = () => {
    filterChips.forEach(c => c.classList.remove('active'));
    chip.classList.add('active');
    currentFilter = chip.dataset.filter;
    render();
  };
});

searchBox.oninput = () => {
  currentSearch = searchBox.value.trim().toLowerCase();
  render();
};

clearBtn.onclick = async () => {
  if (confirm('Clear all execution history?')) {
    await clearHistory();
    allHistory = [];
    render();
  }
};

async function load() {
  allHistory = await getHistory();
  render();
}

window.onload = async () => {
  await load();

  // atualiza em tempo real quando uma nova execução terminar
  chrome.runtime.onMessage.addListener(message => {
    if (message?.action === 'historyUpdated') load();
  });

  // se o storage mudar por outro motivo, recarrega
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.autostartHistory) load();
  });
};
