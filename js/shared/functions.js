export function printLog(message, io = null, newline = true) {
  // printLog(): print to both browser console and hterm
  if (message instanceof Array) {
    message.forEach(m => {
      console.log('[Chrome-AutoStart-Extension-Fork]:', m);
      if (io) io.println('\x1b[0;93m' + '[Chrome-AutoStart-Extension-Fork]: ' + m + '\x1b[0m');
    });
  } else {
    console.log('[Chrome-AutoStart-Extension-Fork]:', message);
    if (io) {
      if (newline) {
        io.println('\x1b[0;93m' + '[Chrome-AutoStart-Extension-Fork]: ' + message + '\x1b[0m');
      } else {
        io.print('\x1b[0;93m' + '[Chrome-AutoStart-Extension-Fork]: ' + message + '\x1b[0m');
      }
    }
  }
}

// Creates an "io" that captures whatever the terminal would print (plain text,
// without ANSI escape sequences) so each run's output can be saved in history.
export function createOutputCapture(limit = 4000) {
  const chunks = [];
  let size = 0;

  function append(text) {
    if (!text) return;
    chunks.push(text);
    size += text.length;
    // drop the beginning once over the limit (keeps the tail of the log)
    while (size > limit && chunks.length > 0) {
      const excess = size - limit;
      if (chunks[0].length <= excess) {
        size -= chunks[0].length;
        chunks.shift();
      } else {
        chunks[0] = chunks[0].slice(excess);
        size -= excess;
      }
    }
  }

  const decoder = new TextDecoder('utf-8');

  return {
    println: text => append(String(text) + '\n'),
    print: text => append(String(text)),
    // hterm/terminalPrivate deliver process output as ArrayBuffer
    writeUTF8: data => append(data instanceof ArrayBuffer ? decoder.decode(data) : String(data)),
    getOutput: () => chunks.join('').replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').trim()
  };
}

// Forwards all IO to the real terminal (hterm) while capturing the displayed
// text in parallel, so it can be stored in the execution history.
export function teeIo(realIo, capture) {
  return {
    println: text => {
      capture.println(text);
      realIo.println(text);
    },
    print: text => {
      capture.print(text);
      realIo.print(text);
    },
    writeUTF8: data => {
      capture.writeUTF8(data);
      realIo.writeUTF8(data);
    },
    set onVTKeystroke(fn) {
      realIo.onVTKeystroke = fn;
    },
    get onVTKeystroke() {
      return realIo.onVTKeystroke;
    }
  };
}
