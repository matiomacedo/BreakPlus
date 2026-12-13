/* Rotas do terminal do bar (montadas em /api/terminal). Exigem sessão de uma funcionária
   (papel "staff", mesmo login em 2 passos da app). Cada ação fica registada com o nome dela. */
const express = require('express');
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const { Product, Order, Rating } = require('./models');
const { fail, wrap } = require('./http');
const { productOut } = require('./catalogue');
const { barSettings, queueStats, findOrder, pushAction, ticketOf, cancelOrder, USER_FIELDS, currentCustomer } = require('./orders');
const push = require('./push');
const { staffAuth } = require('./auth');
const realtime = require('./realtime');
const { daySummary } = require('./summary');
const { sweepReservations } = require('./reservations');
const { PRODUCT_IMAGES_DIR } = require('./product-images');
const { loadSharedData } = require('./shared-data');

const NEXT = { received: 'preparing', preparing: 'ready', ready: 'done' };
const PRODUCT_ALLERGENS = new Set([
  'gluten', 'crustaceans', 'eggs', 'fish', 'peanuts', 'soy', 'milk', 'nuts',
  'celery', 'mustard', 'sesame', 'sulphites', 'lupin', 'molluscs',
]);

/* Períodos que a app usa como filtro ("Todos" e "Destaques" são calculados, não se gravam no produto). */
const PRODUCT_PERIODS = new Set(loadSharedData().PERIODS.filter((period) => !['Todos', 'Destaques'].includes(period)));
/* Foto: ficheiro de images/, foto enviada pelo terminal ou URL https (ex.: configurada no Atlas). */
const PRODUCT_PHOTO = /^((\/?images|\/api\/product-images)\/[^/\\]+|https:\/\/\S+)$/;

function productValues(body = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw fail('product');
  if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 100) throw fail('product_name');
  const price = Number(body.price);
  if (!Number.isFinite(price) || price <= 0) throw fail('product_price');
  const roundedPrice = Math.round(price * 100) / 100;
  if (roundedPrice <= 0) throw fail('product_price');

  const text = (key, max) => {
    const value = body[key] === undefined ? '' : body[key];
    if (typeof value !== 'string' || value.length > max) throw fail(`product_${key}`);
    return value.trim();
  };
  const list = (key, allowed = null) => {
    const value = body[key] === undefined ? [] : body[key];
    if (!Array.isArray(value) || value.length > 20 || value.some((entry) =>
      typeof entry !== 'string' || !entry.trim() || entry.length > 40 || (allowed && !allowed.has(entry)))) {
      throw fail(`product_${key}`);
    }
    return [...new Set(value.map((entry) => entry.trim()))];
  };
  const photo = text('photo', 2048);
  if (photo && !PRODUCT_PHOTO.test(photo)) throw fail('product_photo');
  return {
    name: body.name.trim(),
    description: text('description', 1000),
    price: roundedPrice,
    category: text('category', 80),
    periods: list('periods', PRODUCT_PERIODS),
    allergens: list('allergens', PRODUCT_ALLERGENS),
    photo,
  };
}

/** Pedido para o terminal: sem o id do utilizador; nome/função vêm da conta atual (com fallback histórico). */
const terminalOrder = (o) => {
  const { user, ...rest } = o.toObject();
  return { ...rest, ...currentCustomer(o) };
};

/** Inteiro finito (aceita "3" vindo do JSON, recusa 1.5, "abc", null, Infinity). */
const toInt = (v) => (v !== null && v !== '' && Number.isInteger(+v) ? +v : null);

function terminalRouter() {
  const r = express.Router();

  r.use(staffAuth);

  r.post('/products/photo', express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '5mb' }), wrap(async (req, res) => {
    const name = req.get('x-product-name');
    if (typeof name !== 'string' || !name.trim()) throw fail('product_name');
    const mime = req.get('content-type');
    const formats = {
      'image/jpeg': { ext: 'jpg', valid: (data) => data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff },
      'image/png': { ext: 'png', valid: (data) => data.length >= 8 && data.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) },
      'image/webp': { ext: 'webp', valid: (data) => data.length >= 12 && data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP' },
    };
    const format = formats[mime];
    if (!format || !Buffer.isBuffer(req.body) || !format.valid(req.body)) throw fail('product_photo');

    const slug = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'produto';
    // Sufixo único: dois produtos com nomes parecidos nunca partilham (nem substituem) a mesma foto.
    const filename = `${slug}-${randomUUID().slice(0, 8)}.${format.ext}`;
    await fs.promises.mkdir(PRODUCT_IMAGES_DIR, { recursive: true });
    const target = path.join(PRODUCT_IMAGES_DIR, filename);
    const temporary = path.join(PRODUCT_IMAGES_DIR, `.${filename}.${randomUUID()}.tmp`);
    await fs.promises.writeFile(temporary, req.body, { flag: 'wx' });
    await fs.promises.rename(temporary, target);
    res.json({ ok: true, photo: `/api/product-images/${filename}` });
  }));

  // Produtos desativados ficam guardados para preservar os pedidos antigos.
  r.post('/products', wrap(async (req, res) => {
    const values = productValues(req.body);
    let product;
    for (let attempt = 1; !product; attempt++) {
      const last = await Product.findOne().sort({ itemId: -1 }).select('itemId').lean();
      const itemId = (last?.itemId || 0) + 1;
      try {
        product = await Product.create({ itemId, active: true, stock: 20, ...values });
      } catch (error) {
        if (error.code !== 11000) throw error;
        if (attempt === 5) throw fail('product_conflict', {}, 409);   // outro produto ficou com este id: tenta o seguinte
      }
    }
    realtime.barChanged('products');
    res.status(201).json({ ok: true, product: productOut(product) });
  }));

  r.put('/products/:id', wrap(async (req, res) => {
    const itemId = toInt(req.params.id);
    if (itemId === null || itemId <= 0) throw fail('product', {}, 404);
    const product = await Product.findOneAndUpdate(
      { itemId }, { $set: productValues(req.body) }, { new: true, runValidators: true },
    );
    if (!product) throw fail('not_found', {}, 404);
    realtime.barChanged('products');
    res.json({ ok: true, product: productOut(product) });
  }));

  r.put('/products/:id/active', wrap(async (req, res) => {
    const itemId = toInt(req.params.id);
    if (itemId === null || itemId <= 0) throw fail('product', {}, 404);
    if (typeof req.body.active !== 'boolean') throw fail('product_active');
    const product = await Product.findOneAndUpdate(
      { itemId }, { $set: { active: req.body.active } }, { new: true, runValidators: true },
    );
    if (!product) throw fail('not_found', {}, 404);
    realtime.barChanged('products');
    res.json({ ok: true, product: productOut(product) });
  }));

  r.get('/menu', wrap(async (_req, res) => {
    const products = await Product.find().sort('itemId');
    res.json(products.map(productOut));   // mesmo formato do /api/menu, sem _id
  }));

  // Estado do bar: todos os pedidos, stock, pausa e fila (sem carteiras nem dados de utilizadores)
  r.get('/state', wrap(async (_req, res) => {
    await sweepReservations();                   // o balcão vê logo as reservas atrasadas/canceladas
    const [products, set, orders, stats] = await Promise.all([
      Product.find().sort('itemId'), barSettings(),
      Order.find().sort({ number: -1 }).limit(200).populate('user', USER_FIELDS),
      queueStats(),
    ]);
    res.json({
      stock: Object.fromEntries(products.map((p) => [p.itemId, p.stock])),
      products: products.map(productOut),          // o terminal mostra exatamente o que está na BD
      paused: set.paused, ...stats,
      orders: orders.map(terminalOrder),
    });
  }));

  r.get('/ratings', wrap(async (_req, res) => {
    const [ratings, products] = await Promise.all([
      Rating.find().sort({ createdAt: -1 }).limit(300).populate('user', 'name').lean(),
      Product.find().select('itemId name').lean(),
    ]);
    const productNames = new Map(products.map((product) => [product.itemId, product.name]));
    res.json({
      ok: true,
      ratings: ratings.map((rating) => ({
        id: String(rating._id),
        productId: rating.productId,
        productName: productNames.get(rating.productId) || 'Produto',
        studentName: rating.user?.name || 'Aluno',
        stars: rating.stars,
        comment: rating.comment || '',
        commentHidden: !!rating.commentHidden,
        commentHiddenAt: rating.commentHiddenAt || null,
        commentHiddenBy: rating.commentHiddenBy || '',
        createdAt: rating.createdAt,
      })),
    });
  }));

  r.post('/ratings/:id/visibility', wrap(async (req, res) => {
    const { hidden } = req.body;
    if (!/^[\da-f]{24}$/i.test(req.params.id)) throw fail('not_found', {}, 404);
    if (typeof hidden !== 'boolean') throw fail('visibility');

    const update = hidden
      ? { $set: { commentHidden: true, commentHiddenAt: new Date(), commentHiddenBy: req.user.name } }
      : { $set: { commentHidden: false }, $unset: { commentHiddenAt: 1, commentHiddenBy: 1 } };
    const rating = await Rating.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true });
    if (!rating) throw fail('not_found', {}, 404);
    res.json({ ok: true, ratingId: String(rating._id), commentHidden: rating.commentHidden });
  }));

  // Resumo do dia (agregações no servidor). Sem `day`, usa hoje em Lisboa.
  r.get('/summary', wrap(async (req, res) => {
    const day = req.query.day === undefined ? undefined : req.query.day;
    res.json(await daySummary(day));
  }));

  r.post('/orders/:id/status', wrap(async (req, res) => {
    const o = await findOrder(req.params.id);
    if (!o || o.status === 'cancelled') throw fail('not_found', {}, 404);
    const status = req.body.status || NEXT[o.status];
    if (!['received', 'preparing', 'ready', 'done'].includes(status)) throw fail('bad_status');
    const prev = o.status, now = Date.now();
    const set = { status }, unset = {};
    if (status === 'preparing' && prev === 'reserved') set.queuedAt = now;    // reserva entra na fila
    if (status === 'ready') { set.readyAt = now; set.notifiedAt = now; } else if (status !== 'done') unset.readyAt = 1;
    if (status === 'done') set.doneAt = now;
    // Só muda se o estado ainda for o que se leu: um cancelamento ao mesmo tempo (já reembolsado) nunca é desfeito.
    const updated = await Order.findOneAndUpdate({ _id: o._id, status: prev },
      { $set: set, $unset: unset, $push: pushAction({ action: status, by: req.user.name, at: now }) }, { new: true });
    if (!updated) throw fail('conflict', {}, 409);
    realtime.orderChanged(updated.user);
    // Aviso imediato ao aluno (chega mesmo com a app fechada).
    if (status === 'ready' && prev !== 'ready') {
      push.notifyUser(updated.user, {
        title: updated.giftFromName
          ? `Café oferecido por ${updated.giftFromName} pronto!`
          : `Pedido #${ticketOf(updated)} pronto!`,
        body: 'Levanta no balcão e mostra a senha.',
        tag: `bp-order-${updated.number}-ready`,
      });
    }
    await updated.populate('user', USER_FIELDS);
    res.json({ ok: true, order: terminalOrder(updated) });
  }));

  r.post('/orders/:id/notify', wrap(async (req, res) => {
    const now = Date.now();
    const found = await findOrder(req.params.id);
    // Atómico e nunca num pedido cancelado (não se chama a senha de um pedido já reembolsado).
    const o = found && await Order.findOneAndUpdate({ _id: found._id, status: { $ne: 'cancelled' } },
      { notifiedAt: now, $push: pushAction({ action: 'notified', by: req.user.name, at: now }) }, { new: true });
    if (!o) throw fail('not_found', {}, 404);
    realtime.orderChanged(o.user, { shared: false });   // chamar a senha não muda nada para os outros
    push.notifyUser(o.user, {
      title: `Senha #${ticketOf(o)} chamada`,
      body: 'Dirige-te ao balcão do bar.',
      tag: `bp-order-${o.number}-call`,
    });
    await o.populate('user', USER_FIELDS);
    res.json({ ok: true, order: terminalOrder(o) });
  }));

  // O bar pode anular qualquer pedido (mesmo entregue): reembolsa e repõe stock
  r.post('/orders/:id/cancel', wrap(async (req, res) => {
    const o = await cancelOrder(req.params.id, { by: 'staff', name: req.user.name });
    realtime.orderChanged(o.user);
    push.notifyUser(o.user, {
      title: `Pedido #${ticketOf(o)} cancelado`,
      body: o.giftCode ? 'O bar anulou este café oferecido.' : 'O valor foi devolvido ao teu saldo.',
      tag: `bp-order-${o.number}-cancel`,
    });
    await o.populate('user', USER_FIELDS);
    res.json({ ok: true, order: terminalOrder(o) });
  }));

  // { delta: ±n } soma ao stock; { set: n } define-o. Ambos têm de ser inteiros (set ≥ 0).
  r.post('/stock/:id', wrap(async (req, res) => {
    const { delta, set } = req.body;
    let p;
    if (set !== undefined) {
      const n = toInt(set);
      if (n === null || n < 0) throw fail('bad_stock');
      p = await Product.findOneAndUpdate({ itemId: +req.params.id }, { stock: n }, { new: true });
    } else {
      const n = toInt(delta);
      if (n === null) throw fail('bad_stock');
      p = await Product.findOneAndUpdate({ itemId: +req.params.id, stock: { $gte: -n } }, { $inc: { stock: n } }, { new: true });
    }
    if (!p) throw fail('stock');
    realtime.barChanged('stock');
    res.json({ ok: true, stock: p.stock });
  }));

  r.post('/paused', wrap(async (req, res) => {
    const s = await barSettings({ paused: !!req.body.paused });
    realtime.barChanged('paused');
    res.json({ ok: true, paused: s.paused });
  }));

  return r;
}

module.exports = { terminalRouter };
