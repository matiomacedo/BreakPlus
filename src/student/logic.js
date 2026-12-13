/* ==========================================================================
   logic.js — regras da app dos alunos: funções que só leem e calculam, sem React.

   Os dados do servidor vêm da Store; o que é só do ecrã (carrinho, filtros,
   preferências) vive no App.jsx e chega aqui como argumento.
   ========================================================================== */
import { BAR, GIFT, RESERVATION } from '../../shared/data.js';
import { allItems, dateKey, findItem, fromMinutes, isLive, pickupDate, toMinutes } from '../../shared/util.js';
import { Store } from './store.js';

/* ---------- Bar ---------- */

export function barIsOpenNow(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Lisbon',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);

  const hour = parts.find((p) => p.type === 'hour').value;
  const minute = parts.find((p) => p.type === 'minute').value;
  const current = toMinutes(`${hour}:${minute}`);
  const open = toMinutes(BAR.open);
  const close = toMinutes(BAR.close);

  return open <= close
    ? current >= open && current < close
    : current >= open || current < close;
}

export const db = () => Store.get();
export const balance = () => db().wallet.balance;
/** Um produto desativado no terminal conta como esgotado (ex.: já estava no carrinho ou em "Repetir"). */
export const stockOf = (id) => { const item = findItem(id); return item.active === false ? 0 : item.stock ?? 0; };
export const isPaused = () => db().paused;
/** "Mais pedido": calculado no servidor a partir dos pedidos reais (vazio sem pedidos suficientes). */
export const isPopular = (id) => (db().popular || []).includes(id);

/* ---------- Cafés oferecidos (issue #11) ---------- */

export const receivedGifts = () => (db().gifts?.received || []).filter((g) => g.status === 'pending');
export const sentGifts = () => db().gifts?.sent || [];
/** Preço do café oferecido: o servidor envia o preço real da base de dados. */
export const giftPrice = () => db().giftPrice ?? findItem(GIFT.itemId)?.price ?? 0.8;
export const giftStatusText = (g) => ({ pending: 'Por levantar', claimed: 'Levantado', refunded: 'Reembolsado' }[g.status] || g.status);

/* ---------- Menu e carrinho ---------- */

export const ALL = 'Todos';

export function visibleItems(filters, prefs) {
  /* A preferência vegetariana usa dietary; glúten e leite usam os alergénios. */
  const allergenNeeds = [
    prefs.glutenFree ? 'gluten' : null,
    prefs.lactoseFree ? 'milk' : null,
  ].filter(Boolean);

  return allItems().filter((item) => {
    const matchesActive = item.active !== false;
    const matchesCategory = filters.category === ALL || item.category === filters.category;
    const matchesPeriod = filters.period === ALL ||
      (filters.period === 'Destaques' ? isPopular(item.id) : item.periods.includes(filters.period));
    const matchesVegetarian = !prefs.vegetarian || (item.dietary || []).includes('vegetarian');
    /* Uma lista ausente é desconhecida; não a tratamos como "sem alergénios". */
    const matchesAllergens = !allergenNeeds.length || (
      Array.isArray(item.allergens) && allergenNeeds.every((need) => !item.allergens.includes(need))
    );

    return matchesActive && matchesCategory && matchesPeriod && matchesVegetarian && matchesAllergens;
  });
}

/** Filtros ativos (para o contador e o texto por baixo de "N produtos"). */
export const activeFilters = (filters) => [filters.period, filters.category].filter((f) => f !== ALL);

/** Quantas unidades ainda se podem juntar ao carrinho (stock − o que já lá está). */
export const canAddMore = (cart, id) => stockOf(id) - (cart[id] || 0);

/** Junta `qty` (pode ser negativo) ao carrinho; o que chega a zero sai. */
export function withItem(cart, id, qty) {
  const next = { ...cart, [id]: (cart[id] || 0) + qty };
  if (next[id] <= 0) delete next[id];
  return next;
}

/* ---------- Os meus pedidos ---------- */

export const myOrders = () => db().orders.filter((o) => o.mine);

/** Pedidos na hora que ainda estão na fila do bar (o mais recente primeiro). */
export const liveOrders = () => myOrders().filter((o) => o.type === 'now' && isLive(o)).sort((a, b) => b.number - a.number);

/** Reservas por levantar, pela hora de levantamento. */
export const activeReservations = () => myOrders()
  .filter((o) => o.type === 'reservation' && (o.status === 'reserved' || isLive(o)))
  .sort((a, b) => pickupDate(a) - pickupDate(b));

/** Já terminados (entregues ou cancelados). */
export const historyOrders = () => myOrders()
  .filter((o) => o.status === 'done' || o.status === 'cancelled')
  .sort((a, b) => b.number - a.number);

/** Só dá para cancelar reservas que o bar ainda não começou, e até X min antes. */
export const canCancel = (o) =>
  o.status === 'reserved' && pickupDate(o) - new Date() >= RESERVATION.cancelBeforeMin * 60000;

/** Texto do estado na fila, para o aluno. */
export const STATUS_TEXT = {
  reserved:  'Reservado',
  received:  'Recebido',
  preparing: 'A preparar',
  ready:     'Pronto para levantar',
  done:      'Entregue',
  cancelled: 'Cancelado',
};

/* ---------- Horários das reservas (só para hoje, até RESERVATION.todayUntil) ---------- */

/**
 * Horários ainda possíveis e a hora escolhida, se continuar válida (o tempo passa
 * e as horas esgotam): { day, slots: [{ time: '12:30', full: false }], time }.
 * `day` é null quando já não há nenhuma hora livre hoje.
 */
export function validPickup(chosen) {
  const now = new Date();
  const day = dateKey(now);
  const full = db().slots?.key === day ? db().slots.full : [];
  const earliest = now.getHours() * 60 + now.getMinutes() + RESERVATION.minLeadMin;

  const slots = [];
  for (let m = toMinutes(BAR.open); m <= toMinutes(RESERVATION.todayUntil); m += RESERVATION.stepMin) {
    if (m >= earliest) slots.push({ time: fromMinutes(m), full: full.includes(fromMinutes(m)) });
  }
  return {
    day: slots.some((s) => !s.full) ? day : null,
    slots,
    time: slots.some((s) => s.time === chosen && !s.full) ? chosen : null,
  };
}
