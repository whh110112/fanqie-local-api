// Rebuild a Legado book source from the upstream gist, pointing the chapter
// URL at the local API.
// Usage: node build-source.mjs [http://<host>:5000] [output-file]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GIST_RAW =
  'https://gist.githubusercontent.com/whh110112/51a24e612a787770b10a58364c503a85/raw/book-source.json';

const base = String(process.argv[2] || 'http://127.0.0.1:5000').replace(/\/+$/, '');
const response = await fetch(GIST_RAW);
if (!response.ok) throw new Error(`fetch gist failed: HTTP ${response.status}`);
const sources = await response.json();
const source = sources[0];

source.bookSourceName = '番茄小说 API v5.2（本地正文修复）';
source.bookSourceUrl = base;
source.bookSourceComment =
  '2026-12-27 正文改为本机/局域网 fanqie-local-api：openfanqie 匿名设备直连番茄 App 接口并本地解密。' +
  '先在电脑运行 fanqie-local-api；手机阅读请把 127.0.0.1 换成电脑局域网 IP，并让书源与该地址一致。' +
  '搜索与目录仍走原来的官方接口。';

// Keep the exact rule shape from the upstream gist, only swap the content host.
source.ruleToc.chapterUrl =
  "$.itemId'" + base + "/fanqie/api/content?item_id=' + result + '&book_id=' + String(baseUrl).match(/[?&]bookId=(\\d+)/)[1]";

const outFile = path.resolve(__dirname, process.argv[3] || 'book-source.local.json');
fs.writeFileSync(outFile, JSON.stringify(sources, null, 2) + '\n', 'utf8');
console.log(`wrote ${path.basename(outFile)} (base=${base})`);

const ips = [];
for (const [name, list] of Object.entries(os.networkInterfaces())) {
  for (const item of list || []) {
    if (item.family === 'IPv4' && !item.internal) ips.push(`${name} ${item.address}`);
  }
}
console.log('LAN IPv4: ' + (ips.join('; ') || 'none'));
