# fanqie-local-api

给 Legado / 阅读用的**番茄小说本地正文 API**。

原来的 gist 书源（v5.2）搜索、目录都正常，但正文指向的
`https://wanhoo.duckdns.org:10443/fanqie/api/content` 持续返回 HTTP 503，
所以阅读器里正文为空。这个项目用 `openfanqie` 的匿名设备直连番茄 App 接口、
在本机解密正文，并暴露一个和旧接口同形状的本地 HTTP 端点，
原书源只需替换正文 URL 主机即可。

## 2026-12-27 实测结论

| 候选 | 状态 | 说明 |
|---|---|---|
| 原 `wanhoo.duckdns.org:10443/fanqie/api/content` | ❌ | TCP 端口通，HTTP 持续 503（两次复现） |
| 官方 `fanqienovel.com/api/reader/chapter/content` | ❌ | `bookId/itemId` 与下划线参数都返回“页面无法访问” |
| 官方网页 `fanqienovel.com/reader/<itemId>` | ⚠️ 部分 | 页面 200，但正文是私有区字体加密；第 664 章等后段章节提示需 SVIP 登录 |
| 晴天 / 光遇聚合 `v1–v7.qingtian618.com/content` | ⚠️ 账号制 | 节点在线；`POST /content` 需要账号 token + 最新书源版本，`GET /content` 提示“您的书源版本过低”，不是匿名可直接填入的接口 |
| 大灰狼聚合（`*.czyl.cf`、`sy.langge.cf`） | ❌ | 旧域名无法解析 |
| `openfanqie`（npm，匿名设备 SDK） | ✅ | 实测《十日终焉》第 1 章 2410 字、第 664 章（网页需 SVIP）2128 字，均成功返回解密正文 |

结论：**没有找到匿名公开、可直接填 URL 的稳定正文 API**；可靠可用的是在本机跑
`openfanqie`，由本项目包装成 HTTP 接口。

## 目录

| 文件 | 用途 |
|---|---|
| `server.mjs` | 本地 HTTP 服务（默认监听 `0.0.0.0:5000`） |
| `start.cmd` | Windows 一键启动（优先用 DSH 自带的 Node） |
| `package.json` | 依赖声明（`openfanqie ^0.1.0`） |
| `book-source.local.json` | 阅读器与服务器同一台电脑时导入（`127.0.0.1:5000`） |
| `book-source.lan.json` | 手机 / 其他设备同一 Wi-Fi 时导入，由 `build-source.mjs` 按你的局域网 IP 生成（不入库） |
| `build-source.mjs` | 用新主机地址重新生成书源 |

## 使用

1. 安装依赖（首次）：`pnpm install`
2. 启动服务（二选一）：
   - 双击 `start.cmd`
   - 或在本目录执行 `node server.mjs`
3. 验证：浏览器打开 <http://127.0.0.1:5000/health>，应返回 `{"code":0,"status":"ok",...}`
4. 导入书源：
   - 阅读器在这台电脑上 → 导入 `book-source.local.json`
   - 手机在同一个 Wi-Fi → 先生成局域网书源再导入：
     ```bash
     node build-source.mjs http://<电脑局域网IP>:5000 book-source.lan.json
     ```
5. 电脑 IP 变了、或手机不在同一网段：用第 4 步的命令重新生成后重新导入：
   ```bash
   node build-source.mjs http://<电脑局域网IP>:5000
   ```
   换到另一台机器运行本项目时，先在本目录执行 `pnpm install`。

> 手机要访问电脑，Windows 防火墙需允许 Node.js 的 5000 端口入站；
> 服务默认绑定 `0.0.0.0`，仅在可信局域网内使用。

## 接口

```http
GET /fanqie/api/content?item_id=<itemId>&book_id=<bookId>
```

```json
{
  "code": 0,
  "msg": "success",
  "data": {
    "content": "<p>正文段落</p>",
    "title": "第1章 空屋",
    "item_id": "7173216089122439711",
    "book_id": "7143038691944959011"
  }
}
```

- 也接受驼峰参数 `itemId` / `bookId`，也支持同路径 `POST` 传 JSON。
- `GET /health` 为健康检查。
- 结果内存缓存 10 分钟，最多 300 章；同一章并发请求只触发一次上游请求。

## 可选配置

| 参数 | 环境变量 | 默认 | 说明 |
|---|---|---|---|
| `--host` | `FQ_HOST` | `0.0.0.0` | 监听地址，只给本机用可设为 `127.0.0.1` |
| `--port` | `FQ_PORT` | `5000` | 监听端口 |
| `--token` | `FQ_TOKEN` | 空 | 设置后请求需带 `&token=xxx` 或 `Authorization: Bearer xxx` |
| `--profile` | `FQ_PROFILE` | `data/device.json` | 匿名设备档案路径 |

## 注意

- 匿名设备档案保存在 `data/device.json`。若正文接口开始返回空响应，
  停掉服务、删除该文件后重启（重新注册设备）即可。
- `openfanqie` 依赖番茄官方 App 协议，上游随时可能改版或风控；
  失效时先更新依赖：`pnpm update openfanqie`。
- 本项目只做个人学习与自用，请遵守平台条款与版权要求，不要用于大规模抓取。
- 如果原 gist 的 `wanhoo` 正文接口恢复，原书源可直接继续使用，无需本项目。
