# Searchy, by Edson Grubert — Plataforma D2C de Moda Autoral

Plataforma completa de e-commerce D2C (*Direct-to-Consumer*) desenvolvida em arquitetura de **Monólito Modular** com **React 19 + Vite + Tailwind CSS v4** no frontend, **Node.js + Express + TypeScript** no backend, banco de dados **PostgreSQL embarcado (`@electric-sql/pglite`)** gerenciado via **Drizzle ORM** e busca multimodal inteligente com **Google Gemini (`gemini-embedding-2`)**.

---

## Sumário

1. [Principais Funcionalidades](#principais-funcionalidades)
2. [Arquitetura e Stack Tecnológica](#arquitetura-e-stack-tecnológica)
3. [Estrutura do Projeto](#estrutura-do-projeto)
4. [Variáveis de Ambiente](#variáveis-de-ambiente)
5. [Executando Localmente](#executando-localmente)
6. [Deploy Automatizado (Docker & Oracle Cloud VM)](#deploy-automatizado-docker--oracle-cloud-vm)
7. [Backup e Persistência](#backup-e-persistência)
8. [Perfis de Acesso (RBAC) e Primeiro Acesso](#perfis-de-acesso-rbac-e-primeiro-acesso)
9. [Live Commerce, IA & Cupons Iniciais](#live-commerce-ia--cupons-iniciais)
10. [Principais Endpoints da API (`/api/v1`)](#principais-endpoints-da-api-apiv1)
11. [Scripts NPM](#scripts-npm)

---

## Principais Funcionalidades

### Loja & Experiência do Cliente
- **Vitrine Boutique Responsiva:** Navegação por categorias, lançamentos, banner hero configurável, guia de medidas dinâmico por categoria e páginas detalhadas de produto (cores, tamanhos, estoque em tempo real, avaliações verificadas com feedback de caimento e peças semelhantes).
- **Busca Semântica e Visual por IA (`gemini-embedding-2`):**
  - **Busca por Texto Inteligente:** Entende intenção, estilo, tecido e ocasião (ex.: *"vestido fresco para casamento de dia"*), combinando similaridade vetorial (`768` dimensões por padrão) com reforço lexical e fallback automático por palavras-chave.
  - **Busca Visual por Imagem:** Envio de foto da galeria ou câmera (até 4 MB em JPEG, PNG ou WebP) para encontrar peças equivalentes no catálogo usando embeddings multimodais.
  - **Recomendações Complementares ("Complete o Look"):** Sugere peças de categorias complementares com base em vetores salvos e regras de composição.
- **Lookbook Editorial Interativo:** Publicações editoriais com *hotspots* clicáveis diretamente sobre a imagem (ou vídeo) para visualizar e adicionar cada peça do look ao carrinho.
- **Live Commerce em Tempo Real (YouTube + SSE):**
  - Transmissão incorporada via YouTube (`youtube-nocookie.com`).
  - Atualizações instantâneas via *Server-Sent Events* (`/api/v1/live/stream`) sem recarregar a página: troca de produto em destaque, desconto relâmpago automático, mensagem fixada, contador de espectadores, reações flutuantes e chat ao vivo com badge de apresentadora.
- **Carrinho, Checkout e Pós-venda:**
  - Cálculo de frete e barra de progresso de frete grátis.
  - Reserva temporária de estoque no checkout e suporte a **Idempotency-Key** para evitar pedidos duplicados.
  - Pagamento simulado/integrado com **PIX (QR Code + copia e cola)** e **Cartão de Crédito com parcelamento**.
  - Aplicação de cupons de desconto, histórico de pedidos, lista de desejos (*wishlist*) e solicitação de **troca de tamanho/cor ou devolução**.

### Painel Administrativo & Searchy Studio
- **Dashboard Analítico:** Indicadores de faturamento, pedidos, ticket médio, estoque e movimentações.
- **Catálogo, Variantes e Estoque:** Cadastro completo de produtos, variantes (SKU, cor, tamanho, preço, preço promocional, peso/dimensões), imagens e histórico auditável de movimentações de estoque (`ENTRY`, `EXIT`, `ADJUSTMENT`, `RESERVATION`, `RELEASE`).
- **Gestão de Pedidos, Devoluções e Cupons:** Atualização de status de pagamento/separação/envio, aprovação de trocas/devoluções e regras de cupons (`PERCENT` ou `FIXED`).
- **Searchy Studio (Editor Visual Modular):** Personalização da página inicial com blocos reordenáveis e redimensionáveis (`50%` ou `100%`), paleta de cores, tipografia, rascunho vs. publicação e versionamento com rollback.
- **Biblioteca de Mídia:** Upload local de imagens em `/uploads`, deduplicação por hash SHA-256, organização em pastas, tags e ponto focal.
- **Painel de IA & Embeddings:** Controle granular do uso da API Gemini (ativação por recurso, dimensionalidade `256/768/1536/3072`, limite diário, cache de consultas, delay de reindexação e botão de reindexação do catálogo + teste ao vivo).
- **Trilha de Auditoria e Equipe:** Logs de ações sensíveis (`audit_logs`) e gerenciamento de usuários pela conta proprietária (`OWNER`).

---

## Arquitetura e Stack Tecnológica

| Camada | Tecnologias |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide React, Motion |
| **Backend** | Node.js 22, Express 4, Zod (validação), SSE (Live Commerce) |
| **Banco de Dados** | PostgreSQL embarcado via `@electric-sql/pglite` (persistido em `./data/searchy-pg`) + Drizzle ORM |
| **IA & Vetores** | `@google/genai` com modelo `gemini-embedding-2` (texto e imagem) + cache em memória e fallback lexical |
| **Infra & Deploy** | Docker multi-stage (`node:22-slim`), Docker Compose, Caddy Server (HTTPS automático), DuckDNS, Swap 2 GB |

### Por que Monólito Modular + PGlite?
Todo o sistema roda em **um único processo Node.js na porta `3000`** (servindo a API `/api/v1/*`, arquivos enviados em `/uploads/*` e o frontend SPA em React). O banco PostgreSQL roda embarcado em disco (`./data/searchy-pg`) sem necessidade de subir um container ou servidor PostgreSQL separado, permitindo operar confortavelmente até em VMs gratuitas com **1 GB de RAM** (como `VM.Standard.E2.1.Micro` da Oracle Cloud).

---

## Estrutura do Projeto

```text
.
├── server.ts                      # Ponto de entrada Express + Vite (dev) / estáticos (prod)
├── package.json                   # Dependências e scripts NPM
├── tsconfig.json                  # Configuração TypeScript
├── vite.config.ts                 # Configuração Vite + Tailwind
├── Dockerfile                     # Build multi-stage otimizado para baixa RAM
├── docker-compose.yml             # Serviço searchy-app com volumes ./data e ./uploads
├── deploy.sh                      # Script único assistido e idempotente para VM Ubuntu 24.04
├── backup.sh                      # Snapshot consistente de ./data e ./uploads (retenção 7 dias)
├── configdns.sh                   # Configurador independente de DuckDNS + Caddy SSL
├── .env.example                   # Modelo das variáveis de ambiente
├── infrastructure/
│   ├── docker-compose.yml         # Modelo de infraestrutura
│   ├── oracle-cloud-deploy.md     # Guia de provisionamento na Oracle Cloud
│   └── database/                  # Artefatos auxiliares de banco
├── public/                        # Arquivos públicos estáticos
└── src/
    ├── App.tsx                    # Orquestração da vitrine e navegação principal
    ├── main.tsx                   # Bootstrap React
    ├── index.css                  # Estilos globais (Tailwind CSS v4)
    ├── assets/images/             # Imagens locais do catálogo, banners e lookbook
    ├── db/
    │   ├── index.ts               # Inicialização do PGlite e criação automática de tabelas
    │   ├── schema.ts              # Schema relacional Drizzle ORM (23 tabelas)
    │   └── seed.ts                # Seed inicial e sincronização idempotente de catálogo/marca
    ├── shared/
    │   └── domain/                # Contratos, money (centavos), Studio e configs de Embedding
    ├── server/
    │   ├── auth/                  # Hash de senha, tokens HMAC persistentes e RBAC
    │   ├── middleware/            # Autenticação opcional/obrigatória e tratamento de erros
    │   ├── routes/api.router.ts   # Rotas REST + SSE da loja, admin, studio, live e IA
    │   └── services/              # Serviço de embeddings Gemini e utilitários de domínio
    └── ui/
        ├── types.ts               # Tipagens do frontend
        ├── hooks/                 # Hooks React
        └── components/            # Componentes da vitrine, checkout, studio, live e admin
```

---

## Variáveis de Ambiente

Crie um arquivo `.env` na raiz a partir do `.env.example` (em produção, o `deploy.sh` gera e protege o `.env` automaticamente com permissão `600`):

| Variável | Obrigatória | Descrição |
| :--- | :---: | :--- |
| `PORT` | Não | Porta HTTP do servidor Express (padrão: `3000`). |
| `NODE_ENV` | Não | `development` ou `production`. |
| `APP_URL` | Não | URL pública onde a loja está hospedada (ex.: `https://seudominio.duckdns.org`). |
| `GEMINI_API_KEY` | Opcional* | Chave da API do Google AI Studio para busca semântica, visual e indexação vetorial. *Sem ela, o sistema usa fallback lexical por palavras-chave.* |
| `AUTH_SECRET` | Sim (prod) | Segredo (mín. 16 caracteres) usado para assinar sessões de login entre reinicializações. |
| `ADMIN_PASSCODE` | Opcional | Senha mestra de emergência para acesso direto da conta `OWNER`. |
| `STORAGE_PATH` | Não | Caminho customizado para armazenar uploads (padrão: `./uploads`). |

---

## Executando Localmente

### Pré-requisitos
- **Node.js 20+** (recomendado **Node 22**)
- **npm**

### Modo Desenvolvimento (com Vite integrado)
```bash
# 1. Instalar dependências
npm install

# 2. Configurar variáveis de ambiente
cp .env.example .env
# Edite .env e preencha GEMINI_API_KEY e AUTH_SECRET se desejar

# 3. Subir servidor de desenvolvimento (http://localhost:3000)
npm run dev
```

Na primeira inicialização, o sistema cria automaticamente o banco PGlite em `./data/searchy-pg`, aplica todas as tabelas e popula o catálogo inicial, categorias, lookbooks, sessão de Live e configurações padrão.

### Modo Produção Local
```bash
npm run build
npm start
```

### Com Docker Compose
```bash
docker compose up -d --build
```
A aplicação ficará disponível em `http://localhost:3000` com persistência em `./data` e `./uploads`.

---

## Deploy Automatizado (Docker & Oracle Cloud VM)

O repositório inclui o script **`deploy.sh`**, projetado para subir ou atualizar a loja em servidores **Ubuntu 24.04** (incluindo instâncias gratuitas **Oracle Cloud Always Free `VM.Standard.E2.1.Micro`** de 1 GB RAM) de forma **assistida e idempotente**:

O que o `deploy.sh` faz automaticamente:
1. Instala pacotes base (`curl`, `git`, `jq`, `ca-certificates`, `unzip`) e configura **Swap de 2 GB** caso não exista.
2. Instala **Docker Engine** e **Docker Compose Plugin** (se ainda não instalados).
3. Clona o repositório (ou executa `git pull` se já estiver na pasta do projeto).
4. Solicita domínio e segredos de forma oculta para gerar/atualizar o `.env` preservando o `AUTH_SECRET` existente.
5. Libera as portas **22, 80 e 443** (e opcionalmente **3000**) no firewall local (`ufw` ou `iptables` com persistência).
6. Sobe o container `searchy-app` (`docker compose up -d --build`) com limite de memória ajustado para VMs de 1 GB e valida `/api/v1/health`.
7. Atualiza o IP no **DuckDNS** e configura o **Caddy Server** como proxy reverso com certificado **HTTPS Let's Encrypt automático**.
8. Agenda opcionalmente o backup diário automático às `03:00` no `crontab`.

### Primeira instalação na VM via Git
```bash
git clone https://github.com/edinhogrubert/Searchy.git /opt/searchy
cd /opt/searchy
sudo bash deploy.sh
```

### Atualizando a VM após novos commits no Git
```bash
cd /opt/searchy
sudo git pull
sudo bash deploy.sh
```
> **Importante na Oracle Cloud:** No painel da VCN (*Security List → Ingress Rules*), libere entradas TCP nas portas **80** e **443** (`0.0.0.0/0`) para que o domínio DuckDNS e a emissão do certificado SSL Let's Encrypt funcionem corretamente.

---

## Backup e Persistência

Todos os dados vivos da aplicação ficam fora do container em duas pastas montadas como volume:
- `./data/searchy-pg` — Banco de dados PostgreSQL (PGlite) completo.
- `./uploads` — Imagens enviadas pela Biblioteca de Mídia e produtos cadastrados.

O script **`backup.sh`** realiza snapshots seguros:
- Pausa brevemente o container (`< 2s`) para garantir consistência em disco do PGlite.
- Compacta `./data` e `./uploads` em `./backups/searchy-state-YYYYMMDD-HHMMSS.tar.gz`.
- Mantém retenção local dos últimos **7 snapshots** (`SEARCHY_BACKUP_KEEP`).
- Suporta cópia off-site opcional via `rclone` definindo `SEARCHY_RCLONE_REMOTE` (ex.: Google Drive, S3 ou Cloudflare R2).

Executar manualmente:
```bash
sudo bash /opt/searchy/backup.sh
```

---

## Perfis de Acesso (RBAC) e Primeiro Acesso

O sistema possui 4 níveis de permissão:

| Perfil | Permissões Principais |
| :--- | :--- |
| **`OWNER`** | Acesso total: configurações da loja, gestão de equipe (`users`), auditoria (`audit_logs`), catálogo, pedidos, Studio, IA e Live. |
| **`EDITOR`** | Gestão de catálogo, categorias, cupons, mídia, lookbook, Searchy Studio, IA & Embeddings e Live Commerce. |
| **`OPERATOR`** | Operação de pedidos, estoque, trocas/devoluções e controle da Live Commerce. |
| **`CUSTOMER`** | Compras, checkout, wishlist, pedidos próprios, solicitações de troca e avaliações. |

### Como assumir a conta Proprietária (`OWNER`)
Por segurança, **não existem senhas de administrador hardcoded no código**:
1. Em um ambiente recém-criado, acesse o login administrativo na loja e utilize o fluxo de **Primeiro Acesso (`claim-owner`)** para definir o nome, e-mail e senha da conta `OWNER`.
2. Como alternativa de emergência em produção, você pode definir `ADMIN_PASSCODE` no `.env` para autenticar como proprietário usando a senha configurada no servidor.

---

## Live Commerce, IA & Cupons Iniciais

### Live Commerce
- Acesse **Admin → Live Commerce** para colar o link de qualquer transmissão ao vivo ou vídeo do YouTube, editar título/mensagem fixada, alternar o status (`LIVE`, `UPCOMING`, `ENDED`), conversar no chat como apresentadora e clicar em **Disparar Oferta** em qualquer peça para aplicar desconto relâmpago instantaneamente na tela de todos os espectadores conectados.
- O sistema já inicia com uma sessão demonstrativa configurada (`live-main-1`) pronta para testes — lembre-se de substituir o link do YouTube placeholder antes de uma apresentação oficial.

### Cupons Pré-cadastrados (Seed)
- `BEMVINDO10` — 10% de desconto (pedido mínimo R$ 150,00; teto R$ 100,00).
- `PRIMEIRACOMPRA` — R$ 40,00 de desconto fixo (pedido mínimo R$ 250,00).
- `LINHO15` — 15% de desconto (pedido mínimo R$ 350,00; teto R$ 150,00).
- *(Nota: o banner da Live menciona `LIVE20` apenas como texto ilustrativo; caso queira aceitar esse código no checkout além do desconto automático do card da Live, cadastre `LIVE20` na aba **Cupons** do Admin.)*

### Reindexação de Embeddings (IA)
- Ao cadastrar ou editar produtos, o sistema indexa vetores automaticamente se `autoIndexOnSave` estiver ativo e `GEMINI_API_KEY` estiver configurada.
- Também é possível reindexar todo o catálogo manualmente em **Admin → IA & Embeddings**.

---

## Principais Endpoints da API (`/api/v1`)

| Grupo | Exemplos de Rotas |
| :--- | :--- |
| **Saúde & Loja** | `GET /health`, `GET /store-settings`, `GET /studio/published` |
| **Autenticação** | `GET /auth/status`, `POST /auth/claim-owner`, `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` |
| **Catálogo & Busca** | `GET /categories`, `GET /products`, `GET /products/:slug`, `GET /products/:slug/recommendations` |
| **IA & Embeddings** | `POST /search/semantic`, `POST /search/visual`, `GET /admin/embeddings/status`, `POST /admin/embeddings/reindex` |
| **Checkout & Pós-venda** | `POST /shipping/calculate`, `POST /coupons/validate`, `POST /checkout/reserve`, `POST /checkout/orders`, `POST /payments/simulate-confirm`, `GET /customer/orders`, `POST /orders/lookup`, `POST /returns` |
| **Live Commerce** | `GET /live/current`, `GET /live/stream` (SSE), `POST /live/chat`, `POST /live/react`, `PUT /admin/live/session`, `POST /admin/live/highlight` |
| **Admin & Studio** | `/admin/products`, `/admin/orders`, `/admin/coupons`, `/admin/media`, `/admin/lookbook`, `/admin/studio/*`, `/admin/users`, `/admin/audit-logs` |

---

## Scripts NPM

| Comando | Descrição |
| :--- | :--- |
| `npm run dev` | Inicia o servidor Express + Vite em modo desenvolvimento na porta `3000`. |
| `npm run build` | Gera o bundle de produção do frontend em `dist/`. |
| `npm start` | Inicia o servidor Express em modo produção (`NODE_ENV=production`). |
| `npm run lint` | Executa checagem de tipos TypeScript (`tsc --noEmit`). |
| `npm run clean` | Remove artefatos de build (`dist` e `server.js`). |
