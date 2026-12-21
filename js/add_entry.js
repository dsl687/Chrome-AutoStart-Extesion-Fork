const urlParams = new URLSearchParams(location.search);
const cancelBtn = document.getElementById('cancelBtn');
const saveBtn = document.getElementById('saveBtn');
const cmdBox = document.getElementById('cmdBox');
const cmdBoxPrompt = document.getElementById('cmdBox_prompt');
const optionsFieldset = document.getElementById('options_fieldset');
const userName = document.getElementById('userName');
const crosvmFieldset = document.getElementById('crosvm_fieldset');
const vmName = document.getElementById('vmName');
const containerName = document.getElementById('containerName');
const taskName = document.getElementById('taskName');
const taskDescription = document.getElementById('taskDescription');

const timestamp = date => {
  const pad = value => String(value).padStart(2, '0');
  return `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${String(date.getFullYear()).slice(-2)}_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
};

function normalizeEntry(entry, imported = false) {
  return {
    ...entry,
    name: String(entry.name || 'Unnamed task').trim(),
    type: ({ mshell: 'vmshell', crosh: 'crosh', devshell: 'devshell', vmshell: 'vmshell' })[entry.type] || 'crosh',
    userName: entry.run_as_user === 'none' ? null : (entry.run_as_user ?? entry.userName ?? null),
    vmName: entry.vm_name === 'none' ? null : (entry.vm_name ?? entry.vmName ?? null),
    containerName: entry.container_name === 'none' ? null : (entry.container_name ?? entry.containerName ?? null),
    cmd: entry.commands === 'none' ? '' : String(entry.commands ?? entry.cmd ?? ''),
    description: entry.description || '',
    status: entry.status === 'pause' || entry.paused ? 'pause' : 'normal',
    createdAt: entry.create_at ?? entry.createdAt ?? timestamp(new Date()),
    modifiedAt: entry.modified_at ?? entry.modifiedAt ?? null,
    exported: imported || Boolean(entry.exported)
  };
}

async function saveTasks(entries) {
  await chrome.storage.local.set({ autostartEntries: entries.map(normalizeEntry) });
}

for (const radio of document.querySelectorAll('input[name="autostart_type"]')) {
  radio.onchange = () => {
    cmdBoxPrompt.innerText = radio.checked && radio.value === 'crosh' ? 'Commands' : 'Commands (Bash syntax supported)';
    vmName.value = vmName.value || 'termina';
    containerName.value = containerName.value || 'penguin';
    const isVm = radio.checked && radio.value === 'vmshell';
    crosvmFieldset.classList.toggle('disabled_fieldset', !isVm);
    vmName.disabled = containerName.disabled = !isVm;
    const supportsUser = radio.checked && radio.value !== 'crosh';
    optionsFieldset.classList.toggle('disabled_fieldset', !supportsUser);
    userName.disabled = !supportsUser;
  };
}

cancelBtn.onclick = () => window.close();
saveBtn.onclick = async () => {
  const { autostartEntries = [] } = await chrome.storage.local.get('autostartEntries');
  const type = document.querySelector('input[name="autostart_type"]:checked')?.value || 'crosh';
  const existingIndex = Number.parseInt(urlParams.get('entry'), 10);
  const previous = urlParams.get('edit') === '1' ? normalizeEntry(autostartEntries[existingIndex] || {}) : {};
  const now = timestamp(new Date());
  const entry = normalizeEntry({
    ...previous,
    name: taskName.value.trim() || 'Unnamed task',
    description: taskDescription.value.trim(),
    type,
    userName: userName.value.trim() || null,
    vmName: type === 'vmshell' ? vmName.value.trim() || null : null,
    containerName: type === 'vmshell' ? containerName.value.trim() || null : null,
    cmd: cmdBox.value,
    status: previous.status || 'normal',
    createdAt: previous.createdAt || now,
    modifiedAt: urlParams.get('edit') === '1' ? now : null,
    exported: previous.exported || false
  });
  if (urlParams.get('edit') === '1' && Number.isInteger(existingIndex)) autostartEntries[existingIndex] = entry;
  else autostartEntries.push(entry);
  await saveTasks(autostartEntries);
  window.close();
};

window.onload = async () => {
  if (urlParams.get('edit') !== '1') return;
  const { autostartEntries = [] } = await chrome.storage.local.get('autostartEntries');
  const entry = normalizeEntry(autostartEntries[Number.parseInt(urlParams.get('entry'), 10)] || {});
  document.title = 'Edit existing entry';
  document.querySelector(`#${entry.type}`)?.click();
  document.getElementById(entry.type).checked = true;
  taskName.value = entry.name;
  taskDescription.value = entry.description;
  userName.value = entry.userName || '';
  cmdBox.value = entry.cmd;
  document.getElementById(entry.type).onchange();
  if (entry.type === 'vmshell') {
    vmName.value = entry.vmName || 'termina';
    containerName.value = entry.containerName || 'penguin';
  }
};
