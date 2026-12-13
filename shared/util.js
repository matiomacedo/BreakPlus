/* ==========================================================================
   shared/util.js — pequenas funções puras usadas pelas duas apps.
   ========================================================================== */

import { ITEMS } from './data.js';

/* Endereço da API: BREAKPLUS_API_URL no build (ver vite.config.js); em desenvolvimento,
   o mesmo computador que serve a página, na porta 3000. */
export const API_URL = __API_URL__ || `${location.protocol}//${location.hostname}:3000`;

/* ---------- Formatação ---------- */

export const eur = (value) => value.toFixed(2).replace('.', ',') + '€';
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/* ---------- Pratos e pedidos ---------- */

/* O catálogo da API é a fonte verdadeira (shared/api.js entrega-o com setCatalogue);
   ITEMS é o fallback local enquanto a API não responde. */
let catalogue = null;
export const setCatalogue = (products) => { catalogue = products; };
export const allItems = () => catalogue ?? ITEMS;

/* Nunca devolve null: um produto antigo/desativado mostra um nome genérico em vez
   de rebentar a app (histórico, terminal, carrinho). */
export const findItem = (id) => allItems().find((item) => String(item.id) === String(id)) || {
  id,
  name: 'Produto indisponível',
  price: 0,
  stock: 0,
  category: '',
  periods: [],
  allergens: [],
  dietary: [],
  image: '',
  subtitle: '',
  description: '',
  priceLabel: '',
  tag: '',
  badges: [],
  ratingAverage: 0,
  ratingCount: 0,
};

/** Foto do produto: a foto da BD (`photo`) manda; `image` é só o fallback local. */
export function imageUrl(item) {
  const src = String(item?.photo || item?.image || '').trim();
  if (!src) return '';
  if (src.startsWith('/api/product-images/')) return API_URL + src;
  // URLs completas, caminhos absolutos e data URIs ficam como estão; o resto é relativo à raiz (images/).
  if (/^(?:[a-z]+:)?\/\//i.test(src) || src.startsWith('/') || src.startsWith('data:')) return src;
  return '/' + src;
}

/** items = { [idDoPrato]: quantidade } */
export const itemsTotal = (items) =>
  Object.entries(items).reduce((sum, [id, qty]) => sum + qty * (findItem(id)?.price || 0), 0);

export const itemsCount = (items) => Object.values(items).reduce((sum, qty) => sum + qty, 0);

/** "2× Tosta Mista..., 1× Sumo..." */
export const itemsSummary = (items) =>
  Object.entries(items).map(([id, qty]) => `${qty}× ${findItem(id)?.name || 'Produto'}`).join(', ');

/* ---------- Datas e horas ---------- */

export const pad = (n) => String(n).padStart(2, '0');
export const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;   // "2026-11-05"
export const dateFromKey = (key) => new Date(key + 'T00:00:00');
export const toMinutes = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
export const fromMinutes = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;

/** "Hoje", "Amanhã" ou "Qui 6". */
export function dayLabel(date) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.round((date - today) / 86400000);
  if (diff === 0) return 'Hoje';
  if (diff === 1) return 'Amanhã';
  const text = date.toLocaleDateString('pt-PT', { weekday: 'short', day: 'numeric' }).replace(/[.,]/g, '');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/* ---------- Reservas ---------- */

export const pickupDate = (o) => new Date(`${o.pickupKey}T${o.pickupTime}:00`);
export const pickupText = (o) => `${dayLabel(dateFromKey(o.pickupKey))} · ${o.pickupTime}`;

/** Pedido que já está na fila do bar (ainda não entregue nem cancelado). */
export const isLive = (o) => o.status === 'received' || o.status === 'preparing' || o.status === 'ready';
/* ---------- Ações: proteger contra duplo toque ---------- */

const actionsInFlight = new Set();
/** Só deixa correr uma ação com a mesma chave de cada vez (pagar, carregar, etc.). */
export function guarded(keyOf, fn) {
  return async (...args) => {
    const key = keyOf(...args);
    if (actionsInFlight.has(key)) return;
    actionsInFlight.add(key);
    try { return await fn(...args); } finally { actionsInFlight.delete(key); }
  };
}
