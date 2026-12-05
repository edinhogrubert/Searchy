#!/usr/bin/env bash
# ==============================================================================
# 🌐 SEARCHY - CONFIGURADOR DE DNS (DuckDNS) & PROXY REVERSO (Caddy SSL)
# ==============================================================================
# Baseado no script configdns.sh do projeto Uno KaWiHe:
# 1. Atualiza o IP da VM/PC no DuckDNS (e agenda atualização se desejar)
# 2. Instala e configura o Caddy Server com HTTPS automático (Let's Encrypt)
#    apontando para a loja rodando em http://127.0.0.1:3000
# ==============================================================================

set -Eeuo pipefail

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

log_info() { echo -e "${BLUE}[INFO]${NC} $1"; }
log_succ() { echo -e "${GREEN}[SUCC]${NC} $1"; }
log_warn() { echo -e "${YELLOW}[WARN]${NC} $1"; }
log_err()  { echo -e "${RED}[ERROR]${NC} $1"; }

if [ "$EUID" -ne 0 ]; then
  log_err "Este script precisa ser executado como root (use: sudo ./configdns.sh)."
  exit 1
fi

echo "===================================================================="
echo "     SEARCHY — CONFIGURADOR DE DOMÍNIO & HTTPS (DuckDNS + Caddy)    "
echo "===================================================================="

PUBLIC_IP=$(curl -s --max-time 5 https://api.ipify.org || curl -s --max-time 5 https://icanhazip.com || echo "")
log_info "IP Público detectado: ${PUBLIC_IP:-Não detectado}"

echo ""
read -r -p "Digite seu domínio DuckDNS completo (ex: searchy.grubert.duckdns.org): " INPUT_DOMAIN
if [[ -z "$INPUT_DOMAIN" ]]; then
  log_err "Domínio não pode estar vazio."
  exit 1
fi

if [[ "$INPUT_DOMAIN" != *"."* ]]; then
  FULL_DOMAIN="${INPUT_DOMAIN}.duckdns.org"
else
  FULL_DOMAIN="$INPUT_DOMAIN"
fi

read -r -p "Digite o seu TOKEN do DuckDNS: " DUCKDNS_TOKEN
if [[ -z "$DUCKDNS_TOKEN" ]]; then
  log_err "Token do DuckDNS não pode estar vazio."
  exit 1
fi

STRIPPED_DOMAIN="${FULL_DOMAIN%.duckdns.org}"
DUCKDNS_SUB="${STRIPPED_DOMAIN##*.}"
UPDATE_URL="https://www.duckdns.org/update?domains=${DUCKDNS_SUB}&token=${DUCKDNS_TOKEN}&ip="

log_info "Atualizando ${DUCKDNS_SUB}.duckdns.org no DuckDNS..."
RESPONSE=$(curl -s "$UPDATE_URL")
if [[ "$RESPONSE" == "OK" ]]; then
  log_succ "DuckDNS atualizado com sucesso!"
else
  log_warn "Resposta do DuckDNS: '$RESPONSE'. Confira o subdomínio e o token."
fi

# Instalar Caddy Server (Proxy Reverso + SSL Automático)
log_info "Verificando/Instalando Caddy Server..."
if ! command -v caddy &> /dev/null; then
  apt-get update -y
  apt-get install -y debian-keyring debian-archive-keyring apt-transport-https curl gnupg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y
  apt-get install -y caddy
  log_succ "Caddy instalado com sucesso."
else
  log_info "Caddy já instalado."
fi

CADDYFILE_PATH="/etc/caddy/Caddyfile"
log_info "Configurando Caddyfile em $CADDYFILE_PATH..."
cat > "$CADDYFILE_PATH" <<EOF
${FULL_DOMAIN} {
	encode gzip zstd
	reverse_proxy 127.0.0.1:3000
}
EOF

# Liberar portas 80 e 443 no firewall local
if command -v ufw &> /dev/null && ufw status | grep -q "Status: active"; then
  ufw allow 80/tcp || true
  ufw allow 443/tcp || true
elif command -v iptables &> /dev/null; then
  for port in 80 443; do
    if ! iptables -C INPUT -p tcp --dport "$port" -j ACCEPT 2>/dev/null; then
      iptables -I INPUT 1 -p tcp --dport "$port" -j ACCEPT || true
    fi
  done
fi

caddy fmt --overwrite "$CADDYFILE_PATH"
caddy validate --config "$CADDYFILE_PATH"
systemctl daemon-reload
systemctl enable caddy
systemctl restart caddy

sleep 2
if ! systemctl is-active --quiet caddy; then
  log_err "O Caddy falhou ao iniciar. Veja os logs:"
  journalctl -u caddy -n 20 --no-pager || true
  exit 1
fi

echo ""
echo "===================================================================="
echo "🎉 DOMÍNIO & HTTPS CONFIGURADOS COM SUCESSO!"
echo "🌐 Acesse a loja em: https://${FULL_DOMAIN}"
echo "🔒 O Caddy emite e renova o SSL Let's Encrypt automaticamente."
echo "===================================================================="
