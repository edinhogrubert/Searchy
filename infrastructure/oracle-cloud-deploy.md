# Guia de Deploy — Oracle Cloud Always Free (Searchy)

O **Searchy** foi arquitetado como um **Monólito Modular** (Node.js + Express + React SPA + PostgreSQL embarcado via PGlite) para rodar com **custo R$ 0,00/mês** no plano **Oracle Cloud Always Free**, utilizando automação completa via `deploy.sh`, Docker Compose, **DuckDNS** e **Caddy Server** (HTTPS automático Let's Encrypt).

---

## 1. Escolha do Shape na Oracle Cloud (Always Free)

Você pode hospedar o Searchy em qualquer um dos dois shapes gratuitos da Oracle Cloud:

| Shape Always Free | Recursos | Indicação de Uso |
| :--- | :--- | :--- |
| **`VM.Standard.E2.1.Micro`** (AMD x86) | 1 OCPU, 1 GB RAM | Excelente para começar com custo zero (o `deploy.sh` cria automaticamente **Swap de 2 GB** e o container roda com limite de `512 MB` RAM). Suporta vitrine, PGlite, busca IA, Live YouTube + SSE e **narração por voz WebRTC P2P** começando com **5–10 ouvintes** (e testes progressivos até 20–30). **Não instalar SFU de mídia nesta VM.** |
| **`VM.Standard.A1.Flex`** (ARM Ampere) | Até 4 OCPUs e 24 GB RAM | Ideal para alto volume de acessos simultâneos, reindexações frequentes e eventual evolução futura para um servidor de mídia **SFU** (como LiveKit/mediasoup) caso a audiência de voz ao vivo ultrapasse o limite confortável do P2P. |

- **Sistema Operacional recomendado:** **Ubuntu 24.04 LTS** (compatível 100% com o `deploy.sh`).
- **Armazenamento (Boot Volume):** 50 GB a 200 GB (o Always Free inclui até 200 GB somados).
- **Tráfego de saída:** 10 TB/mês gratuitos.

---

## 2. Regras de Rede na VCN (Oracle Cloud Console)

Antes de emitir o certificado HTTPS, libere as portas HTTP/HTTPS no console da Oracle Cloud:
1. Acesse **Networking → Virtual Cloud Networks → sua VCN → Security Lists → Default Security List**.
2. Em **Ingress Rules**, garanta que existam regras TCP liberadas para `0.0.0.0/0` nas portas:
   - **22** (SSH)
   - **80** (HTTP — validação ACME/Let's Encrypt do Caddy)
   - **443** (HTTPS — acesso seguro à loja, SSE e WebRTC)

> O firewall interno do Ubuntu (`ufw`/`iptables`) é configurado automaticamente pelo `deploy.sh`.

---

## 3. Instalação Assistida em 1 Comando (`deploy.sh`)

Conecte-se à sua VM via SSH:
```bash
ssh -i sua_chave.key ubuntu@IP_PUBLICO_DA_ORACLE
```

Clone o repositório e execute o instalador idempotente:
```bash
sudo git clone https://github.com/edinhogrubert/Searchy.git /opt/searchy
cd /opt/searchy
sudo bash deploy.sh
```

### O que o `deploy.sh` executa automaticamente (pulando etapas já concluídas):
1. Instala utilitários base (`curl`, `git`, `jq`, `ca-certificates`, `unzip`) e cria **Swap de 2 GB** se ainda não existir.
2. Instala **Docker Engine** e **Docker Compose Plugin**.
3. Configura o arquivo `.env` com permissão `600`, preservando `AUTH_SECRET` já existente e solicitando domínio/chaves de forma oculta.
4. Abre as portas necessárias no firewall local com persistência.
5. Compila e sobe o container `searchy-app` (`docker compose up -d --build`) mapeando os volumes persistentes:
   - `./data` → `/app/data` (banco PostgreSQL embarcado PGlite em `./data/searchy-pg`)
   - `./uploads` → `/app/uploads` (fotos enviadas pela Biblioteca de Mídia e Importador em Lote)
6. Valida a saúde da aplicação em `http://localhost:3000/api/v1/health`.
7. Configura **DuckDNS** + **Caddy Server** como proxy reverso com HTTPS automático Let's Encrypt (também reconfigurável separadamente via `sudo bash configdns.sh`).
8. Oferece o agendamento automático do `backup.sh` diário às `03:00` no `crontab`.

---

## 4. Atualizando a Loja sem Perder Dados

Sempre que houver novos commits no repositório:
```bash
cd /opt/searchy
sudo bash backup.sh      # Recomendado: gera snapshot rápido antes de atualizar
sudo git pull
sudo bash deploy.sh
```

**Por que seus dados ficam preservados?**
- O banco `./data/searchy-pg`, as imagens em `./uploads` e o arquivo `.env` ficam no disco da VM fora da imagem Docker.
- O `deploy.sh` não apaga esses diretórios e o servidor aplica apenas migrações idempotentes (`CREATE TABLE IF NOT EXISTS` / `ADD COLUMN IF NOT EXISTS`) na inicialização.

---

## 5. Backup e Restauração (`backup.sh`)

Para gerar um snapshot consistente manualmente a qualquer momento:
```bash
sudo bash /opt/searchy/backup.sh
```

O script pausa o container por menos de 2 segundos para garantir consistência em disco do PGlite, gera um arquivo compactado em `./backups/searchy-state-YYYYMMDD-HHMMSS.tar.gz` e mantém os últimos **7 backups** (`SEARCHY_BACKUP_KEEP`). Opcionalmente, defina `SEARCHY_RCLONE_REMOTE` para replicar os snapshots para Google Drive, S3 ou Cloudflare R2.

Para verificar logs ou status do container:
```bash
cd /opt/searchy
docker compose ps
docker compose logs -f searchy-app
```

---

## 6. Live Commerce + Voz WebRTC P2P na VM de 1 GB

A arquitetura de **vídeo gravado no YouTube + narração ao vivo por voz WebRTC** foi desenhada especificamente para operar com folga na VM gratuita de 1 OCPU / 1 GB RAM:
- **Zero tráfego de vídeo na VM:** O vídeo é entregue diretamente pelo YouTube (`www.youtube.com/embed` com `referrerPolicy="strict-origin-when-cross-origin"`, capa **Assistir Live** sob clique para evitar bloqueio anti-bot e botão **Destravar Player** na barra de controle).
- **Zero gravação em disco e zero I/O de áudio:** O servidor atua apenas na sinalização em memória e no relógio oficial de sessão.
- **Cliente somente ouvinte (`recvonly`):** Apenas a apresentadora envia áudio; os clientes nunca capturam microfone.
- **Escala recomendada na VM de 1 GB:** Comece validando com **5 a 10 ouvintes** (limite padrão no painel), avance progressivamente para **20–30 ouvintes** conforme o upload da apresentadora e só avalie migrar para um **SFU** dedicado (ou para uma VM `A1.Flex`) quando houver demanda real acima dessa faixa.

### Servidor TURN (Opcional)
As variáveis abaixo no `.env` são **opcionais** e não impedem o servidor de subir caso fiquem vazias:
```env
WEBRTC_TURN_URL=
WEBRTC_TURN_USERNAME=
WEBRTC_TURN_CREDENTIAL=
```
- **Vazias (padrão):** O sistema usa servidores STUN públicos gratuitamente para conexões P2P diretas e informa no painel apenas *"TURN não configurado; conexões P2P serão utilizadas quando possível."*
- **Todas as 3 preenchidas:** O backend inclui automaticamente o servidor TURN na configuração WebRTC para melhorar a taxa de conexão em redes 4G/corporativas com NAT restrito, sem expor credenciais no painel administrativo.

---

## 7. Acesso Administrativo em Produção

- Na vitrine pública, o botão **Gestão** permanece oculto para visitantes e clientes comuns; no topo da loja fica apenas o botão **Entrar** (e **Perfil** no celular).
- Para gerenciar a loja, faça login com uma conta `OWNER`, `EDITOR` ou `OPERATOR` pelo botão **Entrar** (o botão **Gestão** aparece automaticamente após o login) ou acesse diretamente `https://seudominio/gestao`.
- Em uma instalação zerada, o fluxo de primeiro acesso (`claim-owner`) permite criar a conta `OWNER` com senha forte sem nenhuma credencial hardcoded no código.

---

## 8. Checklist Modo ONG (Custo R$ 0,00/mês)

Para garantir que toda a operação continue estritamente gratuita na Oracle Cloud Always Free + Google no-cost:

1. **Oracle Cloud Always Free:** Mantenha a conta no plano *Always Free* (`VM.Standard.E2.1.Micro` ou `VM.Standard.A1.Flex` dentro da cota gratuita) e evite provisionar Load Balancer pago, Object Storage acima da cota ou banco gerenciado externo.
2. **Gemini API Free Tier (sem cartão/faturamento):** Gere a `GEMINI_API_KEY` no Google AI Studio sem vincular conta de faturamento (*billing*). Em **Gestão → IA & Embeddings**, ative o botão **Aplicar Modo ONG (250/dia)** para manter a busca inteligente segura dentro do limite gratuito, com fallback lexical automático.
3. **Live Commerce, Achadinhos e Cards Stories 100% Gratuitos:**
   - Vídeo hospedado gratuitamente no YouTube + voz P2P via STUN gratuito.
   - Stream SSE otimizado com cache e remoção de campos internos para poupar CPU/RAM na VM de 1 GB.
   - Leitura opcional de links de Achadinhos com limite de concorrência (`2` simultâneas / `12` por minuto) e proteção SSRF; em produção, apenas URLs `https://` são aceitas.
   - Gerador de cards `1080×1920` para Stories/WhatsApp roda 100% no navegador via Canvas (zero API externa).
4. **Backup Off-site Gratuito (Google Drive + `rclone`):**
   - Instale o `rclone` na VM (`sudo apt install -y rclone`), configure um remote gratuito no seu Google Drive (`rclone config`, nomeando por exemplo `gdrive`) e exporte no `crontab` do `backup.sh`:
     ```bash
     SEARCHY_RCLONE_REMOTE="gdrive:Backups/Searchy" sudo -E bash /opt/searchy/backup.sh
     ```
   - Assim `./data/searchy-pg` (produtos, pedidos, achadinhos e auditoria) e `./uploads` ficam protegidos fora da VM sem gastar nada.

