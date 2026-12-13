# Break+ server

API Express + Mongoose para a app dos alunos (`/api/*`) e para o terminal do bar (`/api/terminal/*`).

## Arrancar

1. MongoDB (**tem de ser um replica set**, ver abaixo). Atlas: cluster gratuito → Database Access (utilizador) → Network Access (o teu IP) → Connect → copiar a connection string.
2. `cp .env.example .env` e preenche:
   - `MONGODB_URI`: a connection string.
   - `JWT_SECRET`: valor aleatório (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).
   - `CORS_ORIGINS`: de onde abres as páginas, ex.: `http://localhost:8000` (porta do `npm run dev` na raiz).
3. `npm install && npm run seed && npm run dev`
   - ⚠️ `npm run seed` **apaga** todas as coleções da base de dados indicada em `MONGODB_URI`.
   - `npm run create-staff` só acrescenta a conta do terminal (`bar@demo.pt` / `demo1234` / PIN `9999`, ou `-- <email> <nome> <password> <pin>`), sem apagar nada.
   - `npm run users:create` cria as três contas IPVC de teste que faltem; nas existentes não mexe em password, PIN, saldo nem pedidos (credenciais em `docs/testes.md`).
4. Testar: `curl localhost:3000/api/version`. O terminal usa o login de uma conta com o papel `staff` (o seed cria `bar@demo.pt` / `demo1234` / PIN `9999`).

5. Atualizar/Adicionar Produtos: Para atualizar ou adicionar produtos a partir de shared/data.js sem apagar pedidos, utilizadores ou outras coleções, executa npm run products:update na pasta server. O stock dos produtos existentes é preservado; produtos novos começam com stock 20, salvo se shared/data.js definir outro valor.

O servidor recusa arrancar (com a razão na consola) se faltar `MONGODB_URI` ou `JWT_SECRET`, ou se o MongoDB não for um replica set.

## Porque é que preciso de um replica set?

Os pedidos e os cancelamentos mexem no stock, no saldo e no histórico numa **transação**, e o MongoDB só tem transações num replica set.
- **Atlas:** já é um replica set, não tens de fazer nada.
- **mongod local:** arranca-o com `mongod --replSet rs0 --dbpath <pasta>` e corre uma vez `rs.initiate()` no `mongosh`. Depois usa `MONGODB_URI=mongodb://127.0.0.1:27017/breakplus?replicaSet=rs0`.

## Rotas

| Quem | Rotas | Proteção |
|---|---|---|
| Alunos/docentes | `POST /api/auth/login`, `POST /api/auth/pin`, `GET /api/auth/me`, `GET /api/state`, `POST /api/orders`, `POST /api/orders/:id/cancel`, `GET /api/slots`, `POST /api/wallet/topup`, `GET /api/menu`, `GET /api/orders/mine`, `POST /api/ratings`, `GET /api/products/:id/ratings`, `POST /api/gifts/lookup`, `POST /api/gifts`, `POST /api/gifts/:code/claim`, `POST /api/push/subscribe`, `.../unsubscribe`, `.../test`, `GET /api/push/status` | token de sessão (password + PIN) de um aluno/docente; `GET /api/auth/me` aceita qualquer papel |
| Públicas | `GET /api/version` (commit em produção), `GET /api/push/public-key`, `GET /api/product-images/:name` | nenhuma |
| Terminal | `GET /api/terminal/state`, `GET /api/terminal/menu`, `POST /api/terminal/products`, `PUT /api/terminal/products/:id`, `PUT /api/terminal/products/:id/active`, `POST /api/terminal/products/photo`, `GET /api/terminal/summary?day=YYYY-MM-DD`, `POST /api/terminal/orders/:id/status`, `.../notify`, `.../cancel`, `POST /api/terminal/stock/:id`, `POST /api/terminal/paused`, `GET /api/terminal/ratings`, `POST /api/terminal/ratings/:id/visibility` | token de sessão de uma conta `staff` (outro papel → 403) |
| Tempo real | Socket.IO em `/socket.io/`: evento `changed` `{ type }` depois de cada escrita (a app volta a pedir o seu `/state`). Sala por aluno (só os seus pedidos/saldo) e sala do terminal (todos) | `auth: { token }` (sessão completa; contas `staff` entram na sala do terminal). Pedidos: `order` ao dono e ao terminal, `queue` (sem dados) aos outros |

`:id` é o identificador único do pedido (`_id`). A senha mostrada ao aluno e no balcão (`ticket`) recomeça em 1 todos os dias (Europe/Lisbon), por isso repete-se entre dias e nunca é usada nas rotas.

`/api/terminal/summary` devolve as contas do dia em Lisboa (`orders`, `revenue`, `cancelled`, `avgPrepSec`,
`pendingReservations`, `pendingReservationsValue`, `products`, `byHour`), calculadas com agregações em
`src/summary.js`. O parâmetro `day` é `YYYY-MM-DD`; omitido usa hoje, inválido devolve `400 bad_day`.

### Menu, horário e avaliações

`GET /api/menu` (alunos) e `GET /api/terminal/menu` (balcão) são a fonte verdadeira de `name`, `price`,
`stock`, `allergens`, `ratingAverage` e `ratingCount`; as duas apps leem daqui, não do `ITEMS` local.
`npm run products:update` atualiza/cria esses produtos na BD a partir de `shared/data.js` sem apagar
contas, pedidos nem stock (o `npm run seed`, sim, apaga tudo).

As fotos enviadas no terminal (`POST /api/terminal/products/photo`, até 5 MB) ficam na coleção `ProductImage`
e são servidas em `GET /api/product-images/:name`, por isso mantêm-se depois de um deploy ou reinício.

`POST /api/orders` com `type: "now"` só é aceite entre `BAR.open` e `BAR.close` (Europe/Lisboa);
fora do horário devolve `400 closed`. Reservas não são afetadas por essa regra.

`POST /api/ratings` aceita `{ productId, stars, comment }` (1–5 estrelas, comentário opcional) de quem
tem um pedido `done` com esse produto; sem ele devolve `403 rating_forbidden`. Uma segunda avaliação
do mesmo aluno/produto **atualiza** a anterior (`findOneAndUpdate` com `upsert`).
`GET /api/products/:id/ratings` devolve `{ average, count, ratings, myRating }`, sem os comentários
ocultos (a média continua a incluí-los). No terminal, `GET /api/terminal/ratings` lista todas com o
nome do produto e do aluno, e `POST /api/terminal/ratings/:id/visibility` com `{ hidden: boolean }`
esconde/mostra o comentário, ficando registado quem o fez e quando.

### Reservas não levantadas

Regra em `shared/data.js`, aplicada por `src/reservations.js` no arranque, a cada 60 s e ao ler `/state`
(também em `/api/slots`): 10 min antes da hora a reserva entra na fila como `received`; 30 min depois,
se ainda estiver `reserved` ou `received` (balcão não começou a preparar), é cancelada como `system` /
`no_show`, com reembolso, stock reposto, hora libertada e aviso push ao aluno. Nunca cancela pedidos já
em `preparing`, `ready` ou `done`. O terminal destaca as atrasadas a vermelho com a hora do reembolso.
Ver detalhes e testes de aceitação no README da raiz.

## Código

```
src/index.js      arranque: configuração, MongoDB, replica set e timer de limpeza das reservas
src/config.js     variáveis de ambiente (falha logo se faltar alguma obrigatória)
src/app.js        monta a API (CORS, JSON, routers)
src/student.js    rotas da app dos alunos (login em 2 passos, estado, pedidos, saldo)
src/terminal.js   rotas do terminal (sessão staff; regista quem fez cada ação)
src/realtime.js   Socket.IO: autenticação das ligações, salas e avisos de mudança
src/orders.js     regras partilhadas: cancelar (reembolso + stock), fila, definições do bar
src/reservations.js  reserva não levantada: entra na fila 10 min antes, cancela 30 min depois
src/gifts.js      oferta de café: pagar, levantar e reembolso do que não foi levantado
src/push.js       Web Push (chaves VAPID e envio aos dispositivos do aluno)
src/summary.js    resumo diário do terminal (agregações, contas feitas na API)
src/auth.js       hashes, tokens e middleware de sessão
src/db.js         transações e verificação do replica set
src/shared-data.js  lê shared/data.js (semente dos produtos e regras das reservas)
src/product-images.js  serve as fotos dos produtos (enviadas: BD; do repositório: images/)
src/catalogue.js  completa a BD no arranque e envia os produtos ao aluno/terminal
src/update-products.js  atualiza/cria produtos a partir de shared/data.js (npm run products:update)
src/create-users.js  cria/atualiza as 3 contas IPVC sem apagar dados (npm run users:create)
src/create-staff.js  cria uma conta do terminal (npm run create-staff)
src/http.js, src/time.js  ajudantes: erros das rotas e hora de Lisboa
src/models.js, src/seed.js
```

## Testes

`npm test`: usa um MongoDB em memória (`mongodb-memory-server`, replica set), nunca a base de dados do `.env`.
Na primeira vez descarrega o binário do MongoDB (~66 MB).

Na raiz do projeto, para correr tudo de uma vez (sem paralelismo, porque alguns testes simulam o relógio):

```sh
node --test --test-concurrency=1 server/test/*.test.js
```

Ficheiros de teste (143 no total): `student.test.js` (menu da BD, `closed`, ratings: 403 e segunda
avaliação), `terminal.test.js` (`/summary` e moderação das avaliações), `reservations.test.js` (fila
automática e reembolso), `realtime.test.js`, `server.test.js`, `gift.test.js`, `queue.test.js` e os
restantes módulos. O relógio é fixado às 10:00 de Lisboa nos testes que dependem do horário.
Para testar as apps à mão, ver `docs/testes.md` na raiz.
