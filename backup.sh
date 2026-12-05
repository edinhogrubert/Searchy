#!/usr/bin/env bash
# ==============================================================================
# 💾 SEARCHY - BACKUP AUTOMÁTICO CONSISTENTE (PADRÃO 3-2-1)
# ==============================================================================
# Faz snapshot consistente do banco PGlite (./data) e fotos (./uploads),
# mantém retenção automática dos últimos 7 backups e suporta envio off-site
# opcional via rclone (ex: Google Drive / Cloudflare R2 / S3).
#
# Para agendar todo dia às 03:00 da manhã no cron da VM:
#   0 3 * * * /opt/searchy/backup.sh >> /var/log/searchy-backup.log 2>&1
# ==============================================================================

set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKUP_DIR="${SEARCHY_BACKUP_DIR:-$SCRIPT_DIR/backups}"
RETENTION_DAYS="${SEARCHY_BACKUP_KEEP:-7}"
RCLONE_REMOTE="${SEARCHY_RCLONE_REMOTE:-}" # Ex: "gdrive:backups-searchy"
TIMESTAMP="$(date +%Y%m%d-%H%M%S)"
ARCHIVE_PATH="$BACKUP_DIR/searchy-state-$TIMESTAMP.tar.gz"

mkdir -p "$BACKUP_DIR"
cd "$SCRIPT_DIR"

CONTAINER_RUNNING=false
if command -v docker &> /dev/null && docker compose ps --status running -q searchy-app 2>/dev/null | grep -q .; then
  CONTAINER_RUNNING=true
fi

cleanup() {
  if [ "$CONTAINER_RUNNING" = true ]; then
    docker compose unpause searchy-app >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

echo "[BACKUP] Iniciando snapshot em $TIMESTAMP..."

# Pausa breve (<2s) para garantir integridade do PGlite no disco antes de compactar
if [ "$CONTAINER_RUNNING" = true ]; then
  docker compose pause searchy-app >/dev/null
fi

TARGETS=()
[ -d "$SCRIPT_DIR/data" ] && TARGETS+=("data")
[ -d "$SCRIPT_DIR/uploads" ] && TARGETS+=("uploads")

if [ ${#TARGETS[@]} -eq 0 ]; then
  echo "[BACKUP] Nenhuma pasta data/ ou uploads/ encontrada para salvar."
  exit 0
fi

tar -czf "$ARCHIVE_PATH" "${TARGETS[@]}"
chmod 600 "$ARCHIVE_PATH"

if [ "$CONTAINER_RUNNING" = true ]; then
  docker compose unpause searchy-app >/dev/null
  CONTAINER_RUNNING=false
fi

SIZE_HR=$(du -h "$ARCHIVE_PATH" | cut -f1)
echo "[BACKUP] Snapshot salvo com sucesso: $ARCHIVE_PATH ($SIZE_HR)"

# Retenção local: remove backups além dos N mais recentes
OLD_FILES=$(ls -1t "$BACKUP_DIR"/searchy-state-*.tar.gz 2>/dev/null | tail -n +$((RETENTION_DAYS + 1)) || true)
if [ -n "$OLD_FILES" ]; then
  echo "$OLD_FILES" | xargs -r rm -f
  echo "[BACKUP] Retenção aplicada (mantidos os últimos $RETENTION_DAYS snapshots)."
fi

# Cópia off-site opcional (regra 3-2-1: não depender só do disco da própria VM)
if [ -n "$RCLONE_REMOTE" ] && command -v rclone &> /dev/null; then
  echo "[BACKUP] Enviando cópia off-site para $RCLONE_REMOTE..."
  rclone copy "$ARCHIVE_PATH" "$RCLONE_REMOTE"
  echo "[BACKUP] Cópia off-site concluída."
fi
