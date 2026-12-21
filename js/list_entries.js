import { getHistory, HISTORY_LIMIT, formatDuration, formatDateTime } from './shared/history.js';

const testBtn = document.getElementById('testBtn');
const addEntryBtn = document.getElementById('addEntryBtn');
const importBtn = document.getElementById('importBtn');
const exportBtn = document.getElementById('exportBtn');
const importFile = document.getElementById('importFile');
const autoClose = document.getElementById('autoClose');
const showNotification = document.getElementById('showNotification');
const totalEntries = document.getElementById('totalEntries');
const historyList = document.getElementById('historyList');
const historyCount = document.getElementById('historyCount');
const historyStats = document.getElementById('historyStats');
const openHistoryBtn = document.getElementById('openHistoryBtn');
const entryNode = new DOMParser().parseFromString(`
  <div class="entry fade-up">
    <div class="entry-head">
      <span class="entry-index">#<span class="index-number"></span></span>
      <span class="task-name"></span><span class="type badge"></span>
      <label><input class="export-select" type="checkbox"> Export</label>
      <div class="btnList">
        <button class="testEntryBtn btn-sm tone2">Test</button><button class="pauseBtn btn-sm">Pause</button>
        <button class="editBtn btn-sm">Edit</button><button class="deleteBtn btn-sm tone-danger">Delete</button>
      </div>
    </div>
    <div class="task-description"></div>
    <div class="task-modified"></div>
    <table>
      <tr class="vm_name_tr" style="display:none"><td>VM name</td><td class="vm_name monospace"></td></tr>
      <tr class="container_name_tr" style="display:none"><td>Container name</td><td class="container_name monospace"></td></tr>
      <tr class="user_name_tr" style="display:none"><td>Run as user</td><td class="user_name monospace"></td></tr>
    </table>
    <details><summary>Command list</summary><textarea class="cmdBox" spellcheck="false" readonly></textarea></details>
  </div>`, 'text/html').body.firstChild;

const stamp = date => {
  const pad = value => String(value).padStart(2, '0');
  return `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${String(date.getFullYear()).slice(-2)}_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
};
const safeFilename = name => String(name || 'task').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim().slice(0, 100) || 'task';
const normalize = (entry, imported = false) => ({
  name: String(entry.name || 'Unnamed task').trim(),
  run_as_user: entry.run_as_user ?? entry.userName ?? null,
  type: entry.type === 'vmshell' ? 'mshell' : (['crosh', 'devshell', 'mshell'].includes(entry.type) ? entry.type : 'crosh'),
  label: entry.label || ({ crosh: 'ChromeOS shell (crosh)', mshell: 'ChromeOS VM (crosvm)', devshell: 'Developer mode shell' })[entry.type] || 'ChromeOS shell (crosh)',
  commands: entry.commands ?? entry.cmd ?? null,
  vm_name: entry.vm_name ?? entry.vmName ?? null,
  container_name: entry.container_name ?? entry.containerName ?? null,
  description: entry.description || '',
  status: entry.status === 'pause' || entry.paused ? 'pause' : 'normal',
  create_at: entry.create_at ?? entry.createdAt ?? stamp(new Date()),
  modified_at: entry.modified_at ?? entry.modifiedAt ?? null,
  ...(imported || entry.exported ? { exported: true } : {})
});
const toInternal = entry => ({
  ...normalize(entry), type: entry.type === 'mshell' ? 'vmshell' : entry.type,
  userName: entry.run_as_user === 'none' ? null : entry.run_as_user,
  vmName: entry.vm_name === 'none' ? null : entry.vm_name,
  containerName: entry.container_name === 'none' ? null : entry.container_name,
  cmd: entry.commands === 'none' ? '' : (entry.commands || ''),
  paused: entry.status === 'pause'
});
async function getEntries() {
  const { autostartEntries = [] } = await chrome.storage.local.get('autostartEntries');
  return Array.isArray(autostartEntries) ? autostartEntries : [];
}
async function saveEntries(entries) { await chrome.storage.local.set({ autostartEntries: entries }); }
function downloadJson(data, filename, subfolder = '') {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  chrome.downloads.download({ url, filename: `${subfolder}${safeFilename(filename)}.json`, saveAs: false }, () => {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
}
async function removeEntry(index) {
  const entries = await getEntries();
  entries.splice(index, 1);
  await saveEntries(entries);
  location.reload();
}
function openEditor(index) {
  chrome.windows.create({ url: `/html/add_entry.html?edit=1&entry=${index}`, type: 'popup', height: 720, width: 660 }, popup => {
    const listener = id => { if (id === popup.id) { chrome.windows.onRemoved.removeListener(listener); location.reload(); } };
    chrome.windows.onRemoved.addListener(listener);
  });
}
showNotification.onchange = () => chrome.storage.local.set({ showNotification: showNotification.checked });
autoClose.onchange = () => chrome.storage.local.set({ autoClose: autoClose.checked });
testBtn.onclick = () => chrome.windows.create({ url: '/html/autostart.html?noclose=1', type: 'popup', width: 940, height: 700 });
addEntryBtn.onclick = () => chrome.windows.create({ url: '/html/add_entry.html', type: 'popup', height: 720, width: 660 }, popup => {
  const listener = id => { if (id === popup.id) { chrome.windows.onRemoved.removeListener(listener); location.reload(); } };
  chrome.windows.onRemoved.addListener(listener);
});
openHistoryBtn.onclick = () => chrome.windows.create({ url: '/html/history.html', type: 'popup', height: 680, width: 820 });
importBtn.onclick = () => importFile.click();
importFile.onchange = async () => {
  try {
    const existing = await getEntries();
    const incoming = [];
    for (const file of importFile.files) {
      const parsed = JSON.parse(await file.text());
      const records = Array.isArray(parsed) ? parsed : [parsed];
      for (const record of records) {
        if (!record || typeof record !== 'object' || Array.isArray(record)) throw new Error(`Formato inválido em ${file.name}`);
        incoming.push(toInternal({ ...normalize(record, true), ...record }));
      }
    }
    if (incoming.length) await saveEntries([...existing, ...incoming]);
    location.reload();
  } catch (error) { alert(`Não foi possível importar: ${error.message}`); }
  finally { importFile.value = ''; }
};
exportBtn.onclick = async () => {
  const entries = await getEntries();
  const chosen = [...document.querySelectorAll('.export-select:checked')].map(box => Number(box.closest('.entry').dataset.index));
  if (!chosen.length) { alert('Selecione uma ou mais tarefas para exportar.'); return; }
  const folder = `tasks/exports/`;
  for (const index of chosen) {
    const task = entries[index];
    const json = normalize(task);
    downloadJson(json, `${safeFilename(json.name)}_${stamp(new Date())}`, folder);
  }
};

async function renderHistory() {
  const history = await getHistory();
  historyCount.innerText = `(${history.length}/${HISTORY_LIMIT})`;
  historyStats.innerHTML = history.length ? `<span class="badge success"><span class="dot"></span>${history.filter(x => x.status === 'success').length} succeeded</span><span class="badge error"><span class="dot"></span>${history.filter(x => x.status === 'error').length} failed</span>` : '';
  historyList.innerHTML = '';
  if (!history.length) {
    const empty = document.createElement('div'); empty.className = 'history-empty';
    empty.innerText = 'No executions recorded yet. Use “Test” or wait for the next startup.'; historyList.appendChild(empty); return;
  }
  history.slice(0, 12).forEach(item => {
    const row = document.createElement('div'); row.className = 'history-item';
    const badge = document.createElement('span'); badge.className = `badge ${item.status === 'error' ? 'error' : item.status === 'running' ? 'warn' : 'success'}`;
    badge.innerText = item.status === 'error' ? 'ERROR' : item.status === 'running' ? 'RUNNING' : 'OK';
    const cmd = document.createElement('span'); cmd.className = 'cmd'; cmd.innerText = (item.cmd || '').split('\n')[0] || '(vazio)'; cmd.title = item.cmd || '';
    const meta = document.createElement('span'); meta.className = 'meta'; meta.innerText = `${formatDateTime(item.startedAt)} · ${formatDuration(item.durationMs)}`;
    row.append(badge, cmd, meta); historyList.appendChild(row);
  });
}

window.onload = async () => {
  const entries = await getEntries();
  const settings = await chrome.storage.local.get(['showNotification', 'autoClose']);
  showNotification.checked = settings.showNotification;
  autoClose.checked = settings.autoClose;
  totalEntries.innerText = `${entries.length} entries added`;
  entries.forEach((raw, i) => {
    const entry = toInternal(raw);
    const card = entryNode.cloneNode(true);
    card.dataset.index = i;
    card.querySelector('.index-number').innerText = i + 1;
    card.querySelector('.task-name').innerText = entry.name || `Task ${i + 1}`;
    card.querySelector('.task-description').innerText = entry.description || '';
    card.querySelector('.task-modified').innerText = entry.modified_at ? `Last edited: ${entry.modified_at}` : '';
    const typeNames = { crosh: 'ChromeOS shell (crosh)', devshell: 'Developer mode shell', vmshell: 'ChromeOS VM (crosvm)' };
    const typeBadge = card.querySelector('.type'); typeBadge.innerText = typeNames[entry.type] || entry.type; typeBadge.classList.add(entry.type);
    if (entry.exported) { const badge = document.createElement('span'); badge.className = 'badge neutral'; badge.innerText = 'exported'; card.querySelector('.entry-head').insertBefore(badge, card.querySelector('.btnList')); }
    card.querySelector('.cmdBox').value = entry.cmd || '';
    card.querySelector('.testEntryBtn').onclick = () => chrome.windows.create({ url: `/html/autostart.html?noclose=1&entry=${i}`, type: 'popup', width: 940, height: 700 });
    const pause = card.querySelector('.pauseBtn');
    const isPaused = entry.status === 'pause' || entry.paused;
    pause.innerText = isPaused ? 'Resume' : 'Pause';
    pause.onclick = async () => { const current = await getEntries(); current[i].status = isPaused ? 'normal' : 'pause'; current[i].paused = !isPaused; await saveEntries(current); location.reload(); };
    card.querySelector('.editBtn').onclick = () => openEditor(i);
    card.querySelector('.deleteBtn').onclick = () => { if (confirm('Delete this entry?')) removeEntry(i); };
    card.querySelector('.vm_name_tr').style.display = entry.type === 'vmshell' ? 'table-row' : 'none';
    card.querySelector('.container_name_tr').style.display = entry.type === 'vmshell' ? 'table-row' : 'none';
    card.querySelector('.vm_name').innerText = entry.vmName || '';
    card.querySelector('.container_name').innerText = entry.containerName || '';
    if (entry.type !== 'crosh') {
      card.querySelector('.user_name_tr').style.display = 'table-row';
      card.querySelector('.user_name').innerText = entry.userName || '<default user>';
    }
    document.getElementById('entryList').appendChild(card);
  });
  await renderHistory();
  chrome.runtime.onMessage.addListener(message => { if (message?.action === 'historyUpdated') renderHistory(); });
};
