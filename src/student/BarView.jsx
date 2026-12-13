/* Separador Bar: estado do bar, banners do pedido/reserva, filtros e produtos. */
import { useEffect, useRef, useState } from 'react';
import { BAR } from '../../shared/data.js';
import { eur, imageUrl, itemsCount, pickupText, plural } from '../../shared/util.js';
import { Icon, Photo } from '../common/ui.jsx';
import { Allergens, Badges, RatingSummary } from './components.jsx';
import { useApp } from './context.js';
import {
  activeFilters, activeReservations, barIsOpenNow, isPaused, isPopular, liveOrders, stockOf, visibleItems,
} from './logic.js';
import { Store } from './store.js';

/** Textos do banner no topo do Bar, conforme o estado do pedido na fila do bar. */
const TICKET_COPY = {
  received:  { title: (n) => `Pedido #${n} recebido`,   sub: 'Já está na fila · Retirada no balcão' },
  preparing: { title: (n) => `Pedido #${n} a preparar`, sub: 'Pronto em breve · Retirada no balcão' },
  ready:     { title: (n) => `Pedido #${n} pronto!`,    sub: 'Levanta no balcão e mostra a senha' },
};

function TicketBanner({ order }) {
  const { openSheet } = useApp();
  const copy = TICKET_COPY[order.status];
  return (
    <div className={`ticket pop ${order.status === 'ready' ? 'ready' : ''}`} id="ticket-banner">
      <i><Icon name="bell" /></i>
      <div><strong>{copy.title(order.ticket)}</strong><span>{copy.sub}</span></div>
      <button onClick={() => openSheet('ticket', { number: order.number })}>Ver senha</button>
    </div>
  );
}

function ReservationBanner({ order }) {
  const { openSheet } = useApp();
  const detail = order.status === 'reserved' ? plural(itemsCount(order.items), 'item', 'itens')
    : order.status === 'ready' ? 'pronta para levantar' : 'a preparar';
  return (
    <div className="resv-banner pop" id="resv-banner">
      <i><Icon name="calendar" /></i>
      <div><small>Próxima reserva</small><strong>{pickupText(order)}</strong><span>Reserva #{order.ticket} · {detail}</span></div>
      <button onClick={() => openSheet('ticket', { number: order.number })}>Ver senha</button>
    </div>
  );
}

/** Imagem do prato. Por baixo fica um ícone neutro: se a imagem faltar, é ele que se vê. */
function ProductImage({ item, stock }) {
  const src = imageUrl(item);
  const meta = stock > 0 && stock <= 5 ? `Últimas ${stock}` : item.meta;
  return (
    <div className="pic">
      <span className="pic-fallback"><Icon name="utensils" /></span>
      <Photo key={src} src={src} alt={item.name} />
      {isPopular(item.id) ? <span className="tag">Mais pedido</span>
        : item.tag && <span className={`tag ${item.tagStyle}`}>{item.tag}</span>}
      {meta && stock > 0 && <span className="meta">{meta}</span>}
      {stock === 0 && <span className="soldout-badge">Esgotado</span>}
    </div>
  );
}

/** "Adicionar": mostra um visto durante um instante. */
function AddButton({ item, stock }) {
  const { addToCart } = useApp();
  const [added, setAdded] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const add = () => {
    if (!addToCart(item.id)) return;
    setAdded(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setAdded(false), 1100);
  };
  return (
    <button className={`cta ${added ? 'added' : ''}`} disabled={stock === 0} onClick={add}>
      {added ? <><Icon name="check" />Adicionado</> : stock === 0 ? 'Esgotado' : `Adicionar · ${eur(item.price)}`}
    </button>
  );
}

function ProductCard({ item, index }) {
  const { openSheet } = useApp();
  const stock = stockOf(item.id);
  return (
    <article className={`item enter ${stock === 0 ? 'soldout' : ''}`} style={{ '--i': Math.min(index, 6) }}>
      <ProductImage item={item} stock={stock} />
      <div className="info">
        <div className="row">
          <div>
            <div className="cl">{item.subtitle}</div>
            <h3>{item.name}</h3>
          </div>
          <div className="pr">{eur(item.price)}<small>{item.priceLabel}</small></div>
        </div>
        <p className="desc">{item.description}</p>
        <RatingSummary item={item} />
        <Allergens item={item} compact />
        <Badges badges={item.badges} />
        <div className="acts">
          <button className="ghost" onClick={() => openSheet('item', { id: item.id })}>Detalhes</button>
          <AddButton item={item} stock={stock} />
        </div>
      </div>
    </article>
  );
}

export function BarView() {
  const { user, prefs, filters, openSheet } = useApp();
  const paused = isPaused();
  const order = liveOrders()[0];
  const reservation = activeReservations()[0];
  const items = visibleItems(filters, prefs);
  const active = activeFilters(filters);
  const status = paused ? 'Pedidos na hora em pausa'
    : barIsOpenNow() ? 'Aberto agora' : `Fechado · abre às ${BAR.open}`;

  return (
    <section className="view" id="view-bar">
      <p className="sub">SAS - IPVC</p>
      <h1><span className="soft">Olá,</span> {user.name.split(' ')[0]}</h1>

      <div className="cap">
        <span className={`dot ${paused ? 'paused' : ''}`} />
        <div className="cap-main"><b>{BAR.name}</b><small id="bar-hours">{status} · {BAR.open}–{BAR.close}</small></div>
        <span className="cap-wait">Fila: {Store.waitText()}</span>
      </div>

      {paused && (
        <div className="paused-note">
          <b>Pedidos na hora em pausa</b>
          <span>O bar está com muita fila. Podes continuar a reservar para mais tarde.</span>
        </div>
      )}
      {order && <TicketBanner order={order} />}
      {reservation && <ReservationBanner order={reservation} />}

      <div className="list-bar">
        <div><b id="menu-count">{plural(items.length, 'produto', 'produtos')}</b><small>{active.join(' · ')}</small></div>
        <button className="fbtn" aria-haspopup="dialog" onClick={() => openSheet('filters')}>
          <Icon name="sliders" />Filtros<span key={active.length} className={`n ${active.length ? 'bump' : ''}`}>{active.length || ''}</span>
        </button>
      </div>

      {/* A key muda com os filtros: a lista volta a entrar em cascata. */}
      <div className="list" id="menu-list" key={`${filters.period}|${filters.category}`}>
        {items.length
          ? items.map((item, i) => <ProductCard key={item.id} item={item} index={i} />)
          : <p className="desc">Sem produtos com estes filtros. Limpa os filtros para ver tudo.</p>}
      </div>
    </section>
  );
}
