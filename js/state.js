/* ==========================================================================
   state.js — estado da app dos alunos e funções que só leem/calculam
   (sem tocar no DOM).

   O que é partilhado com o terminal (pedidos, saldo, stock, pausa) vive em
   js/store.js (servidor). Aqui fica só o que é desta app: vista atual, filtros,
   carrinho e preferências.
   ========================================================================== */

/* Preferências guardadas no dispositivo: mantêm-se depois de recarregar.
   A chave inclui o id da conta para trocar de aluno no mesmo telemóvel não
   herdar as escolhas do anterior. */
const PREFS_BASE = 'bp_prefs_student';
let prefsKey = PREFS_BASE;
const DEFAULT_PREFS = { vegetarian: false, glutenFree: false, lactoseFree: false, notifications: true };

function barIsOpenNow(now = new Date()) {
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

function loadPrefs() {
  const prefs = { ...DEFAULT_PREFS };
  try {
    const saved = JSON.parse(localStorage.getItem(prefsKey) || '{}');
    for (const key of Object.keys(DEFAULT_PREFS)) {
      if (typeof saved[key] === 'boolean') prefs[key] = saved[key];
    }
  } catch { /* localStorage indisponível: usa os valores por omissão */ }
  return prefs;
}


function persistPrefs() {
  try { localStorage.setItem(prefsKey, JSON.stringify(state.prefs)); } catch { /* sem armazenamento */ }
}

/** Chamado ao entrar: carrega as preferências da conta certa. */
function setPrefsUser(user) {
  const id = user && (user.id || user.email || user.name);
  prefsKey = id ? `${PREFS_BASE}_${encodeURIComponent(String(id))}` : PREFS_BASE;
  state.prefs = loadPrefs();
}

const state = {
  view: 'bar',              // 'bar' | 'orders' | 'wallet' | 'more'

  // Filtros do menu
  category: 'Todos',
  period: 'Todos',

  // Carrinho: { [idDoPrato]: quantidade }
  cart: {},

  // Rascunho da avaliação aberta no histórico
  ratingDraft: { productId: null, stars: 0 },

  // Como vai ser o pedido: na hora ('now') ou reserva ('reserve') + dia/hora escolhidos
  checkout: { mode: 'now', day: null, time: null },

  topupAmount: 10,

  // Rascunho da oferta de café (email → contacto confirmado → mensagem)
  gift: { email: '', message: '', contact: null },

  // Listas de ofertas na aba Mais: começam curtas (3 cartões) e abrem a pedido
  giftsExpanded: { received: false, sent: false },

  // Preferências (ecrã "Mais"), persistidas em localStorage
  prefs: loadPrefs(),
};

/* O aluno que está com sessão iniciada nesta app */
const ME = { customer: '', role: '', avatar: '' };

/* ---------- Dados partilhados (lidos da store) ---------- */

const db = () => Store.get();
const balance = () => db().wallet.balance;
/** Um produto desativado no terminal conta como esgotado (ex.: já estava no carrinho ou em "Repetir"). */
const stockOf = (id) => { const item = findItem(id); return item.active === false ? 0 : item.stock ?? 0; };
const isPaused = () => db().paused;
/** "Mais pedido": calculado no servidor a partir dos pedidos reais (vazio sem pedidos suficientes). */
const isPopular = (id) => (db().popular || []).includes(id);

/* ---------- Cafés oferecidos (issue #11) ---------- */

const receivedGifts = () => (db().gifts?.received || []).filter((g) => g.status === 'pending');
const sentGifts = () => db().gifts?.sent || [];
/** Preço do café oferecido: o servidor envia o preço real da base de dados. */
const giftPrice = () => db().giftPrice ?? findItem(GIFT.itemId)?.price ?? 0.8;
const giftStatusText = (g) => ({ pending: 'Por levantar', claimed: 'Levantado', refunded: 'Reembolsado' }[g.status] || g.status);

/* ---------- Menu e carrinho ---------- */

function visibleItems() {
  /* A preferência vegetariana usa dietary; glúten e leite usam os alergénios. */
  const allergenNeeds = [
    state.prefs.glutenFree ? 'gluten' : null,
    state.prefs.lactoseFree ? 'milk' : null,
  ].filter(Boolean);

  return allItems().filter((item) => {
    const matchesActive = item.active !== false;
    const matchesCategory = state.category === 'Todos' || item.category === state.category;
    const matchesPeriod = state.period === 'Todos' ||
      (state.period === 'Destaques' ? isPopular(item.id) : item.periods.includes(state.period));
    const matchesVegetarian = !state.prefs.vegetarian || (item.dietary || []).includes('vegetarian');
    /* Uma lista ausente é desconhecida; não a tratamos como "sem alergénios". */
    const matchesAllergens = !allergenNeeds.length || (
      Array.isArray(item.allergens) && allergenNeeds.every((need) => !item.allergens.includes(need))
    );

    return matchesActive && matchesCategory && matchesPeriod && matchesVegetarian && matchesAllergens;
  });
}

/** Filtros ativos (para o contador e o texto por baixo de "N produtos"). */
const activeFilters = () => [state.period, state.category].filter((f) => f !== 'Todos');

const cartCount = () => itemsCount(state.cart);
const cartTotal = () => itemsTotal(state.cart);
const inCart = (id) => state.cart[id] || 0;

/** Quantas unidades ainda se podem juntar ao carrinho (stock − o que já lá está). */
const canAddMore = (id) => stockOf(id) - inCart(id);

/* ---------- Os meus pedidos ---------- */

const myOrders = () => db().orders.filter((o) => o.mine);

/** Pedidos na hora que ainda estão na fila do bar (o mais recente primeiro). */
const liveOrders = () => myOrders().filter((o) => o.type === 'now' && isLive(o)).sort((a, b) => b.number - a.number);

/** Reservas por levantar, pela hora de levantamento. */
const activeReservations = () => myOrders()
  .filter((o) => o.type === 'reservation' && (o.status === 'reserved' || isLive(o)))
  .sort((a, b) => pickupDate(a) - pickupDate(b));

/** Já terminados (entregues ou cancelados). */
const historyOrders = () => myOrders()
  .filter((o) => o.status === 'done' || o.status === 'cancelled')
  .sort((a, b) => b.number - a.number);

/** Só dá para cancelar reservas que o bar ainda não começou, e até X min antes. */
const canCancel = (o) =>
  o.status === 'reserved' && pickupDate(o) - new Date() >= RESERVATION.cancelBeforeMin * 60000;

/** Texto do estado na fila, para o aluno. */
const STATUS_TEXT = {
  reserved:  'Reservado',
  received:  'Recebido',
  preparing: 'A preparar',
  ready:     'Pronto para levantar',
  done:      'Entregue',
  cancelled: 'Cancelado',
};

/* ---------- Horários das reservas ---------- */

/** Hora esgotada: já tem RESERVATION.slotCapacity reservas (dados do servidor, GET /api/state → slots). */
function isSlotFull(key, time) {
  const slots = db().slots;
  return !!slots && slots.key === key && slots.full.includes(time);
}

/** Horários de um dia: [{ time: '12:30', full: false }, ...] */
function slotsFor(date) {
  const now = new Date();
  const isToday = dateKey(date) === dateKey(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  // Hoje só se reserva até à hora definida em RESERVATION.todayUntil (18:00).
  const lastMin = isToday ? toMinutes(RESERVATION.todayUntil) + 1 : toMinutes(BAR.close);
  const slots = [];
  for (let m = toMinutes(BAR.open); m < lastMin; m += RESERVATION.stepMin) {
    if (isToday && m < nowMin + RESERVATION.minLeadMin) continue;
    const time = fromMinutes(m);
    slots.push({ time, full: isSlotFull(dateKey(date), time) });
  }
  return slots;
}

/** As reservas são só para o dia de hoje (nunca para dias seguintes). */
function reservationDays() {
  const today = new Date();
  if (!slotsFor(today).some((s) => !s.full)) return [];
  return [{ key: dateKey(today), label: dayLabel(today) }];
}

/** Garante que o dia/hora escolhidos ainda são válidos (o tempo passa). */
function ensureCheckoutDay() {
  const c = state.checkout;
  const days = reservationDays();
  if (!days.some((d) => d.key === c.day)) { c.day = days[0] ? days[0].key : null; c.time = null; }
  if (c.time && !(c.day && slotsFor(dateFromKey(c.day)).some((s) => s.time === c.time && !s.full))) c.time = null;
  return days;
}
