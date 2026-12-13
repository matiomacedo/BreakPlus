/* ==========================================================================
   session.js — sessão guardada no dispositivo (token + última conta) e pedidos
   autenticados à API. Cada app cria a sua: ver store.js de cada uma.
   O ecrã de login está em AuthGate.jsx.
   ========================================================================== */
import { requestJson } from '../../shared/api.js';

export function createSession({ key, roles }) {
  const userKey = `${key}_user`;
  const token = () => localStorage.getItem(key);

  const clear = () => {
    localStorage.removeItem(key);
    localStorage.removeItem(userKey);
  };
  const logout = () => { clear(); location.reload(); };

  return {
    token,
    setToken: (value) => localStorage.setItem(key, value),
    clear,
    logout,
    allowed: (user) => roles.includes(user.role),

    /** Última conta conhecida: permite abrir a app sem rede (o token continua guardado). */
    cachedUser: () => {
      try { return JSON.parse(localStorage.getItem(userKey)); } catch { return null; }
    },
    saveUser: (user) => {
      try { localStorage.setItem(userKey, JSON.stringify(user)); } catch { /* sem armazenamento */ }
    },

    /** Quem sou eu? Devolve { status, data } para distinguir "recusado" de "sem rede". */
    check: () => requestJson('/api/auth/me', { headers: { Authorization: `Bearer ${token()}` } }),

    /** fetch ao servidor com o token. Sessão expirada → volta ao login. */
    async api(path, body, method, extraHeaders = {}) {
      const { status, data } = await requestJson(path, {
        body, method,
        headers: { ...(token() ? { Authorization: `Bearer ${token()}` } : {}), ...extraHeaders },
      });
      if (status === 401 && data.reason === 'unauthenticated' && token()) logout();
      return data;
    },
  };
}
