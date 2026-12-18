import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, execFileSync } from 'node:child_process';

export const DEFAULT_CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.txt': 'text/plain; charset=utf-8',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function startStaticServer(rootDir) {
  const absRoot = path.resolve(rootDir);
  const server = http.createServer((req, res) => {
    try {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      let relPath = decodeURIComponent(reqUrl.pathname);
      if (relPath.endsWith('/') || relPath === '') relPath += 'index.html'; // 整合站：資料夾網址＝index.html（同 GitHub Pages）
      const cleaned = relPath.replace(/^\/+/, '');
      const fullPath = path.resolve(absRoot, cleaned);

      if (fullPath !== absRoot && !fullPath.startsWith(absRoot + path.sep)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }

      if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }

      const ext = path.extname(fullPath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      // 影片要支援 Range（同 GitHub Pages）：瀏覽器跳格、分段下載靠它
      const size = fs.statSync(fullPath).size, rg = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
      if (rg && (rg[1] || rg[2])) {
        let a = rg[1] ? +rg[1] : Math.max(0, size - +rg[2]), b = rg[1] && rg[2] ? Math.min(+rg[2], size - 1) : size - 1;
        if (a >= size || a > b) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); res.end(); return; }
        res.writeHead(206, { 'Content-Type': contentType, 'Cache-Control': 'no-store', 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${a}-${b}/${size}`, 'Content-Length': b - a + 1 });
        fs.createReadStream(fullPath, { start: a, end: b }).pipe(res);
        return;
      }
      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': 'no-store',
        'Accept-Ranges': 'bytes',
        'Content-Length': size,
      });
      fs.createReadStream(fullPath).pipe(res);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(String(err && err.message ? err.message : err));
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  return {
    server,
    port,
    baseUrl: `http://127.0.0.1:${port}`,
    async close() {
      try {
        server.closeAllConnections?.();
        await new Promise((resolve) => server.close(() => resolve()));
      } catch {
        // ignore close errors
      }
    },
  };
}

class CdpClient {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map(); // key -> Set<fn>
    this.closed = false;

    ws.addEventListener('message', (evt) => {
      let msg;
      try {
        msg = JSON.parse(typeof evt.data === 'string' ? evt.data : String(evt.data));
      } catch {
        return;
      }
      if (msg.id !== undefined) {
        const entry = this.pending.get(msg.id);
        if (entry) {
          this.pending.delete(msg.id);
          clearTimeout(entry.timer);
          if (msg.error) {
            entry.reject(new Error(`CDP ${entry.method} error: ${msg.error.message || JSON.stringify(msg.error)}`));
          } else {
            entry.resolve(msg.result || {});
          }
        }
      } else if (msg.method) {
        const key = msg.sessionId || '__browser__';
        const set = this.listeners.get(key);
        if (set) {
          for (const fn of set) {
            try {
              fn(msg.method, msg.params || {});
            } catch {
              // listener errors should not break dispatch
            }
          }
        }
      }
    });

    ws.addEventListener('close', () => {
      this.closed = true;
      for (const [, entry] of this.pending) {
        clearTimeout(entry.timer);
        entry.reject(new Error(`CDP WebSocket closed while waiting for ${entry.method}`));
      }
      this.pending.clear();
    });
  }

  onSession(sessionId, fn) {
    const key = sessionId || '__browser__';
    if (!this.listeners.has(key)) this.listeners.set(key, new Set());
    this.listeners.get(key).add(fn);
    return () => {
      const s = this.listeners.get(key);
      if (s) s.delete(fn);
    };
  }

  send(method, params = {}, sessionId = null, timeoutMs = 10000) {
    if (this.closed || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error(`CDP WebSocket not open for ${method}`));
    }
    const id = this.nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout (${timeoutMs}ms) on ${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer, method });
      try {
        this.ws.send(JSON.stringify(payload));
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err);
      }
    });
  }
}

const KEY_DEFS = {
  Escape: { key: 'Escape', code: 'Escape', keyCode: 27 },
  Enter: { key: 'Enter', code: 'Enter', keyCode: 13, text: '\r' },
  Space: { key: ' ', code: 'Space', keyCode: 32, text: ' ' },
  ' ': { key: ' ', code: 'Space', keyCode: 32, text: ' ' },
  Tab: { key: 'Tab', code: 'Tab', keyCode: 9 },
  ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
  ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
  ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
  Backspace: { key: 'Backspace', code: 'Backspace', keyCode: 8 },
};

export class PageSession {
  constructor(browser, client, browserContextId, targetId, sessionId) {
    this.browser = browser;
    this.client = client;
    this.browserContextId = browserContextId;
    this.targetId = targetId;
    this.sessionId = sessionId;
    this.topFrameId = null;
    this.disposed = false;
    this.requestMeta = new Map();
    this.loadWaiters = new Set();

    this.telemetry = {
      consoleErrors: [],
      exceptions: [],
      localHttpErrors: [],
      externalAnatomyEmbeds: [],
      networkRequests: [],
      dialogs: [],
    };

    this.unsubscribe = this.client.onSession(this.sessionId, (method, params) => {
      this._handleEvent(method, params);
    });
  }

  _handleEvent(method, params) {
    if (method === 'Page.loadEventFired') {
      for (const resolve of this.loadWaiters) resolve();
      this.loadWaiters.clear();
    } else if (method === 'Page.javascriptDialogOpening') {
      this.telemetry.dialogs.push({ type: params.type, message: params.message });
      this.client.send('Page.handleJavaScriptDialog', { accept: true }, this.sessionId).catch(() => {});
    } else if (method === 'Runtime.consoleAPICalled') {
      if (params.type === 'error') {
        const text = (params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        this.telemetry.consoleErrors.push({ text, timestamp: params.timestamp });
      }
    } else if (method === 'Runtime.exceptionThrown') {
      const det = params.exceptionDetails || {};
      const msg = det.exception?.description || det.text || 'Uncaught exception';
      this.telemetry.exceptions.push({
        text: msg,
        lineNumber: det.lineNumber,
        columnNumber: det.columnNumber,
      });
    } else if (method === 'Network.requestWillBeSent') {
      const url = params.request?.url || '';
      const type = params.type || 'Other';
      this.requestMeta.set(params.requestId, { url, type, frameId: params.frameId });
      const isExternal = /^https?:\/\//i.test(url) && !url.startsWith('http://127.0.0.1:');
      if (isExternal && (type === 'Image' || (type === 'Document' && params.frameId !== this.topFrameId))) {
        this.telemetry.externalAnatomyEmbeds.push({ url, type });
      }
    } else if (method === 'Network.responseReceived') {
      const url = params.response?.url || '';
      const status = params.response?.status || 0;
      const type = params.type || 'Other';
      this.telemetry.networkRequests.push({ url, type, status });
      if (url.startsWith('http://127.0.0.1:') && status >= 400) {
        let pathname = '';
        try { pathname = new URL(url).pathname; } catch {}
        if (pathname !== '/favicon.ico') {
          this.telemetry.localHttpErrors.push({ url, status, type });
        }
      }
    } else if (method === 'Network.loadingFailed') {
      const meta = this.requestMeta.get(params.requestId) || {};
      const url = meta.url || '';
      if (url.startsWith('http://127.0.0.1:') && !params.canceled) {
        this.telemetry.localHttpErrors.push({
          url,
          status: 0,
          type: meta.type || 'Unknown',
          errorText: params.errorText || 'loadingFailed',
        });
      }
    }
  }

  async init() {
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Network.enable');
    await this.send('DOM.enable');
    const tree = await this.send('Page.getFrameTree');
    this.topFrameId = tree.frameTree?.frame?.id || null;
  }

  send(method, params = {}, timeoutMs = 10000) {
    return this.client.send(method, params, this.sessionId, timeoutMs);
  }

  clearTelemetry() {
    this.telemetry.consoleErrors = [];
    this.telemetry.exceptions = [];
    this.telemetry.localHttpErrors = [];
    this.telemetry.externalAnatomyEmbeds = [];
    this.telemetry.networkRequests = [];
    this.telemetry.dialogs = [];
  }

  getTelemetry() {
    return {
      consoleErrors: [...this.telemetry.consoleErrors],
      exceptions: [...this.telemetry.exceptions],
      localHttpErrors: [...this.telemetry.localHttpErrors],
      externalAnatomyEmbeds: [...this.telemetry.externalAnatomyEmbeds],
      networkRequests: [...this.telemetry.networkRequests],
      dialogs: [...this.telemetry.dialogs],
    };
  }

  async setViewport(width, height, { mobile = false, hasTouch = false, deviceScaleFactor = 1 } = {}) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor,
      mobile: Boolean(mobile),
      screenWidth: width,
      screenHeight: height,
    });
    await this.send('Emulation.setTouchEmulationEnabled', {
      enabled: Boolean(hasTouch),
      maxTouchPoints: hasTouch ? 5 : 1,
    });
  }

  async goto(url, { waitUntilReadySelector = null, timeoutMs = 15000 } = {}) {
    const loadPromise = new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.loadWaiters.delete(resolve);
        resolve();
      }, timeoutMs);
      const wrapped = () => {
        clearTimeout(timer);
        resolve();
      };
      this.loadWaiters.add(wrapped);
    });

    const nav = await this.send('Page.navigate', { url }, timeoutMs);
    if (nav.errorText) {
      throw new Error(`Navigation failed for ${url}: ${nav.errorText}`);
    }
    await loadPromise;
    await this.waitFor(() => document.readyState === 'complete', timeoutMs);
    if (waitUntilReadySelector) {
      await this.waitForSelector(waitUntilReadySelector, timeoutMs);
    }
  }

  async reload({ waitUntilReadySelector = null, timeoutMs = 15000 } = {}) {
    const loadPromise = new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.loadWaiters.delete(resolve);
        resolve();
      }, timeoutMs);
      const wrapped = () => {
        clearTimeout(timer);
        resolve();
      };
      this.loadWaiters.add(wrapped);
    });

    await this.send('Page.reload', { ignoreCache: false }, timeoutMs);
    await loadPromise;
    await this.waitFor(() => document.readyState === 'complete', timeoutMs);
    if (waitUntilReadySelector) {
      await this.waitForSelector(waitUntilReadySelector, timeoutMs);
    }
  }

  async evalJs(expr, { awaitPromise = true, timeoutMs = 10000 } = {}) {
    const res = await this.send(
      'Runtime.evaluate',
      {
        expression: expr,
        returnByValue: true,
        awaitPromise,
      },
      timeoutMs
    );
    if (res.exceptionDetails) {
      const desc = res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'JS evaluation error';
      throw new Error(`Runtime.evaluate failed: ${desc}`);
    }
    return res.result ? res.result.value : undefined;
  }

  evalFn(fn, ...args) {
    const serializedArgs = args.map((a) => JSON.stringify(a)).join(',');
    return this.evalJs(`(${fn.toString()})(${serializedArgs})`);
  }

  async waitFor(fnOrExpr, timeoutMs = 5000, pollMs = 40) {
    const expr = typeof fnOrExpr === 'function' ? `Boolean((${fnOrExpr.toString()})())` : `Boolean(${fnOrExpr})`;
    const deadline = Date.now() + timeoutMs;
    let lastErr = null;
    while (Date.now() < deadline) {
      try {
        const ok = await this.evalJs(expr, { awaitPromise: true });
        if (ok) return true;
      } catch (err) {
        lastErr = err;
      }
      await sleep(pollMs);
    }
    throw new Error(`waitFor timed out after ${timeoutMs}ms${lastErr ? `: ${lastErr.message}` : ''}`);
  }

  async waitForSelector(selector, timeoutMs = 5000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const found = await this.evalFn((sel) => {
        const el = document.querySelector(sel);
        if (!el) return false;
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return cs.display !== 'none' && cs.visibility !== 'hidden' && (r.width > 0 || r.height > 0);
      }, selector);
      if (found) return true;
      await sleep(40);
    }
    throw new Error(`Selector not visible within ${timeoutMs}ms: ${selector}`);
  }

  async clickSelector(selector, { useTouch = false, waitMs = 1500 } = {}) {
    if (waitMs > 0) {
      try {
        await this.waitForSelector(selector, waitMs);
      } catch {
        // fall through to get exact rect diagnostic
      }
    }
    const info = await this.evalFn((sel) => {
      const el = document.querySelector(sel);
      if (!el) return { found: false };
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {
        found: true,
        visible: cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0,
        x: r.left + r.width / 2,
        y: r.top + r.height / 2,
        width: r.width,
        height: r.height,
      };
    }, selector);

    if (!info || !info.found) {
      throw new Error(`clickSelector: element not found: ${selector}`);
    }
    if (!info.visible) {
      throw new Error(`clickSelector: element not visible/zero-size: ${selector} (${info.width}x${info.height})`);
    }

    await this.clickPoint(info.x, info.y, { useTouch });
  }

  async clickPoint(x, y, { useTouch = false } = {}) {
    const px = Math.round(x * 100) / 100;
    const py = Math.round(y * 100) / 100;
    if (useTouch) {
      await this.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: px, y: py, radiusX: 4, radiusY: 4, force: 1, id: 1 }],
      });
      await this.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: [],
      });
    } else {
      await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: px, y: py });
      await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: px, y: py, button: 'left', clickCount: 1 });
      await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: px, y: py, button: 'left', clickCount: 1 });
    }
  }

  async pressKey(key) {
    const def = KEY_DEFS[key] || {
      key,
      code: key.length === 1 ? (/^[0-9]$/.test(key) ? `Digit${key}` : `Key${key.toUpperCase()}`) : key,
      keyCode: key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0,
      text: key.length === 1 ? key : undefined,
    };
    const base = {
      key: def.key,
      code: def.code,
      windowsVirtualKeyCode: def.keyCode,
      nativeVirtualKeyCode: def.keyCode,
    };
    await this.send('Input.dispatchKeyEvent', {
      ...base,
      type: def.text ? 'keyDown' : 'rawKeyDown',
      ...(def.text ? { text: def.text, unmodifiedText: def.text } : {}),
    });
    await this.send('Input.dispatchKeyEvent', { ...base, type: 'keyUp' });
  }

  async fillInput(selector, text) {
    await this.waitForSelector(selector, 1500).catch(() => {});
    const ok = await this.evalFn((sel, val) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      el.focus();
      el.value = val;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }, selector, text);
    if (!ok) throw new Error(`fillInput: element not found: ${selector}`);
  }

  async selectOption(selector, valueOrLabel) {
    await this.waitForSelector(selector, 1500).catch(() => {});
    const res = await this.evalFn((sel, target) => {
      const el = document.querySelector(sel);
      if (!el) return { ok: false, reason: 'not_found' };
      if (el.tagName !== 'SELECT') return { ok: false, reason: 'not_select' };
      const opt = Array.from(el.options).find(
        (o) => o.value === target || o.textContent.trim() === target || o.textContent.includes(target)
      );
      if (!opt) return { ok: false, reason: 'option_not_found' };
      el.value = opt.value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return { ok: true };
    }, selector, valueOrLabel);
    if (!res?.ok) throw new Error(`selectOption (${res?.reason || 'error'}): "${valueOrLabel}" on ${selector}`);
  }

  async setFileInputFiles(selector, files) {
    const doc = await this.send('DOM.getDocument', { depth: 1 });
    const q = await this.send('DOM.querySelector', {
      nodeId: doc.root.nodeId,
      selector,
    });
    if (!q.nodeId) throw new Error(`setFileInputFiles: selector not found: ${selector}`);
    await this.send('DOM.setFileInputFiles', {
      nodeId: q.nodeId,
      files,
    });
  }

  async captureScreenshot(outPath) {
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, Buffer.from(res.data, 'base64'));
  }

  async close() {
    if (this.disposed) return;
    this.disposed = true;
    this.unsubscribe?.();
    try {
      await this.browser.client.send('Target.disposeBrowserContext', {
        browserContextId: this.browserContextId,
      });
    } catch {
      // ignore if browser already closing
    }
  }
}

export async function launchChrome({ chromePath = process.env.CHROME_PATH || DEFAULT_CHROME_PATH } = {}) {
  if (!fs.existsSync(chromePath)) {
    throw new Error(`Chrome binary not found at: ${chromePath}`);
  }
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome_e2e_'));
  const args = [
    '--headless=new',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-networking',
    '--remote-debugging-port=0',
    ...(process.platform === 'linux' ? ['--no-sandbox'] : []), // 雲端容器以 root 執行時 Chrome 需要
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ];

  const proc = spawn(chromePath, args, {
    stdio: ['ignore', 'ignore', 'pipe'],
    windowsHide: true,
  });

  let stderrWsUrl = null;
  proc.stderr.on('data', (chunk) => {
    const m = chunk.toString('utf8').match(/DevTools listening on (ws:\/\/[^\s]+)/);
    if (m && !stderrWsUrl) stderrWsUrl = m[1];
  });

  let exitResolved = false;
  const exitPromise = new Promise((resolve) => {
    proc.once('exit', (code, signal) => {
      exitResolved = true;
      resolve({ code, signal });
    });
  });

  const activePortFile = path.join(userDataDir, 'DevToolsActivePort');
  const deadline = Date.now() + 12000;
  let wsUrl = null;

  while (Date.now() < deadline) {
    if (exitResolved) {
      throw new Error('Chrome exited unexpectedly during startup');
    }
    if (fs.existsSync(activePortFile)) {
      try {
        const lines = fs.readFileSync(activePortFile, 'utf8').trim().split(/\r?\n/);
        if (lines.length >= 2 && /^\d+$/.test(lines[0])) {
          wsUrl = `ws://127.0.0.1:${lines[0]}${lines[1].trim()}`;
          break;
        }
      } catch {
        // file still being written
      }
    }
    if (stderrWsUrl) {
      wsUrl = stderrWsUrl;
      break;
    }
    await sleep(40);
  }

  if (!wsUrl) {
    await cleanupProcAndDir(proc, exitPromise, () => exitResolved, userDataDir, null);
    throw new Error('Timed out waiting for Chrome DevToolsActivePort / WebSocket URL');
  }

  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('WebSocket connect timeout')), 10000);
    ws.addEventListener('open', () => {
      clearTimeout(timer);
      resolve();
    });
    ws.addEventListener('error', (err) => {
      clearTimeout(timer);
      reject(new Error(`WebSocket connect error: ${err?.message || 'unknown'}`));
    });
  });

  const client = new CdpClient(ws);
  let closed = false;

  const browser = {
    pid: proc.pid,
    userDataDir,
    wsUrl,
    client,
    // tourSeen（預設 true）：單元頁的首次使用導覽（runtime/tour.js）當成已看過，免得自動跳出來擋住其他測試。
    // 做法是在每份文件載入前包一層 localStorage.getItem：還沒有 hub_tour 紀錄時回傳「全部看過」，不真的寫入（清除紀錄、比對 localStorage 鍵的測試不受影響）。
    // 導覽自己的測試用 newPage({ tourSeen: false }) 關掉
    async newPage({ tourSeen = true } = {}) {
      const ctx = await client.send('Target.createBrowserContext', {});
      const tgt = await client.send('Target.createTarget', {
        url: 'about:blank',
        browserContextId: ctx.browserContextId,
      });
      const att = await client.send('Target.attachToTarget', {
        targetId: tgt.targetId,
        flatten: true,
      });
      const session = new PageSession(browser, client, ctx.browserContextId, tgt.targetId, att.sessionId);
      await session.init();
      if (tourSeen) {
        await session.send('Page.addScriptToEvaluateOnNewDocument', {
          source: `(() => { try {
            const get = Storage.prototype.getItem, seen = JSON.stringify({ v: 1, base: 1, units: { bone: 1, repro: 1, avian: 1, neuro: 1, muscle: 1 } });
            Storage.prototype.getItem = function (k) { const v = get.call(this, k); return v == null && this === window.localStorage && /^(Preview_)?hub_tour$/.test(String(k)) ? seen : v; };
          } catch (e) {} })();`,
        });
      }
      return session;
    },
    async close() {
      if (closed) return;
      closed = true;
      if (!client.closed && ws.readyState === WebSocket.OPEN) {
        try {
          await client.send('Browser.close', {}, null, 4000);
        } catch {
          // proceed to exit wait / fallback kill
        }
      }
      await cleanupProcAndDir(proc, exitPromise, () => exitResolved, userDataDir, ws);
    },
  };

  return browser;
}

async function cleanupProcAndDir(proc, exitPromise, isExited, userDataDir, ws) {
  if (!isExited()) {
    await Promise.race([exitPromise, sleep(3000)]);
  }
  if (!isExited() && proc.pid) {
    try {
      execFileSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
    } catch {
      // process may already have exited
    }
    await Promise.race([exitPromise, sleep(1500)]);
  }
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
    try {
      ws.close();
    } catch {
      // ignore
    }
  }
  for (let i = 0; i < 15; i++) {
    try {
      if (fs.existsSync(userDataDir)) {
        fs.rmSync(userDataDir, { recursive: true, force: true });
      }
      if (!fs.existsSync(userDataDir)) break;
    } catch {
      await sleep(150);
    }
  }
}
