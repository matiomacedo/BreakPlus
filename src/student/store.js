/* Sessão e store da app dos alunos: o estado do servidor (shared/api.js)
   + as ações que um aluno pode fazer. */
import { createStore } from '../../shared/api.js';
import { createSession } from '../common/session.js';

const CACHE_KEY = 'bp_state_student';

export const session = createSession({ key: 'bp_token_student', roles: ['student', 'teacher'] });

export function logout() {
  localStorage.removeItem(CACHE_KEY);
  session.logout();
}

export const Store = createStore({
  request: session.api,
  menuPath: '/api/menu',
  statePath: '/api/state',
  cacheKey: CACHE_KEY,
  socketAuth: () => ({ token: session.token() }),
  actions: ({ request, post, withOrder }) => ({
    // A hora de levantamento (pickupAt) é calculada no servidor a partir do dia e da hora.
    placeOrder: async (order) => withOrder(await post('/api/orders', order)),
    cancelOrder: async (id) => withOrder(await post(`/api/orders/${id}/cancel`, {})),
    getProductRatings: (id) => request(`/api/products/${id}/ratings`),
    rateProduct: (rating) => post('/api/ratings', rating),
    topup: (amount) => post('/api/wallet/topup', { amount }),

    // Oferecer um café: confirma o contacto, paga e (quando se recebe) levanta na fila.
    lookupGiftContact: (email) => request('/api/gifts/lookup', { email }),
    sendGift: (gift) => post('/api/gifts', gift),
    claimGift: async (code) => withOrder(await post(`/api/gifts/${code}/claim`, {})),
  }),
});
