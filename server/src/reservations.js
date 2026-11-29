/* Reservas que ninguém levanta.
   Regra (shared/data.js, a mesma que as apps leem):
     - 10 min antes da hora marcada a reserva entra na fila como "received";
     - 30 min depois da hora, se ainda estiver "reserved" ou "received" (o balcão
       não começou a preparar), é cancelada: saldo devolvido, stock reposto,
       hora libertada e aviso enviado ao aluno.
   Tudo corre no servidor, de forma idempotente: a limpeza acontece no arranque,
   uma vez por minuto e também quando as apps pedem /state (carga preguiçosa). */
const { Order } = require('./models');
const { cancelOrder, pushAction } = require('./orders');
const { fail } = require('./http');
const { clock } = require('./time');
const { loadSharedData } = require('./shared-data');
const realtime = require('./realtime');
const push = require('./push');

const { RESERVATION } = loadSharedData();
const QUEUE_MS = RESERVATION.autoQueueBeforeMin * 60000;
const GRACE_MS = RESERVATION.noShowGraceMin * 60000;
const eur = (n) => n.toFixed(2).replace('.', ',') + '€';

/** Passa para a fila uma vez, mesmo que ninguém carregue em "Preparar agora". */
async function advanceDue(now = clock.now()) {
  const due = await Order.find({
    type: 'reservation', status: 'reserved', pickupAt: { $ne: null, $lte: now + QUEUE_MS, $gt: now - GRACE_MS },
  }).select('_id user');

  let advanced = 0;
  for (const o of due) {
    const updated = await Order.findOneAndUpdate({ _id: o._id, status: 'reserved' }, {
      $set: { status: 'received', queuedAt: now },
      $push: pushAction({ action: 'auto_queued', by: 'Sistema', at: now }),
    }, { new: true });
    if (!updated) continue;                       // alguém mexeu na reserva entretanto
    advanced++;
    realtime.orderChanged(o.user);                // aparece na fila do terminal sem recarregar
  }
  return advanced;
}

/** Não levantamento: cancela com reembolso enquanto a preparação não começou. */
async function cancelNoShows(now = clock.now()) {
  const due = await Order.find({
    type: 'reservation', status: { $in: ['reserved', 'received'] },
    pickupAt: { $ne: null, $lte: now - GRACE_MS },
  }).select('_id');

  let cancelled = 0;
  for (const o of due) {
    try {
      const out = await cancelOrder(o._id, { by: 'system', name: 'Sistema' }, (doc) => {
        if (!['reserved', 'received'].includes(doc.status)) throw fail('conflict', {}, 409);
      });
      cancelled++;
      realtime.orderChanged(out.user);
      if (out.total > 0) push.notifyUser(out.user, {
        title: 'Reserva cancelada',
        body: `Não levantaste a reserva #${out.ticket} a tempo. ${eur(out.total)} devolvidos ao saldo.`,
        tag: `bp-order-${out.ticket}-noshow`,
      });
    } catch (error) {
      // Duas verificações ao mesmo tempo: quem cancela primeiro ganha; não reembolsa duas vezes.
      if (!error.code) console.error('Falha ao cancelar reserva não levantada:', error);
    }
  }
  return cancelled;
}

/** Ordem importa: cancela as que já passaram da hora antes de colocar outras na fila. */
async function sweepReservations(now = clock.now()) {
  const cancelled = await cancelNoShows(now);
  const advanced = await advanceDue(now);
  return { cancelled, advanced };
}

/** Chamado no arranque da API; `unref()` não impede o servidor de fechar. */
function startReservationSweep() {
  const tick = () => sweepReservations().catch((error) => console.error('Falha na limpeza de reservas:', error));
  tick();
  return setInterval(tick, 60000).unref();
}

module.exports = { advanceDue, cancelNoShows, sweepReservations, startReservationSweep, QUEUE_MS, GRACE_MS };
