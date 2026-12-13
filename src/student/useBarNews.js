/* Avisa o aluno do que mudou no servidor: pedido pronto, senha chamada, anulação
   pelo bar e café oferecido. Só compara com o estado anterior: o que já lá estava
   quando a app abriu não gera avisos (o Web Push cobre a app fechada). */
import { useEffect, useRef } from 'react';
import { eur } from '../../shared/util.js';
import { db, myOrders } from './logic.js';
import { Notifications } from './notifications.js';
import { Store } from './store.js';

const snapshot = () => ({
  orders: Object.fromEntries(myOrders().map((o) => [o.number, { status: o.status, notified: o.notifiedAt }])),
  gifts: new Set(db().gifts.received.map((g) => g.id)),
});

export function useBarNews({ toast, notificationsOn }) {
  const latest = useRef(null);
  latest.current = { toast, notificationsOn };

  useEffect(() => {
    let before = snapshot();

    /** Toast na app + notificação do sistema (se o aluno a tiver ligada). */
    const announce = (text, ms, title, body, tag) => {
      latest.current.toast(text, ms);
      if (latest.current.notificationsOn) Notifications.show(title, { body, tag });
    };

    const orderNews = (o, old) => {
      const on = latest.current.notificationsOn;
      if (o.status !== old.status) {
        if (o.status === 'ready' && on) {
          announce(`Pedido #${o.ticket} pronto! Levanta no balcão`, 4000,
            `Pedido #${o.ticket} pronto!`, 'Levanta no balcão e mostra a senha.', `bp-order-${o.number}-ready`);
          navigator.vibrate?.([120, 60, 120]);
        } else if (o.status === 'preparing' && old.status === 'reserved') {
          announce(`A tua reserva #${o.ticket} já está a ser preparada`, 3000,
            `Reserva #${o.ticket} a preparar`, `Já estamos a preparar o teu pedido para ${o.pickupTime || 'hoje'}.`, `bp-order-${o.number}-preparing`);
        } else if (o.status === 'cancelled' && o.cancelledBy === 'staff') {
          announce(`Pedido #${o.ticket} anulado pelo bar · ${eur(o.total)} devolvidos`, 4000,
            `Pedido #${o.ticket} anulado pelo bar`, `${eur(o.total)} devolvidos ao teu saldo.`, `bp-order-${o.number}-cancelled`);
        }
      } else if (o.notifiedAt > old.notified && on) {
        announce(`O bar está a chamar a senha #${o.ticket}`, 4000,
          `Senha #${o.ticket} chamada`, 'Dirige-te ao balcão do bar.', `bp-order-${o.number}-call`);
      }
    };

    const giftNews = (g) => {
      const title = `Tens um café oferecido por ${g.fromName || 'um colega'}`;
      announce(title, 5000, title,
        g.message ? `Mensagem: “${g.message}” · levanta no bar quando quiseres` : 'Abre a app para o levantar no bar.',
        `bp-gift-${g.code}`);
      navigator.vibrate?.([120, 60, 120]);
    };

    return Store.subscribe(() => {
      const old = before;
      before = snapshot();
      myOrders().forEach((o) => { if (old.orders[o.number]) orderNews(o, old.orders[o.number]); });
      db().gifts.received.forEach((g) => { if (!old.gifts.has(g.id)) giftNews(g); });
    });
  }, []);
}
