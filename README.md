# Break+ · SIR

Duas apps que falam com a mesma API (Express + MongoDB, em `server/`):

| App | Quem usa | Abrir | Acesso |
|---|---|---|---|
| **Alunos / docentes** | telemóvel | `http://localhost:8000/` | login: email + password, depois o PIN do cartão |
| **Terminal do bar** | funcionárias, no balcão (tablet/PC) | `http://localhost:8000/terminal/` | login de funcionária (papel `staff`): email + password, depois o PIN |

## Como pôr a funcionar

1. **API** (ver também `server/README.md`):
   ```sh
   cd server
   cp .env.example .env        # preenche MONGODB_URI, JWT_SECRET, CORS_ORIGINS
   npm install
   npm run seed                # APAGA a base de dados e cria produtos + contas de demonstração
   npm run dev                 # API em http://localhost:3000
   ```
2. **Páginas:** serve a pasta do projeto (a raiz, não `server/`) num servidor estático, por exemplo:
   - na raiz do projeto: `python3 -m http.server 8000`, ou
   - VS Code → extensão *Live Server* → "Go Live" (porta 5500).

   A origem das páginas (ex.: `http://localhost:8000`) tem de estar em `CORS_ORIGINS` no `server/.env`.
3. Abre as duas apps (ver a tabela acima). Contas de demonstração: `aluno@demo.pt` / `demo1234` / PIN `1234` e `ana@demo.pt` / `demo1234` / PIN `4321`; no terminal, `bar@demo.pt` / `demo1234` / PIN `9999`. Há ainda três contas IPVC e um guia completo em [`docs/testes.md`](docs/testes.md).
4. Faz um pedido na app dos alunos: aparece logo no terminal (Socket.IO). No terminal avança o pedido (Recebido → A preparar → Pronto → Entregue): o aluno recebe os avisos.

> Não abras os ficheiros com duplo clique (`file://`): a API só aceita pedidos das origens em `CORS_ORIGINS`.
> O terminal acrescenta sozinho a `/` final se o abrires como `/terminal` (sem ela, os caminhos relativos do CSS/JS apontavam para a raiz).

### Arranque rápido (Windows)

Depois de configurares `server/.env` (passo 1), faz duplo clique em **`start.bat`** na raiz do projeto. O script abre duas janelas — API e páginas — e abre as duas apps no browser. Para arrancar sem abrir o browser: `start.bat /nobrowser`.

## Configuração

| Ficheiro | O quê | No git? |
|---|---|---|
| `server/.env` | `MONGODB_URI`, `JWT_SECRET`, `CORS_ORIGINS`, `PORT`, `DATA_JS` (ver `server/.env.example`) | **não** |
| `js/config.js` | `apiUrl` das duas apps (vazio = mesmo computador, porta 3000) | sim |
| variáveis da Vercel | `BREAKPLUS_API_URL` → gera `dist/js/config.js` no build | — (só no deploy) |

O servidor recusa arrancar se faltar `MONGODB_URI` ou `JWT_SECRET`, ou se o MongoDB não for um replica set.

O catálogo da API é a fonte verdadeira de nomes, preços, stock, alergénios e avaliações. Para levar ao Atlas alterações feitas em `shared/data.js` **sem apagar contas, pedidos nem stock**, corre:

```sh
cd server && npm run products:update
```

`npm run seed` continua a apagar tudo; `products:update` só atualiza/cria produtos. Mudando um preço diretamente na base de dados, a app e o total cobrado usam esse valor sem mudar código.

O terminal não tem chaves no frontend: as rotas `/api/terminal` exigem a sessão de uma conta com o papel `staff`, e cada ação fica registada com o nome da funcionária.

### Conta do terminal

| Email | Password | PIN | Papel |
|---|---|---|---|
| `bar@demo.pt` | `demo1234` | `9999` | `staff` |

O `npm run seed` cria-a. Numa base de dados que já tem dados (ex.: a do Render), cria-a **sem apagar nada** com:

```sh
cd server
MONGODB_URI="<connection string do Atlas>" npm run create-staff                     # conta acima
MONGODB_URI="<...>" npm run create-staff -- maria@ipvc.pt "Maria Silva" <password> <pin>   # outra funcionária
```

As três contas IPVC (`goncalo.rodrigues@ipvc.pt`, `tiagojacome@ipvc.pt`, `matiomacedo@ipvc.pt`) também são criadas pelo seed e podem ser adicionadas a uma base existente com `cd server && npm run users:create` (sem apagar dados). Credenciais e guia de avaliação em [`docs/testes.md`](docs/testes.md).

## Publicar online (Render + Vercel)

A API fica no **Render** e o frontend estático na **Vercel**. O `js/config.js` é **gerado no build** a partir de variáveis de ambiente na Vercel.

### 1. API no Render (Web Service)

| Campo | Valor |
|---|---|
| **Root Directory** | `server` |
| **Build Command** | `npm ci --omit=dev` (ou `npm install --omit=dev`) |
| **Start Command** | `npm start` |
| **Health Check Path** | vazio |
| **Instance Type** | Free (sofre cold starts: a primeira chamada pode demorar ~5 s) |

Variáveis de ambiente:

| Nome | Valor |
|---|---|
| `MONGODB_URI` | connection string do MongoDB Atlas |
| `JWT_SECRET` | segredo aleatório novo |
| `CORS_ORIGINS` | `https://breakplus-one.vercel.app` (o domínio da Vercel; aceita vários separados por vírgula) |
| `NODE_ENV` | `production` |

Não definir `PORT` (o Render atribui) nem `DATA_JS` (o default `../shared/data.js` funciona porque o repositório completo é clonado).

Gerar segredos:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

No MongoDB Atlas, **Network Access** tem de permitir o Render. No plano free os IPs de saída não são fixos, por isso usa `0.0.0.0/0` (mantém uma password forte no utilizador da BD).

### 2. Frontend na Vercel

O projeto da Vercel está ligado a **`goncalobrito/breakplus_mine`**, um espelho deste repositório (a conta da Vercel não tem acesso ao `matiomacedo/BreakPlus`). O clone local empurra para os dois com um só `git push`, porque o `origin` tem dois push URLs. Num clone novo, configura assim:

```bash
git remote set-url --add --push origin https://github.com/matiomacedo/BreakPlus.git
git remote set-url --add --push origin https://github.com/goncalobrito/breakplus_mine.git
```

Não é preciso copiar pastas: o Render segue o `matiomacedo/BreakPlus` e a Vercel o espelho. O push para os dois **não é atómico** e um merge feito no GitHub só chega ao `matiomacedo/BreakPlus`: depois de cada merge faz `git pull` e `git push`, e confirma com `git ls-remote` que os dois `main` estão no mesmo commit.

O `vercel.json` já define o build (`node scripts/build-config.js`) e a pasta publicada (`dist/`). Em **Settings → Environment Variables** define:

| Nome | Valor |
|---|---|
| `BREAKPLUS_API_URL` | `https://breakplus.onrender.com` (o URL do Render, sem `/` no fim) |

O script copia o frontend para `dist/` e gera `dist/js/config.js` (`apiUrl`), usado pelas duas apps.

Em desenvolvimento local nada disto é preciso: continua a usar `js/config.js` como antes.

### 3. Ordem recomendada

1. Atlas → permitir o Render em Network Access.
2. Render → criar o serviço e copiar o URL público.
3. Vercel → definir `BREAKPLUS_API_URL` e fazer deploy.
4. Copiar o domínio final da Vercel para `CORS_ORIGINS` no Render e guardar (o Render reinicia).
5. Abrir a app, entrar e confirmar na consola do browser que não há erros de CORS.
6. Se o domínio da API mudar, sobe `CACHE_VERSION` em `sw.js` para as PWAs instaladas não continuarem com a configuração antiga em cache.

## O que cada uma faz

- **Alunos:** menu, carrinho, *pedir agora* ou *reservar* (só para o dia de hoje, até às **18:00**), saldo, cancelar reservas (até 30 min antes), avisos quando o pedido fica pronto. Depois das 18:00 já não há reservas nesse dia.
- **Terminal:** fila de pedidos (avançar por botão ou barra), reservas por hora de levantamento, stock com +/−, anular pedidos (devolve o saldo e repõe o stock), pausar pedidos na hora e **Resumo** do dia no cabeçalho.

A interface usa transições suaves em botões, chips, cartões e painéis (entrada em cascata, brilho ao pairar, resposta ao toque). Com **movimento reduzido** ativo no sistema, as animações são desligadas automaticamente.

## Horário de funcionamento

O bar abre das **8:00 às 20:00** (`BAR.open` / `BAR.close` em `shared/data.js`, hora de Lisboa). Tanto a app como o servidor calculam o estado a partir desses valores — não há texto fixo “Aberto agora”. O cabeçalho mostra **“Aberto agora”** ou **“Fechado · abre às 08:00”**.

Fora do horário, o botão *Pedir agora* fica desativado e a app passa a reservar. O servidor também recusa pedidos `now` fora do horário com `400` e `reason: "closed"` (teste em `student.test.js`). Reservas continuam disponíveis até às 18:00 do próprio dia, nos intervalos de 30 min.

## Avaliações dos pratos

Depois de um pedido entregue (`done`) aparece no histórico a opção de avaliar o prato. Cada aluno tem **uma avaliação por produto**, que pode editar; só avalia quem-teve um pedido `done` com esse produto (o servidor verifica e devolve `403 rating_forbidden` a quem nunca o pediu).

- Nota de **1 a 5 estrelas** e comentário curto opcional.
- A média (uma casa decimal) e o número de avaliações aparecem no cartão e no detalhe do prato; vêm do `GET /api/menu`.
- No detalhe do prato vêem-se os comentários dos colegas (`GET /api/products/:id/ratings`).
- No terminal, o separador **Avaliações** mostra todas e permite **ocultar comentários impróprios**. Esconder o comentário não altera a nota nem a média; a avaliação volta a aparecer se for reativada.

## Alergénios e preferências

Cada produto tem uma lista `allergens` com identificadores dos **14 alergénios da UE** (Regulamento (UE) 1169/2011): cereais com glúten, crustáceos, ovos, peixe, amendoins, soja, leite, frutos de casca rija, aipo, mostarda, sésamo, sulfitos, tremoço e moluscos.

- O detalhe do prato mostra a lista com ícone e nome; o cartão mostra a nota **“Contém…”**. Com a lista vazia aparece **“Sem alergénios registados”**; se o produto não tiver o campo, aparece **“Informação de alergénios indisponível”**.
- As preferências **Sem glúten** e **Sem lactose** do ecrã **Mais** filtram pelo alergénio real (`gluten` / `milk`), não por etiquetas soltas, e ficam guardadas no dispositivo (por conta).

> Os alergénios atualmente no catálogo são **provisórios**: é preciso pedir ao bar a informação real de cada prato antes de usar a app como fonte oficial.

## Reserva não levantada (regra oficial)

Uma reserva paga com saldo não pode ficar `reserved` para sempre se o balcão não carregar em **Iniciar**. A regra, em `shared/data.js` (lida pelas duas apps e pelo servidor), é:

| Momento | O que acontece |
|---|---|
| **10 min antes** da hora marcada (`autoQueueBeforeMin`) | A reserva entra sozinha na fila como `received`, com a ação `auto_queued` no histórico. O terminal mostra-a na fila sem recarregar. |
| **À hora marcada** | Se continuar por preparar, o cartão fica vermelho no terminal com a identificação **“Atrasada · reembolso às HH:MM”**. |
| **30 min depois** da hora (`noShowGraceMin`) | Se ainda estiver `reserved` ou `received` — ou seja, o balcão **não começou a preparar** — a reserva é cancelada automaticamente (`cancelledBy: "system"`, ação `no_show`): o valor é devolvido ao saldo do aluno, o stock é reposto, a hora fica livre e o aluno recebe um aviso push. |

Se o balcão já carregou em **Preparar agora** (`preparing`, `ready` ou `done`), a reserva **nunca** é cancelada: ela está a ser tratada, mesmo que a hora marcada já tenha passado. O cancelamento é idempotente (nunca reembolsa duas vezes) e corre no arranque da API, uma vez por minuto e também quando as apps leem `/api/state`, `/api/slots` e `/api/terminal/state` (carga preguiçosa). Tudo é feito no servidor, sem depender de nenhuma app aberta.

Teste de aceitação: `node --test --test-concurrency=1 server/test/reservations.test.js` (6 testes).

## Resumo do dia (terminal)

O botão **Resumo** no cabeçalho abre um painel por cima da fila, que continua a correr e a atualizar por trás. Fecha com **Fechar**, com `Esc` ou clicando no fundo. Permite escolher qualquer dia (`YYYY-MM-DD`, por omissão hoje em Lisboa) e mostra: pedidos do dia, faturação, cancelamentos, tempo médio de preparação, reservas pendentes, produtos mais vendidos e um gráfico de pedidos por hora.

As contas são feitas na API, com agregações MongoDB em `Europe/Lisbon`; o terminal só desenha os números (sem nova dependência):

```
GET /api/terminal/summary?day=YYYY-MM-DD   →   { ok, day, orders, revenue, cancelled,
                                                 avgPrepSec, pendingReservations,
                                                 pendingReservationsValue, products[], byHour[24] }
```

Pedidos cancelados contam em `orders`/`cancelled`, mas não em `revenue` nem em `products`. O tempo médio de preparação vem de `queuedAt → readyAt` e as reservas pendentes contam pela hora de levantamento. Sem `day` usa-se hoje; um valor vazio/inválido devolve `400 bad_day`. A rota exige sessão de funcionária (`staff`), como as restantes rotas do terminal. Testes: `node --test --test-concurrency=1 server/test/terminal.test.js`.

## Fila com prioridade justa (terminal)

Os pedidos `received` já não aparecem por ordem de chegada. O terminal usa `shared/queue.js` para decidir qual se começa a preparar a seguir, equilibrando três objetivos:

- **Equidade:** a espera sobe de forma agressiva. A partir de **12 min** há um salto fixo (limite anti-inanição), por isso nenhum pedido fica eternamente atrás de pedidos mais simples.
- **Complexidade:** fora de horas de ponta, os pedidos que demoram mais começam mais cedo; em **hora de ponta** (12:00–14:30 e 17:30–19:15) os itens rápidos ganham prioridade para escoar a fila.
- **Quantidade e agrupamento:** pedidos grandes levam uma penalização que desaparece ao fim de ~7 min de espera. Pedidos com o mesmo produto dominante ganham um bónus e, quando a diferença de prioridade é pequena (≤ 12 pontos), ficam **lado a lado** para o balcão preparar em série. O agrupamento nunca passa à frente de um pedido com prioridade claramente maior.

Os pedidos `preparing` e `ready` ficam nas suas faixas (já estão a ser tratados / à espera de entrega); a prioridade decide sobretudo a ordem dos `received`. Cada cartão mostra `N.º a preparar` e o motivo resumido (espera, limite anti-inanição, agrupamento, hora de ponta).

O motor também pode ser chamado com o formato genérico:

```js
QueueEngine.sort({ current_time: Date.now(), orders, items: ITEMS, context: 'peak_rush' });
// -> { sorted_queue: [{ order_id, position, reasoning, priority_score }], context, diagnostics }
```

As constantes de afinação estão em `QueueEngine.TUNING`. Testes: `node --test server/test/queue.test.js`.

## App instalável (PWA)

A app dos alunos pode ser instalada no ecrã principal e abre em ecrã completo (`display: standalone`).

- `manifest.webmanifest` — nome, ícones (gerados a partir de `icons/icon-300.png`, em `icons/`), cores de `shared/tokens.css` e `start_url`.
- `sw.js` — service worker que guarda a casca da app (HTML, CSS, JS, imagens) para abrir depressa e sem rede. As chamadas a `/api/` **não** são guardadas: os dados continuam a vir do servidor.
- `js/pwa.js` — regista o service worker e guarda o evento de instalação para o botão “Instalar no ecrã principal” (ecrã **Mais**, quando o browser o disponibiliza).
- Sem rede, a app abre a última cópia e mostra o aviso fixo **“Sem ligação · a mostrar os últimos dados”**. A última resposta boa de `/api/state` fica em `localStorage` para o ecrã não aparecer vazio.
- A sessão também fica guardada: sem rede a app abre com a última conta conhecida e **só volta ao login se o servidor recusar mesmo o token (401)**. Se ainda não houver conta guardada, mostra “Sem ligação ao servidor” com **Tentar outra vez** e volta a tentar sozinha quando a rede regressa.

### Testar a instalação

- **Android (Chrome):** abrir a app em `http(s)://…`, menu ⋮ → **Instalar app** (ou **Adicionar ao ecrã principal**). Confirmar que abre sem barra de endereço e com o ícone do Break+.
- **iOS (Safari):** **Partilhar** → **Adicionar ao ecrã principal**. Abre a partir do ícone em ecrã completo.
- O service worker e a instalação exigem `http://localhost` ou HTTPS; por `file://` a app funciona, mas sem cache offline.
- O zoom por pinch (e Ctrl+scroll) funciona nas duas apps, para quem precisa de ampliar o texto. Só o duplo-toque não amplia (`touch-action: manipulation`), e os campos de texto usam 16px para o iOS não ampliar sozinho ao focar.

> Ao alterar ficheiros da app, sobe `CACHE_VERSION` em `sw.js` para os clientes antigos receberem a versão nova.

## Fotografia de perfil

O avatar do ecrã **Mais** mostra a fotografia do utilizador quando existe; sem imagem, mostra a inicial do nome.

- A base de dados guarda o URL no campo `avatar` do utilizador (`server/src/models.js`). Pode ser um path completo (`/ProfilePictureUser/ana.svg`) ou só o nome do ficheiro (`ana.svg`); o cliente completa os nomes com `/ProfilePictureUser/`.
- As imagens ficam em `ProfilePictureUser/` (ver o README da pasta). Os ficheiros de demonstração são `joao.svg` e `ana.svg`.
- O campo é devolvido por `publicUser()` no login, no PIN e em `GET /api/auth/me`, por isso a app já o tem ao entrar e também o guarda na conta em cache para abrir sem rede.
- Se a imagem falhar, o `<img>` é removido e a inicial continua visível como fallback.

## Avisos do pedido como notificação do sistema

O toast dentro da app continua a existir, mas cada mudança de pedido aparece também na **central de notificações** do telemóvel (Notification API + service worker), mesmo com a app aberta.

- A preferência **Aviso de pedido pronto** (ecrã **Mais**) fica guardada em `localStorage` e já não se perde ao recarregar; controla também os avisos de senha chamada e anulação.
- Ao ligar a preferência, o browser pede permissão. Se a preferência já vinha ligada, o pedido é feito no primeiro toque na app.
- Avisos: pedido **pronto**, bar a **chamar a senha** e pedido **anulado pelo bar** (com o valor devolvido).
- Com a app aberta, os avisos reagem às atualizações da `Store` (`shared/api.js`, avisos em tempo real por Socket.IO; polling de 2,5 s só sem ligação) e são mostrados pelo service worker.

### App fechada (Web Push)

Com a app **fechada** é o servidor que envia o aviso, por **Web Push**: o terminal muda o estado do pedido e o servidor notifica os dispositivos subscritos desse aluno. A subscrição é criada no primeiro login com os avisos ligados e renovada a cada arranque (`Notifications.syncPush()`); o servidor guarda-a em `PushSubscription`.

- As chaves **VAPID** são geradas automaticamente no primeiro envio e ficam guardadas na coleção `Setting` (`_id: push`). Não é preciso configurar nada no Render.
- Para as usar a partir do ambiente (opcional), definir `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT` (por omissão `https://breakplus-one.vercel.app`).
- No iPhone, o Web Push só funciona com a app **instalada no ecrã principal** (iOS 16.4+). No Android/Chrome funciona no browser e na PWA.
- As subscrições inválidas (404/410) são apagadas automaticamente.
- A rota `POST /api/push/test` continua disponível para diagnóstico (autenticada): pede ao servidor um aviso Web Push e diz quantos dispositivos o receberam. Serve para confirmar que o servidor está atualizado (`GET /api/version` mostra o commit em produção). Os botões de teste foram retirados do ecrã **Mais**.
- Se o servidor ainda não tiver o Web Push, a rota responde `404` (`reason: not_found`).

### Testar com dois separadores

1. Abrir a app, iniciar sessão e ligar **Aviso de pedido pronto** em **Mais** (aceitar a permissão).
2. Deixar a app noutro separador (ou minimizar a janela).
3. No terminal do bar, avançar um pedido até **Pronto**.
4. Confirmar que aparece a notificação do sistema com o número do pedido.
5. Fechar a app por completo e repetir o passo 3: o aviso deve chegar via Web Push (instalar a PWA no iPhone).

## Estrutura

```
index.html            app dos alunos
manifest.webmanifest  nome, ícones e cores da PWA
sw.js                 service worker: cache da app e base das notificações
icons/                ícones da PWA (fonte: icons/icon-300.png)
js/                   app dos alunos: config, login (auth.js), store.js, estado, UI,
                      notificações do sistema (notifications.js), PWA (pwa.js), eventos
css/                  estilos da app dos alunos (styles.css, auth.css)
terminal/index.html   app do terminal
terminal/js/          store.js (ações do balcão), ui.js, app.js
terminal/css/         estilos do terminal
shared/
  data.js             pratos (preço, alergénios, complexidade), horário do bar e regras das reservas (o servidor também lê este ficheiro)
  queue.js            fila com prioridade justa: espera, complexidade, quantidade e agrupamento
  util.js             funções puras (formatação, datas, totais)
  api.js              requestJson() + createStore(): estado do servidor, atualizado por Socket.IO (polling de recurso)
  tokens.css          cores e sombras comuns às duas apps
  boot.css            ecrã de carregamento inicial (spinner) das duas apps
docs/
  testes.md           credenciais, percurso curto, checklist manual e limitações (Fase 3)
FEITO.MD              verificação das issues marcadas como feitas
scripts/
  build-config.js     build da Vercel: copia o frontend para dist/ e gera os config.js
vercel.json           build e pasta publicada na Vercel
server/               API (ver server/README.md)
  src/student.js        rotas dos alunos: menu, horário, pedidos e avaliações
  src/terminal.js       rotas do balcão: fila, resumo, stock e moderação das avaliações
  src/catalogue.js      envia o catálogo da BD (nome/preço/stock/alergénios/avaliações)
  src/update-products.js  atualiza/cria produtos na BD sem apagar dados (npm run products:update)
  src/reservations.js   regra da reserva não levantada (fila automática + no-show)
  src/summary.js        agregações do resumo diário do terminal
images/               logótipo e fotos dos pratos (caminhos vêm da BD; shared/data.js só semeia/faz fallback)
ProfilePictureUser/   fotografias de perfil (avatar dos utilizadores)
```

Cada app cria a sua `Store` com `createStore()` (`shared/api.js`), injetando a forma de falar com o servidor
(o aluno e a funcionária com o token de sessão) e as suas ações de escrita. As vistas só falam com `Store`.

### Correr os testes

```sh
cd server && npm test                              # ou, na raiz:
node --test --test-concurrency=1 server/test/*.test.js
```

Usa um MongoDB em memória, nunca a base de dados de `server/.env`. `--test-concurrency=1` evita que os
testes com relógio simulado se influenciem entre si. São 143 testes, entre eles:

- `student.test.js` — login, pedidos, cardápio da BD, horário (`closed`) e avaliações (403 e atualização);
- `terminal.test.js` — proteção das rotas, resumo do dia e moderação das avaliações;
- `reservations.test.js` — fila automática 10 min antes e reembolso 30 min depois;
- `realtime.test.js`, `server.test.js` e os restantes módulos (fila, ofertas, estado do servidor).

Para validar as duas apps à mão (credenciais, percurso curto, checklist e limitações), ver [`docs/testes.md`](docs/testes.md). O mapa das issues fechadas verificadas está em [`FEITO.MD`](FEITO.MD).

Estados de um pedido: `reserved` → `received` → `preparing` → `ready` → `done` (ou `cancelled`).
