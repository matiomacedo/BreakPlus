/* ==========================================================================
   shared/api.js — ligação ao servidor, comum às duas apps.

   - requestJson(path, { body, headers }) → { status, data }: fetch à API.
   - createStore({ request, statePath, actions, socketAuth }): cópia local do estado
     com as leituras que os componentes usam. Atualiza quando o servidor avisa por
     Socket.IO; sem ligação em tempo real, de 2,5 em 2,5 s. Em React lê-se com
     useStore() (src/common/hooks.js), que redesenha sempre que a store muda.

   Cada app injeta o seu `request` (com o token de sessão) e as suas ações de escrita:
   ver src/student/store.js e src/terminal/store.js. Antes do primeiro desenho: await Store.start().
   ========================================================================== */

import { ITEMS } from './data.js';
import { API_URL, pad, setCatalogue } from './util.js';

/** fetch JSON à API. Sem rede → { status: 0, data: { ok: false, reason: 'network' } }. */
export async function requestJson(path, { body, headers = {}, method } = {}) {
  let res;
  const rawBody = typeof Blob !== 'undefined' && body instanceof Blob;
  try {
    res = await fetch(API_URL + path, {
      method: method || (body === undefined ? 'GET' : 'POST'),
      cache: 'no-store',                       // sessão e dados nunca vêm da cache HTTP
      headers: { ...(rawBody ? {} : { 'Content-Type': 'application/json' }), ...headers },
      body: body === undefined ? undefined : (rawBody ? body : JSON.stringify(body)),
    });
  } catch { return { status: 0, data: { ok: false, reason: 'network' } }; }
  const data = await res.json().catch(() => ({ ok: false, reason: 'server' }));
  return { status: res.status, data };
}

/* ---------- Catálogo: o que a API devolve é a fonte verdadeira ---------- */

/** Produto da BD → objeto que as duas apps sabem desenhar. Campos ausentes ficam vazios
    (o placeholder das vistas entra em ação); não se inventam dados locais aqui. */
function normalizeProduct(p) {
  const price = Number(p.price);
  const photo = String(p.photo || p.image || '').trim();
  const itemId = p.itemId ?? p.id;
  const localItem = ITEMS.find((item) => item.id === itemId);
  return {
    ...p,
    id: itemId,
    itemId,
    name: p.name || 'Produto',
    price: Number.isFinite(price) ? price : 0,
    category: p.category || '',
    periods: Array.isArray(p.periods) ? p.periods : [],
    photo,
    image: photo,
    subtitle: p.subtitle || '',
    description: p.description || '',
    priceLabel: p.priceLabel || '',
    meta: p.meta || '',
    tag: p.tag || '',
    tagStyle: p.tagStyle || '',
    badges: Array.isArray(p.badges) ? p.badges : [],
    /* A lista do servidor manda, mesmo vazia (= sem alergénios). Só se usa o catálogo local
       se o campo não vier; se também lá faltar fica undefined (= sem informação). */
    allergens: Array.isArray(p.allergens) ? p.allergens : localItem?.allergens,
    dietary: Array.isArray(p.dietary) ? p.dietary : [],
  };
}

/** Só é chamado quando a resposta (ou a cache) traz `products`: uma lista vazia
    também é válida e não deve fazer a app recorrer ao catálogo antigo. */
const setProducts = (products) => setCatalogue(products.map(normalizeProduct));

/**
 * request(path, body?) → resposta JSON do servidor
 * actions({ request, post, withOrder }) → ações de escrita desta app (ficam no objeto devolvido)
 * cacheKey → opcional: guarda a última resposta em localStorage para abrir sem rede
 * socketAuth() → credenciais do Socket.IO ({ token }); sem isto, só polling
 */
export function createStore({ request, statePath, actions, cacheKey = null, socketAuth = null, menuPath = null }) {
  const whenText = (ts) => {
    const d = new Date(ts), t = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    return d.toDateString() === new Date().toDateString() ? `Hoje · ${t}` : `${pad(d.getDate())}/${pad(d.getMonth() + 1)} · ${t}`;
  };
  const TX_LABEL = {
    topup: () => 'Carregamento de saldo',
    refund: (t) => `Reembolso · pedido #${t.ticket ?? t.order}`,
    order: (t) => `Pedido #${t.ticket ?? t.order}`,
    gift: (t) => `Café oferecido a ${t.giftName || 'um colega'}`,
    gift_refund: () => 'Reembolso · café não levantado',
  };

  // ticket: senha do dia (os pedidos antigos, sem senha, mostram o número sequencial)
  const normOrder = (o) => ({ ...o, ticket: o.ticket ?? o.number, when: whenText(o.createdAt), notifiedAt: o.notifiedAt || 0 });
  const normGift = (g) => ({ ...g, when: whenText(g.createdAt) });
  const normWallet = (w) => ({ balance: w.balance, transactions: w.transactions.map((t) => ({
    label: (TX_LABEL[t.kind] || (() => 'Movimento de saldo'))(t), when: whenText(t.createdAt), value: t.amount,
  })) });
  const emptyState = () => ({
    stock: {}, paused: false, queueSize: 0, avgPrepSec: null,
    products: [], wallet: { balance: 0, transactions: [] }, orders: [],
    gifts: { received: [], sent: [] },
  });
  const hydrate = (r) => {
    if (Array.isArray(r.products)) setProducts(r.products);   // API/Atlas manda no catálogo
    return {
      ...r,
      products: Array.isArray(r.products) ? r.products.map(normalizeProduct) : [],
      orders: Array.isArray(r.orders) ? r.orders.map(normOrder) : [],
      wallet: r.wallet ? normWallet(r.wallet) : emptyState().wallet,
      gifts: {
        received: Array.isArray(r.gifts?.received) ? r.gifts.received.map(normGift) : [],
        sent: Array.isArray(r.gifts?.sent) ? r.gifts.sent.map(normGift) : [],
      },
    };
  };

  /** Última resposta boa (para a app abrir com dados quando não há rede). */
  function readCache() {
    if (!cacheKey) return null;
    try {
      const saved = JSON.parse(localStorage.getItem(cacheKey));
      return saved && saved.stock ? saved : null;
    } catch { return null; }
  }

  function writeCache(raw) {
    if (!cacheKey) return;
    try { localStorage.setItem(cacheKey, JSON.stringify(raw)); } catch { /* cache cheio ou indisponível */ }
  }

  const cached = readCache();
  let data = cached ? hydrate(cached) : emptyState();
  let signature = cached ? JSON.stringify(cached) : '';
  let menuSignature = '';
  const subscribers = new Set();
  const LIVE = ['received', 'preparing', 'ready'];
  let started = false;

  /* `version` muda a cada alteração: é o que o React compara para saber se redesenha. */
  let version = 0;
  const emit = () => { version += 1; subscribers.forEach((fn) => fn()); };

  let connection = { ok: null, reason: '' };       // ok: null = ainda não sabemos

  /** Guarda o menu de /api/menu. Devolve true se mudou. */
  function applyMenu(menu) {
    if (!Array.isArray(menu)) return false;
    const next = JSON.stringify(menu);
    if (next === menuSignature) return false;
    setProducts(menu);
    menuSignature = next;
    return true;
  }

  async function refreshMenu() {
    if (menuPath && applyMenu(await request(menuPath))) emit();
  }

  async function refresh() {
    const [r, menu] = await Promise.all([
      request(statePath),
      menuPath ? request(menuPath) : null,
    ]);
    let changed = applyMenu(menu);

    const ok = !!r.stock;
    if (connection.ok !== ok || connection.reason !== r.reason) {
      connection = { ok, reason: r.reason };
      changed = true;
    }

    const sig = JSON.stringify(r);
    if (ok && (sig !== signature || changed)) {
      signature = sig;
      data = hydrate(r);
      /* O /api/menu é a fonte verdadeira mesmo quando o /state chegou em paralelo. */
      if (Array.isArray(menu)) setProducts(menu);
      writeCache(r);
      changed = true;
    }
    if (changed) emit();
  }

  /* Socket.IO: o cliente vem do próprio servidor da API. Se não carregar (sem rede), fica o polling. */
  let live = false;
  function connectLive() {
    if (!socketAuth) return;
    const script = document.createElement('script');
    script.src = API_URL + '/socket.io/socket.io.js';
    script.onload = () => {
      const socket = window.io(API_URL, { auth: (cb) => cb(socketAuth()) });
      socket.on('connect', () => { live = true; refresh(); });     // apanha o que mudou enquanto estava desligado
      socket.on('disconnect', () => { live = false; });
      socket.on('connect_error', () => { live = false; });
      socket.on('changed', () => refresh());
    };
    document.head.appendChild(script);
  }

  const post = async (path, body) => { const r = await request(path, body); await refresh(); return r; };
  const put = async (path, body) => { const r = await request(path, body, 'PUT'); await refresh(); return r; };
  const withOrder = (r) => (r.order ? { ...r, order: normOrder(r.order) } : r);

  return {
    /* leitura (síncrona, sobre a cópia local) */
    get: () => data,
    version: () => version,
    connection: () => connection,
    subscribe: (fn) => { subscribers.add(fn); return () => subscribers.delete(fn); },
    queue: () => data.orders.filter((o) => LIVE.includes(o.status)).sort((a, b) => (a.queuedAt || 0) - (b.queuedAt || 0)),
    reservations: () => data.orders.filter((o) => o.status === 'reserved').sort((a, b) => a.pickupAt - b.pickupAt),
    history: (n) => data.orders.filter((o) => o.status === 'done' || o.status === 'cancelled')
      .sort((a, b) => (b.doneAt || b.cancelledAt || 0) - (a.doneAt || a.cancelledAt || 0)).slice(0, n),
    avgPrepSeconds: () => data.avgPrepSec,
    waitText() {
      if (!data.queueSize) return 'sem espera';
      const per = data.avgPrepSec ? data.avgPrepSec / 60 : 4;
      return `~${Math.max(1, Math.round(data.queueSize * per))} min`;
    },

    /* arranque: carrega o estado e passa a atualizar com os avisos do servidor
       (polling de 2,5 em 2,5 s só enquanto não houver ligação em tempo real) */
    async start() {
      await refresh();
      if (started) return;                     // um só temporizador e uma só ligação em tempo real
      started = true;
      setInterval(() => (live ? refreshMenu() : refresh()), 2500);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
      connectLive();
    },
    refresh,

    /* escrita (assíncrona: devolve o resultado do servidor) */
    ...actions({ request, post, put, withOrder }),
  };
}
