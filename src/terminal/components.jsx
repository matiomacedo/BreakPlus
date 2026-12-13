/* Blocos reutilizados pelos vários ecrãs do terminal. */
import { eur, findItem } from '../../shared/util.js';
import { Icon } from '../common/ui.jsx';

/** Passos de um pedido na fila, pela ordem. */
export const STEPS = ['received', 'preparing', 'ready'];
export const STEP_LABEL = { received: 'Recebido', preparing: 'A preparar', ready: 'Pronto p/ entrega' };

export const Empty = ({ title }) => <div className="empty"><Icon name="inbox" className="xl" /><b>{title}</b></div>;

export const Head = ({ icon, title, children }) => (
  <div className="panel head">
    <Icon name={icon} className="xl accent" />
    <div className="head-text"><h1>{title}</h1></div>
    {children}
  </div>
);

export const Customer = ({ order }) => (
  <div className="name">
    {order.customer}
    {order.role && order.role !== 'Estudante' && <span className="role">{order.role}</span>}
  </div>
);

export const Lines = ({ items, free = false, className = '' }) => (
  <ul className={`lines ${className}`}>
    {Object.entries(items).map(([id, qty]) => {
      const item = findItem(id);
      return <li key={id}><span>{qty}× {item.name}</span><b>{eur(free ? 0 : qty * item.price)}</b></li>;
    })}
  </ul>
);

/** Café pago por outra pessoa: identifica quem ofereceu e que não há cobrança no balcão. */
export const GiftPill = ({ order }) => order.giftCode && (
  <span className="pill gift" title={`Café pago por ${order.giftFromName || 'um colega'}`}>
    <Icon name="gift" className="sm" /><span>Oferta{order.giftFromName && ` · ${order.giftFromName}`}</span>
  </span>
);
