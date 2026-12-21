import { printLog, createOutputCapture, teeIo } from './shared/functions.js';
import * as terminal from './shared/terminal_api.js';
import { createHistoryEntry, saveHistoryEntry } from './shared/history.js';

const url_params  = new URLSearchParams(location.search),
      manifest    = chrome.runtime.getManifest(),
      bash_prompt = '\\e]0;Chrome AutoStart Extension Fork\\a\\e[1;34mdevshell> \\e[0m',
      hterm_ver   = lib.resource.getData('hterm/changelog/version'),
      hterm_date  = lib.resource.getData('hterm/changelog/date');


async function autostartEntries(io) {
  // read autostart entries from storage
  const localStorage = await chrome.storage.local.get([
    'autostartEntries',
    'showNotification',
    'autoClose'
  ]);
  const totalTimestamp = Date.now();
  let entries = Array.isArray(localStorage.autostartEntries) ? localStorage.autostartEntries : [];
  const requestedIndex = new URLSearchParams(location.search).get('entry');
  if (requestedIndex !== null) {
    const index = Number.parseInt(requestedIndex, 10);
    entries = Number.isInteger(index) && entries[index] ? [entries[index]] : [];
  } else {
    entries = entries.filter(entry => entry.status !== 'pause' && !entry.paused);
  }

  printLog(`${manifest.name} (version ${manifest.version})`, io);
  printLog(`Terminal: hterm ${hterm_ver} (${hterm_date})`, io);

  for (const entry of entries) {
    const entryTimestamp = Date.now();
    let terminal_id;
    let processType = entry.type === 'mshell' ? 'vmshell' : entry.type;

    if (entry.status === 'pause' || entry.paused) continue;

    // registro do histórico desta execução (status final será 'success' ou 'error')
    const historyRecord = createHistoryEntry(entry);
    const capture = createOutputCapture();
    const processIo = teeIo(io, capture);

    try {
      if (processType === 'vmshell') {
        // for VM, wrap commands with "bash -c" and pass them to vsh
        terminal_id = await terminal.spawnProcess(processType, {
          vmName: entry.vmName,
          containerName: entry.containerName,
          cmd: (entry.userName ? ['sudo', '-u', entry.userName] : [])
            .concat(['bash', '-c', entry.cmd])
        }, processIo);
      } else {
        // for crosh/dev_shell, "type" commands to terminal with chrome.terminalPrivate.sendInput()
        let text_to_inject = '\r# === start of command(s) === #\r';

        // replace newlines with carriage return as chrome.terminalPrivate does not work well with newlines
        if (processType === 'devshell') {
          processType = 'crosh';
          text_to_inject += `shell\r`; // enter bash shell
          text_to_inject += `set +o history\r`; // do not save commands to .bash_history

          // switch to specified user
          if (entry.userName) {
            text_to_inject += `exec sudo -u ${entry.userName} /bin/bash +o history\r`;
          }

          text_to_inject += `PS1="${bash_prompt}"\r\r`; // set prompt text
          text_to_inject += entry.cmd.replaceAll('\n', '\r'); // inject user specific commands
          text_to_inject += `\rexit\r`; // exit bash shell after completed
        } else {
          text_to_inject += entry.cmd.replaceAll('\n', '\r') + '\r';
        }

        // exit the shell once command completed
        text_to_inject += 'exit\r# === end of command(s) === #\r\r';
        terminal_id = await terminal.spawnProcess(processType, {}, processIo);

        printLog('Injecting commands...', io);
        chrome.terminalPrivate.sendInput(
          terminal_id,
          text_to_inject,
          () => printLog('Injection completed')
        );
      }

      // connect process's IO with hterm
      processIo.onVTKeystroke = input =>
        chrome.terminalPrivate.sendInput(terminal_id, input);

      await terminal.registerOutputListenerAndWait(terminal_id, processIo);

      chrome.terminalPrivate.closeTerminalProcess(terminal_id);
      printLog(
        `Completed in ${(Date.now() - entryTimestamp) / 1000} seconds`,
        io
      );
    } catch (error) {
      // registra a falha no histórico e propaga o erro como antes
      historyRecord.status = 'error';
      historyRecord.error = error?.message ?? String(error);
      historyRecord.finishedAt = Date.now();
      historyRecord.durationMs = historyRecord.finishedAt - historyRecord.startedAt;
      historyRecord.output = capture.getOutput();
      await saveHistoryEntry(historyRecord);
      throw error;
    }

    // sucesso
    historyRecord.status = 'success';
    historyRecord.finishedAt = Date.now();
    historyRecord.durationMs = historyRecord.finishedAt - historyRecord.startedAt;
    historyRecord.output = capture.getOutput();
    await saveHistoryEntry(historyRecord);
  }

  const elapsed = (Date.now() - totalTimestamp) / 1000;

  printLog('', io);
  printLog('========================================', io);
  printLog(`All tasks completed in ${elapsed} seconds`, io);
  printLog('========================================', io);
}


window.onload = async () => {
  // initialize hterm
  await lib.init();

  const term = new hterm.Terminal();

  // tema do terminal alinhado com a interface
  try {
    const isDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    term.prefs_.set('background-color', isDark ? 'rgb(11, 10, 16)' : 'rgb(23, 21, 31)');
    term.prefs_.set('foreground-color', 'rgb(232, 234, 242)');
    term.prefs_.set('cursor-color', 'rgb(139, 127, 245)');
    term.prefs_.set('font-family', 'ui-monospace, "SF Mono", "Cascadia Code", "Roboto Mono", Menlo, Consolas, monospace');
  } catch (_) {
    // mantém os padrões do hterm se alguma preferência não existir nesta versão
  }

  // attach hterm
  term.decorate(document.querySelector('#terminal'));
  term.installKeyboard();

  // useful for console
  window.autostartEntries = autostartEntries;
  window.terminal = term;

  term.onTerminalReady = async () => {
    const io = term.io.push();
    term.setCursorVisible(true);

    try {
      await autostartEntries(io);
    } catch (error) {
      const message = error?.message ?? String(error);

      printLog(`Erro: ${message}`, io);

      try {
        const swRegistration =
          await navigator.serviceWorker.getRegistration();

        if (swRegistration) {
          await swRegistration.showNotification('Erro no autostart', {
            tag: 'autostart-error',
            icon: '/img/icon.svg',
            body: message
          });
        }
      } catch (notificationError) {
        printLog(
          `Não foi possível exibir a notificação: ${
            notificationError?.message ?? notificationError
          }`,
          io
        );
      }
    }

    printLog('', io);
    printLog('Fechando janela em 1 segundo...', io, false);
    setTimeout(() => window.close(), 100);
  };
};
