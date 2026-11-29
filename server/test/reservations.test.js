/* Reservas não levantadas: regra decidida para a issue (ver README).
   10 min antes entra na fila; 30 min depois da hora, se o balcão não começou
   a preparar, é cancelada com reembolso, stock reposto e hora libertada. */
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, stopServer, resetData, call, login, terminal } = require('./helpers');
const { clock, lisbonDateKey, lisbonEpoch } = require('../src/time');
const { Order, User, Transaction, Slot } = require('../src/models');
const { advanceDue, cancelNoShows, sweepReservations } = require('../src/reservations');

const realNow = clock.now;
before(startServer);
after(async () => { clock.now = realNow; await stopServer(); });
beforeEach(async () => { clock.now = () => at('10:00'); await resetData(); });

const todayKey = () => lisbonDateKey(Date.now());
const at = (hhmm, key = todayKey()) => lisbonEpoch(key, hhmm);
const reservation = (time = '12:30') => ({
  type: 'reservation', items: { 1: 1 }, pickupKey: todayKey(), pickupTime: time,
});
async function book(time = '12:30', token = null) {
  const t = token || await login();
  const { body } = await call('/api/orders', { token: t, body: reservation(time) });
  return { id: body.order._id, number: body.order.number, token: t };
}

/* ---------- Entrada automática na fila ---------- */

test('a reserva entra na fila aos 10 min antes da hora, uma vez só', async () => {
  const { id } = await book();

  assert.equal(await advanceDue(at('12:19')), 0);
  assert.equal(await advanceDue(at('12:20')), 1);
  const o = await Order.findById(id);
  assert.deepEqual([o.status, o.queuedAt], ['received', at('12:20')]);
  assert.equal(o.actions.at(-1).action, 'auto_queued');
  assert.equal(await advanceDue(at('12:21')), 0);                 // idempotente

  const state = await terminal('/state');                       // o balcão vê o pedido na fila
  assert.ok(state.body.orders.some((x) => x._id === id && x.status === 'received'));
});

/* ---------- Não levantamento ---------- */

test('não levantada: cancela, devolve o saldo, repõe o stock, liberta a hora e avisa o aluno', async () => {
  const push = require('../src/push');
  const { id, number, token } = await book();
  const user = await User.findOne({ email: 'aluno@demo.pt' });

  const sent = [];
  const original = push.notifyUser;
  push.notifyUser = async (_userId, payload) => { sent.push(payload); return 1; };
  try {
    assert.equal(await cancelNoShows(at('12:59')), 0);           // ainda dentro da tolerância
    assert.equal(await cancelNoShows(at('13:00')), 1);           // 30 min depois da hora
  } finally {
    push.notifyUser = original;
  }

  const o = await Order.findById(id);
  assert.deepEqual([o.status, o.cancelledBy, o.cancelledByName], ['cancelled', 'system', 'Sistema']);
  assert.equal(o.actions.at(-1).action, 'no_show');

  const state = await call('/api/state', { token });
  assert.deepEqual([state.body.wallet.balance, state.body.stock[1]], [12.5, 10]);
  const slot = await Slot.findOne({ key: todayKey(), time: '12:30' });
  assert.equal(slot.count, 0);                               // lugar libertado (o documento fica com count 0)
  assert.ok(await Transaction.findOne({ user: user._id, kind: 'refund', order: number }));

  assert.equal(sent.length, 1);
  assert.match(sent[0].body, /devolvidos ao saldo/);
});

test('a limpeza é idempotente: não reembolsa duas vezes', async () => {
  const { token } = await book();
  const user = await User.findOne({ email: 'aluno@demo.pt' });

  assert.equal(await cancelNoShows(at('13:00')), 1);
  assert.equal(await cancelNoShows(at('13:01')), 0);
  assert.equal((await User.findById(user._id)).balance, 12.5);
  assert.equal(await Transaction.countDocuments({ user: user._id, kind: 'refund' }), 1);
  assert.equal((await call('/api/state', { token })).body.wallet.balance, 12.5);
});

test('cancela a reserva que entrou na fila, mas não a que o balcão já começou a preparar', async () => {
  const a = await book('12:30');
  const b = await book('12:30', await login('ana@demo.pt', 'demo1234', '4321'));

  assert.equal(await advanceDue(at('12:20')), 2);
  await Order.updateOne({ _id: b.id }, { $set: { status: 'preparing' } });

  assert.equal(await cancelNoShows(at('13:00')), 1);
  assert.equal((await Order.findById(a.id)).status, 'cancelled');
  assert.equal((await Order.findById(b.id)).status, 'preparing');
});

test('a limpeza corre ao ler /state (aluno e terminal), sem esperar pelo timer', async () => {
  const { id, token } = await book();

  const before = await call('/api/state', { token });
  assert.equal(before.body.orders.find((o) => o._id === id).status, 'reserved');

  clock.now = () => at('13:00');
  const afterStudent = await call('/api/state', { token });
  assert.equal(afterStudent.body.orders.find((o) => o._id === id).status, 'cancelled');
  assert.equal(afterStudent.body.wallet.balance, 12.5);

  const afterTerminal = await terminal('/state');
  assert.ok(!afterTerminal.body.orders.some((o) => o._id === id && o.status === 'reserved'));
});

test('numa limpeza completa as atrasadas são canceladas antes de avançar outras', async () => {
  await book('12:00');
  await book('14:00');

  assert.deepEqual(await sweepReservations(at('13:00')), { cancelled: 1, advanced: 0 });
  assert.equal((await Order.findOne({ pickupTime: '12:00' })).status, 'cancelled');
  assert.equal((await Order.findOne({ pickupTime: '14:00' })).status, 'reserved');

  // Às 13:50 faltam 10 min para as 14:00: entra na fila sem cancelamento.
  assert.deepEqual(await sweepReservations(at('13:50')), { cancelled: 0, advanced: 1 });
});
