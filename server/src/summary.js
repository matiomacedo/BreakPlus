/* Resumo diário do terminal. As contas são feitas no servidor com agregações MongoDB:
   o front-end só recebe números, não recebe pedidos individuais nem calcula a faturação. */
const { Order } = require('./models');
const { fail } = require('./http');
const { lisbonDateKey, lisbonEpoch } = require('./time');

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** Valida "YYYY-MM-DD" de verdade (recusa 2026-02-30, por exemplo). */
function validDay(day) {
  if (!DAY.test(day)) return false;
  const [y, m, d] = day.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Dia seguinte em UTC só para calcular o intervalo; as fronteiras são convertidas para Lisboa. */
function nextDay(day) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

function dayRange(day) {
  return { start: lisbonEpoch(day, '00:00'), end: lisbonEpoch(nextDay(day), '00:00') };
}

/** Pedidos/reservas criados num dia de Lisboa; cancelados não faturam nem contam como vendidos. */
async function daySummary(day = lisbonDateKey()) {
  if (!validDay(day)) throw fail('bad_day');
  const { start, end } = dayRange(day);

  const revenueOfOpenOrder = {
    $cond: [{ $eq: ['$status', 'cancelled'] }, 0, { $ifNull: ['$total', 0] }],
  };
  const isCancelled = { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] };
  const prepMs = {
    $cond: [
      { $and: [{ $ne: ['$readyAt', null] }, { $ne: ['$queuedAt', null] }, { $gt: ['$readyAt', '$queuedAt'] }] },
      { $subtract: ['$readyAt', '$queuedAt'] },
      null,
    ],
  };

  const [rows, reservations] = await Promise.all([
    Order.aggregate([
      { $match: { createdAt: { $gte: new Date(start), $lt: new Date(end) } } },
      { $facet: {
        totals: [{ $group: {
          _id: null,
          orders: { $sum: 1 },
          revenue: { $sum: revenueOfOpenOrder },
          cancelled: { $sum: isCancelled },
          avgPrepMs: { $avg: prepMs },
        } }],
        products: [
          { $match: { status: { $ne: 'cancelled' } } },
          { $project: { items: { $objectToArray: { $ifNull: ['$items', {}] } } } },
          { $unwind: '$items' },
          { $group: { _id: '$items.k', qty: { $sum: '$items.v' } } },
          { $sort: { qty: -1, _id: 1 } },
          { $limit: 8 },
        ],
        hours: [
          { $group: {
            _id: { $hour: { date: '$createdAt', timezone: 'Europe/Lisbon' } },
            orders: { $sum: 1 },
            revenue: { $sum: revenueOfOpenOrder },
          } },
          { $sort: { _id: 1 } },
        ],
      } },
    ]),
    Order.aggregate([
      { $match: { type: 'reservation', status: 'reserved', pickupAt: { $gte: start, $lt: end } } },
      { $group: { _id: null, count: { $sum: 1 }, value: { $sum: { $ifNull: ['$total', 0] } } } },
    ]),
  ]);

  const facet = rows[0] || {};
  const totals = facet.totals[0] || {};
  const byHourFound = new Map((facet.hours || []).map((h) => [Number(h._id), h]));
  const byHour = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    orders: byHourFound.get(hour)?.orders || 0,
    revenue: r2(byHourFound.get(hour)?.revenue || 0),
  }));

  return {
    ok: true,
    day,
    orders: totals.orders || 0,
    revenue: r2(totals.revenue || 0),
    cancelled: totals.cancelled || 0,
    avgPrepSec: totals.avgPrepMs == null ? null : Math.round(totals.avgPrepMs / 1000),
    pendingReservations: reservations[0]?.count || 0,
    pendingReservationsValue: r2(reservations[0]?.value || 0),
    products: (facet.products || [])
      .map((p) => ({ id: Number(p._id), qty: p.qty }))
      .filter((p) => Number.isInteger(p.id)),
    byHour,
  };
}

module.exports = { daySummary, validDay };
