# GoatBase 后端集成与仓库合并说明

本项目已完成与 **GoatBase**（`https://github.com/boracomet/goatbase` `v0.1.0`）的真实联调验证，采用服务端 `@supabase/supabase-js` 代理模式直连 GoatBase 的 `/rest/v1/*` 接口，支持 SQLite 与 PostgreSQL 双模式。

## 1. 本地运行与数据库初始化（SQLite 单文件模式）

```bash
# 下载并初始化 GoatBase 二进制文件
sh goatbase/setup.sh

# 启动 GoatBase（默认监听 http://127.0.0.1:8000）
./goatbase-bin/goatbase -env goatbase-bin/.env

# 应用建表脚本（已实测兼容 GoatBase SQLite 模式，不含受限 PRAGMA）
cat goatbase/schema.sqlite.sql | ./goatbase-bin/goatbase sql
```

> 如使用 PostgreSQL 模式，请改用 `goatbase/schema.postgres.sql` 并在环境变量中设置 `GOATBASE_DB=postgres`。

## 2. 服务端环境变量

在项目根目录 `.env` 或部署平台 Secrets 面板配置（密钥仅在 Express 服务端读取，不会暴露到浏览器）：

```env
GOATBASE_URL="http://127.0.0.1:8000"
GOATBASE_SERVICE_ROLE_KEY="<SERVICE_ROLE_KEY 或 GOATBASE_SECRET_KEY>"
GOATBASE_DB="sqlite"
```

未配置上述环境变量时，后端会自动回退至内置本地持久化存储 `data/bitable-store.json`。

## 3. 合并到你的 GoatBase Fork 仓库（独立路径，不污染原前端）

GoatBase 原生控制台前端位于 `web/`（Go `embed.FS` 打包），路由统一由 `internal/gateway/gateway.go`（Gin）分发。推荐目录与挂载方式如下：

```text
your-goatbase-fork/
├── cmd/
├── internal/
│   └── gateway/gateway.go    # 新增 /bitable 与 /bitable/api 路由挂载
├── web/                      # 原 GoatBase Studio 控制台，完全保持不动
└── apps/
    └── bitable/              # 本项目完整源码与构建产物 dist/
```

1. **构建隔离**：在 `apps/bitable/vite.config.ts` 中配置 `base: '/bitable/'`，执行 `npm run build` 输出到 `apps/bitable/dist/`。
2. **路由挂载**：在 `internal/gateway/gateway.go` 中于 `r.NoRoute(g.dashboard, ...)` 之前注册：
   - `/bitable/*path`：静态托管 `apps/bitable/dist/`（SPA fallback 返回 `index.html`）
   - `/bitable/api/*path`（或直接反向代理到本项目的 `server.ts` Express 服务）：转发多维表格 API 请求到 GoatBase `/rest/v1/*`
3. **效果**：访问 `/` 仍是原版 GoatBase Studio 控制台，访问 `/bitable/` 则是本项目的飞书风格多维表格，两者前端构建、样式与路由完全隔离。
