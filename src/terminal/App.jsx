/* ==========================================================================
   App.jsx — terminal do bar: barra de topo, separadores, avisos e confirmação.
   Os dados vêm da Store (store.js); cada separador está no seu ficheiro e recebe
   os avisos e as confirmações por useTerminal() (ver context.js).
   ========================================================================== */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { allItems, eur, guarded, itemsSummary, pickupDate, pickupText, plural } from '../../shared/util.js';
import { useBodyClass, useEscape, useStore, useTick } from '../common/hooks.js';
import { Icon, Logo } from '../common/ui.jsx';
import { OrdersView } from './OrdersView.jsx';
import { RatingsView } from './RatingsView.jsx';
import { ReservationsView } from './ReservationsView.jsx';
import { StockView } from './StockView.jsx';
import { Summary } from './Summary.jsx';
import { TerminalContext } from './context.js';
import { Store, session } from './store.js';
import { fmtDuration } from './time.js';

const TABS = [
  { id: 'orders', label: 'Pedidos', icon: 'receipt', View: OrdersView },
  { id: 'reservations', label: 'Reservas', icon: 'calendar', View: ReservationsView },
  { id: 'stock', label: 'Stock', icon: 'package', View: StockView },
  { id: 'ratings', label: 'Avaliações', icon: 'star', View: RatingsView },
];

/** Aviso com título e texto. Mantém o conteúdo enquanto desaparece. */
function useToast() {
  const [state, setState] = useState({ title: '', message: '', show: false });
  const timer = useRef(null);
  const toast = (title, message = '') => {
    clearTimeout(timer.current);
    setState({ title, message, show: true });
    timer.current = setTimeout(() => setState({ title, message, show: false }), 3800);
  };
  return [state, toast];
}

/** Avisa de pedidos e reservas novos que chegaram da app dos alunos. */
function useArrivals(toast) {
  useEffect(() => {
    const known = new Set(Store.get().orders.map((o) => o.number));
    return Store.subscribe(() => {
      Store.get().orders.forEach((o) => {
        if (known.has(o.number)) return;
        known.add(o.number);
        if (o.status === 'received') toast(`Novo pedido #${o.ticket}`, `${o.customer} · ${itemsSummary(o.items)}`);
        else if (o.status === 'reserved') toast(`Nova reserva #${o.ticket}`, `${o.customer} · ${pickupText(o)}`);
      });
    });
  }, []);
}

/* A barra de topo pode ficar mais alta com letra maior ou ecrã mais estreito.
   Medir a altura impede que a faixa de pausa e o aviso passem por baixo dela. */
function useTopbarHeight() {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => {
      document.documentElement.style.setProperty('--topbar-h', `${Math.ceil(ref.current.getBoundingClientRect().height)}px`);
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return ref;
}

const toggleFullscreen = () => (document.fullscreenElement
  ? document.exitFullscreen()
  : document.documentElement.requestFullscreen?.());

export function App({ user }) {
  const { paused } = useStore(Store);
  useTick(15000);                                   // relógio, "Há N min" e prioridade da fila
  const [toastState, toast] = useToast();
  const [tab, setTab] = useState('orders');
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [confirm, setConfirm] = useState({ open: false });
  const topbar = useTopbarHeight();
  useArrivals(toast);
  useBodyClass('paused', paused);

  const connection = Store.connection();
  const queueCount = Store.queue().length;
  const avg = Store.avgPrepSeconds();
  const reservations = Store.reservations();
  const dueSoon = reservations.some((o) => pickupDate(o) - Date.now() <= 20 * 60000);
  const soldOut = allItems().filter((item) => item.stock === 0).length;
  const badges = {
    orders: <span className="badge">{queueCount}</span>,
    reservations: <span className={`badge ${dueSoon ? 'alert' : ''}`}>{reservations.length}</span>,
    stock: soldOut > 0 && <span className="badge alert">{plural(soldOut, 'esgotado', 'esgotados')}</span>,
  };

  /** true (e mostra o erro) se o servidor não aceitou a alteração. */
  const failed = (result) => {
    if (result.ok !== false) return false;
    console.warn('Falha ao gravar no servidor:', result);
    toast('Não foi possível gravar', 'A alteração não foi aceite. Tenta outra vez.');
    return true;
  };

  const closeConfirm = () => setConfirm((c) => ({ ...c, open: false }));
  useEscape(closeConfirm);

  const cancel = guarded((o) => `cancel:${o.number}`, async (o, title, message) => {
    if (!failed(await Store.cancelOrder(o._id))) toast(title, message);
  });
  /** Cancelar um pedido da fila ou uma reserva (devolve o saldo e repõe o stock). */
  const askCancel = (o) => setConfirm({
    open: true,
    title: `Cancelar ${o.type === 'reservation' ? 'reserva' : 'pedido'} #${o.ticket}?`,
    text: `Devolve ${eur(o.total)} a ${o.customer} e repõe o stock.`,
    okLabel: 'Cancelar e reembolsar',
    onOk: () => cancel(o, `#${o.ticket} cancelado`, `${eur(o.total)} devolvidos a ${o.customer}.`),
  });
  /** Anular um pedido já entregue (engano). */
  const askUndo = (o) => setConfirm({
    open: true,
    title: `Anular pedido #${o.ticket}?`,
    text: `Devolve ${eur(o.total)} a ${o.customer} e repõe os produtos no stock.`,
    okLabel: 'Anular pedido',
    onOk: () => cancel(o, `Pedido #${o.ticket} anulado`, `${eur(o.total)} devolvidos · stock reposto.`),
  });

  const togglePause = guarded(() => 'pause', async () => {
    if (failed(await Store.setPaused(!paused))) return;
    toast(paused ? 'Balcão aberto' : 'Pedidos na hora em pausa',
      paused ? 'Os pedidos na hora voltaram a entrar.' : 'Os alunos só podem reservar até retomares.');
  });

  const go = (id) => {
    setTab(id);
    window.scrollTo(0, 0);
  };
  const { View } = TABS.find((t) => t.id === tab);

  return (
    <TerminalContext.Provider value={{ toast, failed, askCancel, askUndo }}>
      <header className="topbar" ref={topbar}>
        <div className="brand">
          <Logo />
          <div className="brand-text">
            <span className="pos-tag">POS Balcão</span>
            <small><span className="live-dot" />Bar Central ESTG</small>
          </div>
        </div>

        <div className="metrics" aria-label="Indicadores do turno">
          <div className="metric"><span>Fila ativa</span><b>{plural(queueCount, 'pedido', 'pedidos')}</b></div>
          <div className="metric"><span>Tempo médio</span><b>{avg == null ? '–' : fmtDuration(avg)}</b></div>
          <div className="metric"><span>Hora</span><b>{new Date().toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}</b></div>
        </div>

        <nav className="tabs" role="tablist" aria-label="Secções do terminal" style={{ '--idx': TABS.findIndex((t) => t.id === tab) }}>
          <i className="tab-thumb" aria-hidden="true" />
          {TABS.map(({ id, label, icon }) => (
            <button key={id} className={`tab ${id === tab ? 'on' : ''}`} role="tab" data-tab={id} aria-selected={id === tab} onClick={() => go(id)}>
              <Icon name={icon} /><span className="tab-label">{label}</span>{badges[id]}
            </button>
          ))}
        </nav>

        <div className="actions">
          <div className="terminal-id"><b>Terminal Balcão 1</b><small>{user.name}</small></div>
          <button className="btn soft" id="summary-btn" title="Resumo do dia" onClick={() => setSummaryOpen(true)}><Icon name="history" /><span>Resumo</span></button>
          <button className={`btn soft ${paused ? 'on' : ''}`} id="pause-btn" title="Pausar pedidos na hora" onClick={togglePause}>
            <Icon name={paused ? 'play' : 'pause'} /><span>{paused ? 'Retomar' : 'Pausar'}</span>
          </button>
          <button className="btn soft icon" title="Ecrã completo" aria-label="Ecrã completo" onClick={toggleFullscreen}><Icon name="maximize" /></button>
          <button className="btn soft icon" title="Terminar sessão" aria-label="Terminar sessão" onClick={session.logout}><Icon name="logout" /></button>
        </div>
      </header>

      {connection.ok === false && (
        <div className="pause-strip conn-strip" id="conn-strip" role="alert">
          <Icon name="ban" />
          <span>{connection.reason === 'network'
            ? 'Sem ligação ao servidor. A tentar outra vez…'
            : 'O servidor respondeu com um erro. A tentar outra vez…'}</span>
        </div>
      )}
      {paused && (
        <div className="pause-strip" id="pause-strip">
          <Icon name="pause" />
          <span><b>Pedidos na hora em pausa.</b> Os alunos só conseguem reservar para mais tarde.</span>
          <button className="btn light" onClick={togglePause}>Retomar pedidos</button>
        </div>
      )}

      <main className="main">
        <View key={tab} />
        <footer className="foot"><span>Dados ligados à base de dados do servidor.</span></footer>
      </main>

      <div className={`toast ${toastState.show ? 'show' : ''}`} id="toast" role="status" aria-live="polite">
        <span className="toast-icon"><Icon name="check-circle" /></span>
        <div><b id="toast-title">{toastState.title}</b><span>{toastState.message}</span></div>
      </div>

      <div className={`modal ${confirm.open ? 'show' : ''}`} id="modal" aria-hidden={!confirm.open}
        onClick={(event) => { if (event.target === event.currentTarget) closeConfirm(); }}>
        <div className="modal-card" role="alertdialog" aria-modal="true" aria-labelledby="modal-title">
          <h2 id="modal-title">{confirm.title}</h2>
          <p>{confirm.text}</p>
          <div className="modal-actions">
            <button className="btn ghost" onClick={closeConfirm}>Voltar</button>
            <button className="btn danger" id="modal-ok" onClick={() => { closeConfirm(); confirm.onOk(); }}>{confirm.okLabel}</button>
          </div>
        </div>
      </div>

      {summaryOpen && <Summary onClose={() => setSummaryOpen(false)} />}
    </TerminalContext.Provider>
  );
}
