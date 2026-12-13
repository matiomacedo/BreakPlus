/* Separador Pedidos: em curso, reservas e anteriores. */
import { eur, findItem, isLive, itemsSummary, pickupText } from '../../shared/util.js';
import { useApp } from './context.js';
import { STATUS_TEXT, activeReservations, canCancel, historyOrders, liveOrders } from './logic.js';

const STEPS = [['received', 'Recebido'], ['preparing', 'A preparar'], ['ready', 'Pronto']];

function LiveOrder({ order }) {
  const { openSheet } = useApp();
  const step = STEPS.findIndex(([status]) => status === order.status);
  return (
    <div className="card">
      <div className="row">
        <div><div className="cl">Em curso</div><h3>Pedido #{order.ticket}</h3></div>
        <span className="b v live">{STATUS_TEXT[order.status]}</span>
      </div>
      <ol className="steps">
        {STEPS.map(([status, label], i) => <li key={status} className={i < step ? 'done' : i === step ? 'cur' : ''}>{label}</li>)}
      </ol>
      <p className="desc">{order.status === 'ready' ? 'Levanta no balcão e mostra a senha.' : 'Retirada no balcão · avisamos-te quando estiver pronto.'}</p>
      <button className="cta cta-full" onClick={() => openSheet('ticket', { number: order.number })}>Ver senha</button>
    </div>
  );
}

function Reservation({ order }) {
  const { openSheet, askCancel } = useApp();
  return (
    <div className="card resv-card">
      <div className="row">
        <div><div className="cl">Reserva #{order.ticket}</div><h3>{pickupText(order)}</h3></div>
        <span className={`b v ${isLive(order) ? 'live' : ''}`}>{STATUS_TEXT[order.status]}</span>
      </div>
      <p className="desc">{itemsSummary(order.items)}</p>
      <div className="acts">
        {canCancel(order)
          ? <button className="ghost" onClick={() => askCancel(order.number)}>Cancelar</button>
          : (
            <span className="resv-locked">
              {order.status === 'ready' ? 'Pronta: já podes levantar'
                : order.status === 'reserved' ? 'Já não dá para cancelar' : 'Já em preparação'}
            </span>
          )}
        <button className="cta" onClick={() => openSheet('ticket', { number: order.number })}>Ver senha</button>
      </div>
    </div>
  );
}

function PastOrder({ order }) {
  const { openRating, repeatOrder } = useApp();
  const cancelled = order.status === 'cancelled';
  return (
    <div className="history-entry">
      <div className={`rw ${cancelled ? 'is-cancelled' : ''}`}>
        <div>
          <b>#{order.ticket} · {order.type === 'reservation' ? `Reserva · ${pickupText(order)}` : order.when}</b>
          <small>{itemsSummary(order.items)}</small>
        </div>
        <div className="rw-end">
          <b>{eur(order.total)}</b>
          {cancelled
            ? <span className="b">Cancelada</span>
            : <button className="ghost" onClick={() => repeatOrder(order)}>Repetir</button>}
        </div>
      </div>
      {order.status === 'done' && (
        <div className="rating-history">
          {Object.keys(order.items).map((id) => (
            <button key={id} className="ghost" onClick={() => openRating(id)}>Avaliar {findItem(id).name}</button>
          ))}
        </div>
      )}
    </div>
  );
}

export function OrdersView() {
  const live = liveOrders();
  const reservations = activeReservations();
  const history = historyOrders();
  return (
    <section className="view" id="view-orders">
      <h1 className="view-title">Pedidos</h1>
      <div className="body">
        {live.length
          ? <div className="stack">{live.map((o) => <LiveOrder key={o.number} order={o} />)}</div>
          : <div className="card"><p className="desc desc-flush">Sem pedidos em curso. Escolhe algo no Bar.</p></div>}

        <div className="cl sec">Reservas</div>
        {reservations.length
          ? <div className="stack">{reservations.map((o) => <Reservation key={o.number} order={o} />)}</div>
          : <div className="card"><p className="desc desc-flush">Sem reservas. No carrinho, escolhe "Reservar" para levantares mais tarde.</p></div>}

        {history.length > 0 && <div className="cl sec">Anteriores</div>}
        {history.length
          ? history.map((o) => <PastOrder key={o.number} order={o} />)
          : <div className="card empty-inline">Ainda não tens pedidos anteriores. Os teus pedidos aparecem aqui depois de entregues.</div>}
      </div>
    </section>
  );
}
