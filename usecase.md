# Casos de Uso — Searchy, by Edson Grubert

Este documento especifica os principais **Casos de Uso (Use Cases)** da plataforma **Searchy**, detalhando os atores envolvidos, pré-condições, fluxos principais (sucesso) e fluxos alternativos/exceções.

---

## Sumário
1. [UC-01: Busca Semântica e Visual por IA](#uc-01-busca-semântica-e-visual-por-ia)
2. [UC-02: Assistir e Interagir com a Live Commerce](#uc-02-assistir-e-interagir-com-a-live-commerce)
3. [UC-03: Realizar Pedido e Checkout com PIX ou Cartão](#uc-03-realizar-pedido-e-checkout-com-pix-ou-cartao)
4. [UC-04: Gerenciar Catálogo, Variantes e Estoque (Admin)](#uc-04-gerenciar-catálogo-variantes-e-estoque-admin)
5. [UC-05: Personalizar Vitrine no Searchy Studio (Editor Visual)](#uc-05-personalizar-vitrine-no-searchy-studio-editor-visual)
6. [UC-06: Solicitar Troca ou Devolução (Pós-venda)](#uc-06-solicitar-troca-ou-devolução-pós-venda)

---

## UC-01: Busca Semântica e Visual por IA

- **Ator Principal:** Cliente / Visitante da Loja.
- **Resumo:** O usuário busca produtos utilizando linguagem natural descritiva (*ex.: "vestido fresco para casamento de dia"*) ou enviando uma foto/imagem de referência (*busca visual multimodal*), potencializando a precisão com o modelo `gemini-embedding-2`.
- **Pré-condições:** O catálogo de produtos possui vetores indexados (ou o sistema aplica fallback lexical).

### Fluxo Principal (Caminho Feliz):
1. O usuário clica na barra de busca ou no botão de câmera na vitrine.
2. O usuário digita uma frase descritiva **OU** anexa uma imagem (JPEG/PNG/WebP até 4 MB).
3. O sistema envia a requisição para o endpoint `/api/v1/search/semantic` ou `/api/v1/search/visual`.
4. O backend gera o embedding da consulta via SDK do Gemini, compara com os vetores salvos no PGlite (com similaridade coseno e boost lexical) e retorna a lista ordenada de produtos compatíveis.
5. O frontend exibe os produtos correspondentes com destaque para o nível de aderência e fotos de modelo.

### Fluxos Alternativos / Exceções:
- **4a. Limite de cota diária do Gemini atingido:** O sistema registra o aviso e executa automaticamente o fallback por palavras-chave (`keyword_only` ou `keyword_and_vectors`), garantindo que a busca nunca falhe para o usuário.
- **2b. Imagem inválida ou muito pesada (>4MB):** O sistema exibe um aviso de validação orientando o envio de uma imagem menor.

---

## UC-02: Assistir e Interagir com a Live Commerce

- **Ator Principal:** Cliente (espectador) e Administrador/Apresentadora (staff).
- **Resumo:** Transmissão de vídeo ao vivo (YouTube) integrada com chat em tempo real via Server-Sent Events (SSE), reações flutuantes, destaque instantâneo de produtos com desconto relâmpago e compra direta sem sair da live.
- **Pré-condições:** Sessão de live ativa (`live-main-1`) configurada no painel admin.

### Fluxo Principal (Caminho Feliz):
1. O cliente clica em "Assistir Apresentação" na home ou no cabeçalho mobile.
2. O cliente visualiza o player do YouTube, contador dinâmico de espectadores e a barra fixada com o cupom/oferta.
3. O cliente envia uma mensagem no chat ou clica no botão de reação (❤️, 🔥, ✨), que é transmitida instantaneamente via SSE (`/api/v1/live/stream`) para todos os espectadores.
4. O administrador, na aba **Admin → Live Commerce**, seleciona um produto do catálogo e clica em **"Disparar Oferta"** definindo um desconto relâmpago (*ex.: 20% OFF*).
5. O card do produto em destaque aparece instantaneamente na tela do cliente com preço reduzido e botões de **+ Sacola** e **Comprar Agora**.

### Fluxos Alternativos / Exceções:
- **Conexão SSE interrompida:** O navegador reconecta automaticamente de forma transparente.
- **Nenhum produto em destaque:** O painel de oferta flutuante fica oculto para os espectadores até que o apresentador dispare uma nova peça.

---

## UC-03: Realizar Pedido e Checkout com PIX ou Cartão

- **Ator Principal:** Cliente da Loja.
- **Resumo:** Processo de fechamento de carrinho, cálculo de frete, aplicação de cupom, reserva de estoque e pagamento via PIX (com QR Code/Copia e Cola) ou Cartão de Crédito.
- **Pré-condições:** O cliente possui itens adicionados à sacola de compras.

### Fluxo Principal (Caminho Feliz):
1. O cliente acessa a sacola e clica em **Finalizar Compra**.
2. O cliente preenche o endereço de entrega e o sistema calcula o frete (`POST /api/v1/shipping/calculate`).
3. O cliente insere um cupom de desconto válido (*ex.: `BEMVINDO10`*) e valida (`POST /api/v1/coupons/validate`).
4. O cliente seleciona a forma de pagamento (PIX ou Cartão) e confirma o pedido.
5. O sistema reserva o estoque das variantes (`POST /api/v1/checkout/reserve`), cria o pedido com chave de idempotência (`POST /api/v1/checkout/orders`) e gera o QR Code do PIX ou a aprovação do cartão.
6. O sistema limpa o carrinho local e redireciona o cliente para a tela de confirmação do pedido com status de pagamento.

### Fluxos Alternativos / Exceções:
- **Estoque insuficiente para a variante escolhida:** O sistema alerta o usuário informando o estoque disponível atualizado.
- **Cupom expirado ou inválido:** O sistema exibe mensagem de erro explicativa.

---

## UC-04: Gerenciar Catálogo, Variantes e Estoque (Admin)

- **Ator Principal:** Proprietário (`OWNER`) ou Editor (`EDITOR`) / Operador (`OPERATOR`).
- **Resumo:** Cadastro, edição, ativação/desativação de produtos, controle de variantes (SKU, cor, tamanho, preço, dimensões) e ajuste manual ou automático de estoque.
- **Pré-condições:** O usuário está autenticado com perfil de staff com permissão para gerenciar catálogo.

### Fluxo Principal (Caminho Feliz):
1. O administrador acessa **Admin → Catálogo de Produtos**.
2. Clica em **Novo Produto**, preenche nome, categoria, descrição, detalhes de tecido e instruções de cuidado.
3. Adiciona variantes (ex.: cor Areia, tamanho M, preço R$ 389,00, SKU próprio).
4. Faz o upload das fotos na Biblioteca de Mídia e associa como capa e fotos de modelo.
5. Salva o produto. O sistema grava os registros no PGlite, atualiza o inventário inicial e agenda/executa a indexação vetorial por IA (se habilitada).

### Fluxos Alternativos / Exceções:
- **SKU duplicado:** O banco rejeita a inserção por restrição de unicidade e o backend retorna erro amigável.
- **Tentativa de exclusão de produto com pedidos vinculados:** O sistema restringe (`ON DELETE RESTRICT`) para proteger a integridade histórica dos pedidos.

---

## UC-05: Personalizar Vitrine no Searchy Studio (Editor Visual)

- **Ator Principal:** Proprietário (`OWNER`) ou Editor (`EDITOR`).
- **Resumo:** Reordenação, redimensionamento, alteração de visibilidade, estilos de blocos modulares (`hero_banner`, `categories`, `releases`, `lookbook`, `live_commerce`, `catalog_grid`, `editorial_story`) e versionamento.
- **Pré-condições:** Autenticação como `OWNER` ou `EDITOR`.

### Fluxo Principal (Caminho Feliz):
1. O administrador acessa **Admin → Searchy Studio**.
2. Visualiza a tela dividida entre pré-visualização em tempo real e painel de blocos.
3. Altera a largura de um bloco (*de 100% para 50%*), oculta um bloco ou arrasta para reordenar a prioridade na home.
4. Clica em **Publicar Alterações**.
5. O sistema salva a nova versão no banco (`site_layouts` e `layoutVersions`), aplicando instantaneamente as modificações para todos os visitantes da loja.

### Fluxos Alternativos / Exceções:
- **Necessidade de Reverter (Rollback):** O administrador seleciona uma versão anterior no histórico de versões e restaura o layout com um clique.

---

## UC-06: Solicitar Troca ou Devolução (Pós-venda)

- **Ator Principal:** Cliente da Loja.
- **Resumo:** Solicitação de troca de tamanho/cor ou devolução total de um pedido entregue, gerando código de postagem reversa.
- **Pré-condições:** O cliente possui um pedido com status de entrega concluído.

### Fluxo Principal (Caminho Feliz):
1. O cliente acessa o painel de **Meus Pedidos** e seleciona um pedido concluído.
2. Clica em **Solicitar Troca / Devolução**.
3. Seleciona o item desejado, o motivo e o novo tamanho/cor pretendido (*ex.: trocar P por M*).
4. O sistema registra a solicitação (`POST /api/v1/returns`), gera um código de rastreio de postagem reversa e atualiza o status do pedido para `REQUESTED`.
5. O operador visualiza a solicitação no painel **Admin → Devoluções**, aprova e acompanha o recebimento da peça para estorno ou reenvio.

### Fluxos Alternativos / Exceções:
- **Prazo de troca expirado:** O sistema valida a regra de dias corridos desde a entrega e impede a abertura automática da solicitação, instruindo o cliente a contatar o suporte via WhatsApp.
