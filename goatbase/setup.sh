#!/usr/bin/env bash
set -euo pipefail

# 一键下载并初始化 GoatBase（SQLite 单文件模式）
OS="$(uname -s | tr '[:upper:]' '[:lower:]')"
ARCH="$(uname -m)"

case "$ARCH" in
  x86_64|amd64) ARCH="amd64" ;;
  arm64|aarch64) ARCH="arm64" ;;
  *) echo "不支持的 CPU 架构: $ARCH"; exit 1 ;;
esac

mkdir -p ./goatbase-bin
cd ./goatbase-bin

if [ ! -f ./goatbase ]; then
  echo "正在下载 GoatBase (${OS}_${ARCH})..."
  curl -fsSL "https://github.com/boracomet/goatbase/releases/latest/download/goatbase_${OS}_${ARCH}.tar.gz" | tar xz
fi

if [ ! -f ./.env ]; then
  echo "正在初始化 GoatBase 环境与密钥..."
  ./goatbase init
fi

echo ""
echo "初始化完成！请按以下步骤启动："
echo "1. 启动 GoatBase: cd goatbase-bin && ./goatbase"
echo "2. 打开 GoatBase Studio SQL Editor 执行 ../goatbase/schema.sqlite.sql"
echo "3. 将 GOATBASE_URL 与 GOATBASE_SERVICE_ROLE_KEY 填入项目根目录 .env"
echo "4. 运行 npm run dev 启动多维表格全栈服务"
