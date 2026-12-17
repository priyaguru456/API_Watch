#!/usr/bin/env sh
set -eu

# APIWatch Lightweight Host Agent Installer
# Usage:
#   APIWATCH_ENDPOINT=https://ingest.example.com APIWATCH_INGEST_KEY=ak_... sh install.sh

INSTALL_DIR="${INSTALL_DIR:-/opt/apiwatch-agent}"
ENV_DIR="/etc/apiwatch-agent"
SERVICE_FILE="/etc/systemd/system/apiwatch-agent.service"

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js 18+ is required to run apiwatch-agent." >&2
  exit 1
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [ "$NODE_MAJOR" -lt 18 ]; then
  echo "Error: Node.js 18+ is required (found $(node -v))." >&2
  exit 1
fi

mkdir -p "$INSTALL_DIR" "$ENV_DIR"
cp -R "$(dirname "$0")/src" "$INSTALL_DIR/"
cp "$(dirname "$0")/package.json" "$INSTALL_DIR/"

cat > "$ENV_DIR/agent.env" <<EOF
APIWATCH_ENDPOINT=${APIWATCH_ENDPOINT:-http://localhost:5001}
APIWATCH_INGEST_KEY=${APIWATCH_INGEST_KEY:-}
APIWATCH_ENV=${APIWATCH_ENV:-prod}
APIWATCH_INTERVAL_MS=${APIWATCH_INTERVAL_MS:-10000}
DOCKER_SOCKET_PATH=${DOCKER_SOCKET_PATH:-/var/run/docker.sock}
EOF
chmod 600 "$ENV_DIR/agent.env"

if command -v systemctl >/dev/null 2>&1; then
  cat > "$SERVICE_FILE" <<EOF
[Unit]
Description=APIWatch Lightweight Infrastructure Agent
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
EnvironmentFile=$ENV_DIR/agent.env
ExecStart=$(command -v node) $INSTALL_DIR/src/index.js
Restart=always
RestartSec=5
MemoryMax=128M
CPUQuota=10%
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  systemctl enable --now apiwatch-agent
  echo "apiwatch-agent installed and started via systemd."
else
  echo "Installed to $INSTALL_DIR. Start with: set -a && . $ENV_DIR/agent.env && node $INSTALL_DIR/src/index.js"
fi
