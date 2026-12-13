/* Reservas por dia e hora de levantamento. */
import { useState } from 'react';
import { RESERVATION } from '../../shared/data.js';
import { dateFromKey, dayLabel, guarded, pickupDate } from '../../shared/util.js';
import { Icon } from '../common/ui.jsx';
import { Customer, Empty, Head, Lines } from './components.jsx';
import { useTerminal } from './context.js';
import { Store } from './store.js';
import { lisbonClock, untilText } from './time.js';

function ReservationCard({ order, isNew }) {
  const { toast, failed, askCancel } = useTerminal();
  const when = pickupDate(order);
  // A hora marcada já passou: destaque vermelho com a hora limite do reembolso automático.
  const overdue = when <= Date.now();
  const soon = !overdue && when - Date.now() <= 20 * 60000;

  const start = guarded(() => `reservation:${order.number}`, async () => {
    if (failed(await Store.setStatus(order._id, 'preparing'))) return;
    toast(`Reserva #${order.ticket} na fila`, `${order.customer} foi avisado de que a preparação começou.`);
  });

  return (
    <article className={`resv ${overdue ? 'overdue' : soon ? 'soon' : ''} ${isNew ? 'rise' : ''}`} data-number={order.number}>
      <div className="when">
        <b>{order.pickupTime}</b>
        <span className="pill">{untilText(when)}</span>
      </div>
      <div className="resv-body">
        <div className="resv-top">
          <span className="hnum">#{order.ticket}</span>
          <div><Customer order={order} /><div className="origin">Reservado na App Campus · Saldo pago</div></div>
          {overdue
            ? <span className="pill late">Atrasada · reembolso às {lisbonClock(when.getTime() + RESERVATION.noShowGraceMin * 60000)}</span>
            : <span className={`pill ${soon ? 'late' : ''}`}>{soon ? 'Preparar já' : 'Reservado'}</span>}
        </div>
        <Lines items={order.items} className="compact" />
      </div>
      <div className="buttons col">
        <button className="btn primary big" onClick={start}><Icon name="flame" />Preparar agora</button>
        <button className="btn soft big danger-hover" onClick={() => askCancel(order)}><Icon name="x" />Cancelar e reembolsar</button>
      </div>
    </article>
  );
}

export function ReservationsView() {
  const list = Store.reservations();                // só as que ainda não entraram na fila
  const [initial] = useState(() => new Set(list.map((o) => o.number)));
  const days = [...new Set(list.map((o) => o.pickupKey))].sort();
  return (
    <section className="view enter" id="view-reservations">
      <Head icon="calendar" title="Reservas" />
      <div>
        {!list.length && <Empty title="Sem reservas" />}
        {days.map((day) => (
          <section key={day} className="resv-day">
            <h2 className="cl">{dayLabel(dateFromKey(day))}</h2>
            <div className="stack">
              {list.filter((o) => o.pickupKey === day).map((o) => <ReservationCard key={o.number} order={o} isNew={!initial.has(o.number)} />)}
            </div>
          </section>
        ))}
      </div>
    </section>
  );
}
