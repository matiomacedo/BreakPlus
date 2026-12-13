/* Terminal do bar: exige a sessão de uma funcionária (papel "staff"). */
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, stopServer, resetData, call, login, terminal, staff, baseUrl } = require('./helpers');

const { Product, Rating, User, Order } = require('../src/models');
const { clock, lisbonDateKey, lisbonEpoch } = require('../src/time');

const realNow = clock.now;
before(startServer);
after(async () => { clock.now = realNow; await stopServer(); });
// Pedidos "now" só são aceites dentro do horário: fixa o servidor às 10:00 de Lisboa.
beforeEach(async () => { clock.now = () => lisbonEpoch(lisbonDateKey(realNow()), '10:00'); await resetData(); });

const placeNow = async (token, items = { 1: 2 }) =>
  (await call('/api/orders', { token, body: { type: 'now', items } })).body.order;

/* ---------- Proteção ---------- */

const TERMINAL_ROUTES = [
  ['/state', undefined],
  ['/summary?day=2026-01-01', undefined],
  ['/orders/101/status', { status: 'ready' }],
  ['/orders/101/notify', {}],
  ['/orders/101/cancel', {}],
  ['/stock/1', { delta: 5 }],
  ['/paused', { paused: true }],
  ['/ratings', undefined],
  ['/ratings/000000000000000000000000/visibility', { hidden: true }],
  ['/products', { name: 'Sopa', price: 1.5 }],
];

test('sem sessão → 401 em todas as rotas do terminal', async () => {
  for (const [path, body] of TERMINAL_ROUTES) {
    const r = await terminal(path, { token: null, body });
    assert.deepEqual([path, r.status, r.body.reason], [path, 401, 'unauthenticated']);
  }
});

test('token inválido ou só do 1.º passo (password) → 401', async () => {
  const s1 = await call('/api/auth/login', { body: { email: 'bar@demo.pt', password: 'demo1234' } });
  assert.equal((await terminal('/state', { token: 'lixo' })).status, 401);
  assert.equal((await terminal('/state', { token: s1.body.preToken })).status, 401);
});

test('um aluno ou docente com sessão não consegue usar nenhuma rota do terminal', async () => {
  for (const token of [await login(), await login('ana@demo.pt', 'demo1234', '4321')]) {
    await placeNow(token);
    for (const [path, body] of TERMINAL_ROUTES) {
      const r = await terminal(path, { token, body });
      assert.deepEqual([path, r.status, r.body.reason], [path, 403, 'forbidden']);
    }
  }
  const s = await terminal('/state');
  assert.deepEqual([s.body.paused, s.body.stock[1], s.body.orders.every((o) => o.status === 'received')], [false, 6, true]);   // 2 pedidos de 2 tostas; nada mudou
});

test('a sessão de uma funcionária não serve para as rotas da app dos alunos (só /auth/me)', async () => {
  const token = await staff();
  for (const [path, body] of [
    ['/api/state', undefined], ['/api/menu', undefined], ['/api/slots', undefined], ['/api/orders/mine', undefined],
    ['/api/orders', { type: 'now', items: { 1: 1 } }], ['/api/wallet/topup', { amount: 50 }],
    ['/api/push/subscribe', { subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh: 'a', auth: 'b' } } }],
  ]) {
    const r = await call(path, { token, body });
    assert.deepEqual([path, r.status, r.body.reason], [path, 403, 'forbidden']);
  }
  assert.equal((await call('/api/auth/me', { token })).body.user.role, 'staff');
  assert.equal((await terminal('/state')).body.stock[1], 10);              // nada foi pedido
});

test('o terminal mostra os produtos que vêm da BD, incluindo a foto do café', async () => {
  await Product.updateOne({ itemId: 1 }, { $set: {
    name: 'Tosta da casa', photo: 'images/custom.png', subtitle: 'Especial da casa',
    allergens: ['gluten', 'milk'],
  } });
  await Product.create({ itemId: 7, name: 'Café', price: 0.7, photo: 'images/cafe.png', stock: 20 });

  const s = await terminal('/state');
  const tosta = s.body.products.find((p) => p.itemId === 1);
  const coffee = s.body.products.find((p) => p.itemId === 7);
  assert.deepEqual(
    [tosta.name, tosta.price, tosta.photo, tosta.subtitle],
    ['Tosta da casa', 2.2, 'images/custom.png', 'Especial da casa'],
  );
  assert.deepEqual([coffee.name, coffee.price, coffee.photo], ['Café', 0.7, 'images/cafe.png']);
  assert.equal(coffee._id, undefined);

  const menu = await terminal('/menu');
  const menuTosta = menu.body.find((p) => p.itemId === 1);
  assert.equal(menu.status, 200);
  assert.deepEqual(
    [menuTosta.name, menuTosta.price, menuTosta.photo, menuTosta.allergens.length, menuTosta._id],
    ['Tosta da casa', 2.2, 'images/custom.png', 2, undefined],
  );
});

test('o terminal cria e edita produtos com validação do nome e do preço', async () => {
  const payload = {
    name: 'Sopa do dia', price: 1.8, description: 'Sopa de legumes', category: 'Bebidas',
    periods: ['Almoço'], allergens: ['celery'], photo: 'images/sumo-laranja-natural.png',
  };
  const created = await terminal('/products', { body: payload });
  assert.equal(created.status, 201);
  assert.deepEqual(
    [created.body.product.itemId, created.body.product.name, created.body.product.price, created.body.product.active, created.body.product.stock],
    [3, 'Sopa do dia', 1.8, true, 20],
  );

  const edited = await terminal(`/products/${created.body.product.itemId}`, {
    method: 'PUT', body: { ...payload, name: 'Creme do dia', price: 2.1 },
  });
  assert.deepEqual([edited.status, edited.body.product.name, edited.body.product.price], [200, 'Creme do dia', 2.1]);

  const missingName = await terminal('/products', { body: { ...payload, name: '   ' } });
  const invalidPrice = await terminal('/products', { body: { ...payload, price: 0 } });
  assert.deepEqual([missingName.status, missingName.body.reason], [400, 'product_name']);
  assert.deepEqual([invalidPrice.status, invalidPrice.body.reason], [400, 'product_price']);

  for (const [change, reason] of [
    [{ name: 'a'.repeat(101) }, 'product_name'],
    [{ periods: ['Brunch'] }, 'product_periods'],             // não existe nos filtros da app: ficava invisível
    [{ photo: 'http://externo.example/x.png' }, 'product_photo'],
    [{ photo: 'javascript:alert(1)' }, 'product_photo'],
    [{ photo: 'images/../server/.env' }, 'product_photo'],
  ]) {
    const r = await terminal('/products', { body: { ...payload, ...change } });
    assert.deepEqual([r.status, r.body.reason], [400, reason], JSON.stringify(change));
  }
  for (const photo of ['', 'images/tosta-mista-pão-rustico.png', '/api/product-images/sopa.png', 'https://cdn.example/x.png']) {
    assert.equal((await terminal('/products', { body: { ...payload, photo } })).status, 201, photo);
  }
});

test('criar produtos ao mesmo tempo dá um id diferente a cada um', async () => {
  const created = await Promise.all(['A', 'B', 'C', 'D'].map((name) => terminal('/products', { body: { name, price: 1 } })));
  assert.deepEqual(created.map((r) => r.status), [201, 201, 201, 201]);
  assert.equal(new Set(created.map((r) => r.body.product.itemId)).size, 4);
});

test('trocar a foto de um produto apaga a antiga, exceto se outro produto a usar', async () => {
  const { ProductImage } = require('../src/models');
  const names = ['a.png', 'b.png'];
  await ProductImage.create(names.map((name) => ({ name, mime: 'image/png', data: Buffer.from('x') })));
  const [a, b] = names.map((name) => `/api/product-images/${name}`);
  const edit = (id, photo) => terminal(`/products/${id}`, { method: 'PUT', body: { name: 'P', price: 1, photo } });
  const stored = async () => (await ProductImage.find().sort('name')).map((image) => image.name);

  await edit(1, a); await edit(2, a);
  await edit(1, b);
  assert.deepEqual(await stored(), ['a.png', 'b.png']);       // o produto 2 ainda usa a antiga
  await edit(2, b);
  assert.deepEqual(await stored(), ['b.png']);
  await edit(2, b);
  assert.deepEqual(await stored(), ['b.png']);                // editar sem trocar a foto não apaga nada
});

test('as fotos enviadas ficam na base de dados e nunca se substituem', async () => {
  const { ProductImage } = require('../src/models');
  const png = (extra) => Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from(extra)]);
  const upload = async (body, type = 'image/png') => {
    const res = await fetch(baseUrl() + '/api/terminal/products/photo', {
      method: 'POST', headers: { 'Content-Type': type, Authorization: 'Bearer ' + await staff() }, body,
    });
    return { status: res.status, ...(await res.json()) };
  };
  const a = await upload(png('um')), b = await upload(png('dois'));
  assert.notEqual(a.photo, b.photo);
  assert.equal(await ProductImage.countDocuments({}), 2);

  const res = await fetch(baseUrl() + a.photo);               // sem sessão: é um <img> nas duas apps
  assert.deepEqual([res.status, res.headers.get('content-type'), res.headers.get('x-content-type-options')], [200, 'image/png', 'nosniff']);
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), png('um'));

  const product = await terminal('/products', { body: { name: 'Café – grande', price: 1, photo: a.photo } });
  assert.equal(product.body.product.photo, a.photo);

  const fake = await upload(Buffer.from('<script>'));
  assert.deepEqual([fake.status, fake.reason], [400, 'product_photo']);
  assert.equal((await fetch(baseUrl() + '/api/product-images/nao-existe.png')).ok, false);
  assert.equal((await fetch(baseUrl() + '/api/product-images/cafe.png')).status, 200);   // fotos que vêm no repositório
});

test('desativar produto mantém o nome para o histórico e impede novos pedidos', async () => {
  const created = await terminal('/products', { body: { name: 'Bolo de maçã', price: 2.5 } });
  const itemId = created.body.product.itemId;
  const studentToken = await login();
  const oldOrder = await placeNow(studentToken, { [itemId]: 1 });

  const disabled = await terminal(`/products/${itemId}/active`, {
    method: 'PUT', body: { active: false },
  });
  assert.deepEqual([disabled.status, disabled.body.product.active], [200, false]);

  const menu = await call('/api/menu', { token: studentToken });
  const product = menu.body.find((item) => item.itemId === itemId);
  assert.deepEqual([product.name, product.active], ['Bolo de maçã', false]);
  const history = await call('/api/state', { token: studentToken });
  assert.equal(history.body.orders.some((order) => order.number === oldOrder.number), true);

  const newOrder = await call('/api/orders', { token: studentToken, body: { type: 'now', items: { [itemId]: 1 } } });
  assert.deepEqual([newOrder.status, newOrder.body.reason], [409, 'stock']);
});

test('terminal lista avaliações e pode ocultar e voltar a mostrar um comentário', async () => {
  const student = await User.findOne({ email: 'aluno@demo.pt' });
  const rating = await Rating.create({
    user: student._id, productId: 1, stars: 4, comment: 'Gostei bastante',
  });

  const initial = await terminal('/ratings');
  assert.deepEqual(
    [initial.status, initial.body.ratings[0].productName, initial.body.ratings[0].studentName],
    [200, 'Tosta', 'Gonçalo Silva'],
  );

  const hidden = await terminal('/ratings/' + rating._id + '/visibility', { body: { hidden: true } });
  assert.deepEqual([hidden.status, hidden.body.commentHidden], [200, true]);
  const studentToken = await login();
  const publicRatings = await call('/api/products/1/ratings', { token: studentToken });
  assert.deepEqual([publicRatings.body.average, publicRatings.body.count, publicRatings.body.ratings.length], [4, 1, 0]);

  const shown = await terminal('/ratings/' + rating._id + '/visibility', { body: { hidden: false } });
  assert.deepEqual([shown.status, shown.body.commentHidden], [200, false]);
  const visibleRatings = await call('/api/products/1/ratings', { token: studentToken });
  assert.deepEqual([visibleRatings.body.average, visibleRatings.body.count, visibleRatings.body.ratings.length], [4, 1, 1]);
});

test('a funcionária entra com o mesmo login em 2 passos e o papel "staff"', async () => {
  const token = await login('bar@demo.pt', 'demo1234', '9999');
  const me = await call('/api/auth/me', { token });
  assert.equal(me.body.user.role, 'staff');
  assert.equal((await terminal('/state', { token })).status, 200);
});

/* ---------- Estado ---------- */

test('o estado do terminal tem os pedidos de todos, stock, pausa e fila, sem dados de carteira/utilizador', async () => {
  await placeNow(await login());
  await placeNow(await login('ana@demo.pt', 'demo1234', '4321'), { 2: 1 });
  const r = await terminal('/state');
  assert.equal(r.status, 200);
  assert.equal(r.body.orders.length, 2);
  assert.deepEqual(r.body.stock, { 1: 8, 2: 2 });
  assert.equal(r.body.paused, false);
  assert.equal(r.body.queueSize, 2);
  assert.ok('avgPrepSec' in r.body);
  assert.equal(r.body.wallet, undefined);
  for (const o of r.body.orders) assert.equal(o.user, undefined, 'não expõe o id do utilizador');
  assert.deepEqual(r.body.orders.map((o) => o.customer).sort(), ['Ana Costa', 'Gonçalo Silva']);
});

test('o histórico mostra o nome atual do utilizador, não a cópia guardada no pedido', async () => {
  const o = await placeNow(await login());
  const { User } = require('../src/models');
  await User.updateOne({ email: 'aluno@demo.pt' }, { name: 'Gonçalo Novo', roleLabel: 'Docente' });

  const r = await terminal('/state');
  const updated = r.body.orders.find((x) => x.number === o.number);
  assert.equal(updated.customer, 'Gonçalo Novo');
  assert.equal(updated.role, 'Docente');

  // Se a conta desaparecer, mantém-se a cópia histórica como fallback.
  await User.deleteOne({ email: 'aluno@demo.pt' });
  const r2 = await terminal('/state');
  assert.equal(r2.body.orders.find((x) => x.number === o.number).customer, 'Gonçalo Silva');
});

/* ---------- Ações ---------- */

test('avançar o estado: sem estado explícito segue para o seguinte', async () => {
  const o = await placeNow(await login());
  const r = await terminal(`/orders/${o._id}/status`, { body: {} });
  assert.equal(r.body.order.status, 'preparing');
  const r2 = await terminal(`/orders/${o._id}/status`, { body: { status: 'ready' } });
  assert.equal(r2.body.order.status, 'ready');
  assert.ok(r2.body.order.readyAt);
});

test('o aluno vê o pedido como pronto depois de o terminal o avançar', async () => {
  const token = await login();
  const o = await placeNow(token);
  await terminal(`/orders/${o._id}/status`, { body: { status: 'ready' } });
  const s = await call('/api/state', { token });
  assert.equal(s.body.orders[0].status, 'ready');
});

test('chamar outra vez atualiza notifiedAt', async () => {
  const o = await placeNow(await login());
  const r = await terminal(`/orders/${o._id}/notify`, { body: {} });
  assert.ok(r.body.order.notifiedAt > 0);
});

test('cancelar no terminal: reembolsa, repõe stock, regista Transaction e cancelledBy = staff', async () => {
  const token = await login();
  const o = await placeNow(token);
  await terminal(`/orders/${o._id}/status`, { body: { status: 'preparing' } });   // o bar pode anular em qualquer estado
  const r = await terminal(`/orders/${o._id}/cancel`, { body: {} });
  assert.equal(r.body.ok, true);
  assert.deepEqual([r.body.order.status, r.body.order.cancelledBy, r.body.order.cancelledByName], ['cancelled', 'staff', 'Rosa Ferreira']);
  assert.deepEqual(r.body.order.actions.map((a) => [a.action, a.by]), [['preparing', 'Rosa Ferreira'], ['cancelled', 'Rosa Ferreira']]);
  const s = await call('/api/state', { token });
  assert.deepEqual([s.body.wallet.balance, s.body.stock[1]], [12.5, 10]);
  assert.deepEqual(s.body.wallet.transactions.map((t) => t.kind), ['refund', 'order']);
});

test('cancelar duas vezes o mesmo pedido não reembolsa duas vezes', async () => {
  const token = await login();
  const o = await placeNow(token);
  await terminal(`/orders/${o._id}/cancel`, { body: {} });
  const again = await terminal(`/orders/${o._id}/cancel`, { body: {} });
  assert.equal(again.status, 404);
  assert.equal((await call('/api/state', { token })).body.wallet.balance, 12.5);
});

test('stock: delta soma, set define', async () => {
  assert.equal((await terminal('/stock/1', { body: { delta: 5 } })).body.stock, 15);
  assert.equal((await terminal('/stock/1', { body: { set: 0 } })).body.stock, 0);
});

test('stock: não deixa ficar negativo', async () => {
  const r = await terminal('/stock/2', { body: { delta: -4 } });
  assert.equal(r.body.ok, false);
});

for (const body of [{ delta: 1.5 }, { delta: 'abc' }, { delta: null }, {}, { set: 'x' }, { set: -1 }, { set: 2.5 }, { delta: 'Infinity' }]) {
  test(`stock: recusa valores inválidos ${JSON.stringify(body)} com 400`, async () => {
    const r = await terminal('/stock/1', { body });
    assert.deepEqual([r.status, r.body.reason], [400, 'bad_stock']);
  });
}

test('pausar e retomar pedidos na hora', async () => {
  assert.equal((await terminal('/paused', { body: { paused: true } })).body.paused, true);
  const r = await call('/api/orders', { token: await login(), body: { type: 'now', items: { 1: 1 } } });
  assert.equal(r.body.reason, 'paused');
  assert.equal((await terminal('/paused', { body: { paused: false } })).body.paused, false);
});

/* ---------- A app dos alunos já não tem ações do terminal ---------- */

for (const [path, body] of [
  ['/api/orders/101/status', { status: 'ready' }],
  ['/api/orders/101/notify', {}],
  ['/api/stock/1', { delta: 5 }],
  ['/api/paused', { paused: true }],
]) {
  test(`um aluno já não consegue usar ${path}`, async () => {
    const token = await login();
    await placeNow(token);
    const r = await call(path, { token, body });
    assert.equal(r.status, 404);
  });
}

test('/api/users e /api/users/:id/orders foram removidos', async () => {
  const token = await login();
  assert.equal((await call('/api/users', { token })).status, 404);
  assert.equal((await call('/api/users/x/orders', { token })).status, 404);
});

test('cada ação do terminal fica registada com o nome da funcionária', async () => {
  const o = await placeNow(await login());
  await terminal(`/orders/${o._id}/status`, { body: { status: 'ready' } });
  const r = await terminal(`/orders/${o._id}/notify`, { body: {} });
  assert.deepEqual(r.body.order.actions.map((a) => [a.action, a.by]), [['ready', 'Rosa Ferreira'], ['notified', 'Rosa Ferreira']]);
});

/* ---------- Concorrência e registo de ações ---------- */

test('mudar o estado de um pedido que mudou entretanto (ex.: cancelado e reembolsado) → 409, sem o desfazer', async () => {
  const { Order } = require('../src/models');
  const o = await placeNow(await login(), { 1: 1 });
  const original = Order.findOneAndUpdate;
  Order.findOneAndUpdate = function (filter, ...rest) {                 // outra funcionária avançou-o mesmo antes
    Order.findOneAndUpdate = original;
    return Order.updateOne({ _id: o._id }, { status: 'preparing' }).then(() => original.call(this, filter, ...rest));
  };
  const r = await terminal(`/orders/${o._id}/status`, { body: { status: 'ready' } });
  assert.deepEqual([r.status, r.body.reason], [409, 'conflict']);
  assert.equal((await Order.findById(o._id)).status, 'preparing');
});

test('chamar a senha de um pedido cancelado não muda nada (404)', async () => {
  const { Order } = require('../src/models');
  const o = await placeNow(await login(), { 1: 1 });
  await terminal(`/orders/${o._id}/cancel`, { body: {} });
  const r = await terminal(`/orders/${o._id}/notify`, { body: {} });
  assert.equal(r.status, 404);
  const saved = await Order.findById(o._id);
  assert.deepEqual([saved.notifiedAt, saved.actions.map((a) => a.action)], [0, ['cancelled']]);
});

test('o registo de ações guarda só as últimas 50', async () => {
  const o = await placeNow(await login(), { 1: 1 });
  let r;
  for (let i = 0; i < 55; i++) r = await terminal(`/orders/${o._id}/notify`, { body: {} });
  assert.equal(r.body.order.actions.length, 50);
});

/* ---------- Senha do dia ---------- */

test('pedidos de dias diferentes com a mesma senha não se confundem (as rotas usam o id único)', async () => {
  const { Setting } = require('../src/models');
  const token = await login();
  const ontem = await placeNow(token, { 1: 1 });
  await Setting.updateOne({ _id: 'bar' }, { ticketDay: '2000-01-01' });       // o dia mudou
  const hoje = await placeNow(token, { 2: 1 });
  assert.deepEqual([ontem.ticket, hoje.ticket], [1, 1]);
  assert.notEqual(ontem._id, hoje._id);

  await terminal(`/orders/${hoje._id}/status`, { body: { status: 'preparing' } });
  await terminal(`/orders/${ontem._id}/cancel`, { body: {} });
  const s = await terminal('/state');
  const byId = Object.fromEntries(s.body.orders.map((o) => [o._id, o.status]));
  assert.deepEqual([byId[ontem._id], byId[hoje._id]], ['cancelled', 'preparing']);
});

test('um id de pedido inválido ou inexistente → 404', async () => {
  assert.equal((await terminal('/orders/101/status', { body: {} })).status, 404);
  assert.equal((await terminal('/orders/64b000000000000000000000/cancel', { body: {} })).status, 404);
});

/* ---------- Web Push ---------- */

test('quando o pedido fica pronto o servidor envia Web Push ao aluno', async () => {
  const webpush = require('web-push');
  const token = await login();
  const order = await placeNow(token, { 1: 1 });
  await call('/api/push/subscribe', {
    token,
    body: { subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/sub/ready', keys: { p256dh: 'chave', auth: 'auth' } } },
  });

  const sent = [];
  const original = webpush.sendNotification;
  webpush.sendNotification = async (subscription, payload) => {
    sent.push({ subscription, payload: JSON.parse(payload) });
    return {};
  };

  try {
    await terminal(`/orders/${order._id}/status`, { body: { status: 'preparing' } });
    await terminal(`/orders/${order._id}/status`, { body: { status: 'ready' } });
    for (let i = 0; i < 40 && !sent.length; i++) await new Promise((r) => setTimeout(r, 25));
  } finally {
    webpush.sendNotification = original;
  }

  assert.equal(sent.length, 1);
  assert.equal(sent[0].payload.title, `Pedido #${order.ticket} pronto!`);   // a senha do dia, não o número interno
  assert.equal(sent[0].subscription.endpoint, 'https://fcm.googleapis.com/fcm/send/sub/ready');
});

test('chamar a senha e anular também enviam Web Push', async () => {
  const webpush = require('web-push');
  const token = await login();
  const order = await placeNow(token, { 1: 1 });
  await call('/api/push/subscribe', {
    token,
    body: { subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/sub/call', keys: { p256dh: 'chave', auth: 'auth' } } },
  });

  const sent = [];
  const original = webpush.sendNotification;
  webpush.sendNotification = async (_subscription, payload) => {
    sent.push(JSON.parse(payload));
    return {};
  };

  try {
    await terminal(`/orders/${order._id}/notify`, { body: {} });
    await terminal(`/orders/${order._id}/cancel`, { body: {} });
    for (let i = 0; i < 40 && sent.length < 2; i++) await new Promise((r) => setTimeout(r, 25));
  } finally {
    webpush.sendNotification = original;
  }

  assert.deepEqual(sent.map((p) => p.tag), [`bp-order-${order.number}-call`, `bp-order-${order.number}-cancel`]);
});

/* ---------- Resumo do dia ---------- */

const dayKey = () => lisbonDateKey(Date.now());
const at = (hhmm, key = dayKey()) => lisbonEpoch(key, hhmm);

async function insertSummaryOrder(seq, patch) {
  const d = dayKey();
  return Order.collection.insertOne({
    number: 900 + seq,
    ticket: seq,
    ticketDay: d,
    type: 'now',
    status: 'done',
    items: {},
    total: 0,
    actions: [],
    notifiedAt: 0,
    createdAt: new Date(at('10:00')),
    updatedAt: new Date(at('10:00')),
    ...patch,
  });
}

test('resumo do dia: contas na API; cancelados não faturam nem contam como vendidos', async () => {
  const d = dayKey();
  const yesterday = lisbonDateKey(Date.now() - 86400000);

  await insertSummaryOrder(1, {
    createdAt: new Date(at('10:00')), status: 'done', items: { '1': 2 }, total: 4.4,
    queuedAt: at('09:58'), readyAt: at('10:00'),
  });
  await insertSummaryOrder(2, {
    createdAt: new Date(at('11:00')), status: 'done', items: { '2': 1 }, total: 1.6,
    queuedAt: at('10:59'), readyAt: at('11:00'),
  });
  await insertSummaryOrder(3, {
    createdAt: new Date(at('12:00')), status: 'cancelled', items: { '1': 3 }, total: 6.6,
    cancelledAt: at('12:05'), cancelledBy: 'staff',
  });
  await insertSummaryOrder(4, {
    type: 'reservation', createdAt: new Date(at('09:00')), status: 'reserved', items: { '1': 1 }, total: 2.2,
    pickupKey: d, pickupTime: '18:00', pickupAt: at('18:00'),
  });
  await insertSummaryOrder(5, {
    createdAt: new Date(at('09:30', yesterday)), status: 'done', items: { '1': 5 }, total: 11,
    queuedAt: at('09:20', yesterday), readyAt: at('09:30', yesterday),
  });

  const r = await terminal(`/summary?day=${d}`);
  assert.equal(r.status, 200);
  assert.equal(r.body.day, d);
  assert.equal(r.body.orders, 4);                       // 4 pedidos criados hoje, incluindo o cancelado
  assert.equal(r.body.revenue, 8.2);                    // 4,40 + 1,60 + 2,20; os 6,60 cancelados não contam
  assert.equal(r.body.cancelled, 1);
  assert.equal(r.body.avgPrepSec, 90);                  // (120 s + 60 s) / 2
  assert.equal(r.body.pendingReservations, 1);
  assert.deepEqual(r.body.products, [{ id: 1, qty: 3 }, { id: 2, qty: 1 }]);

  const byHour = Object.fromEntries(r.body.byHour.map((h) => [h.hour, h]));
  assert.deepEqual([byHour[9].orders, byHour[10].orders, byHour[11].orders, byHour[12].orders], [1, 1, 1, 1]);
  assert.equal(byHour[12].revenue, 0);                  // a hora do cancelado não fatura
  assert.equal(byHour[9].revenue, 2.2);                 // a reserva ainda por levantar já pagou
});

test('resumo: sem dia usa hoje; dia inválido é recusado', async () => {
  const r = await terminal('/summary');
  assert.deepEqual([r.status, r.body.day], [200, dayKey()]);

  for (const day of ['2026-02-30', '2026-1-1', 'ontem', '']) {
    const bad = await terminal(`/summary?day=${encodeURIComponent(day)}`);
    assert.deepEqual([day, bad.status, bad.body.reason], [day, 400, 'bad_day']);
  }
});
