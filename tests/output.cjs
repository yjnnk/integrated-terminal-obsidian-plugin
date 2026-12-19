const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const mod = {};
new Function('exports', ts.transpile(fs.readFileSync('src/output.ts', 'utf8'), {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020
}))(mod);

// Exercise the real xterm parser without opening a browser renderer.
global.window = global.self = global;
global.document = {createElement: () => ({getContext: () => null})};
const { Terminal } = require('xterm');

async function run(batched, chunk, count) {
  const term = new Terminal({scrollback: 5000});
  let paused = false, send, writes = 0, outstanding = 0, peak = 0;
  let wake;
  const source = {
    onData(fn) { send = fn; return {dispose() { send = null; }}; },
    pause() { paused = true; },
    resume() { paused = false; wake?.(); }
  };
  const sink = {
    write(data, done) {
      writes++;
      term.write(data, () => {
        outstanding -= data.length;
        done?.();
        if (!outstanding) wake?.();
      });
    }
  };
  const connection = batched ? mod.connectOutput(source, sink) : source.onData(data => {
    writes++;
    if (writes < count) term.write(data);
    else term.write(data, () => { outstanding = 0; wake?.(); });
  });
  const start = performance.now();
  for (let i = 0; i < count; i++) {
    if (paused) await new Promise(resolve => wake = resolve);
    outstanding += chunk.length;
    peak = Math.max(peak, outstanding);
    send(chunk);
    if (!i) assert.equal(writes, 1);
  }
  if (outstanding) await new Promise(resolve => wake = resolve);
  const ms = performance.now() - start;
  const buf = term.buffer.active;
  const screen = Array.from({length: buf.length}, (_, i) => buf.getLine(i).translateToString(true));
  connection.dispose();
  term.dispose();
  return {ms, writes, peak, screen};
}

(async () => {
  for (const size of [16, 4096]) {
    const chunk = '12345678901234\r\n'.repeat(size / 16);
    const times = [[], []];
    for (let i = 0; i < 6; i++) {
      const results = [];
      for (const mode of [i % 2, 1 - i % 2]) {
        const result = results[mode] = await run(mode, chunk, 8388608 / size);
        if (i) times[mode].push(result.ms);
      }
      assert.deepEqual(results[0].screen, results[1].screen);
      assert.ok(results[1].peak <= 1064960);
      if (i === 5) console.table(results.map(({writes, peak}, mode) => ({
        size, batched: !!mode, writes, peak, medianMs: times[mode].sort((a,b) => a-b)[2]
      })));
    }
  }
  for (let i = 0; i < 6; i++) {
    const pair = [];
    for (const mode of [i % 2, 1 - i % 2]) pair[mode] = await realShell(mode);
    console.log("PTY before/after", pair);
  }
})().catch(err => { console.error(err); process.exitCode = 1; });

function realShell(batched) {
  const pty = require('@homebridge/node-pty-prebuilt-multiarch');
  const term = new Terminal({ scrollback: 5000 });
  const start = performance.now();
  const child = pty.spawn(process.execPath, ['-e',
    'process.stdout.write("12345678901234\\n".repeat(524288) + "END");'
  ]);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(Error("PTY timeout")); }, 15000);
    let writes = 0;
    let parsed = 0;
    const check = size => {
      parsed += size;
      if (parsed < 8388611) return;
      assert.equal(parsed, 8388611);
      const b = term.buffer.active;
      if (b.getLine(b.baseY + b.cursorY).translateToString(true) !== 'END') return;
      clearTimeout(timer);
      connection.dispose();
      term.dispose();
      resolve({ ms: performance.now() - start, writes });
    };
    const connection = batched ? mod.connectOutput(child, {
      write(data, done) {
        writes++;
        term.write(data, () => { done(); check(data.length); });
      }
    }) : child.onData(data => {
      writes++;
      term.write(data, () => check(data.length));
    });
  });
}
