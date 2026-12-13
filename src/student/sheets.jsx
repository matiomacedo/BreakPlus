/* ==========================================================================
   sheets.jsx — conteúdo do painel deslizante. Abre-se com openSheet('nome', props);
   o nome tem de existir em SHEETS (no fim do ficheiro).
   ========================================================================== */
import { useEffect, useRef, useState } from 'react';
import { BAR, CATEGORIES, GIFT, PERIODS, RESERVATION } from '../../shared/data.js';
import { allItems, eur, findItem, guarded, itemsSummary, itemsTotal, pickupText, plural } from '../../shared/util.js';
import { Allergens, Avatar, Badges, Chip, RatingSummary } from './components.jsx';
import { useApp } from './context.js';
import { ALL, STATUS_TEXT, balance, barIsOpenNow, db, giftPrice, isPaused, liveOrders, validPickup, visibleItems } from './logic.js';
import { Store } from './store.js';

function CloseButton({ children = 'Fechar', className = 'ghost' }) {
  const { closeSheet } = useApp();
  return <button type="button" className={`${className} cta-full cta-spaced`} onClick={closeSheet}>{children}</button>;
}

/* ---------- Filtros ---------- */

function FiltersSheet() {
  const { filters, setFilters, prefs, closeSheet } = useApp();
  // Inclui as categorias que só existem na base de dados, senão esses produtos não tinham filtro.
  const categories = [...new Set([...CATEGORIES,
    ...allItems().filter((item) => item.active !== false && item.category).map((item) => item.category)])];
  return (
    <>
      <h2>Filtrar</h2>
      <div className="cl cl-first">Período</div>
      <div className="chips">
        {PERIODS.map((period) => <Chip key={period} on={period === filters.period} onClick={() => setFilters({ ...filters, period })}>{period}</Chip>)}
      </div>
      <div className="cl">Categoria</div>
      <div className="chips">
        {categories.map((category) => <Chip key={category} on={category === filters.category} onClick={() => setFilters({ ...filters, category })}>{category}</Chip>)}
      </div>
      <div className="acts">
        <button className="ghost" onClick={() => setFilters({ period: ALL, category: ALL })}>Limpar</button>
        <button className="cta" onClick={closeSheet}>Ver {plural(visibleItems(filters, prefs).length, 'produto', 'produtos')}</button>
      </div>
    </>
  );
}

/* ---------- Carrinho (pedido na hora ou reserva) ---------- */

function CartLine({ id, qty }) {
  const { changeQty } = useApp();
  const item = findItem(id);
  return (
    <div className="ln">
      <span className="ln-name">{item.name}<small>{eur(item.price)} cada</small></span>
      <span className="q">
        <button aria-label="Menos" onClick={() => changeQty(id, -1)}>−</button><b>{qty}</b>
        <button aria-label="Mais" onClick={() => changeQty(id, 1)}>+</button>
      </span>
      <b className="ln-total">{eur(qty * item.price)}</b>
    </div>
  );
}

function CartSheet() {
  const { cart, pay } = useApp();
  const open = barIsOpenNow();
  const [chosenMode, setMode] = useState(isPaused() || !open ? 'reserve' : 'now');
  const [chosenTime, setTime] = useState(null);

  const mode = open ? chosenMode : 'reserve';                // fechou entretanto: só dá para reservar
  const reserve = mode === 'reserve';
  const { day, slots, time } = validPickup(chosenTime);
  const total = itemsTotal(cart);

  let label = reserve ? `Pagar e reservar · ${eur(total)}` : `Pagar com saldo · ${eur(total)}`;
  let disabled = false;
  if (!reserve && isPaused()) { label = 'Pedidos na hora em pausa'; disabled = true; }
  else if (total > balance()) label = 'Saldo insuficiente';
  else if (reserve && !time) { label = 'Escolhe uma hora'; disabled = true; }

  return (
    <>
      <h2>O teu pedido</h2>
      <div id="cart-lines">{Object.entries(cart).map(([id, qty]) => <CartLine key={id} id={id} qty={qty} />)}</div>

      <div className="seg" data-mode={mode}>
        <div className="seg-thumb" />
        <button className={reserve ? '' : 'on'} aria-pressed={!reserve} disabled={!open} onClick={() => setMode('now')}>Pedir agora</button>
        <button className={reserve ? 'on' : ''} aria-pressed={reserve} onClick={() => setMode('reserve')}>Reservar</button>
      </div>
      <p className="mode-note">
        {reserve
          ? `Pagas agora e levantas à hora escolhida. Podes cancelar até ${RESERVATION.cancelBeforeMin} min antes e o valor volta ao teu saldo.`
          : isPaused()
            ? 'O bar pausou os pedidos na hora. Podes reservar para mais tarde.'
            : `Pronto em ${BAR.prep} · Retirada no balcão.`}
      </p>

      <div className={`reserve ${reserve ? 'open' : ''}`} inert={!reserve}>
        <div className="reserve-inner">
          {day ? (
            <>
              <div className="cl cl-first">Hora de levantamento · hoje</div>
              <div className="slots" id="slot-grid">
                {slots.map((s) => (
                  <button key={s.time} className={`chip slot ${s.time === time ? 'on' : ''}`} aria-pressed={s.time === time}
                    disabled={s.full} title={s.full ? 'Esgotado' : undefined} onClick={() => setTime(s.time)}>{s.time}</button>
                ))}
              </div>
              <p className="mode-note">As reservas são só para hoje. A última hora de levantamento é {RESERVATION.todayUntil}.</p>
            </>
          ) : <p className="desc">Já não há horas de reserva hoje. Podes pedir agora ou voltar amanhã.</p>}
        </div>
      </div>

      <div className="tot"><span>Total</span><span id="cart-total">{eur(total)}</span></div>
      <button className={`cta cta-full ${disabled ? 'disabled' : ''}`} id="pay-btn" disabled={disabled} onClick={() => pay(mode, chosenTime)}>{label}</button>
    </>
  );
}

/* ---------- Detalhes e avaliações ---------- */

function Comments({ productId }) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    let current = true;
    Store.getProductRatings(productId).then((r) => { if (current) setResult(r); });
    return () => { current = false; };
  }, [productId]);

  if (!result) return <p className="rating-comments-empty">A carregar comentários…</p>;
  if (!result.ok) return <p className="rating-comments-empty">Não foi possível carregar os comentários.</p>;
  const comments = result.ratings.filter((rating) => rating.comment?.trim());
  if (!comments.length) return <p className="rating-comments-empty">Ainda não há comentários.</p>;
  return (
    <div className="rating-comments-list">
      {comments.map((rating, i) => (
        <article key={i} className="rating-comment-card">
          <div>
            <span className="rating-comment-stars" aria-label={`${rating.stars} em 5`}>{'★'.repeat(rating.stars)}</span>
            <small>{new Date(rating.createdAt).toLocaleDateString('pt-PT')}</small>
          </div>
          <p>{rating.comment}</p>
        </article>
      ))}
    </div>
  );
}

function ItemSheet({ id }) {
  const item = findItem(id);
  return (
    <>
      <h2>{item.name}</h2>
      <p className="desc">{item.description}</p>
      <RatingSummary item={item} />
      <section className="product-ratings">
        <div className="cl">Opiniões dos alunos</div>
        <Comments productId={id} />
      </section>
      <Allergens item={item} />
      <Badges badges={item.badges} />
      <CloseButton />
    </>
  );
}

function RatingSheet({ item, existing }) {
  const { closeSheet, toast } = useApp();
  const [stars, setStars] = useState(existing?.stars || 0);
  const [comment, setComment] = useState(existing?.comment || '');

  const submit = guarded(() => `rating:${item.id}`, async () => {
    if (!stars) return toast('Escolhe de 1 a 5 estrelas');
    const result = await Store.rateProduct({ productId: item.id, stars, comment });
    if (!result.ok) {
      return toast(result.reason === 'rating_forbidden'
        ? 'Só podes avaliar pratos de pedidos entregues'
        : 'Não foi possível guardar a avaliação');
    }
    closeSheet();
    toast('Avaliação guardada');
  });

  return (
    <>
      <h2>{existing ? 'Editar avaliação' : 'Avaliar prato'}</h2>
      <p className="desc">{item.name}</p>
      <div className="rating-picker" role="group" aria-label="Escolhe de 1 a 5 estrelas">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" className={`rating-star ${n <= stars ? 'on' : ''}`}
            aria-label={plural(n, 'estrela', 'estrelas')} aria-pressed={n === stars} onClick={() => setStars(n)}>★</button>
        ))}
      </div>
      <label className="rating-label" htmlFor="rating-comment">Comentário opcional</label>
      <textarea className="rating-comment" id="rating-comment" maxLength={200} rows={3} placeholder="O que achaste?"
        value={comment} onChange={(event) => setComment(event.target.value)} />
      <button className="cta cta-full cta-spaced" onClick={submit}>{existing ? 'Guardar alterações' : 'Enviar avaliação'}</button>
      <CloseButton>Cancelar</CloseButton>
    </>
  );
}

/* ---------- Senha, confirmação e cancelamento ---------- */

function TicketSheet({ number }) {
  const order = db().orders.find((o) => o.mine && o.number === number) || liveOrders()[0];
  if (!order) return <CloseButton className="cta" />;
  const reservation = order.type === 'reservation';
  const status = order.status === 'reserved'
    ? `Levantamento ${pickupText(order)}`
    : STATUS_TEXT[order.status] + (order.status === 'ready' ? ' · levanta no balcão' : '');
  return (
    <>
      <h2>{reservation ? 'Reserva' : 'Senha'} #{order.ticket}</h2>
      <p className="desc">{status}</p>
      <div className="qr" />
      <CloseButton className="cta" />
    </>
  );
}

function ConfirmationSheet({ order }) {
  const reservation = order.type === 'reservation';
  return (
    <>
      <div className="done" aria-hidden="true">
        <svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24" /><path d="M16 27l7 7 13-14" /></svg>
      </div>
      <h2 className="center">{reservation ? 'Reserva' : 'Pedido'} #{order.ticket} {reservation ? 'confirmada' : 'confirmado'}</h2>
      <p className="desc center">
        {reservation ? `Levanta no balcão ${pickupText(order)}. Mostra este código.` : 'Mostra este código no balcão.'}
      </p>
      <div className="qr" />
      <CloseButton className="cta">Concluir</CloseButton>
    </>
  );
}

function CancelSheet({ order }) {
  const { closeSheet, toast } = useApp();
  const confirm = guarded(() => `cancel:${order.number}`, async () => {
    const result = await Store.cancelOrder(order._id);
    closeSheet();
    toast(result.ok ? `Reserva cancelada · ${eur(result.order.total)} devolvidos` : 'Já não é possível cancelar esta reserva');
  });
  return (
    <>
      <h2>Cancelar reserva #{order.ticket}?</h2>
      <p className="desc">{pickupText(order)} · {itemsSummary(order.items)}</p>
      <p className="desc">Vais receber {eur(order.total)} de volta no teu saldo.</p>
      <div className="acts">
        <button className="ghost" onClick={closeSheet}>Manter</button>
        <button className="cta danger" onClick={confirm}>Cancelar reserva</button>
      </div>
    </>
  );
}

/* ---------- Café oferecido (issue #11) ---------- */

/** Motivos da API de ofertas → texto claro (nunca mostramos o erro cru ao aluno). */
export const giftError = (reason) => ({
  invalid_email: 'Introduz um email válido',
  self_gift: 'Não podes oferecer um café a ti próprio',
  recipient_not_found: 'Não encontrámos essa conta no IPVC',
  message: `A mensagem é demasiado longa (máx. ${GIFT.maxMessage} caracteres)`,
  balance: 'Saldo insuficiente para oferecer o café',
  stock: 'Não há cafés disponíveis neste momento',
  already_claimed: 'Este café já foi levantado',
  expired: 'Esta oferta já expirou',
  forbidden: 'Este café não é para ti',
  not_found: 'Não encontrámos essa oferta',
  network: 'Sem ligação ao servidor. Tenta outra vez.',
})[reason] || 'Não foi possível concluir. Tenta outra vez.';

/** Erro no painel da oferta, no sítio (o toast dá o mesmo aviso). */
function useGiftError() {
  const { toast } = useApp();
  const [error, setError] = useState('');
  return [error, (message) => { setError(message); toast(message, 3000); }];
}

/** 1.º passo da oferta: email do colega. `draft` guarda o que já foi escrito ao voltar atrás. */
function GiftEmailSheet({ draft }) {
  const { openSheet } = useApp();
  const [email, setEmail] = useState(draft.email);
  const [error, fail] = useGiftError();
  const field = useRef(null);
  useEffect(() => {
    const timer = setTimeout(() => field.current?.focus(), 320);       // depois de o painel subir
    return () => clearTimeout(timer);
  }, []);

  const lookup = guarded(() => 'gift-lookup', async () => {
    if (!email.trim()) return fail('Introduz o email do colega');
    const r = await Store.lookupGiftContact(email.trim());
    if (!r.ok) return fail(giftError(r.reason));
    openSheet('giftConfirm', { draft: { ...draft, email: email.trim() }, contact: r.contact });
  });

  return (
    <>
      <h2>Oferecer um café</h2>
      <p className="desc">Pagas {eur(giftPrice())} do teu saldo. O colega recebe um aviso e levanta o café no bar quando quiser.</p>
      <label className="gift-label" htmlFor="gift-email">Email do colega</label>
      <input className="gift-field" id="gift-email" type="email" inputMode="email" autoComplete="off" placeholder="nome@ipvc.pt" ref={field}
        value={email} onChange={(event) => setEmail(event.target.value)}
        onKeyDown={(event) => { if (event.key === 'Enter') lookup(); }} />
      <p className="gift-err" role="alert">{error}</p>
      <button className="cta cta-full" onClick={lookup}>Ver contacto</button>
      <CloseButton>Cancelar</CloseButton>
    </>
  );
}

/** 2.º passo: confirmar quem recebe e escrever a mensagem. */
function GiftConfirmSheet({ draft, contact }) {
  const { openSheet, closeSheet, toast } = useApp();
  const [message, setMessage] = useState(draft.message);
  const [error, fail] = useGiftError();

  const send = guarded(() => 'gift-send', async () => {
    const r = await Store.sendGift({ email: draft.email, message: message.trim() });
    if (!r.ok) return fail(giftError(r.reason));
    closeSheet();
    toast(`Café oferecido a ${r.gift?.toName || contact.name || 'um colega'}`, 3000);
  });

  return (
    <>
      <h2>Confirmar oferta</h2>
      <div className="gift-contact">
        <Avatar name={contact.name} avatar={contact.avatar} />
        <div><b>{contact.name}</b><small>{contact.email}{contact.role && ` · ${contact.role}`}</small></div>
      </div>
      <label className="gift-label" htmlFor="gift-message">Mensagem (opcional)</label>
      <textarea className="gift-field" id="gift-message" rows={3} maxLength={GIFT.maxMessage} placeholder="Escreve algo simpático…"
        value={message} onChange={(event) => setMessage(event.target.value)} />
      <p className="gift-err" role="alert">{error}</p>
      <p className="gift-price">Total a pagar <b>{eur(giftPrice())}</b></p>
      <div className="acts">
        <button className="ghost" onClick={() => openSheet('giftEmail', { draft: { ...draft, message } })}>Voltar</button>
        <button className="cta" onClick={send}>Pagar e oferecer</button>
      </div>
    </>
  );
}

function ClaimSheet({ gift }) {
  const { openSheet, closeSheet, toast } = useApp();
  const claim = guarded(() => `claim:${gift.code}`, async () => {
    const r = await Store.claimGift(gift.code);
    if (!r.ok) {
      closeSheet();
      return toast(giftError(r.reason), 4000);
    }
    toast('Café na fila do bar · mostra a senha no balcão', 4000);
    openSheet('confirmation', { order: r.order });
  });
  return (
    <>
      <h2>Levantar café oferecido</h2>
      <p className="desc">
        {gift.fromName || 'Um colega'} ofereceu-te este café{gift.message && ` com a mensagem “${gift.message}”`}. Entra na fila do bar com senha, sem custo.
      </p>
      <div className="acts">
        <button className="ghost" onClick={closeSheet}>Agora não</button>
        <button className="cta" onClick={claim}>Levantar agora</button>
      </div>
    </>
  );
}

export const SHEETS = {
  filters: FiltersSheet,
  cart: CartSheet,
  item: ItemSheet,
  rating: RatingSheet,
  ticket: TicketSheet,
  confirmation: ConfirmationSheet,
  cancel: CancelSheet,
  giftEmail: GiftEmailSheet,
  giftConfirm: GiftConfirmSheet,
  claim: ClaimSheet,
};
