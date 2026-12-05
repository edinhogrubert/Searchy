#!/usr/bin/env bash
# ==============================================================================
# 🚀 SEARCHY - DEPLOY ÚNICO ASSISTIDO & IDEMPOTENTE (UBUNTU 24.04 / ORACLE VM)
# ==============================================================================
# Verifica o que já existe na VM e executa APENAS o que falta:
#  1. Sistema base + Swap 2 GB (para VM.Standard.E2.1.Micro 1 GB RAM)
#  2. Docker Engine + Docker Compose
#  3. Código do projeto (pasta atual, git pull ou git clone assistido)
#  4. Configuração .env (com sugestões de domínio/pasta, zero senha padrão)
#  5. Firewall persistente Ubuntu/Oracle (portas 22, 80, 443 + 3000 opcional)
#  6. Container searchy-app (build otimizado + health check /api/v1/health)
#  7. DuckDNS + Caddy Server (proxy reverso com HTTPS Let's Encrypt automático)
#  8. Cron diário do backup.sh (retenção de 7 dias)
# ==============================================================================

set -Eeuo pipefail

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
NC='\033[0m'

log_info() { echo -e "${BLUE}[INFO]${NC} $1"; }
log_ok()   { echo -e "${GREEN}[OK]${NC}   $1"; }
log_skip() { echo -e "${CYAN}[SKIP]${NC} $1"; }
log_warn() { echo -e "${YELLOW}[WARN]${NC} $1"; }
log_err()  { echo -e "${RED}[ERR]${NC}  $1"; }

trap 'log_err "Falha inesperada na linha $LINENO (código $?). Corrija e rode o script novamente: ele retomará pulando o que já está pronto."' ERR

# Garante root / sudo
if [ "$EUID" -ne 0 ]; then
  log_err "Execute com sudo: sudo bash deploy.sh"
  exit 1
fi

TARGET_USER="${SUDO_USER:-ubuntu}"
if ! id "$TARGET_USER" &>/dev/null; then
  TARGET_USER="root"
fi

# Leitura interativa segura mesmo quando executado após download
prompt_text() {
  local prompt_msg="$1"
  local default_val="${2:-}"
  local reply=""
  if [ -n "$default_val" ]; then
    read -r -p "${prompt_msg} [${default_val}]: " reply </dev/tty || true
    echo "${reply:-$default_val}"
  else
    read -r -p "${prompt_msg}: " reply </dev/tty || true
    echo "$reply"
  fi
}

prompt_secret() {
  local prompt_msg="$1"
  local reply=""
  read -r -s -p "${prompt_msg}: " reply </dev/tty || true
  echo "" >/dev/tty
  echo "$reply"
}

prompt_yes_no() {
  local prompt_msg="$1"
  local default_yn="${2:-S}"
  local reply=""
  if [ "$default_yn" = "S" ]; then
    read -r -p "${prompt_msg} [S/n]: " reply </dev/tty || true
    reply="${reply:-S}"
  else
    read -r -p "${prompt_msg} [s/N]: " reply </dev/tty || true
    reply="${reply:-N}"
  fi
  case "$reply" in
    [SsYy]*) return 0 ;;
    *) return 1 ;;
  esac
}

get_env_value() {
  local env_file="$1"
  local key="$2"
  if [ ! -f "$env_file" ]; then
    return 0
  fi
  local line
  line=$(grep -E "^${key}=" "$env_file" | tail -n 1 || true)
  local val="${line#*=}"
  # Remove aspas externas opcionais
  val="${val%\"}"
  val="${val#\"}"
  val="${val%\'}"
  val="${val#\'}"
  printf '%s' "$val"
}

clear || true
echo "===================================================================="
echo "     SEARCHY — DEPLOY ASSISTIDO ÚNICO (VM ORACLE / UBUNTU 24.04)    "
echo "===================================================================="
echo "Este script verifica o que já existe e instala/ajusta apenas o que"
echo "falta, preservando banco de dados (data/), fotos (uploads/) e .env."
echo ""

PUBLIC_IP=$(curl -s --max-time 4 https://api.ipify.org || curl -s --max-time 4 https://icanhazip.com || echo "")
log_info "IP Público detectado na VM: ${PUBLIC_IP:-não detectado}"
echo ""

# ==============================================================================
# 1. SISTEMA BASE & SWAP 2 GB
# ==============================================================================
log_info "=== [1/8] Verificando dependências do sistema e Swap ==="

MISSING_PKGS=()
for pkg in curl git jq ca-certificates unzip; do
  if ! dpkg -s "$pkg" &>/dev/null; then
    MISSING_PKGS+=("$pkg")
  fi
done

if [ ${#MISSING_PKGS[@]} -gt 0 ]; then
  log_info "Instalando pacotes faltantes: ${MISSING_PKGS[*]}..."
  apt-get update -y
  apt-get install -y "${MISSING_PKGS[@]}"
  log_ok "Pacotes base instalados."
else
  log_skip "Pacotes base já instalados (curl, git, jq, ca-certificates, unzip)."
fi

if [ "$(swapon --show | wc -l)" -gt 0 ]; then
  log_skip "Swap já está ativo ($(swapon --show --noheadings | awk '{print $3}' | head -n 1))."
elif [ -f /swapfile ]; then
  chmod 600 /swapfile
  swapon /swapfile
  log_ok "Swapfile existente reativado."
else
  log_info "Criando Swap de 2 GB (essencial para build Docker em 1 GB RAM)..."
  fallocate -l 2G /swapfile 2>/dev/null || dd if=/dev/zero of=/swapfile bs=1M count=2048 status=progress
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  if ! grep -q "^/swapfile " /etc/fstab; then
    echo '/swapfile none swap sw 0 0' >> /etc/fstab
  fi
  log_ok "Swap de 2 GB criado e ativado."
fi

# ==============================================================================
# 2. DOCKER & DOCKER COMPOSE
# ==============================================================================
echo ""
log_info "=== [2/8] Verificando Docker & Docker Compose ==="

if command -v docker &>/dev/null && docker compose version &>/dev/null; then
  log_skip "Docker e Docker Compose já instalados ($(docker --version | cut -d',' -f1))."
else
  if ! command -v docker &>/dev/null; then
    log_info "Instalando Docker Engine..."
    curl -fsSL https://get.docker.com -o /tmp/get-docker.sh
    sh /tmp/get-docker.sh
    rm -f /tmp/get-docker.sh
  fi
  if ! docker compose version &>/dev/null; then
    apt-get update -y
    apt-get install -y docker-compose-plugin
  fi
  systemctl enable --now docker
  log_ok "Docker instalado e iniciado."
fi

if [ "$TARGET_USER" != "root" ] && ! id -nG "$TARGET_USER" | grep -qw docker; then
  usermod -aG docker "$TARGET_USER" || true
  log_ok "Usuário '$TARGET_USER' adicionado ao grupo docker."
fi

# ==============================================================================
# 3. DIRETÓRIO DO PROJETO & CÓDIGO (PASTA ATUAL OU GIT CLONE)
# ==============================================================================
echo ""
log_info "=== [3/8] Verificando pasta e código da Searchy ==="

CURRENT_DIR="$(pwd)"
if [ -f "$CURRENT_DIR/package.json" ] && [ -f "$CURRENT_DIR/Dockerfile" ] && [ -f "$CURRENT_DIR/docker-compose.yml" ]; then
  SUGGESTED_DIR="$CURRENT_DIR"
else
  SUGGESTED_DIR="/opt/searchy"
fi

INSTALL_DIR=$(prompt_text "Pasta onde a Searchy ficará instalada" "$SUGGESTED_DIR")
mkdir -p "$INSTALL_DIR"

if [ -f "$INSTALL_DIR/package.json" ] && [ -f "$INSTALL_DIR/Dockerfile" ] && [ -f "$INSTALL_DIR/docker-compose.yml" ]; then
  log_ok "Código da Searchy já presente em $INSTALL_DIR."
  if [ -d "$INSTALL_DIR/.git" ]; then
    cd "$INSTALL_DIR"
    git config --global --add safe.directory "$INSTALL_DIR" || true
    if prompt_yes_no "Repositório Git detectado. Deseja atualizar com git pull agora?" "S"; then
      git fetch origin --tags || true
      git pull --ff-only origin main || git pull --ff-only origin master || log_warn "Pull automático falhou; mantendo arquivos locais."
    else
      log_skip "Mantendo versão atual dos arquivos em $INSTALL_DIR."
    fi
  fi
else
  log_warn "Arquivos da Searchy ainda não encontrados em $INSTALL_DIR."
  REPO_URL=$(prompt_text "URL do repositório Git para clonar" "https://github.com/edinhogrubert/searchy.git")
  if [ -d "$INSTALL_DIR" ] && [ -z "$(ls -A "$INSTALL_DIR")" ]; then
    git clone "$REPO_URL" "$INSTALL_DIR"
  else
    TEMP_CLONE=$(mktemp -d)
    git clone "$REPO_URL" "$TEMP_CLONE"
    cp -rn "$TEMP_CLONE"/. "$INSTALL_DIR"/
    rm -rf "$TEMP_CLONE"
  fi
  if [ "$TARGET_USER" != "root" ]; then
    chown -R "$TARGET_USER:$TARGET_USER" "$INSTALL_DIR" || true
  fi
  log_ok "Repositório clonado em $INSTALL_DIR."
fi

cd "$INSTALL_DIR"
if [ ! -f "$INSTALL_DIR/package.json" ] || [ ! -f "$INSTALL_DIR/Dockerfile" ] || [ ! -f "$INSTALL_DIR/docker-compose.yml" ]; then
  log_err "Arquivos essenciais (package.json, Dockerfile, docker-compose.yml) não encontrados em $INSTALL_DIR."
  exit 1
fi

chmod +x deploy.sh backup.sh 2>/dev/null || true
chmod +x configdns.sh 2>/dev/null || true

# ==============================================================================
# 4. DOMÍNIO DUCKDNS & .ENV ASSISTIDO (ZERO SENHA PRÉ-PREENCHIDA)
# ==============================================================================
echo ""
log_info "=== [4/8] Configuração do domínio e .env (chaves ocultas) ==="

ENV_FILE="$INSTALL_DIR/.env"
EXISTING_APP_URL=$(get_env_value "$ENV_FILE" "APP_URL")
EXISTING_DOMAIN_SUGGESTION="dreamfind.duckdns.org"
if [[ "$EXISTING_APP_URL" =~ ^https?://([^/:]+) ]]; then
  PARSED_HOST="${BASH_REMATCH[1]}"
  if [ "$PARSED_HOST" != "localhost" ] && [ "$PARSED_HOST" != "127.0.0.1" ] && [ "$PARSED_HOST" != "$PUBLIC_IP" ]; then
    EXISTING_DOMAIN_SUGGESTION="$PARSED_HOST"
  fi
fi

USE_DUCKDNS=true
if ! prompt_yes_no "Deseja publicar com domínio DuckDNS + HTTPS automático (Caddy)?" "S"; then
  USE_DUCKDNS=false
fi

FULL_DOMAIN=""
if [ "$USE_DUCKDNS" = true ]; then
  INPUT_DOMAIN=$(prompt_text "Domínio DuckDNS" "$EXISTING_DOMAIN_SUGGESTION")
  if [[ "$INPUT_DOMAIN" != *"."* ]]; then
    FULL_DOMAIN="${INPUT_DOMAIN}.duckdns.org"
  else
    FULL_DOMAIN="$INPUT_DOMAIN"
  fi
  TARGET_APP_URL="https://${FULL_DOMAIN}"
else
  TARGET_APP_URL="http://${PUBLIC_IP:-localhost}:3000"
fi

EXISTING_AUTH_SECRET=$(get_env_value "$ENV_FILE" "AUTH_SECRET")
EXISTING_GEMINI_KEY=$(get_env_value "$ENV_FILE" "GEMINI_API_KEY")
EXISTING_ADMIN_PASS=$(get_env_value "$ENV_FILE" "ADMIN_PASSCODE")

if [ -n "$EXISTING_AUTH_SECRET" ] && [ ${#EXISTING_AUTH_SECRET} -ge 16 ]; then
  FINAL_AUTH_SECRET="$EXISTING_AUTH_SECRET"
  log_skip "AUTH_SECRET já existente preservado no .env."
else
  FINAL_AUTH_SECRET=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')
  log_ok "AUTH_SECRET aleatório gerado com segurança."
fi

if [ -n "$EXISTING_GEMINI_KEY" ]; then
  NEW_GEMINI_KEY=$(prompt_secret "GEMINI_API_KEY já configurada (Enter para manter ou digite nova)")
  FINAL_GEMINI_KEY="${NEW_GEMINI_KEY:-$EXISTING_GEMINI_KEY}"
else
  FINAL_GEMINI_KEY=$(prompt_secret "GEMINI_API_KEY (opcional para IA — Enter para pular)")
fi

if [ -n "$EXISTING_ADMIN_PASS" ]; then
  NEW_ADMIN_PASS=$(prompt_secret "ADMIN_PASSCODE já configurado (Enter para manter ou digite novo)")
  FINAL_ADMIN_PASS="${NEW_ADMIN_PASS:-$EXISTING_ADMIN_PASS}"
else
  FINAL_ADMIN_PASS=$(prompt_secret "ADMIN_PASSCODE fixo de emergência (opcional — Enter para pular)")
fi

cat > "$ENV_FILE" <<EOF
NODE_ENV=production
PORT=3000
APP_URL=${TARGET_APP_URL}
AUTH_SECRET=${FINAL_AUTH_SECRET}
GEMINI_API_KEY=${FINAL_GEMINI_KEY}
ADMIN_PASSCODE=${FINAL_ADMIN_PASS}
EOF
chmod 600 "$ENV_FILE"
log_ok "Arquivo .env salvo com permissão 600."

# ==============================================================================
# 5. FIREWALL DO UBUNTU 24.04 (PORTAS 22, 80, 443 + 3000 OPCIONAL)
# ==============================================================================
echo ""
log_info "=== [5/8] Verificando Firewall local (Ubuntu 24.04) ==="

OPEN_PORT_3000=false
if [ "$USE_DUCKDNS" = false ] || prompt_yes_no "Abrir também porta 3000 para teste direto por IP?" "N"; then
  OPEN_PORT_3000=true
fi

PORTS_NEEDED=(22 80 443)
if [ "$OPEN_PORT_3000" = true ]; then
  PORTS_NEEDED+=(3000)
fi

if command -v ufw &>/dev/null && ufw status | grep -q "Status: active"; then
  for p in "${PORTS_NEEDED[@]}"; do
    if ufw status | grep -qE "\b${p}/tcp\b.*ALLOW"; then
      log_skip "Porta ${p}/tcp já liberada no UFW."
    else
      ufw allow "${p}/tcp" >/dev/null
      log_ok "Porta ${p}/tcp liberada no UFW."
    fi
  done
elif command -v iptables &>/dev/null; then
  ADDED_IPTABLES=false
  for p in "${PORTS_NEEDED[@]}"; do
    if iptables -C INPUT -p tcp -m state --state NEW -m tcp --dport "$p" -j ACCEPT 2>/dev/null \
       || iptables -C INPUT -p tcp --dport "$p" -j ACCEPT 2>/dev/null; then
      log_skip "Porta ${p}/tcp já liberada no iptables."
    else
      iptables -I INPUT 1 -p tcp -m state --state NEW -m tcp --dport "$p" -j ACCEPT
      ADDED_IPTABLES=true
      log_ok "Porta ${p}/tcp inserida acima de REJECT no iptables."
    fi
  done
  if [ "$ADDED_IPTABLES" = true ]; then
    if ! command -v netfilter-persistent &>/dev/null; then
      DEBIAN_FRONTEND=noninteractive apt-get install -y iptables-persistent >/dev/null 2>&1 || true
    fi
    if command -v netfilter-persistent &>/dev/null; then
      netfilter-persistent save >/dev/null 2>&1 || true
      log_ok "Regras iptables salvas para sobreviver a reboots."
    fi
  fi
fi

# ==============================================================================
# 6. PERSISTÊNCIA, BUILD & SUBIDA DO CONTAINER DOCKER
# ==============================================================================
echo ""
log_info "=== [6/8] Verificando pastas persistentes e container Searchy ==="

mkdir -p "$INSTALL_DIR/data/searchy-pg" "$INSTALL_DIR/uploads" "$INSTALL_DIR/backups"
chown -R 1000:1000 "$INSTALL_DIR/data" "$INSTALL_DIR/uploads"

RUNNING_CID=$(docker compose ps --status running -q searchy-app 2>/dev/null || true)
DO_REBUILD=true
if [ -n "$RUNNING_CID" ]; then
  log_ok "Container searchy-app já está em execução."
  if ! prompt_yes_no "Deseja reconstruir e reiniciar o container para aplicar código/.env?" "S"; then
    DO_REBUILD=false
    log_skip "Mantendo container searchy-app atual em execução."
  fi
fi

if [ "$DO_REBUILD" = true ]; then
  log_info "Construindo imagem e subindo searchy-app (pode levar ~2–4 min na Micro 1 GB)..."
  docker compose up -d --build --remove-orphans
fi

log_info "Aguardando /api/v1/health responder na porta 3000..."
HTTP_STATUS="000"
for i in $(seq 1 25); do
  HTTP_STATUS=$(curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:3000/api/v1/health || echo "000")
  if [ "$HTTP_STATUS" = "200" ]; then
    break
  fi
  sleep 2
done

if [ "$HTTP_STATUS" = "200" ]; then
  log_ok "Searchy respondendo HTTP 200 localmente!"
else
  log_err "Searchy não respondeu HTTP 200 (status: $HTTP_STATUS). Últimos logs:"
  docker compose logs --tail=35 || true
  exit 1
fi

# ==============================================================================
# 7. DUCKDNS + CADDY SSL AUTOMÁTICO
# ==============================================================================
echo ""
log_info "=== [7/8] Verificando DuckDNS & Caddy HTTPS ==="

CADDY_STATUS="SKIP"
if [ "$USE_DUCKDNS" = true ] && [ -n "$FULL_DOMAIN" ]; then
  CADDY_NEEDS_INSTALL=false
  if ! command -v caddy &>/dev/null; then
    CADDY_NEEDS_INSTALL=true
  fi

  CADDYFILE_PATH="/etc/caddy/Caddyfile"
  CADDY_ALREADY_CONFIGURED=false
  if [ -f "$CADDYFILE_PATH" ] && grep -q "${FULL_DOMAIN}" "$CADDYFILE_PATH" && systemctl is-active --quiet caddy; then
    CADDY_ALREADY_CONFIGURED=true
    log_skip "Caddy já instalado e configurado para ${FULL_DOMAIN}."
  fi

  DO_DNS_SETUP=true
  if [ "$CADDY_ALREADY_CONFIGURED" = true ]; then
    if ! prompt_yes_no "Deseja reatualizar o IP no DuckDNS / regravar Caddyfile?" "N"; then
      DO_DNS_SETUP=false
      CADDY_STATUS="EXISTIA"
    fi
  fi

  if [ "$DO_DNS_SETUP" = true ]; then
    DUCK_TOKEN=$(prompt_secret "Token do DuckDNS para ${FULL_DOMAIN} (Enter para pular atualização DNS)")
    if [ -n "$DUCK_TOKEN" ]; then
      STRIPPED="${FULL_DOMAIN%.duckdns.org}"
      DUCK_SUB="${STRIPPED##*.}"
      DUCK_RESP=$(curl -s "https://www.duckdns.org/update?domains=${DUCK_SUB}&token=${DUCK_TOKEN}&ip=")
      if [ "$DUCK_RESP" = "OK" ]; then
        log_ok "DuckDNS (${DUCK_SUB}.duckdns.org -> ${PUBLIC_IP:-IP atual}) atualizado!"
      else
        log_warn "DuckDNS retornou '${DUCK_RESP}'. Confira token/domínio no site duckdns.org."
      fi
    else
      log_skip "Atualização de IP no DuckDNS pulada (token não informado)."
    fi

    if [ "$CADDY_NEEDS_INSTALL" = true ]; then
      log_info "Instalando Caddy Server..."
      apt-get update -y
      apt-get install -y debian-keyring debian-archive-keyring apt-transport-https curl gnupg
      curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
      curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
      apt-get update -y
      apt-get install -y caddy
      log_ok "Caddy instalado."
    fi

    cat > "$CADDYFILE_PATH" <<EOF
${FULL_DOMAIN} {
	encode gzip zstd
	reverse_proxy 127.0.0.1:3000
}
EOF
    caddy fmt --overwrite "$CADDYFILE_PATH" >/dev/null
    caddy validate --config "$CADDYFILE_PATH"
    systemctl enable caddy
    systemctl restart caddy
    sleep 2

    if systemctl is-active --quiet caddy; then
      log_ok "Caddy ativo com HTTPS automático para https://${FULL_DOMAIN}!"
      CADDY_STATUS="CONFIGURADO"
    else
      log_err "Caddy falhou ao iniciar. Veja: journalctl -u caddy -n 30"
      exit 1
    fi
  fi
else
  log_skip "Domínio/HTTPS pulado pelo usuário."
fi

# ==============================================================================
# 8. BACKUP DIÁRIO AUTOMÁTICO (CRON 03:00)
# ==============================================================================
echo ""
log_info "=== [8/8] Verificando agendamento de backup diário ==="

BACKUP_SCRIPT="$INSTALL_DIR/backup.sh"
CRON_STATUS="SKIP"
if [ -f "$BACKUP_SCRIPT" ]; then
  if crontab -l 2>/dev/null | grep -q "$BACKUP_SCRIPT"; then
    log_skip "Backup diário já agendado no crontab."
    CRON_STATUS="EXISTIA"
  else
    if prompt_yes_no "Deseja agendar backup diário automático às 03:00 (retenção 7 dias)?" "S"; then
      (crontab -l 2>/dev/null || true; echo "0 3 * * * $BACKUP_SCRIPT >> /var/log/searchy-backup.log 2>&1") | crontab -
      log_ok "Backup agendado no cron para 03:00."
      CRON_STATUS="AGENDADO"
    else
      log_skip "Agendamento automático não adicionado."
    fi
  fi
fi

# ==============================================================================
# RESUMO FINAL
# ==============================================================================
echo ""
echo "===================================================================="
echo "🎉 DEPLOY SEARCHY CONCLUÍDO!"
echo "===================================================================="
echo "📂 Pasta da aplicação : $INSTALL_DIR"
echo "💾 Dados persistentes : $INSTALL_DIR/data e $INSTALL_DIR/uploads"
echo "🔒 Proxy HTTPS Caddy  : $CADDY_STATUS"
echo "🗓️  Backup automático  : $CRON_STATUS"
if [ "$USE_DUCKDNS" = true ] && [ -n "$FULL_DOMAIN" ]; then
  echo "🌐 URL da Loja        : https://${FULL_DOMAIN}"
  echo "⚠️  Confira na Oracle Cloud (Ingress Rules VCN) se TCP 80 e 443"
  echo "   estão abertas em 0.0.0.0/0 para o SSL Let's Encrypt completar."
else
  echo "🌐 URL da Loja        : http://${PUBLIC_IP:-127.0.0.1}:3000"
fi
echo "===================================================================="
