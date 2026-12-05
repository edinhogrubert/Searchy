#!/usr/bin/env bash
# ==============================================================================
# 🚀 SEARCHY - ORACLE CLOUD VM & LOCAL DOCKER DEPLOY ORCHESTRATOR
# ==============================================================================
# Baseado no fluxo em etapas com checkpoint do projeto Uno KaWiHe.
# Executa preparo da VM (Swap 2GB), instala Docker, valida arquivos, configura
# firewall, gera .env seguro, sobe o container e testa /api/v1/health.
# ==============================================================================

set -Eeuo pipefail

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
STATE_FILE="/var/tmp/searchy_deploy_state"
TARGET_USER="${SUDO_USER:-$USER}"
INSTALL_DIR="${SEARCHY_INSTALL_DIR:-$SCRIPT_DIR}"
REPO_URL="${SEARCHY_REPO_URL:-}"

log_info() { echo -e "${BLUE}[INFO]${NC} $1"; }
log_succ() { echo -e "${GREEN}[SUCC]${NC} $1"; }
log_warn() { echo -e "${YELLOW}[WARN]${NC} $1"; }
log_err()  { echo -e "${RED}[ERROR]${NC} $1"; }

get_current_step() {
  if [ -f "$STATE_FILE" ]; then
    cat "$STATE_FILE"
  else
    echo "0"
  fi
}

set_current_step() {
  echo "$1" > "$STATE_FILE"
}

trap 'on_error $? $LINENO' ERR
on_error() {
  log_err "Falha na linha $2 (Código: $1). Corrija e execute novamente para continuar da etapa salva."
  exit "$1"
}

# ==============================================================================
# ETAPA 1: Sistema & Swap (Otimizado para VMs Free Tier com 1GB RAM)
# ==============================================================================
step_1_system_prep() {
  log_info "=== [ETAPA 1/6] Sistema Operacional & Swap ==="

  sudo apt-get update -y
  sudo apt-get install -y curl git jq ca-certificates

  if [ ! -f /swapfile ] && [ "$(swapon --show | wc -l)" -eq 0 ]; then
    log_info "Criando Swap de 2GB para estabilidade durante o build em VM Micro..."
    sudo dd if=/dev/zero of=/swapfile bs=1M count=2048 status=progress
    sudo chmod 600 /swapfile
    sudo mkswap /swapfile
    sudo swapon /swapfile
    echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab > /dev/null
    log_succ "Swap de 2GB criado."
  else
    log_info "Swap já configurado ou ativo."
  fi

  set_current_step 1
}

# ==============================================================================
# ETAPA 2: Docker & Docker Compose
# ==============================================================================
step_2_docker_install() {
  log_info "=== [ETAPA 2/6] Docker & Docker Compose ==="

  if ! command -v docker &> /dev/null; then
    curl -fsSL https://get.docker.com -o /tmp/get-docker.sh
    sudo sh /tmp/get-docker.sh
    sudo usermod -aG docker "$TARGET_USER" || true
    rm -f /tmp/get-docker.sh
  else
    log_info "Docker já instalado."
  fi

  if ! docker compose version &> /dev/null; then
    sudo apt-get install -y docker-compose-plugin
  else
    log_info "Docker Compose já instalado."
  fi

  if docker --version && docker compose version; then
    log_succ "Teste Etapa 2 OK: Docker e Docker Compose operacionais."
  else
    log_err "Teste Etapa 2 Falhou: Docker não responde."
    exit 1
  fi

  set_current_step 2
}

# ==============================================================================
# ETAPA 3: Código & Arquivos Essenciais (Local ou Git)
# ==============================================================================
step_3_sync_code() {
  log_info "=== [ETAPA 3/6] Verificação / Sincronização do Código ==="

  if [ -n "$REPO_URL" ]; then
    if [ -d "$INSTALL_DIR/.git" ]; then
      log_info "Atualizando repositório Git em $INSTALL_DIR..."
      cd "$INSTALL_DIR"
      git config --global --add safe.directory "$INSTALL_DIR" || true
      git remote set-url origin "$REPO_URL" || true
      git fetch origin --tags
      git pull --ff-only origin main || git pull --ff-only origin master || true
    else
      log_info "Clonando $REPO_URL em $INSTALL_DIR..."
      sudo git clone "$REPO_URL" "$INSTALL_DIR"
      sudo chown -R "$TARGET_USER:$TARGET_USER" "$INSTALL_DIR" || true
    fi
  elif [ -d "$INSTALL_DIR/.git" ]; then
    log_info "Repositório Git detectado em $INSTALL_DIR (mantendo branch atual)."
  else
    log_info "Usando arquivos locais presentes em $INSTALL_DIR."
  fi

  cd "$INSTALL_DIR"
  if [ -f "$INSTALL_DIR/package.json" ] && [ -f "$INSTALL_DIR/Dockerfile" ] && [ -f "$INSTALL_DIR/docker-compose.yml" ]; then
    log_succ "Teste Etapa 3 OK: package.json, Dockerfile e docker-compose.yml encontrados."
  else
    log_err "Teste Etapa 3 Falhou: execute este script na pasta raiz da Searchy."
    exit 1
  fi

  set_current_step 3
}

# ==============================================================================
# ETAPA 4: Firewall & Portas (22, 80, 443, 3000)
# ==============================================================================
step_4_firewall() {
  log_info "=== [ETAPA 4/6] Liberação de Portas (22, 80, 443, 3000) ==="

  if command -v ufw &> /dev/null && sudo ufw status | grep -q "Status: active"; then
    sudo ufw allow 22/tcp || true
    sudo ufw allow 80/tcp || true
    sudo ufw allow 443/tcp || true
    sudo ufw allow 3000/tcp || true
    log_succ "Regras aplicadas no UFW."
  elif command -v iptables &> /dev/null; then
    for port in 80 443 3000; do
      if ! sudo iptables -C INPUT -p tcp --dport "$port" -j ACCEPT 2>/dev/null; then
        sudo iptables -I INPUT 1 -p tcp --dport "$port" -j ACCEPT || true
      fi
    done
    log_succ "Regras aplicadas no iptables (lembre de liberar 80/443 na Security List da Oracle Cloud)."
  else
    log_warn "Nenhum firewall local ativo detectado."
  fi

  set_current_step 4
}

# ==============================================================================
# ETAPA 5: .env, Permissões de Persistência & Build Docker Compose
# ==============================================================================
step_5_docker_build() {
  log_info "=== [ETAPA 5/6] Configuração, Build & Execução Docker ==="

  cd "$INSTALL_DIR"
  chmod +x deploy.sh configdns.sh 2>/dev/null || true

  # PGlite e uploads rodam como usuário node (UID 1000) dentro do container
  mkdir -p "$INSTALL_DIR/data/searchy-pg" "$INSTALL_DIR/uploads"
  sudo chown -R 1000:1000 "$INSTALL_DIR/data" "$INSTALL_DIR/uploads"

  if [ ! -f "$INSTALL_DIR/.env" ]; then
    log_info "Gerando arquivo .env inicial com AUTH_SECRET aleatório..."
    RAND_SECRET=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')
    cat > "$INSTALL_DIR/.env" <<EOF
NODE_ENV=production
PORT=3000
AUTH_SECRET=${RAND_SECRET}
GEMINI_API_KEY=
ADMIN_PASSCODE=
APP_URL=http://localhost:3000
EOF
    chmod 600 "$INSTALL_DIR/.env"
    log_warn "Arquivo .env criado! Preencha GEMINI_API_KEY e ADMIN_PASSCODE no .env se desejar ativar embeddings e passcode fixo."
  fi

  log_info "Parando container anterior para liberar RAM..."
  sudo docker compose down --remove-orphans || true

  log_info "Construindo e iniciando Searchy..."
  sudo docker compose build
  sudo docker compose up -d --no-build

  if [ "$(sudo docker compose ps -q | wc -l)" -gt 0 ]; then
    log_succ "Teste Etapa 5 OK: Container Searchy ativo."
  else
    log_err "Teste Etapa 5 Falhou: Nenhum container ativo."
    exit 1
  fi

  set_current_step 5
}

# ==============================================================================
# ETAPA 6: Health Check Final
# ==============================================================================
step_6_health_check() {
  log_info "=== [ETAPA 6/6] Verificação de Saúde (/api/v1/health) ==="

  HTTP_STATUS="000"
  for i in $(seq 1 20); do
    HTTP_STATUS=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/api/v1/health || echo "000")
    if [ "$HTTP_STATUS" -eq 200 ]; then
      break
    fi
    log_info "Aguardando Searchy iniciar PGlite e servidor HTTP... ($i/20)"
    sleep 2
  done

  if [ "$HTTP_STATUS" -eq 200 ]; then
    PUBLIC_IP=$(curl -s --max-time 3 https://api.ipify.org || echo "<IP_DA_SUA_VM>")
    log_succ "🎉 SEARCHY NO AR! Health Check retornou HTTP 200."
    echo "===================================================================="
    echo "🌐 Teste rápido via IP: http://${PUBLIC_IP}:3000"
    echo "🔒 Para configurar domínio DuckDNS + HTTPS automático (Caddy):"
    echo "   Execute: sudo ./configdns.sh"
    echo "📂 Dados persistentes: ${INSTALL_DIR}/data e ${INSTALL_DIR}/uploads"
    echo "⚠️  Na Oracle Cloud, libere TCP 80 e 443 na VCN Ingress Rules."
    echo "===================================================================="
    rm -f "$STATE_FILE"
  else
    log_err "Teste Etapa 6 Falhou: /api/v1/health retornou HTTP $HTTP_STATUS"
    sudo docker compose -f "$INSTALL_DIR/docker-compose.yml" logs --tail=40 || true
    exit 1
  fi
}

main() {
  CURRENT_STEP=$(get_current_step)
  log_info "🚀 Searchy Deploy — Iniciando/Retomando da etapa: $CURRENT_STEP/6"

  [ "$CURRENT_STEP" -lt 1 ] && step_1_system_prep
  [ "$CURRENT_STEP" -lt 2 ] && step_2_docker_install
  [ "$CURRENT_STEP" -lt 3 ] && step_3_sync_code
  [ "$CURRENT_STEP" -lt 4 ] && step_4_firewall
  [ "$CURRENT_STEP" -lt 5 ] && step_5_docker_build
  [ "$CURRENT_STEP" -lt 6 ] && step_6_health_check
}

main "$@"
