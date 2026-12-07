# Casos de Uso — Searchy, by Edson Grubert

Este documento especifica os principais **Casos de Uso (Use Cases)** da plataforma **Searchy**, detalhando os atores envolvidos, pré-condições, fluxos principais (sucesso) e fluxos alternativos/exceções.

---

## Sumário
1. [UC-01: Busca Semântica e Visual por IA](#uc-01-busca-semântica-e-visual-por-ia)
2. [UC-02: Live Commerce, Storyboard Inteligente e Disparo de Ofertas](#uc-02-live-commerce-storyboard-inteligente-e-disparo-de-ofertas)
3. [UC-03: Realizar Pedido e Checkout Protegido (PIX ou Cartão)](#uc-03-realizar-pedido-e-checkout-protegido-pix-ou-cartão)
4. [UC-04: Gerenciar Catálogo, Variantes, Estoque e Importação em Lote](#uc-04-gerenciar-catálogo-variantes-estoque-e-importação-em-lote)
5. [UC-05: Personalizar Vitrine no Searchy Studio (Editor Visual)](#uc-05-personalizar-vitrine-no-searchy-studio-editor-visual)
6. [UC-06: Solicitar Troca ou Devolução (Pós-venda)](#uc-06-solicitar-troca-ou-devolução-pós-venda)
7. [UC-07: Auditoria Financeira e Proteção de Margem (Pricing Guard)](#uc-07-auditoria-financeira-e-proteção-de-margem-pricing-guard)
8. [UC-08: Narração ao Vivo por Voz (WebRTC P2P) sobre Vídeo Gravado](#uc-08-narração-ao-vivo-por-voz-webrtc-p2p-sobre-vídeo-gravado)
9. [UC-09: Curadoria de Achadinhos, Página Pública e Destaque na Live](#uc-09-curadoria-de-achadinhos-página-pública-e-destaque-na-live)

---

## UC-01: Busca Semântica e Visual por IA

- **Ator Principal:** Cliente / Visitante da Loja.
- **Resumo:** O usuário busca produtos utilizando linguagem natural descritiva (*ex.: "vestido fresco para casamento de dia"*) ou enviando uma foto/imagem de referência (*busca visual multimodal*), potencializando a precisão com o modelo `gemini-embedding-2`.
- **Pré-condições:** O catálogo de produtos possui vetores indexados (ou o sistema aplica fallback lexical).

### Fluxo Principal (Caminho Feliz):
1. O usuário clica na barra de busca ou no botão de câmera na vitrine.
2. O usuário digita uma frase descritiva **OU** anexa uma imagem (JPEG/PNG/WebP até 4 MB).
3. O sistema envia a requisição para `/api/v1/search/semantic` ou `/api/v1/search/visual`.
4. O backend gera o embedding da consulta via SDK do Gemini, compara com os vetores salvos no PGlite (com similaridade coseno e boost lexical) e retorna a lista ordenada de produtos compatíveis.
5. O frontend exibe os produtos correspondentes com destaque para o nível de aderência e fotos de modelo.

### Fluxos Alternativos / Exceções:
- **4a. Limite de cota diária do Gemini atingido ou chave ausente:** O sistema registra o aviso e executa automaticamente o fallback por palavras-chave (`keyword_only` ou `keyword_and_vectors`), garantindo que a busca nunca falhe para o usuário.
- **2b. Imagem inválida ou muito pesada (> 4 MB):** O sistema exibe aviso de validação orientando o envio de uma imagem menor.

---

## UC-02: Live Commerce, Storyboard Inteligente e Disparo de Ofertas

- **Ator Principal:** Cliente (espectador) e Equipe/Apresentadora (`OWNER`, `EDITOR` ou `OPERATOR`).
- **Resumo:** Transmissão ao vivo ou vídeo gravado do YouTube integrado com chat em tempo real via *Server-Sent Events* (SSE), reações flutuantes, distribuição automática de peças em tempos redondos (Storyboard Inteligente) e disparo manual de ofertas relâmpago com compra direta sem sair da tela.
- **Pré-condições:** Sessão de live ativa (`live-main-1`) configurada em **Gestão → Ao Vivo**.

### Fluxo Principal (Caminho Feliz):
1. Após fazer login como equipe pelo botão **Entrar** (ou pela rota `/gestao`), o diretor acessa a **Sala de Direção (Gestão → Ao Vivo)**, cola o link do vídeo/live do YouTube e escolhe o modo de operação: **Ao Vivo Manual (`LIVE_MANUAL`)**, **Tempo do Vídeo (`VIDEO_TIME_AUTO`)** ou **Estreia pelo Servidor (`SERVER_PREMIERE_AUTO`)**.
2. Para transmissões com roteiro, a equipe marca os checkboxes **"Rodar no Storyboard"** nos cards do catálogo (ou usa **"+ Selecionar visíveis"** / **"Limpar tudo"**). O **Distribuidor Inteligente** detecta automaticamente a duração do vídeo do YouTube, sugere intervalos em tempos redondos (`AUTO_SMART` ou `CUSTOM_FIXED`) e gera a linha do tempo proporcional sem repetir peças em sequência.
3. O cliente acessa a Live na loja, clica em **Assistir Live** sobre a capa do vídeo (carregando o embed oficial `www.youtube.com/embed` com `referrerPolicy` anti-bot) e acompanha contador de espectadores, mensagem fixada, chat e reações (❤️, 🔥, ✨) sincronizados via SSE (`/api/v1/live/stream`).
4. No modo manual, a apresentadora clica em **"Disparar Agora"** em qualquer peça; nos modos automáticos, o card da peça aparece e desaparece automaticamente na janela configurada (`startSeconds`–`endSeconds`, exibida como `MM:SS–MM:SS`).
5. O cliente vê o preço com desconto relâmpago da live e clica em **+ Sacola** ou **Comprar Agora** sem interromper o vídeo.

### Fluxos Alternativos / Exceções:
- **Conexão SSE interrompida:** O navegador reconecta automaticamente de forma transparente.
- **Aviso anti-bot ou confirmação manual do YouTube:** O botão de ativar som só aparece após confirmação real de reprodução, e o cliente pode clicar em **Destravar Player** na barra inferior para interagir diretamente com o player do YouTube.
- **Duração do vídeo não detectada automaticamente:** O diretor pode informar manualmente a duração ou o passo fixo em segundos e recalcular a linha do tempo.
- **Fim da janela de exibição (`endSeconds`) atingido:** O card flutuante de oferta é ocultado automaticamente até a próxima cena programada ou disparo manual.

---

## UC-03: Realizar Pedido e Checkout Protegido (PIX ou Cartão)

- **Ator Principal:** Cliente da Loja.
- **Resumo:** Processo de fechamento de carrinho com cálculo de frete, validação de cupom, validação server-side de piso de preço (**Pricing Guard**), reserva de estoque, criação idempotente do pedido com `pricing_snapshot` congelado e pagamento via PIX ou Cartão de Crédito.
- **Pré-condições:** O cliente possui itens adicionados à sacola de compras.

### Fluxo Principal (Caminho Feliz):
1. O cliente acessa a sacola e clica em **Finalizar Compra**.
2. O cliente informa o endereço de entrega e o sistema calcula o frete (`POST /api/v1/shipping/calculate`).
3. O cliente insere opcionalmente um cupom de desconto válido (*ex.: `BEMVINDO10`*) validado via `POST /api/v1/coupons/validate`.
4. O cliente seleciona a forma de pagamento (PIX ou Cartão) e confirma o pedido.
5. O backend valida estoques, executa a checagem de margem (`pricingGuard.service.ts`), reserva os SKUs (`POST /api/v1/checkout/reserve`), cria o pedido com **Idempotency-Key** (`POST /api/v1/checkout/orders`) gravando o `pricing_snapshot` congelado (custo, descontos, piso e margem daquele momento) e gera o QR Code PIX ou aprovação do cartão.
6. O sistema limpa o carrinho local e exibe a confirmação do pedido com status de pagamento.

### Fluxos Alternativos / Exceções:
- **Estoque insuficiente para a variante escolhida:** O sistema alerta o cliente informando o estoque disponível atualizado.
- **Cupom expirado, inválido ou fora da regra de acúmulo:** O sistema retorna mensagem explicativa sem concluir o desconto indevido.
- **Preço final abaixo do piso configurado (modo bloqueio ativo):** O backend bloqueia o checkout com erro claro para evitar venda com prejuízo e registra o incidente para o administrador.

---

## UC-04: Gerenciar Catálogo, Variantes, Estoque e Importação em Lote

- **Ator Principal:** Proprietário (`OWNER`) ou Editor (`EDITOR`) / Operador (`OPERATOR`).
- **Resumo:** Cadastro individual ou importação em lote de dezenas de fotos com geração assistida de nomes e preços seguros, edição de variantes (SKU, cor, tamanho, custo, preço, preço promocional, dimensões) e controle auditável de estoque.
- **Pré-condições:** Usuário autenticado com perfil de staff autorizado.

### Fluxo Principal — Cadastro Individual:
1. O administrador acessa **Gestão → Produtos** e clica em **Cadastrar Novo Produto**.
2. Preenche nome, categoria, descrição, composição, cuidados e adiciona variantes com **Compra/Custo (R$)**, **Preço (R$)**, **Preço Promo (opcional)** e estoque.
3. Seleciona ou envia fotos pela Biblioteca de Mídia e define a foto de capa.
4. Ao salvar, o sistema executa a pré-auditoria de margem, grava os registros no PGlite, atualiza o inventário inicial e dispara a indexação vetorial por IA (quando habilitada).

### Fluxo Principal — Importação de Fotos em Lote (ex.: 77+ peças para Live):
1. Em **Gestão → Produtos**, o administrador clica em **"Importar Fotos em Lote"** (também acessível no topo de **Cadastrar Novo Produto**).
2. Seleciona ou arrasta múltiplas imagens; o navegador redimensiona e comprime cada foto em WebP automaticamente.
3. O sistema gera nomes comerciais fictícios, categoria sugerida, custo e preço de venda com margem segura; o operador pode editar qualquer campo inline antes de confirmar.
4. Ao clicar em importar, o frontend envia em lotes seguros (`POST /api/v1/admin/products/bulk-import`, até 25 itens por lote), marcando lotes de teste com `[LOTE-TESTE-LIVE]`.
5. Quando desejar limpar os produtos fictícios de teste, o operador usa o botão de limpeza em 1 clique (`DELETE /api/v1/admin/products/bulk-cleanup-demo`), que remove apenas itens de teste sem pedidos vinculados.

### Fluxos Alternativos / Exceções:
- **SKU duplicado:** O banco rejeita por unicidade e o backend retorna mensagem amigável.
- **Tentativa de exclusão de produto com pedidos vinculados:** O sistema protege a integridade histórica (`ON DELETE RESTRICT`) e preserva o item inclusive durante a limpeza de lotes de teste.

---

## UC-05: Personalizar Vitrine no Searchy Studio (Editor Visual)

- **Ator Principal:** Proprietário (`OWNER`) ou Editor (`EDITOR`).
- **Resumo:** Reordenação, redimensionamento (`50%` ou `100%`), ativação/ocultação individual de blocos modulares (incluindo `hero_banner`, `super_ofertas` / ofertas relâmpago com cupons, `categories` circular, `releases`, `lookbook`, `live_commerce`, `catalog_grid` e `editorial_story`), tema visual e versionamento com rollback.
- **Pré-condições:** Autenticação como `OWNER` ou `EDITOR`.

### Fluxo Principal (Caminho Feliz):
1. O administrador acessa **Gestão → Searchy Studio**.
2. Visualiza a pré-visualização em tempo real ao lado do painel de blocos modulares.
3. Ajusta largura (`50%` / `100%`), alterna a visibilidade de qualquer bloco, personaliza textos/banners/cores ou reordena a prioridade na página inicial.
4. Clica em **Publicar Alterações**.
5. O sistema grava a nova versão publicada (`site_layouts` e `layoutVersions`), refletindo imediatamente para todos os visitantes da loja.

### Fluxos Alternativos / Exceções:
- **Necessidade de Reverter (Rollback):** O administrador seleciona uma versão anterior no histórico e restaura o layout com um clique.

---

## UC-06: Solicitar Troca ou Devolução (Pós-venda)

- **Ator Principal:** Cliente da Loja e Operador (`OPERATOR` / `OWNER`).
- **Resumo:** Solicitação de troca de tamanho/cor ou devolução total de um pedido entregue, gerando código de postagem reversa.
- **Pré-condições:** O cliente possui um pedido com status de entrega concluído dentro do prazo.

### Fluxo Principal (Caminho Feliz):
1. O cliente acessa **Meus Pedidos** e seleciona um pedido concluído.
2. Clica em **Solicitar Troca / Devolução**.
3. Seleciona o item desejado, o motivo e o novo tamanho/cor pretendido (*ex.: trocar P por M*).
4. O sistema registra a solicitação (`POST /api/v1/returns`), gera o código de postagem reversa e atualiza o status para `REQUESTED`.
5. O operador acompanha em **Gestão → Devoluções**, aprova a solicitação e conclui o estorno ou reenvio após o recebimento da peça.

### Fluxos Alternativos / Exceções:
- **Prazo de troca expirado:** O sistema valida os dias corridos desde a entrega e impede abertura automática, orientando contato via WhatsApp da loja.

---

## UC-07: Auditoria Financeira e Proteção de Margem (Pricing Guard)

- **Ator Principal:** Proprietário (`OWNER`) ou Editor (`EDITOR`).
- **Resumo:** Monitoramento contínuo e sob demanda dos preços de catálogo, promoções, cupons e ofertas de live contra o piso absoluto (custo + taxas + despesas fixas) e piso recomendado (margem alvo), evitando vendas no prejuízo.
- **Pré-condições:** Produtos cadastrados com custo unitário informado e política financeira configurada em **Gestão → Auditoria de Preços**.

### Fluxo Principal (Caminho Feliz):
1. O administrador acessa **Gestão → Auditoria de Preços** e define taxas médias (cartão/PIX), despesas fixas, margem mínima alvo, regras de acúmulo (promoção, cupom, live) e comportamento no checkout (alertar ou bloquear).
2. Sempre que um produto, cupom ou oferta de live é salvo, o backend realiza uma **pré-auditoria parcial** imediata destacando qualquer violação de piso.
3. O administrador clica em **Executar Auditoria Completa** (`POST /api/v1/admin/pricing-audit/run`), que varre o catálogo em lotes e classifica itens em saudável, abaixo da margem alvo ou abaixo do piso absoluto (risco de prejuízo).
4. Para os itens críticos, o administrador revisa as sugestões e aciona a **Correção Assistida** (`POST /api/v1/admin/pricing-audit/auto-fix`) ou ajusta manualmente os preços/descontos.

### Fluxos Alternativos / Exceções:
- **SKU sem custo cadastrado:** A auditoria sinaliza o item como alerta de custo ausente para que o lojista preencha o valor de compra antes de liberar promoções agressivas.

---

## UC-08: Narração ao Vivo por Voz (WebRTC P2P) sobre Vídeo Gravado

- **Ator Principal:** Apresentadora (`OWNER`, `EDITOR` ou `OPERATOR`) e Cliente (espectador/ouvinte).
- **Resumo:** Transmissão de áudio ao vivo unilateral (somente a apresentadora fala; o cliente apenas escuta) via WebRTC P2P sobre um vídeo gravado hospedado no YouTube, sincronizada por relógio de sessão no servidor e com auto-ducking no navegador do cliente.
- **Pré-condições:** Sessão de live ativa com vídeo do YouTube configurado e permissão de microfone concedida apenas no dispositivo da apresentadora.

### Fluxo Principal (Caminho Feliz):
1. Na **Sala de Direção (Gestão → Ao Vivo)**, a apresentadora define o limite de ouvintes P2P (`5`, `10`, `20` ou `30`, padrão `10`) e clica em **Abrir Microfone (Narrar ao Vivo)**.
2. O backend inicia o estado de voz em memória (`POST /api/v1/admin/live/voice/start`), registra a âncora oficial do **relógio de sessão** (momento de início + posição atual do vídeo) e abre o canal SSE de sinalização (`/api/v1/admin/live/voice/host-stream`). Nenhum áudio é gravado em disco.
3. Na loja, os espectadores recebem o aviso em tempo real e clicam no botão **"Ouvir apresentadora"** (exigido pelas políticas de autoplay de navegadores móveis).
4. O navegador do cliente se conecta como **receptor exclusivo (`recvonly`)** via WebRTC P2P (`POST /api/v1/live/voice/join` + `/api/v1/live/voice/signal`) sem nunca pedir acesso ao microfone do cliente.
5. Ao conectar, o cliente calcula a posição esperada do vídeo pelo relógio de sessão e ajusta o player do YouTube automaticamente caso o atraso seja >= 3 segundos. Enquanto a apresentadora fala, o navegador aplica **auto-ducking**, baixando o volume do vídeo do YouTube para `18%` e restaurando suavemente quando ela silencia ou encerra a fala.
6. Ao terminar a apresentação, a apresentadora clica em **Encerrar Narração** (`POST /api/v1/admin/live/voice/stop`), encerrando todas as conexões P2P com limpeza imediata de memória.

### Fluxos Alternativos / Exceções:
- **TURN não configurado:** O sistema utiliza servidores STUN padrão para conexões P2P diretas sem bloquear a inicialização e exibe no painel apenas o aviso informativo *"TURN não configurado; conexões P2P serão utilizadas quando possível."*
- **Limite de ouvintes P2P atingido:** Novos espectadores continuam assistindo ao vídeo do YouTube, chat e ofertas normalmente, recebendo aviso educado de que a sala de voz atingiu a lotação configurada.
- **Rede corporativa/4G com NAT estrito (sem TURN):** Caso a negociação P2P não complete em uma rede específica, o cliente continua acompanhando o vídeo e as ofertas normalmente; opcionalmente, o administrador pode configurar `WEBRTC_TURN_URL`, `WEBRTC_TURN_USERNAME` e `WEBRTC_TURN_CREDENTIAL` no `.env`.

---

## UC-09: Curadoria de Achadinhos, Página Pública e Destaque na Live

- **Ator Principal:** Equipe (`OWNER`, `EDITOR` ou `OPERATOR`) e Visitante/Cliente.
- **Resumo:** Cadastro de itens externos de curadoria (**Achadinhos**) com código curto (`#ACH`), leitura opcional de link protegida contra SSRF, exibição na página pública `/achadinhos`, destaque ao vivo na mesma tela da Live alternando com produtos próprios e geração local de card `1080×1920` para Stories/WhatsApp com custo zero.
- **Pré-condições:** Usuário autenticado como `OWNER` ou `EDITOR` para cadastrar/editar achadinhos (`OPERATOR` pode destacar durante a live).

### Fluxo Principal (Caminho Feliz):
1. O administrador acessa **Gestão → Achadinhos** ou **Gestão → Ao Vivo → Preparar live** (ou usa **Cadastrar rápido** em **Operar agora**), cola um link `https://` de loja parceira e opcionalmente clica em **Puxar dados** para preencher título, foto e origem automaticamente (com fallback manual imediato caso o site externo bloqueie leitura).
2. O sistema alerta caso o link já tenha sido cadastrado em outro achadinho, valida URL segura (`https://` em produção), salva o item com código curto único (`ACH-001`, etc.) e registra entrada na trilha de auditoria.
3. Visitantes acessam `/achadinhos` (link exibido automaticamente no topo quando há achadinhos publicados) ou um link direto `?achadinho=CODIGO`, filtram por código/título/loja e clicam em **Ver achadinho na {loja} ↗**.
4. O clique passa pela rota `/api/v1/achadinhos/:codeOrId/go?source=PAGE` (ou `source=LIVE`), que incrementa de forma anônima os contadores de cliques (`clickCount`, `liveClickCount`, `pageClickCount`) sem coletar dados pessoais e redireciona com `302` e `Referrer-Policy: no-referrer`.
5. Durante a Live, em **Operar agora**, a apresentadora alterna no mesmo painel entre **Produto da loja** e **Achadinho** (com aviso opcional no chat e botão temporário **Desfazer destaque** por 8 segundos). Na tela do espectador, o `LiveHighlightContainer` troca instantaneamente o card para `AchadinhoHighlight` sem botão de sacola/checkout da loja.
6. Em **Resultados**, a equipe acompanha o ranking de achadinhos mais clicados (`Live` vs `Página`), pode re-destacar qualquer item em 1 clique ou gerar o card pronto para Stories/WhatsApp localmente no navegador via Canvas.

### Fluxos Alternativos / Exceções:
- **Modo `VIDEO_TIME_AUTO` ativo ao destacar um Achadinho:** O backend alterna automaticamente para `LIVE_MANUAL` e notifica a apresentadora para impedir que o roteiro de vídeo sobrescreva o achadinho no ar.
- **Link externo bloqueado por SSRF ou protocolo inválido:** O backend rejeita endereços privados, loopback, metadata de cloud ou protocolos inseguros, permitindo sempre o preenchimento manual seguro com URL `https://`.
- **Exclusão de achadinho com histórico:** O sistema aplica arquivamento lógico (`isActive = false`) preservando métricas históricas de cliques e trilha de auditoria.

