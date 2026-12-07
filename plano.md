# Plano de Evolução — Painel da Live em 3 Modos, Página Pública de Achadinhos & Destaque Unificado

> **Status:** **Concluído (Fases 1 a 5 implementadas e validadas com custo R$ 0,00).**  
> **Estratégia Executada:** Painel da Live reorganizado em 3 modos (`Operar agora`, `Preparar live`, `Resultados`), biblioteca e página pública `/achadinhos` com boas práticas de transparência, redirecionamento server-side `/go` para cliques anônimos, container polimórfico (`LocalProductHighlight` | `AchadinhoHighlight`) na Live com estado explícito `NONE | PRODUCT | ACHADINHO`, gerador local de card Stories/WhatsApp, Modo ONG na Gemini API e cache/coalescência no broadcast SSE.

---

## 1. Avaliação Técnica & O Que Foi Filtrado da Proposta

Ambas as propostas têm **100% de lógica** e se complementam perfeitamente quando combinadas com a nova página pública de Achadinhos:

### O que vamos adotar (alta utilidade, baixo risco)
1. **Manter uma única página de Live (sem duplicar a tela de transmissão):**  
   A tela da Live (`LiveCommerceView.tsx`) continua única, mas a área de destaque deixa de ser exclusiva de produto local e passa a ser um container polimórfico:
   ```text
   LiveHighlightContainer
   ├── LocalProductHighlight   (produto próprio: variantes, estoque, sacola, checkout, Pricing Guard)
   └── AchadinhoHighlight      (curadoria externa: código, imagem, título, preço opcional, loja parceira, botão "Ver achadinho")
   ```
2. **Reorganizar o `LiveDirectorPanel.tsx` em 3 modos na mesma página:**
   - **`Operar agora`** (padrão ao abrir): Monitor + Destaque atual (`[Produto | Achadinho]` + `[Exibir] [Trocar] [Pausar]`) + Chat/Moderação + Respostas rápidas + Narração por voz.
   - **`Preparar live`**: Link do YouTube, título, status, desconto padrão, modo de operação, Storyboard + Distribuidor Inteligente, Catálogo da loja (escolher conteúdo) e Biblioteca de Achadinhos.
   - **`Resultados`**: Vendas recentes, reservas ativas, cliques em achadinhos (Live vs Página), atalhos WhatsApp/Instagram Direct, links diretos e manifesto do aplicativo mobile.
3. **Separar colunas no banco sem "falsificar" produto como achadinho:**  
   Manter `live_sessions.active_product_id` exatamente como está e adicionar colunas aditivas:
   - `active_highlight_type`: `'PRODUCT' | 'ACHADINHO'` (default `'PRODUCT'`)
   - `active_achadinho_id`: referência opcional ao achadinho ativo.
4. **Código curto do achadinho (`code`, ex.: `ACH-01` ou `042`) + busca rápida + cadastro rápido:**  
   Facilita muito falar o número na live (*"peça o achadinho 42"*) e encontrar o item em segundos tanto no painel quanto na página pública `/achadinhos`.
5. **Nova página pública `/achadinhos` na vitrine Searchy:**  
   Diferente de "criar outra página de Live" (que seria redundante), ter uma **página pública de vitrine de Achadinhos** resolve um problema real: quem assiste depois da live ou chega pelo link da bio encontra todos os achadinhos organizados por código/imagem, aumentando o tráfego na loja e os cliques mesmo fora do horário da transmissão.

### O que filtramos / ajustamos para evitar problemas
1. **Ordem de construção corrigida (Página de Achadinhos ANTES de mexer no vídeo da Live):**  
   Primeiro criamos a tabela, CRUD e a **página pública `/achadinhos`** (Fases 2 e 3) e validamos imagem, código, link externo, aviso legal brasileiro e contagem de cliques de forma isolada. Só na **Fase 4** conectamos os Achadinhos ao vídeo/SSE da Live. Assim, o player da Live não fica instável enquanto a biblioteca de achadinhos nasce.
2. **Mensagem automática no chat ao publicar achadinho = opcional (checkbox ligado/desligado):**  
   Publicar no chat automaticamente é ótimo, mas durante testes ou trocas rápidas pode poluir o chat. Portanto, terá um toggle simples no bloco de destaque (`"Avisar no chat ao destacar"`).
3. **Link externo vs. link interno (decisão arquitetural):**  
   - **Recomendação para começar:** Achadinho nasce focado em **link externo/parceiro (`destinationType: 'EXTERNAL'`)**, mantendo separação cristalina entre *Produto Searchy* (compra interna) e *Achadinho* (link externo).
   - O campo `destination_type` (`'EXTERNAL' | 'INTERNAL_PRODUCT'`) já fica previsto no schema para, no futuro, permitir apontar um achadinho para um produto próprio sem refatoração — mas sem misturar os dois fluxos no primeiro lançamento.
4. **Proteção obrigatória do WebRTC / Monitor ao trocar de aba:**  
   No `LiveDirectorPanel.tsx`, `LiveVoiceHostControl` (microfone + conexões P2P WebRTC + SSE) e o monitor do YouTube **nunca podem ser desmontados** ao alternar entre `Operar agora`, `Preparar live` e `Resultados` (usar ocultação via CSS `hidden` ou barra fixa de voz ativa).

---

## 2. Regras Brasileiras de Transparência e Conformidade (Página `/achadinhos` e Card na Live)

> *Nota: diretrizes práticas de produto e conformidade técnica para e-commerce/curadoria no Brasil; para validação jurídica formal, recomenda-se revisão de advogado ou contador da marca.*

Para exibir links de terceiros (Shopee, Amazon, Mercado Livre, lojas parceiras, programas de afiliados) dentro do domínio da Searchy sem induzir o cliente a erro:

1. **Identificação Clara de Site Externo — CDC (Lei nº 8.078/1990, Art. 6º III e Art. 31):**
   - Exibir de forma visível, **antes do clique**, o selo da origem: **`Vendido por {sourceLabel}`** (ex.: *Vendido por Shopee*, *Loja Parceira*).
   - O botão de ação deve deixar explícito o redirecionamento externo: **`Ver achadinho na {sourceLabel} ↗`** (nunca usar *"Adicionar à sacola"* ou *"Comprar na Searchy"* em item externo).
2. **Transparência de Afiliado / Publicidade — CDC Art. 36 + Guia CONAR:**
   - Exibir faixa informativa discreta e fixa no topo/rodapé da página `/achadinhos` e legenda curta no card da Live:
     > *"Curadoria Searchy (Links de Parceiros/Afiliados): os itens desta página são vendidos e entregues por lojas externas parceiras. Alguns links podem gerar comissão de afiliado para a Searchy, sem nenhum custo adicional para você."*
3. **Responsabilidade por Preço, Estoque, Entrega e Garantia (CDC + Termos de Afiliados):**
   - Como preços de sites parceiros mudam a qualquer momento (e programas como Amazon Associates restringem exibir preço fixo desatualizado), o campo de preço do achadinho será **opcional e referencial (`priceLabel`)**, acompanhado do aviso:
     > *"Preços de referência e disponibilidade podem variar sem aviso prévio. Valor final, frete, pagamento, entrega, trocas e garantia são de responsabilidade exclusiva da loja parceira de destino."*
4. **LGPD (Lei nº 13.709/2018) e Marco Civil da Internet (Lei nº 12.965/2014):**
   - **Aviso de saída:** informar que ao abrir o link o cliente acessa um ambiente externo sujeito aos termos e política de privacidade do site parceiro.
   - **Contagem de cliques sem dados pessoais:** o endpoint de clique registra apenas incremento numérico agregado (`click_count`, `live_click_count`, `page_click_count`), sem armazenar CPF, e-mail, IP em claro ou dados sensíveis.
5. **Segurança Técnica e SEO:**
   - Backend valida rigorosamente `destinationUrl` aceitando somente `https://` (ou `http://`), bloqueando `javascript:` e URLs malformadas.
   - Links externos abrem sempre com `target="_blank" rel="noopener noreferrer sponsored"` (segurança contra tabnabbing + marcação correta `sponsored` exigida pelo Google para links de afiliados).
   - **Isolamento do Pricing Guard:** Achadinhos nunca entram na auditoria de margem (`pricingGuard.service.ts`) nem no checkout/carrinho da Searchy.

---

## 3. Contrato de Dados Planejado

### 3.1 Tabela `achadinhos` (PostgreSQL / PGlite — 100% aditiva)
| Coluna | Tipo | Uso |
| :--- | :--- | :--- |
| `id` | `TEXT PK` | Identificador único |
| `code` | `TEXT UNIQUE NOT NULL` | Código curto falado na live (ex.: `001`, `ACH-12`) |
| `title` | `TEXT NOT NULL` | Nome curto do achadinho |
| `description` | `TEXT` | Observação breve de curadoria (opcional) |
| `image_url` | `TEXT NOT NULL` | Foto do item (upload via Biblioteca de Mídia ou URL) |
| `price_label` | `TEXT` | Texto opcional de preço de referência (ex.: `Ref. R$ 59,90`) |
| `source_label` | `TEXT NOT NULL` | Nome da loja parceira (ex.: `Shopee`, `Amazon`, `Mercado Livre`) |
| `destination_type` | `TEXT NOT NULL DEFAULT 'EXTERNAL'` | `'EXTERNAL'` (padrão) ou `'INTERNAL_PRODUCT'` (futuro) |
| `destination_url` | `TEXT NOT NULL` | Link de destino validado (`https://...`) |
| `coupon_code` | `TEXT` | Cupom opcional da loja parceira |
| `click_count` | `INTEGER NOT NULL DEFAULT 0` | Total de cliques |
| `live_click_count` | `INTEGER NOT NULL DEFAULT 0` | Cliques originados na Live |
| `page_click_count` | `INTEGER NOT NULL DEFAULT 0` | Cliques originados na página `/achadinhos` |
| `is_published` | `BOOLEAN NOT NULL DEFAULT true` | Controla visibilidade na página pública `/achadinhos` |
| `is_active` | `BOOLEAN NOT NULL DEFAULT true` | Arquivamento lógico sem perder histórico de cliques |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | Auditoria |

### 3.2 Extensão Aditiva em `live_sessions`
```sql
ALTER TABLE live_sessions ADD COLUMN IF NOT EXISTS active_highlight_type TEXT NOT NULL DEFAULT 'PRODUCT';
ALTER TABLE live_sessions ADD COLUMN IF NOT EXISTS active_achadinho_id TEXT;
```

### 3.3 Contrato Polimórfico no Frontend (`src/shared/domain/liveHighlight.ts`)
```ts
export type LiveHighlight =
  | {
      type: 'LOCAL_PRODUCT';
      product: LiveActiveProduct;
    }
  | {
      type: 'ACHADINHO';
      id: string;
      code: string;
      title: string;
      imageUrl: string;
      priceLabel?: string | null;
      sourceLabel: string;
      destinationType: 'EXTERNAL' | 'INTERNAL_PRODUCT';
      destinationUrl: string;
      couponCode?: string | null;
    };
```

---

## 4. Plano Detalhado em 5 Fases (Ordem Otimizada e Segura)

### Fase 1 — Reorganização do Painel da Live em 3 Modos (Risco Muito Baixo | Zero mudança de API/Banco)
**Objetivo:** Deixar o `LiveDirectorPanel.tsx` enxuto e operacional para conduzir uma live sozinho imediatamente, sem mexer em nenhuma rota nem no banco.

- **Como fazer:**
  1. Adicionar estado `directorMode: 'OPERATE' | 'PREPARE' | 'RESULTS'` (padrão `'OPERATE'`).
  2. Limpar o cabeçalho fixo:
     - Exibir: status da live, espectadores, curtidas, reservas ativas e botão `Colocar Ao Vivo / Encerrar Live` (com confirmação rápida ao encerrar).
     - Mostrar `Próxima Cena` **apenas** se `scenes.length > 0`.
     - Mostrar `Iniciar Estreia 00:00` **apenas** se `playbackMode === 'SERVER_PREMIERE_AUTO'`.
  3. Organizar os blocos existentes:
     - **`Operar agora`:** Monitor do vídeo + Narração WebRTC + Destaque Atual (com ações rápidas `[Exibir] [Trocar] [Pausar]`) + Chat/Moderação + Respostas Rápidas.
     - **`Preparar live`:** Modo de Operação + Link/Configurações do YouTube + Storyboard/Distribuidor Inteligente + Catálogo da Loja (focado em selecionar peças para o roteiro).
     - **`Resultados`:** Vendas recentes (WhatsApp/Direct) + Links diretos + Integração App Mobile.
  4. **Blindagem de WebRTC/Monitor:** Manter `LiveVoiceHostControl` e o monitor montados via CSS (`hidden` quando fora de `Operar agora`) + faixa compacta de aviso no topo caso o microfone esteja aberto enquanto a apresentadora consulta outra aba.
- **Onde impacta:**
  - Apenas `src/ui/components/LiveDirectorPanel.tsx` (e extração opcional de subcomponentes visuais em `src/ui/components/live/`).
  - **Zero impacto** em banco, API, SSE, `LiveCommerceView` ou vitrine pública.

---

### Fase 2 — Fundação de Achadinhos no Backend & Biblioteca no Admin (Risco Baixo | Sem mexer na Live ainda)
**Objetivo:** Criar toda a infraestrutura de dados, segurança de links e gestão administrativa dos Achadinhos isoladamente, antes de expor ao público ou à Live.

- **Como fazer:**
  1. Criar `src/shared/domain/liveHighlight.ts` com schemas Zod e validação rigorosa de URL (`https://` ou `http://`) e normalização de `code` (uppercase, sem espaços).
  2. Adicionar tabela `achadinhos` em `src/db/schema.ts` e migração idempotente (`CREATE TABLE IF NOT EXISTS`) em `src/db/index.ts`, junto com as 2 colunas opcionais em `live_sessions` (`active_highlight_type`, `active_achadinho_id`).
  3. Criar endpoints em `src/server/routes/api.router.ts`:
     - Públicos:
       - `GET /api/v1/achadinhos` — lista achadinhos ativos e publicados (suporta busca por `q` = código, título ou loja parceira).
       - `POST /api/v1/achadinhos/:id/click` — incrementa `click_count` e `page_click_count` ou `live_click_count` conforme `source: 'PAGE' | 'LIVE'`.
     - Administrativos (`OWNER` / `EDITOR`, com leitura liberada para `OPERATOR`):
       - `GET /api/v1/admin/achadinhos`
       - `POST /api/v1/admin/achadinhos`
       - `PUT /api/v1/admin/achadinhos/:id`
       - `DELETE /api/v1/admin/achadinhos/:id`
  4. Criar o componente de gestão `src/ui/components/live/AchadinhosLibraryManager.tsx` (com upload/seleção pela Biblioteca de Mídia, geração automática de código sequencial editável, loja parceira, link externo, preço opcional, cupom e checkbox "Exibir na página pública /achadinhos") e montá-lo na aba **`Preparar live`** (e/ou atalho no Admin).
- **Onde impacta:**
  - `src/shared/domain/liveHighlight.ts` (novo)
  - `src/db/schema.ts`, `src/db/index.ts`
  - `src/server/routes/api.router.ts`
  - `src/ui/types.ts`
  - `src/ui/components/live/AchadinhosLibraryManager.tsx` (novo)
  - **Zero impacto** na reprodução da Live, SSE ou checkout de produtos locais.

---

### Fase 3 — Nova Página Pública `/achadinhos` na Vitrine (Risco Baixo | Conformidade Brasileira Completa)
**Objetivo:** Lançar a página pública de **Achadinhos** da Searchy, já testável e divulgável no Instagram/WhatsApp mesmo antes de mexer no vídeo da Live.

- **Como fazer:**
  1. Criar `src/ui/components/AchadinhosPageView.tsx`:
     - Cabeçalho editorial no padrão visual da Searchy + barra de busca instantânea por **código** (ex.: `042`), título ou loja parceira (com filtro rápido por loja).
     - **Bloco fixo de transparência (Regras Brasileiras — CDC / CONAR / LGPD):** explica de forma clara e elegante que os itens são curadoria de parceiros/afiliados vendidos por sites externos, que preços são de referência sujeitos a alteração no site de destino e que entrega/troca/garantia pertencem à loja parceira.
     - Grade de cards de achadinho: imagem, badge de código (`#042`), selo `Vendido por {sourceLabel}`, título, preço referencial (quando preenchido), cupom copiável (quando houver) e botão **`Ver achadinho na {sourceLabel} ↗`** (`target="_blank" rel="noopener noreferrer sponsored"` + disparo silencioso de `POST /api/v1/achadinhos/:id/click` com `source: 'PAGE'`).
     - Botão de compartilhar link direto da página ou de um achadinho específico (`?achadinho=042` para pré-filtrar/destacar o item falado nos stories ou na live).
  2. Integrar navegação limpa em `src/App.tsx` e `src/ui/components/MobileAppHeader.tsx`:
     - Suportar rota direta `/achadinhos` (e query `?achadinho=CODIGO`) via `syncFromUrl` em `App.tsx`, além de link discreto no menu da vitrine (exibido automaticamente quando houver achadinhos publicados ou configurável).
     - **Atenção:** não adicionar botão de sacola/carrinho nesses cards para manter separação jurídica e visual total em relação aos produtos próprios.
- **Onde impacta:**
  - `src/ui/components/AchadinhosPageView.tsx` (novo)
  - `src/App.tsx` (roteamento `/achadinhos` + renderização da view)
  - `src/ui/components/MobileAppHeader.tsx` (atalho opcional "Achadinhos" no menu)
  - **Zero impacto** no player da Live ou no checkout.

---

### Fase 4 — `LiveHighlightContainer` na Live Única (`Produto` | `Achadinho`) + Troca Rápida na Operação (Risco Médio)
**Objetivo:** Conectar os Achadinhos já prontos e testados à tela única da Live via SSE, sem alterar a lógica do produto local.

- **Como fazer:**
  1. **Backend & SSE (`src/server/routes/api.router.ts`):**
     - Estender `POST /api/v1/admin/live/highlight` para aceitar:
       - `{ highlightType: 'PRODUCT', productId, flashDiscountPercent? }` (comportamento atual intacto + `Pricing Guard`).
       - `{ highlightType: 'ACHADINHO', achadinhoId, announceInChat?: boolean }` (define `active_highlight_type = 'ACHADINHO'`, `active_achadinho_id`, opcionalmente cria mensagem automática da apresentadora no chat com código + link `/achadinhos?achadinho=CODIGO` ou link direto, e transmite via SSE).
     - Garantir que `POST /api/v1/admin/live/clear-highlight` limpe tanto `active_product_id` quanto `active_achadinho_id`.
     - Atualizar `getEnrichedLiveSession()` para retornar `activeHighlight` (tipo unificado `LiveHighlight | null`) mantendo `activeProduct` retrocompatível.
  2. **Tela do Cliente (`src/ui/components/LiveCommerceView.tsx`):**
     - Extrair o card atual de produto local para `src/ui/components/live/LocalProductHighlight.tsx` (mantendo 100% da lógica de tamanhos, cores, estoque, `+ Sacola` e `Comprar Agora`).
     - Criar `src/ui/components/live/AchadinhoHighlight.tsx` (imagem, código, título, preço opcional de referência, badge `Link parceiro · {sourceLabel}`, aviso curto *"Vendido e entregue por site externo"*, cupom copiável se existir e botão **`Ver achadinho ↗`** disparando `POST /api/v1/achadinhos/:id/click` com `source: 'LIVE'`).
     - Criar `src/ui/components/live/LiveHighlightContainer.tsx` alternando limpo entre `LocalProductHighlight` e `AchadinhoHighlight`.
     - **Regra de prioridade em `VIDEO_TIME_AUTO`:** se a apresentadora disparar um achadinho manualmente durante o vídeo gravado (`activeHighlight.type === 'ACHADINHO'`), o achadinho permanece em destaque até ela clicar em **Pausar** ou voltar para um produto local.
  3. **Painel do Diretor — Modo `Operar agora` (`LiveDirectorPanel.tsx`):**
     - No bloco **Destaque atual**, adicionar seletor **`[ Produto da loja | Achadinho ]`** com ações unificadas **`[Exibir] [Trocar] [Pausar]`**.
     - No modo `Achadinho`: busca rápida por código/nome + botão **"Cadastro rápido"** (imagem, título, loja parceira, preço opcional, link → salva e já destaca) + checkbox `"Avisar no chat ao destacar"`.
- **Onde impacta:**
  - `src/server/routes/api.router.ts`
  - `src/ui/components/LiveCommerceView.tsx`
  - `src/ui/components/LiveDirectorPanel.tsx`
  - Novos componentes: `src/ui/components/live/LiveHighlightContainer.tsx`, `LocalProductHighlight.tsx`, `AchadinhoHighlight.tsx`.

---

### Fase 5 — Aba `Resultados` Completa, Desduplicação Catálogo × Storyboard & QA Final (Risco Baixo)
**Objetivo:** Consolidar métricas de operação (vendas + cliques de achadinhos), finalizar a limpeza entre Catálogo e Storyboard e atualizar a documentação do repositório.

- **Como fazer:**
  1. **Aba `Resultados` (`LiveResultsSection.tsx`):**
     - Cards consolidados: **Vendas recentes**, **Reservas ativas**, **Cliques em Achadinhos (Live + Página `/achadinhos`)** e **Espectadores/Curtidas**.
     - Ranking **"Achadinhos mais clicados"** mostrando código, loja parceira, cliques na Live, cliques na página pública, botão para copiar link direto (`/achadinhos?achadinho=CODIGO`) e atalho para reexibir na live.
     - Vendas recentes com botões **WhatsApp** e **Direct IG**, links diretos e bloco recolhível do manifesto mobile (`/api/v1/app/live/manifest`).
  2. **Desduplicação final em `Preparar live`:**
     - Catálogo da loja focado exclusivamente em *"Escolher peças"* (marcar para Storyboard); Storyboard focado em *"Organizar sequência, tempos e preços"*.
  3. **Documentação e QA completo:**
     - Atualizar `README.md`, `usecase.md` e `infrastructure/oracle-cloud-deploy.md`.
     - Rodar `npm run build` + `npm run lint` e validar todo o checklist abaixo.

---

## 5. Mapa de Impacto por Fase

| Fase | Entrega Principal | Banco? | API/SSE? | Tela do Cliente? | Pode publicar sozinha? |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **Fase 1** | Painel da Live em 3 modos (`Operar agora`, `Preparar live`, `Resultados`) + proteção WebRTC | Não | Não | Não | **Sim** |
| **Fase 2** | Tabela `achadinhos`, validação de URL, CRUD admin + biblioteca no painel | Sim (aditivo) | Sim (novo) | Não | **Sim** |
| **Fase 3** | Nova página pública `/achadinhos` com busca por código e conformidade legal BR | Não | Não | Sim (nova view) | **Sim** |
| **Fase 4** | `LiveHighlightContainer` (`LocalProductHighlight` \| `AchadinhoHighlight`) + SSE + chat opcional | Não | Sim (retrocompatível) | Sim (`LiveCommerceView`) | **Sim** |
| **Fase 5** | Aba `Resultados` com cliques Live/Página + limpeza final + QA + `.md` | Não | Não | Não | **Sim** |

---

## 6. Checklist de Validação Obrigatório

- [ ] **Voz WebRTC contínua:** Ligar o microfone em `Operar agora`, alternar para `Preparar live` e `Resultados` e confirmar que nenhum ouvinte desconecta nem há corte de áudio.
- [ ] **Conformidade legal brasileira em `/achadinhos` e na Live:** Confirmar selo da loja parceira visível antes do clique, texto de transparência de afiliado/site externo, preço marcado como referência, ausência de carrinho para item externo e atributos `target="_blank" rel="noopener noreferrer sponsored"`.
- [ ] **Validação de segurança de links:** Tentar cadastrar URL inválida (`javascript:alert(1)`, texto solto) e confirmar rejeição pelo backend.
- [ ] **Produto local 100% preservado:** Testar destaque de produto próprio, desconto relâmpago, seleção de tamanho/cor, `+ Sacola`, `Comprar Agora` e validação do `Pricing Guard`.
- [ ] **Troca em tempo real via SSE:** Alternar `Produto da loja` → `Achadinho` → `Pausar` e verificar atualização imediata em desktop e mobile, com registro correto de cliques (`LIVE` vs `PAGE`).
- [ ] **Deploy seguro na Oracle VM:** Executar `sudo bash backup.sh` antes de subir a Fase 2/4, seguido de `sudo git pull && sudo bash deploy.sh`, garantindo integridade de `./data/searchy-pg` e `./uploads`.
