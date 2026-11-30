// 快速列出某一頁的 console 錯誤與例外。用法：node tests/smoke_errors.mjs [/path]
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchChrome } from './cdp_helper.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srv = await startStaticServer(ROOT), br = await launchChrome(), p = await br.newPage();
await p.setViewport(1440, 900);
await p.goto(srv.baseUrl + (process.argv[2] || '/'));
await new Promise((r) => setTimeout(r, 1500));
const t = p.getTelemetry();
console.log(JSON.stringify({ console: t.consoleErrors, exceptions: t.exceptions, http: t.localHttpErrors }, null, 1).slice(0, 3000));
await br.close(); srv.close();
