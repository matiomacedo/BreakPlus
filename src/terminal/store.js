/* Sessão e store do terminal: estado de todo o bar + ações do balcão.
   Cada pedido leva o token da funcionária com sessão iniciada. */
import { createStore } from '../../shared/api.js';
import { createSession } from '../common/session.js';

export const session = createSession({ key: 'bp_token_staff', roles: ['staff'] });

export const Store = createStore({
  request: (path, body, method) => session.api(`/api/terminal${path}`, body, method),
  menuPath: '/menu',
  statePath: '/state',
  socketAuth: () => ({ token: session.token() }),
  actions: ({ request, post, put }) => ({
    summary: (day) => request(`/summary?day=${encodeURIComponent(day)}`),
    setStatus: (id, status) => post(`/orders/${id}/status`, { status }),
    notify: (id) => post(`/orders/${id}/notify`, {}),
    cancelOrder: (id) => post(`/orders/${id}/cancel`, {}),
    adjustStock: (id, delta) => post(`/stock/${id}`, { delta }),
    setStock: (id, qty) => post(`/stock/${id}`, { set: qty }),
    setPaused: (paused) => post('/paused', { paused }),
    createProduct: (product) => post('/products', product),
    updateProduct: (id, product) => put(`/products/${id}`, product),
    setProductActive: (id, active) => put(`/products/${id}/active`, { active }),
    uploadProductPhoto: (file) => session.api('/api/terminal/products/photo', file, 'POST', { 'Content-Type': file.type }),
    loadRatings: () => request('/ratings'),
    setCommentVisibility: (id, hidden) => post(`/ratings/${id}/visibility`, { hidden }),
  }),
});
