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
7. [Backup, Persistência e Atualizações Seguras](#backup-persistência-e-atualizações-seguras)
8. [Perfis de Acesso (RBAC) e Primeiro Acesso](#perfis-de-acesso-rbac-e-primeiro-acesso)
9. [Live Commerce, Auditoria de Preços, Lote & IA](#live-commerce-auditoria-de-preços-lote--ia)
10. [Principais Endpoints da API (`/api/v1`)](#principais-endpoints-da-api-apiv1)
11. [Scripts NPM](#scripts-npm)

---

## Principais Funcionalidades

### Loja & Experiência do Cliente
- **Vitrine Boutique Responsiva (Estilo Editorial + Conversão Ágil):** Navegação por carrossel circular de categorias, bloco **SuperOfertas / Ofertas Relâmpago** com contagem regressiva e faixa de cupons, lançamentos, banner hero configurável, guia de medidas dinâmico por categoria e páginas detalhadas de produto (cores, tamanhos, estoque em tempo real, avaliações verificadas com feedback de caimento e peças semelhantes).
- **Busca Semântica e Visual por IA (`gemini-embedding-2`):**
  - **Busca por Texto Inteligente:** Entende intenção, estilo, tecido e ocasião (ex.: *"vestido fresco para casamento de dia"*), combinando similaridade vetorial (`768` dimensões por padrão) com reforço lexical e fallback automático por palavras-chave.
  - **Busca Visual por Imagem:** Envio de foto da galeria ou câmera (até 4 MB em JPEG, PNG ou WebP) para encontrar peças equivalentes no catálogo usando embeddings multimodais.
  - **Recomendações Complementares ("Complete o Look"):** Sugere peças de categorias complementares com base em vetores salvos e regras de composição.
- **Lookbook Editorial Interativo:** Publicações editoriais com *hotspots* clicáveis diretamente sobre a imagem (ou vídeo) para visualizar e adicionar cada peça do look ao carrinho.
- **Acesso Unificado (Entrar / Minha Conta):** Botão **Entrar** no cabeçalho (ou **Perfil** no celular) para clientes acompanharem pedidos, trocas, endereços e lista de desejos; o botão **Gestão** fica totalmente oculto para visitantes e clientes comuns, aparecendo somente após login de equipe (`OWNER`, `EDITOR` ou `OPERATOR`) ou pela rota direta `/gestao`.
- **Live Commerce em Tempo Real (YouTube + SSE + Voz WebRTC P2P + Destaque Polimórfico):**
  - Transmissão de vídeo incorporada via YouTube (`www.youtube.com/embed` com `referrerPolicy="strict-origin-when-cross-origin"`), abertura sob clique via capa **Assistir Live**, botão **Destravar Player** e atualizações instantâneas via *Server-Sent Events* (`/api/v1/live/stream`) com payload público enxuto e cacheado.
  - **Destaque Polimórfico (`Produto da Loja` ou `Achadinho`):** Permite alternar ao vivo entre peças próprias (tamanhos, estoque real, sacola, checkout e Pricing Guard) e **Achadinhos** de curadoria externa (código `#ACH`, loja parceira, preço referencial, cupom copiável e redirecionamento server-side `/go?source=LIVE`).
  - **Narração ao Vivo por Voz (WebRTC P2P Unilateral):** Permite narrar ao vivo sobre um vídeo gravado do YouTube com áudio em tempo real direto para os clientes (somente ouvinte, nunca pede microfone do visitante), com **auto-ducking** e **relógio de sessão** no servidor.
- **Página Pública de Achadinhos (`/achadinhos`):**
  - Vitrine dedicada com busca instantânea por código (`#ACH`), título ou loja parceira, filtros por origem, link direto `?achadinho=CODIGO`, boas práticas de transparência/divulgação (identificação clara de loja externa, `rel="noopener noreferrer sponsored"` e contagem anônima via `/api/v1/achadinhos/:codeOrId/go?source=PAGE`).
  - Exibição condicional no topo da vitrine quando existem achadinhos publicados e bloco opcional `achadinhos_showcase` no **Searchy Studio**.
- **Carrinho, Checkout Protegido e Pós-venda:**
  - Cálculo de frete e barra de progresso de frete grátis.
  - Reserva temporária de estoque no checkout, suporte a **Idempotency-Key** e validação server-side de margem (**Pricing Guard**) com registro de `pricing_snapshot` congelado por pedido.
  - Pagamento simulado/integrado com **PIX (QR Code + copia e cola)** e **Cartão de Crédito com parcelamento**.
  - Aplicação de cupons de desconto, histórico de pedidos, lista de desejos (*wishlist*) e solicitação de **troca de tamanho/cor ou devolução**.

### Painel Administrativo & Searchy Studio
- **Dashboard Analítico & Estimador de Consumo:** Indicadores de faturamento, pedidos, ticket médio, estoque, movimentações e aba **Consumo & Limites** para estimar uso de disco, RAM, tráfego e chamadas de IA conforme o porte da operação.
- **Catálogo, Variantes, Estoque e Importador em Lote:**
  - Cadastro completo de produtos, variantes (SKU, cor, tamanho, custo/compra, preço, preço promocional, peso/dimensões), imagens e histórico auditável de movimentações de estoque (`ENTRY`, `EXIT`, `ADJUSTMENT`, `RESERVATION`, `RELEASE`).
  - **Importador de Fotos em Lote:** Seleção múltipla de dezenas de fotos (77+ imagens), redimensionamento e compressão WebP no navegador, geração automática de nomes comerciais fictícios e preços/custos com margem segura editáveis antes de salvar, além de limpeza segura em 1 clique para lotes de teste (`[LOTE-TESTE-LIVE]`).
- **Auditoria de Preços & Proteção de Margem (`Pricing Guard`):**
  - Cálculo automático de **piso absoluto** (custo + taxas + despesas fixas) e **piso recomendado** (incluindo margem mínima alvo), com controle configurável de acúmulo entre promoção, cupom e oferta de live.
  - Pré-auditoria automática ao salvar produtos, cupons e ofertas de live, além de auditoria completa sob demanda em lotes e correção assistida.
- **Sala de Direção da Live Commerce em 3 Modos (`LiveDirectorPanel`):**
  - **`Operar agora`:** Monitor do diretor, narração WebRTC P2P (mantidos montados ao trocar de aba), destaque atual (`[Produto da loja | Achadinho]`, cadastro rápido de achadinho, aviso opcional no chat, desfazer destaque por 8s), chat/moderação e respostas rápidas.
  - **`Preparar live`:** Link do YouTube/OBS, modos (`LIVE_MANUAL`, `VIDEO_TIME_AUTO`, `SERVER_PREMIERE_AUTO`), Storyboard + Distribuidor Inteligente, catálogo da loja e Biblioteca de Achadinhos integrada.
  - **`Resultados`:** Vendas recentes, reservas ativas, ranking de cliques em achadinhos (`Live` vs `Página`), gerador local de card `1080×1920` para Stories/WhatsApp, links diretos e manifesto do aplicativo mobile.
- **Biblioteca de Achadinhos (Menu dedicado + Preparar Live):**
  - Cadastro com leitura opcional de metadados OpenGraph protegida contra SSRF (validação DNS/IP privado, limite de redirecionamentos, limite de tamanho/tempo e controle de concorrência), detecção de link duplicado, arquivamento lógico, auditoria administrativa e gerador local de card para Stories/WhatsApp sem APIs pagas.
- **Gestão de Pedidos, Devoluções e Cupons:** Atualização de status de pagamento/separação/envio, aprovação de trocas/devoluções e regras de cupons (`PERCENT` ou `FIXED`).
- **Searchy Studio (Editor Visual Modular):** Personalização da página inicial com blocos reordenáveis, redimensionáveis (`50%` ou `100%`) e ocultáveis individualmente (incluindo SuperOfertas, Categorias, Lançamentos, Lookbook, Live e Achadinhos), paleta de cores, tipografia, rascunho vs. publicação e versionamento com rollback.
- **Biblioteca de Mídia:** Upload local de imagens em `/uploads`, deduplicação por hash SHA-256, organização em pastas (`Alfaiataria`, `Lookbook`, `Banners`, `Tecidos`, `Geral`), tags e ponto focal.
- **Painel de IA & Embeddings (Modo ONG / Custo Zero):** Controle granular do uso da API Gemini com **Modo ONG (`250 req/dia`)** pensado para o Free Tier da Gemini API sem faturamento ativo, cache de consultas e fallback lexical automático.
- **Trilha de Auditoria e Equipe:** Logs de ações sensíveis (`audit_logs`) e gerenciamento de usuários pela conta proprietária (`OWNER`).

---

## Arquitetura e Stack Tecnológica

| Camada | Tecnologias |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide React, Motion |
| **Backend** | Node.js 22, Express 4, Zod (validação), SSE (Live Commerce + sinalização WebRTC) |
| **Voz em Tempo Real** | WebRTC P2P unilateral (somente voz, sinalização em memória, zero gravação em disco, STUN padrão + TURN opcional) |
| **Banco de Dados** | PostgreSQL embarcado via `@electric-sql/pglite` (persistido em `./data/searchy-pg`) + Drizzle ORM |
| **IA & Vetores** | `@google/genai` com modelo `gemini-embedding-2` (texto e imagem) + cache em memória e fallback lexical |
| **Infra & Deploy** | Docker multi-stage (`node:22-slim`), Docker Compose, Caddy Server (HTTPS automático), DuckDNS, Swap 2 GB |

### Por que Monólito Modular + PGlite + Vídeo no YouTube + Voz WebRTC P2P?
Todo o sistema roda em **um único processo Node.js na porta `3000`** (servindo a API `/api/v1/*`, arquivos enviados em `/uploads/*` e o frontend SPA em React). O banco PostgreSQL roda embarcado em disco (`./data/searchy-pg`) sem precisar de um container de banco separado. Na Live Commerce com vídeo gravado + narração ao vivo, o vídeo pesado continua distribuído gratuitamente pelo YouTube enquanto o servidor cuida apenas da sinalização leve em memória e do relógio de sessão, permitindo operar confortavelmente até em VMs gratuitas com **1 GB de RAM** (como `VM.Standard.E2.1.Micro` da Oracle Cloud).

---

## Estrutura do Projeto

```text
.
├── server.ts                          # Ponto de entrada Express + Vite (dev) / estáticos (prod)
├── package.json                       # Dependências e scripts NPM
├── tsconfig.json                      # Configuração TypeScript
├── vite.config.ts                     # Configuração Vite + Tailwind
├── Dockerfile                         # Build multi-stage otimizado para baixa RAM
├── docker-compose.yml                 # Serviço searchy-app com volumes ./data e ./uploads
├── deploy.sh                          # Script único assistido e idempotente para VM Ubuntu 24.04
├── backup.sh                          # Snapshot consistente de ./data e ./uploads (retenção 7 dias)
├── configdns.sh                       # Configurador independente de DuckDNS + Caddy SSL
├── .env.example                       # Modelo das variáveis de ambiente
├── usecase.md                         # Especificação de Casos de Uso (UC-01 a UC-08)
├── infrastructure/
│   ├── docker-compose.yml             # Modelo alternativo de infraestrutura
│   ├── oracle-cloud-deploy.md         # Guia completo de provisionamento na Oracle Cloud
│   └── database/                      # Artefatos auxiliares de banco
├── public/                            # Arquivos públicos estáticos
└── src/
    ├── App.tsx                        # Orquestração da vitrine e navegação principal
    ├── main.tsx                       # Bootstrap React
    ├── index.css                      # Estilos globais (Tailwind CSS v4)
    ├── assets/images/                 # Imagens locais do catálogo, banners e lookbook
    ├── db/
    │   ├── index.ts                   # Inicialização do PGlite e migrações idempotentes automáticas
    │   ├── schema.ts                  # Schema relacional Drizzle ORM
    │   └── seed.ts                    # Seed inicial e sincronização idempotente de catálogo/marca
    ├── shared/
    │   └── domain/
    │       ├── embeddingConfig.ts     # Configurações de embeddings Gemini
    │       ├── liveStoryboard.ts      # Distribuidor inteligente de storyboard e resolução por tempo
    │       ├── liveVoice.ts           # Contratos de narração WebRTC e relógio de sessão
    │       ├── money.ts               # Operações monetárias seguras em centavos
    │       ├── pricingAudit.ts        # Regras de piso absoluto, margem mínima e diagnóstico financeiro
    │       ├── result.ts              # Tipo Result para fluxo funcional
    │       └── studio.ts              # Contratos de blocos modulares do Searchy Studio
    ├── server/
    │   ├── auth/                      # Hash de senha, tokens HMAC persistentes e RBAC
    │   ├── middleware/                # Autenticação opcional/obrigatória e tratamento de erros
    │   ├── routes/api.router.ts       # Rotas REST + SSE da loja, admin, studio, live, voz, auditoria e IA
    │   └── services/
    │       ├── embedding.service.ts           # Indexação e busca vetorial/visual Gemini
    │       ├── liveVoiceSignaling.service.ts  # Sinalização WebRTC P2P em memória + relógio de sessão
    │       ├── pricingAudit.service.ts        # Auditoria financeira em lotes e correção assistida
    │       ├── pricingGuard.service.ts        # Proteção de margem em tempo real (admin e checkout)
    │       └── usageEstimator.service.ts      # Estimador de recursos, disco, banda e IA
    └── ui/
        ├── types.ts                   # Tipagens do frontend
        ├── hooks/                     # Hooks React
        └── components/                # Vitrine, Checkout, Studio, Admin, LiveDirectorPanel,
                                       # SmartStoryboardBuilder, LiveVoiceHostControl,
                                       # LiveVoiceListenerBar, PricingAuditPanel,
                                       # BulkPhotoProductImporter, UsageEstimatorPanel, etc.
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
| `WEBRTC_TURN_URL` | Opcional | URL de servidor TURN (ex.: `turn:seu-turn.exemplo.com:3478`) para redes móveis/NAT restrito na narração de voz. |
| `WEBRTC_TURN_USERNAME` | Opcional | Usuário do servidor TURN (só ativado quando as 3 variáveis `WEBRTC_TURN_*` estão preenchidas). |
| `WEBRTC_TURN_CREDENTIAL` | Opcional | Credencial/senha do servidor TURN (nunca exibida no painel; opcional). |

> **Sobre WebRTC TURN:** As três variáveis `WEBRTC_TURN_*` são **opcionais** e não bloqueiam a inicialização quando vazias. Sem TURN configurado, o sistema usa servidores STUN públicos para conexões P2P diretas sem custo adicional e exibe apenas o aviso *"TURN não configurado; conexões P2P serão utilizadas quando possível."* no painel da Live.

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

Na primeira inicialização, o sistema cria automaticamente o banco PGlite em `./data/searchy-pg`, aplica todas as tabelas e migrações idempotentes e popula o catálogo inicial, categorias, lookbooks, sessão de Live e configurações padrão.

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

O repositório inclui o script **`deploy.sh`**, projetado para subir ou atualizar a loja em servidores **Ubuntu 24.04** (incluindo instâncias gratuitas **Oracle Cloud Always Free `VM.Standard.E2.1.Micro`** de 1 GB RAM ou **`VM.Standard.A1.Flex`**) de forma **assistida e idempotente**:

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
sudo bash backup.sh      # Recomendado antes de atualizações importantes
sudo git pull
sudo bash deploy.sh
```
> **Guia completo da Oracle Cloud:** Veja [infrastructure/oracle-cloud-deploy.md](./infrastructure/oracle-cloud-deploy.md) para detalhes de Security List (portas 80/443), escolha de Shape (1 GB vs ARM Ampere), DuckDNS/Caddy e recomendações de WebRTC P2P vs SFU.

---

## Backup, Persistência e Atualizações Seguras

Todos os dados vivos da aplicação ficam **fora do container**, em duas pastas montadas como volume no `docker-compose.yml`:
- `./data/searchy-pg` — Banco de dados PostgreSQL (PGlite) completo.
- `./uploads` — Imagens enviadas pela Biblioteca de Mídia, produtos e importação em lote.

### Segurança ao atualizar o sistema
Ao rodar `git pull && sudo bash deploy.sh`, o script **não apaga** `./data`, `./uploads` nem `.env`. Na subida da nova versão, `src/db/index.ts` aplica apenas migrações idempotentes (`CREATE TABLE IF NOT EXISTS` e `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`), mantendo produtos, pedidos, clientes e mídias preservados. Ainda assim, recomenda-se executar `sudo bash backup.sh` antes de atualizações grandes.

### Snapshots com `backup.sh`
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
| **`OWNER`** | Acesso total: configurações da loja, auditoria de preços, gestão de equipe (`users`), logs (`audit_logs`), consumo/limites, catálogo, pedidos, Studio, IA e Live. |
| **`EDITOR`** | Gestão de catálogo (incluindo importação em lote), categorias, cupons, mídia, lookbook, Searchy Studio, auditoria de preços, IA & Embeddings e Live Commerce. |
| **`OPERATOR`** | Operação de pedidos, estoque, trocas/devoluções e controle operacional da Live Commerce (incluindo narração de voz). |
| **`CUSTOMER`** | Compras, checkout, wishlist, pedidos próprios, solicitações de troca, avaliações e participação como espectador/ouvinte na Live. |

### Como acessar o Painel Administrativo e assumir a conta Proprietária (`OWNER`)
Por segurança, **o botão "Gestão" fica oculto para visitantes e clientes comuns**, e **não existem senhas de administrador hardcoded no código**:
1. Na vitrine, todos os usuários clicam em **Entrar** no cabeçalho (ou **Perfil** no celular). Assim que um usuário `OWNER`, `EDITOR` ou `OPERATOR` faz login, o botão **Gestão** aparece automaticamente no topo e no perfil.
2. Também é possível abrir o login administrativo diretamente pela URL `/gestao`. Em um ambiente recém-criado, o primeiro acesso (`claim-owner`) permite definir nome, e-mail e senha da conta `OWNER`.
3. Como alternativa de emergência em produção, você pode definir `ADMIN_PASSCODE` no `.env` para autenticar como proprietário usando a senha configurada no servidor.

---

## Live Commerce, Auditoria de Preços, Lote & IA

### Live Commerce — Sala de Direção, Storyboard Inteligente e Voz ao Vivo
- Acesse **Gestão → Ao Vivo** para colar o link de uma transmissão ao vivo ou de um vídeo gravado do YouTube, editar título/mensagem fixada, alternar o status (`LIVE`, `UPCOMING`, `ENDED`) e escolher o modo de sincronização:
  - **`LIVE_MANUAL`:** A apresentadora dispara qualquer peça manualmente com **Disparar Agora**.
  - **`VIDEO_TIME_AUTO`:** As peças aparecem e somem automaticamente conforme o tempo do vídeo (`startSeconds`–`endSeconds`) usando o **Distribuidor Inteligente de Storyboard**.
  - **`SERVER_PREMIERE_AUTO`:** O servidor conduz a estreia sincronizada pelo relógio oficial de início.
- **Seleção de peças para o Storyboard:** Marque o checkbox **"Rodar no Storyboard"** diretamente nos cards do catálogo (ou use **"+ Selecionar visíveis"**, **"Limpar seleção"** e **"Limpar tudo"**) e clique em gerar plano em tempos redondos com base na duração real detectada do vídeo.
- **Narração ao Vivo por Voz (WebRTC P2P):** No bloco de voz da Sala de Direção, a apresentadora abre o microfone e o cliente apenas ouve clicando em **"Ouvir apresentadora"** (com redução automática do áudio do YouTube enquanto ela fala). Recomenda-se iniciar testes com **5–10 ouvintes** na VM de 1 GB e escalar progressivamente até **20–30 ouvintes** antes de avaliar um servidor SFU dedicado.

### Importador de Fotos em Lote (Catálogo & Testes de Live)
- Em **Gestão → Produtos**, clique em **"Importar Fotos em Lote"** (também disponível no topo da tela **Cadastrar Novo Produto**).
- Selecione várias fotos de uma só vez (ex.: 77 peças); o navegador redimensiona e comprime em WebP, gera nomes comerciais fictícios e preços/custos dentro de margem segura para revisão inline e grava em lotes de até 25 itens.
- Produtos criados como lote de teste recebem o marcador `[LOTE-TESTE-LIVE]` e podem ser removidos em 1 clique sem afetar pedidos existentes.

### Auditoria de Preços & Proteção de Margem
- Em **Gestão → Auditoria de Preços**, configure taxas médias de pagamento, despesas fixas, margem mínima desejada, regras de acúmulo (promoção + cupom + live) e se o checkout deve **bloquear** ou **alertar** quando um preço cair abaixo do piso.
- Rode a **Auditoria Completa** sob demanda para identificar SKUs, cupons ou ofertas de live fora do piso e aplicar correções assistidas.

### Cupons Pré-cadastrados (Seed)
- `BEMVINDO10` — 10% de desconto (pedido mínimo R$ 150,00; teto R$ 100,00).
- `PRIMEIRACOMPRA` — R$ 40,00 de desconto fixo (pedido mínimo R$ 250,00).
- `LINHO15` — 15% de desconto (pedido mínimo R$ 350,00; teto R$ 150,00).

### Reindexação de Embeddings (IA)
- Ao cadastrar ou editar produtos, o sistema indexa vetores automaticamente se `autoIndexOnSave` estiver ativo e `GEMINI_API_KEY` estiver configurada.
- Também é possível reindexar todo o catálogo manualmente em **Gestão → IA & Embeddings**.

---

## Principais Endpoints da API (`/api/v1`)

| Grupo | Exemplos de Rotas |
| :--- | :--- |
| **Saúde & Loja** | `GET /health`, `GET /store-settings`, `GET /studio/published`, `GET /app/live/manifest` |
| **Autenticação** | `GET /auth/status`, `POST /auth/claim-owner`, `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` |
| **Catálogo & Busca** | `GET /categories`, `GET /products`, `GET /products/:slug`, `GET /products/:slug/recommendations` |
| **IA & Embeddings** | `POST /search/semantic`, `POST /search/visual`, `GET /admin/embeddings/status`, `POST /admin/embeddings/reindex` |
| **Checkout & Pós-venda** | `POST /shipping/calculate`, `POST /coupons/validate`, `POST /checkout/reserve`, `POST /checkout/orders`, `POST /payments/simulate-confirm`, `GET /customer/orders`, `POST /orders/lookup`, `POST /returns` |
| **Live Commerce & Storyboard** | `GET /live/current`, `GET /live/stream` (SSE), `POST /live/chat`, `POST /live/react`, `PUT /admin/live/session`, `POST /admin/live/highlight` (Produto ou Achadinho), `POST /admin/live/clear-highlight`, `POST /admin/live/premiere/start`, `GET/POST/PUT/DELETE /admin/live/storyboard*` |
| **Achadinhos (Curadoria)** | `GET /achadinhos`, `GET /achadinhos/:codeOrId/go?source=LIVE\|PAGE` (redirecionamento + clique anônimo), `POST /achadinhos/:id/click`, `GET/POST/PUT/DELETE /admin/achadinhos*`, `POST /admin/achadinhos/fetch-metadata` |
| **Narração por Voz (WebRTC)** | `GET /live/voice/state`, `POST /live/voice/join`, `GET /live/voice/listener-stream`, `POST /live/voice/signal`, `POST /live/voice/leave`, `POST /admin/live/voice/start`, `POST /admin/live/voice/sync`, `POST /admin/live/voice/signal`, `POST /admin/live/voice/stop`, `GET /admin/live/voice/host-stream` |
| **Importação em Lote** | `POST /admin/products/bulk-import`, `DELETE /admin/products/bulk-cleanup-demo` |
| **Auditoria de Preços** | `GET/PUT /admin/pricing-audit/policy`, `POST /admin/pricing-audit/run`, `POST /admin/pricing-audit/auto-fix`, `GET /admin/pricing-audit/runs` |
| **Admin, Studio & Consumo** | `/admin/products`, `/admin/orders`, `/admin/coupons`, `/admin/media`, `/admin/lookbook`, `/admin/studio/*`, `/admin/usage/*`, `/admin/users`, `/admin/audit-logs` |

---

## Scripts NPM

| Comando | Descrição |
| :--- | :--- |
| `npm run dev` | Inicia o servidor Express + Vite em modo desenvolvimento na porta `3000`. |
| `npm run build` | Gera o bundle de produção do frontend em `dist/`. |
| `npm start` | Inicia o servidor Express em modo produção (`NODE_ENV=production`). |
| `npm run lint` | Executa checagem de tipos TypeScript (`tsc --noEmit`). |
| `npm run clean` | Remove artefatos de build (`dist` e `server.js`). |
