/* ==========================================================================
   Pedidos: fila de produção com prioridade justa (shared/queue.js) e histórico.

   - "ready" e "preparing" ficam nas suas faixas: já estão a ser tratados e não
     faz sentido mandá-los para trás. A prioridade decide, acima de tudo, qual dos
     pedidos "received" se começa a preparar a seguir.
   - Enquanto se arrasta uma barra a ordem fica parada, para o cartão não fugir da mão.
   ========================================================================== */
import { useEffect, useRef, useState } from 'react';
import QueueEngine from '../../shared/queue.js';
import { allItems, eur, guarded, itemsSummary } from '../../shared/util.js';
import { Icon } from '../common/ui.jsx';
import { Customer, Empty, GiftPill, Head, Lines, STEPS, STEP_LABEL } from './components.jsx';
import { useTerminal } from './context.js';
import { Store } from './store.js';
import { minutesSince, sinceText } from './time.js';

/** [{ order, rank }] — rank só existe nos pedidos por começar: posição e motivo. */
function productionQueue() {
  const all = Store.queue();                        // já vem por ordem de chegada
  const of = (status) => all.filter((o) => o.status === status);
  return [
    ...of('ready').sort((a, b) => (a.readyAt || 0) - (b.readyAt || 0)).map((order) => ({ order })),
    ...of('preparing').map((order) => ({ order })),
    ...QueueEngine.rankOrders(of('received'), { items: allItems(), currentTime: Date.now() })
      .map((rank) => ({ order: rank.order, rank })),
  ];
}

/** Barra de estado: arrastar só mexe na barra; ao largar grava o novo estado. */
function SpeedBar({ order, onDragging }) {
  const { failed } = useTerminal();
  const step = STEPS.indexOf(order.status);
  const [chosen, setChosen] = useState(null);       // passo escolhido, até o servidor confirmar
  const input = useRef(null);
  const shown = chosen ?? step;

  const save = guarded(() => `speed:${order._id}`, async (next) => {
    if (next !== step) failed(await Store.setStatus(order._id, STEPS[next]));
    setChosen(null);
  });

  // O evento "change" nativo só dispara ao largar (o onChange do React dispara a cada movimento).
  useEffect(() => {
    const el = input.current;
    const onRelease = () => save(+el.value);
    el.addEventListener('change', onRelease);
    return () => el.removeEventListener('change', onRelease);
  });

  // Larga-se muitas vezes fora da barra: ouve-se no documento.
  const startDrag = () => {
    onDragging(true);
    const end = () => {
      onDragging(false);
      document.removeEventListener('pointerup', end);
      document.removeEventListener('pointercancel', end);
    };
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
  };

  return (
    <div className="speed" style={{ '--p': shown / 2 }}>
      <div className="speed-labels">
        {STEPS.map((s, i) => <span key={s} className={i === shown ? 'on' : ''}>{i === shown && <i className="step-dot" />}{STEP_LABEL[s]}</span>)}
      </div>
      <div className="speed-bar">
        <div className="speed-track"><div className="speed-fill" /></div>
        <input ref={input} className="speed-input" type="range" min="0" max="2" step="1" value={shown}
          aria-label={`Estado do pedido #${order.ticket}`} onPointerDown={startDrag} onChange={(event) => setChosen(+event.target.value)} />
      </div>
    </div>
  );
}

function OrderCard({ order, rank, isNew, onDragging }) {
  const { toast, failed, askCancel } = useTerminal();
  const [leaving, setLeaving] = useState(false);
  const [flash, setFlash] = useState(false);
  const lastStatus = useRef(order.status);
  const step = STEPS.indexOf(order.status);

  useEffect(() => {                                 // mudou de estado: o cartão brilha uma vez
    if (lastStatus.current === order.status) return;
    lastStatus.current = order.status;
    setFlash(true);
  }, [order.status]);

  /** Avança para o passo seguinte: recebido → a preparar → pronto → entregue. */
  const advance = guarded(() => `advance:${order.number}`, async () => {
    if (order.status === 'received') return void failed(await Store.setStatus(order._id, 'preparing'));
    if (order.status === 'preparing') {
      if (failed(await Store.setStatus(order._id, 'ready'))) return;
      return toast(`Pedido #${order.ticket} pronto`, `${order.customer} foi avisado na app. Chamada ativa no balcão.`);
    }
    setLeaving(true);                               // entregue: desvanece-se e só depois sai da fila
    await new Promise((resolve) => setTimeout(resolve, 280));
    if (failed(await Store.setStatus(order._id, 'done'))) return setLeaving(false);
    toast(`Pedido #${order.ticket} entregue`, 'Passou para o histórico recente.');
  });

  const notify = guarded(() => `notify:${order.number}`, async () => {
    if (failed(await Store.notify(order._id))) return;
    toast('Senha chamada outra vez', `Aviso reenviado ao ecrã e à app de ${order.customer}.`);
  });

  return (
    <article className={`order s-${order.status} ${isNew ? 'rise' : ''} ${flash ? 'flash' : ''} ${leaving ? 'leaving' : ''}`}
      data-number={order.number} onAnimationEnd={(event) => { if (event.animationName === 'flash') setFlash(false); }}>
      <header className="order-head">
        <div className="who">
          <span className="num">#{order.ticket}</span>
          <div>
            <Customer order={order} />
            <div className="origin">
              {order.giftCode ? <><Icon name="gift" className="sm" />Café oferecido por {order.giftFromName || 'um colega'} · sem custo</>
                : order.type === 'reservation' ? <><Icon name="calendar" className="sm" />Reserva · levantamento às {order.pickupTime}</>
                  : 'Enviado da App Campus · Saldo pago'}
            </div>
            {rank?.reasoning && <div className="prio-note" title={rank.reasoning}><Icon name="zap" className="sm" /><span>{rank.reasoning}</span></div>}
          </div>
        </div>
        <div className="pills">
          <GiftPill order={order} />
          {rank && <span className="pill prio" title={rank.reasoning}><Icon name="zap" className="sm" /><span>{rank.position}.º a preparar</span></span>}
          {order.status === 'ready'
            ? <span className="pill ok"><Icon name="check" className="sm" /><span>{sinceText(order.readyAt)}</span></span>
            : <span className={`pill ${minutesSince(order.queuedAt) >= 5 ? 'late' : ''}`}><Icon name="clock" className="sm" /><span>{sinceText(order.queuedAt)}</span></span>}
          <span className={`pill state s-${order.status}`}>{step + 1}. {STEP_LABEL[order.status]}</span>
        </div>
      </header>

      <Lines items={order.items} free={!!order.giftCode} />

      <div className="controls">
        <SpeedBar order={order} onDragging={onDragging} />
        <div className="buttons">
          {order.status === 'received' && <button className="btn primary big" onClick={advance}><Icon name="flame" />Iniciar preparação</button>}
          {order.status === 'preparing' && <button className="btn ready big" onClick={advance}><Icon name="megaphone" />Marcar pronto (chamar #{order.ticket})</button>}
          {order.status === 'ready' && <button className="btn deliver big" onClick={advance}><Icon name="check-circle" />Entregar pedido</button>}
          {order.status === 'ready'
            ? <button className="btn soft icon big" title="Tocar a campainha / chamar outra vez" aria-label="Chamar outra vez" onClick={notify}><Icon name="bell" /></button>
            : <button className="btn soft icon big danger-hover" title="Cancelar e reembolsar" aria-label="Cancelar e reembolsar" onClick={() => askCancel(order)}><Icon name="x" /></button>}
        </div>
      </div>
    </article>
  );
}

function HistoryItem({ order }) {
  const { askUndo } = useTerminal();
  const cancelled = order.status === 'cancelled';
  return (
    <div className={`hist ${cancelled ? 'is-cancelled' : ''}`}>
      <div className="hist-top">
        <span className="hnum">#{order.ticket}</span>
        <div className="hist-who">
          <b>{order.customer}</b>
          <small>{cancelled ? 'Anulado' : 'Entregue'} {sinceText(cancelled ? order.cancelledAt : order.doneAt).replace(/^H/, 'h')}</small>
        </div>
        <b className="price">{eur(order.total)}</b>
      </div>
      <div className="hist-items">{itemsSummary(order.items)}</div>
      <GiftPill order={order} />
      {cancelled
        ? <span className="pill">{order.mine ? 'Reembolsado na app' : 'Anulado'}</span>
        : <button className="btn soft-danger" onClick={() => askUndo(order)}><Icon name="undo" />Anular pedido (reembolso + stock)</button>}
    </div>
  );
}

export function OrdersView() {
  const [dragging, setDragging] = useState(false);
  const queueRef = useRef(null);
  if (!dragging || !queueRef.current) queueRef.current = productionQueue();
  const queue = queueRef.current;

  // Só os pedidos que chegam com este ecrã aberto entram com animação.
  const [initial] = useState(() => new Set(queue.map(({ order }) => order.number)));
  const history = Store.history(5);

  return (
    <section className="view orders-layout enter" id="view-orders">
      <div className="col-main">
        <Head icon="zap" title="Fila de produção" />
        <div className="stack" id="queue">
          {queue.length
            ? queue.map(({ order, rank }) => (
              <OrderCard key={order.number} order={order} rank={rank} isNew={!initial.has(order.number)} onDragging={setDragging} />
            ))
            : <Empty title="Sem pedidos na fila" />}
        </div>
      </div>
      <aside className="col-side" id="history">
        <div className="panel side">
          <div className="side-head">
            <Icon name="history" className="lg ok" />
            <h2>Histórico recente</h2>
            <span className="pill">Últimos</span>
          </div>
          {history.length
            ? history.map((o) => <HistoryItem key={o.number} order={o} />)
            : <p className="muted">Ainda não há pedidos entregues.</p>}
        </div>
      </aside>
    </section>
  );
}
