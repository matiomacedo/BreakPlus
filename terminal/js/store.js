/* ==========================================================================
   terminal/js/store.js — Store do terminal: estado de todo o bar + ações do balcão.
   Cada pedido leva o token da funcionária com sessão iniciada (../js/auth.js).
   ========================================================================== */

const terminalRequest = (path, body, method) => Auth.api('/api/terminal' + path, body, method);
let ratingCache = [];
let ratingsLoaded = false;

const Store = createStore({
  request: terminalRequest,
  menuPath: '/menu',
  statePath: '/state',
  socketAuth: () => ({ token: Auth.token() }),
  onConnection: (ok, reason) => showConnection(ok, reason),      // em terminal/js/ui.js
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
    uploadProductPhoto: (file, productName) => Auth.api('/api/terminal/products/photo', file, 'POST', {
      'Content-Type': file.type,
      'X-Product-Name': productName,
    }),
    getRatings: () => ratingCache,
    loadRatings: async () => {
      const result = await request('/ratings');
      if (result.ok) {
        ratingCache = Array.isArray(result.ratings) ? result.ratings : [];
        ratingsLoaded = true;
      }
      return result;
    },
    ratingsLoaded: () => ratingsLoaded,
    setCommentVisibility: async (id, hidden) => {
      const result = await post(`/ratings/${id}/visibility`, { hidden });
      if (result.ok) await Store.loadRatings();
      return result;
    },
  }),
});
