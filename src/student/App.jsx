/* ==========================================================================
   App.jsx — app dos alunos: estado do ecrã, ações do aluno e a moldura
   (cabeçalho, navegação, bandeja do carrinho, painel e aviso).

   Os dados do servidor (saldo, pedidos, stock) vivem na Store; aqui fica só o que
   é desta app: separador, filtros, carrinho e preferências. Os ecrãs e os painéis
   recebem tudo por useApp() (ver context.js).
   ========================================================================== */
import { useEffect, useRef, useState } from 'react';
import { GIFT, RESERVATION } from '../../shared/data.js';
import { eur, findItem, guarded, itemsCount, itemsTotal, plural } from '../../shared/util.js';
import { useBodyClass, useEscape, useStore, useTick } from '../common/hooks.js';
import { Icon, Logo } from '../common/ui.jsx';
import { BarView } from './BarView.jsx';
import { MoreView } from './MoreView.jsx';
import { OrdersView } from './OrdersView.jsx';
import { WalletView } from './WalletView.jsx';
import { Tween } from './components.jsx';
import { AppContext } from './context.js';
import { ALL, balance, canAddMore, canCancel, db, isPaused, stockOf, validPickup, withItem } from './logic.js';
import { Notifications } from './notifications.js';
import { loadPrefs, savePrefs } from './prefs.js';
import { PWA } from './pwa.js';
import { SHEETS, giftError } from './sheets.jsx';
import { Store } from './store.js';
import { useBarNews } from './useBarNews.js';

const VIEWS = [
  { id: 'bar', label: 'Bar', icon: 'coffee', View: BarView },
  { id: 'orders', label: 'Pedidos', icon: 'receipt', View: OrdersView },
  { id: 'wallet', label: 'Saldo', icon: 'wallet', View: WalletView },
  { id: 'more', label: 'Mais', icon: 'dots', View: MoreView },
];

/** Aviso curto no topo. Mantém o texto enquanto desaparece. */
function useToast() {
  const [state, setState] = useState({ message: '', show: false });
  const timer = useRef(null);
  const toast = (message, ms = 1800) => {
    clearTimeout(timer.current);
    setState({ message, show: true });
    timer.current = setTimeout(() => setState({ message, show: false }), ms);
  };
  return [state, toast];
}

/** Sem rede ou sem resposta do servidor: a app mostra os últimos dados guardados. */
function useOffline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return !online || Store.connection().ok === false;
}

export function App({ user }) {
  useStore(Store);
  useTick(30000);                                   // aberto/fechado e horas de reserva
  const offline = useOffline();
  const [toastState, toast] = useToast();

  const [view, setView] = useState('bar');
  const [filters, setFilters] = useState({ period: ALL, category: ALL });
  const [cart, setCart] = useState({});             // { [idDoPrato]: quantidade }
  const [prefs, setPrefs] = useState(() => loadPrefs(user));
  const [sheet, setSheet] = useState({ id: 0, name: null, props: {}, open: false });
  const pane = useRef(null);

  const count = itemsCount(cart);
  const trayOpen = count > 0 && view === 'bar';
  useBodyClass('is-offline', offline);
  useBodyClass('has-tray', trayOpen);               // dá espaço extra no fim da página
  useBodyClass('locked', sheet.open);
  useBarNews({ toast, notificationsOn: prefs.notifications });

  /* ---------- Navegação e painel ---------- */

  const go = (name) => {
    setView(name);
    window.scrollTo(0, 0);
  };
  /** Cada abertura tem um id novo: o conteúdo é montado de raiz e entra em cascata. */
  const openSheet = (name, props = {}) => setSheet((s) => ({ id: s.id + 1, name, props, open: true }));
  const closeSheet = () => setSheet((s) => ({ ...s, open: false }));
  useEscape(closeSheet);
  useEffect(() => { pane.current.scrollTop = 0; }, [sheet.id]);

  /* ---------- Preferências e notificações ---------- */

  const updatePrefs = (next) => { setPrefs(next); savePrefs(user, next); };

  const togglePref = guarded((key) => `pref:${key}`, async (key) => {
    const on = !prefs[key];
    if (key !== 'notifications') return updatePrefs({ ...prefs, [key]: on });

    // Ativar os avisos precisa de permissão do sistema (pedida neste clique).
    const permission = on ? await Notifications.requestPermission() : 'granted';
    if (permission !== 'granted') {
      updatePrefs({ ...prefs, notifications: false });
      return toast(permission === 'denied'
        ? 'Notificações bloqueadas nas definições do browser'
        : 'Este dispositivo não suporta notificações');
    }
    updatePrefs({ ...prefs, notifications: on });
    if (!on) return Notifications.stopPush();
    Notifications.syncPush();                       // passa a receber avisos com a app fechada
    toast('Avisos do sistema ativados');
  });

  // A subscrição Web Push é renovada ao abrir, ao voltar ao ecrã e quando há rede.
  useEffect(() => {
    if (!prefs.notifications) return undefined;
    const sync = () => { if (!document.hidden) Notifications.syncPush(); };
    sync();
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('online', sync);
    return () => {
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('online', sync);
    };
  }, [prefs.notifications]);

  /* A permissão do sistema tem de ser pedida a partir de um gesto. Se a preferência já
     vem ligada mas o browser ainda não deu permissão, aproveita-se o primeiro toque na
     app (menos no próprio interruptor, que trata do pedido em togglePref). */
  useEffect(() => {
    if (!prefs.notifications || !Notifications.needsPermission()) return undefined;
    const ask = async (event) => {
      if (event.target.closest?.('[data-key="notifications"]')) return;
      document.removeEventListener('pointerdown', ask, true);
      if (await Notifications.requestPermission() === 'granted') Notifications.syncPush();
      else setPrefs((current) => { const next = { ...current, notifications: false }; savePrefs(user, next); return next; });
    };
    document.addEventListener('pointerdown', ask, true);
    return () => document.removeEventListener('pointerdown', ask, true);
  }, [prefs.notifications]);

  // Assim que houver rede, recupera os dados.
  useEffect(() => {
    const refresh = () => Store.refresh();
    window.addEventListener('online', refresh);
    return () => window.removeEventListener('online', refresh);
  }, []);

  /* ---------- Carrinho e pedidos ---------- */

  /** Devolve true se juntou o produto. */
  const addToCart = (id) => {
    if (canAddMore(cart, id) <= 0) {
      toast(stockOf(id) === 0 ? 'Este produto esgotou' : `Só há ${stockOf(id)} em stock`);
      return false;
    }
    setCart(withItem(cart, id, 1));
    return true;
  };

  const changeQty = (id, delta) => {
    if (delta > 0 && canAddMore(cart, id) <= 0) return toast(`Só há ${stockOf(id)} em stock`);
    const next = withItem(cart, id, delta);
    setCart(next);
    if (!itemsCount(next)) closeSheet();
  };

  const pay = guarded(() => 'pay', async (mode, chosenTime) => {
    const total = itemsTotal(cart);
    if (!total) return;
    if (mode === 'now' && isPaused()) return toast('O bar pausou os pedidos na hora. Podes reservar.');
    if (total > balance()) return toast('Carrega o saldo para continuar');

    // O tempo passou enquanto o carrinho estava aberto: volta a validar a hora (só hoje, até às 18:00).
    const { day, time } = validPickup(chosenTime);
    if (mode === 'reserve' && !day) return toast('Já não há horas de reserva para hoje');
    if (mode === 'reserve' && !time) return toast('Escolhe uma hora de levantamento');

    const result = await Store.placeOrder({
      type: mode === 'reserve' ? 'reservation' : 'now',
      items: cart,
      pickupKey: day,
      pickupTime: time,
    });
    if (result.ok) {
      setCart({});
      return openSheet('confirmation', { order: result.order });
    }
    if (result.reason === 'stock') {
      // alguém levou o último: ajusta o carrinho ao que ainda há
      const next = Object.fromEntries(Object.entries(cart)
        .map(([id, qty]) => [id, Math.min(qty, stockOf(id))])
        .filter(([, qty]) => qty > 0));
      setCart(next);
      if (!itemsCount(next)) closeSheet();
      return toast(`Já não há ${findItem(result.itemId).name} suficiente`);
    }
    toast({
      paused: 'O bar acabou de pausar os pedidos na hora',
      slot_full: 'Essa hora acabou de esgotar. Escolhe outra',
      lead: `Essa hora já não tem ${RESERVATION.minLeadMin} min de antecedência. Escolhe outra`,
      pickup: `Só podes reservar para hoje, até às ${RESERVATION.todayUntil}`,
    }[result.reason] || 'Não foi possível concluir o pedido');
  });

  const repeatOrder = (order) => {
    let next = cart, skipped = false;
    for (const [id, qty] of Object.entries(order.items)) {
      const add = Math.min(qty, Math.max(0, canAddMore(next, id)));
      if (add < qty) skipped = true;
      if (add > 0) next = withItem(next, id, add);
    }
    setCart(next);
    go('bar');
    toast(skipped ? 'Alguns itens esgotaram e não foram adicionados' : 'Pedido adicionado ao carrinho');
  };

  const askCancel = (number) => {
    const order = db().orders.find((o) => o.number === number);
    if (order && canCancel(order)) openSheet('cancel', { order });
    else toast('Já não é possível cancelar esta reserva');
  };

  /* ---------- Saldo, avaliações, ofertas e instalação ---------- */

  const topup = guarded(() => 'topup', async (amount) => {
    const r = await Store.topup(amount);
    toast(r.ok ? `Saldo carregado: +${eur(amount)}` : 'Não foi possível carregar o saldo');
  });

  const openRating = guarded((id) => `open-rating:${id}`, async (id) => {
    const item = findItem(id);
    const result = await Store.getProductRatings(id);
    if (!result.ok) return toast('Não foi possível carregar a avaliação');
    openSheet('rating', { item, existing: result.myRating });
  });

  const openGift = () => {
    if (stockOf(GIFT.itemId) === 0) return toast(giftError('stock'));   // esgotado ou desativado no terminal
    openSheet('giftEmail', { draft: { email: '', message: '' } });
  };

  const install = guarded(() => 'install', async () => {
    toast(await PWA.promptInstall()
      ? 'Break+ instalado no ecrã principal'
      : 'No iPhone/iPad: Partilhar → Adicionar ao ecrã principal');
  });

  const app = {
    user, prefs, filters, cart, toast, setFilters, openSheet, closeSheet, togglePref,
    addToCart, changeQty, pay, repeatOrder, askCancel, topup, openRating, openGift, install,
  };
  const { View } = VIEWS.find((v) => v.id === view);
  const SheetContent = SHEETS[sheet.name];

  return (
    <AppContext.Provider value={app}>
      {/* A app continua a abrir sem rede graças ao service worker. */}
      {offline && (
        <div className="offline-note" id="offline-note" role="status">
          <Icon name="wifi-off" />
          <span><b>Sem ligação</b> · a mostrar os últimos dados</span>
        </div>
      )}

      <div className="app">
        <header className="top">
          <div className="logo-wrap"><Logo /></div>
          <div className="bal">
            <div><small>Saldo</small><Tween id="balance" value={balance()} format={eur} /></div>
            <button className="add" aria-label="Carregar saldo" onClick={() => go('wallet')}><Icon name="plus" /></button>
          </div>
        </header>
        <View key={view} />
      </div>

      <div className={`tray ${trayOpen ? 'show' : ''}`} id="tray">
        <div>
          <span id="tray-count" key={count} className={count ? 'bump' : ''}>{plural(count, 'item', 'itens')}</span>
          <small>Total {eur(itemsTotal(cart))}</small>
        </div>
        <button className="cta" onClick={() => openSheet('cart')}>Ver pedido</button>
      </div>

      <nav className="nav" id="nav" style={{ '--n': VIEWS.length, '--idx': VIEWS.findIndex((v) => v.id === view) }}>
        <div className="nav-inner">
          <i className="nav-ind" aria-hidden="true" />
          {VIEWS.map(({ id, label, icon }) => (
            <button key={id} data-view={id} className={id === view ? 'on' : ''} aria-current={id === view ? 'page' : undefined} onClick={() => go(id)}>
              <span className={id === view ? 'bump' : ''}><Icon name={icon} /></span>{label}
            </button>
          ))}
        </div>
      </nav>

      {/* Painel deslizante. Ao fechar, o conteúdo fica até a animação acabar. */}
      <div className={`sheet ${sheet.open ? 'show' : ''}`} id="sheet" aria-hidden={!sheet.open}
        onClick={(event) => { if (event.target === event.currentTarget) closeSheet(); }}>
        <div className="pane" id="pane" ref={pane} role="dialog" aria-modal="true">
          {SheetContent && <SheetContent key={sheet.id} {...sheet.props} />}
        </div>
      </div>

      <div className={`toast ${toastState.show ? 'show' : ''}`} id="toast" role="status">{toastState.message}</div>
    </AppContext.Provider>
  );
}
