# 个人自部署指南

本项目是一款开箱即用、免登录的个人多维表格工具，支持本地 JSON 多库持久化，也支持接入 GoatBase（SQLite / PostgreSQL）和兼容 OpenAI 格式的模型服务（含本地 Ollama）。

## 方式一：Docker Compose 一键启动（推荐）

```bash
cp .env.example .env
# 按需修改 .env 中的 AI_BASE_URL / AI_MODEL / GOATBASE_URL 等配置
docker compose up -d --build
```

访问 `http://localhost:3000` 即可使用。所有数据保存在本地 `./data/` 目录：
- `./data/bases/*.json`：多维表格数据（多库）
- `./data/uploads/*`：本地上传的图片与文档附件

## 方式二：本地 Node.js 运行

```bash
npm install
npm run build
npm run start
```

开发模式运行：
```bash
npm run dev
```

## 接入本地 Ollama（可选）

在 `.env` 中配置：

```env
AI_BASE_URL=http://127.0.0.1:11434/v1
AI_MODEL=qwen2.5:7b
AI_API_KEY=
```

Docker 部署时，将 `127.0.0.1` 替换为 `http://host.docker.internal:11434/v1`。
启动后可在右上角 **数据 / CSV → 后端与 AI → 测试连通性** 验证模型是否可用。

## 挂载到 GoatBase 子路径（如 `/bitable/`）

如果希望和原 GoatBase 界面共存，不混用前端路由：

```env
VITE_BASE_PATH=/bitable/
APP_BASE_PATH=/bitable
GOATBASE_URL=http://localhost:8000
GOATBASE_SERVICE_ROLE_KEY=你的密钥
```

重新构建并启动后，可通过 `http://你的域名/bitable/` 访问多维表格。

## 独立表单链接

在任意「表单收集」视图中点击 **复制独立表单链接**（形如 `?form=<viewId>`），即可分享或单独打开无侧边栏的收集表单，提交结果会自动写入对应数据表并触发关联自动化规则。
