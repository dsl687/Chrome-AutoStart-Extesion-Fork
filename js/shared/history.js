// Autostart execution history.
// Keeps the most recent runs in local storage (chrome.storage.local ->
// autostartHistory), limited to HISTORY_LIMIT (100) records, newest first.

export const HISTORY_LIMIT = 100;
export const HISTORY_KEY = 'autostartHistory';

// characters kept per record so chrome.storage.local stays small and the
// history window stays fast
const MAX_OUTPUT_LENGTH = 4000;
const MAX_ERROR_LENGTH = 1000;

export const TYPE_LABELS = {
  crosh: 'ChromeOS shell (crosh)',
  vmshell: 'ChromeOS VM (crosvm)',
  devshell: 'Developer mode shell'
};

export function createHistoryEntry(entry) {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    startedAt: Date.now(),
    finishedAt: null,
    durationMs: null,
    type: entry.type,
    userName: entry.userName || null,
    vmName: entry.type === 'vmshell' ? entry.vmName : null,
    containerName: entry.type === 'vmshell' ? entry.containerName : null,
    cmd: entry.cmd,
    status: 'running',
    error: null,
    output: ''
  };
}

function trimOutput(text) {
  if (!text) return '';
  if (text.length <= MAX_OUTPUT_LENGTH) return text;
  return '…' + text.slice(text.length - MAX_OUTPUT_LENGTH);
}

function normalizeEntry(record) {
  return {
    id: String(record.id ?? `${record.startedAt ?? Date.now()}-${Math.random().toString(36).slice(2, 8)}`),
    startedAt: Number(record.startedAt) || Date.now(),
    finishedAt: record.finishedAt != null ? Number(record.finishedAt) : null,
    durationMs: record.durationMs != null ? Number(record.durationMs) : null,
    type: record.type ?? 'crosh',
    userName: record.userName ?? null,
    vmName: record.vmName ?? null,
    containerName: record.containerName ?? null,
    cmd: typeof record.cmd === 'string' ? record.cmd : '',
    status: ['running', 'success', 'error'].includes(record.status) ? record.status : 'success',
    error: record.error ? String(record.error).slice(0, MAX_ERROR_LENGTH) : null,
    output: trimOutput(record.output)
  };
}

export async function getHistory() {
  try {
    const data = await chrome.storage.local.get([HISTORY_KEY]);
    const list = Array.isArray(data[HISTORY_KEY]) ? data[HISTORY_KEY] : [];
    return list.map(normalizeEntry).slice(0, HISTORY_LIMIT);
  } catch (error) {
    console.error('[Chrome-AutoStart-Extension-Fork]: Failed to read history:', error);
    return [];
  }
}

// Stores the record at the top of the history (newest first), keeping only the
// last HISTORY_LIMIT entries.
export async function saveHistoryEntry(record) {
  try {
    const normalized = normalizeEntry(record);
    const current = await getHistory();
    const filtered = current.filter(item => item.id !== normalized.id);
    const updated = [normalized].concat(filtered).slice(0, HISTORY_LIMIT);

    await chrome.storage.local.set({ [HISTORY_KEY]: updated });

    // notify open windows (history, options, entry list) right away
    chrome.runtime.sendMessage({ action: 'historyUpdated' }).catch(() => {});
    return updated;
  } catch (error) {
    console.error('[Chrome-AutoStart-Extension-Fork]: Failed to save history:', error);
    return null;
  }
}

export async function clearHistory() {
  try {
    await chrome.storage.local.set({ [HISTORY_KEY]: [] });
    chrome.runtime.sendMessage({ action: 'historyUpdated' }).catch(() => {});
  } catch (error) {
    console.error('[Chrome-AutoStart-Extension-Fork]: Failed to clear history:', error);
  }
}

export function formatDuration(ms) {
  if (ms == null || !Number.isFinite(ms)) return '—';
  if (ms < 1000) return `${Math.max(0, Math.round(ms))} ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(2)} s`;
  const minutes = Math.floor(ms / 60000);
  const seconds = (ms % 60000) / 1000;
  return `${minutes} min ${seconds.toFixed(1)} s`;
}

export function formatDateTime(timestamp) {
  if (!timestamp) return '—';
  const date = new Date(timestamp);
  const pad = n => String(n).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function formatTypeLabel(type) {
  return TYPE_LABELS[type] || type || 'Unknown';
}
