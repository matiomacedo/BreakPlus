
/* ==========================================================================
   app.js — o que acontece quando o utilizador toca em algo, e como a app
   reage ao que o terminal do bar faz (via js/store.js).

   Cada botão no HTML tem data-action="nome"; a ação correspondente está
   em ACTIONS. Para adicionar uma funcionalidade: cria a ação aqui e usa
   data-action="..." no botão (os data-* extra chegam como argumento `d`).
   ========================================================================== */

/** Mudou um filtro: recria a lista com animação e atualiza o painel aberto. */
function onFiltersChanged() {
  renderMenu({ animate: true });
  syncFiltersSheet();
}

/* ---------- Ligação ao servidor (aviso "Sem ligação") ---------- */

let storeConnection = null;        // null = ainda não sabemos; false = última atualização falhou

function updateConnectionBanner() {
  const offline = !navigator.onLine || storeConnection === false;
  const note = document.getElementById('offline-note');
  if (note) note.hidden = !offline;
  document.body.classList.toggle('is-offline', offline);
}

/** Chamado pela Store a cada atualização (ver js/store.js). */
function setConnection(ok) {
  storeConnection = ok;
  updateConnectionBanner();
}

window.addEventListener('offline', updateConnectionBanner);
window.addEventListener('online', () => {
  updateConnectionBanner();
  if (Auth.token()) Store.refresh();        // tenta recuperar os dados assim que houver rede
  if (Auth.token()) Notifications.syncPush();
});

// A subscrição Web Push é renovada sempre que a app volta ao ecrã.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && Auth.token()) Notifications.syncPush();
});

updateConnectionBanner();

/** Motivos da API de ofertas → texto claro (nunca mostramos o erro cru ao aluno). */
function giftError(reason) {
  return ({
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
}

/** Erro no painel da oferta, no sítio (o toast dá o mesmo aviso). */
function setGiftError(message) {
  const el = document.getElementById('gift-err');
  if (el) el.textContent = message;
  if (message) toast(message, 3000);
}

/** Aviso do sistema: além do toast, aparece na central de notificações. */
function notifySystem(title, body, tag) {
  if (!state.prefs.notifications) return;
  Notifications.show(title, { body, tag });
}

/**
 * A permissão do sistema tem de ser pedida a partir de um gesto. Se a
 * preferência já vem ligada de outra sessão mas o browser ainda não deu
 * permissão, aproveitamos o primeiro toque na app (menos no próprio
 * interruptor, que trata do pedido em js/app.js → toggle-pref).
 */
function armNotificationPermission() {
  if (!state.prefs.notifications || !Notifications.needsPermission()) return;

  const ask = (event) => {
    if (event.target instanceof Element && event.target.closest('[data-key="notifications"]')) return;
    document.removeEventListener('pointerdown', ask, true);
    if (!state.prefs.notifications || !Notifications.needsPermission()) return;
    Notifications.requestPermission().then((result) => {
      if (result !== 'granted') {
        state.prefs.notifications = false;
        persistPrefs();
      } else {
        Notifications.syncPush();             // subscrição Web Push (app fechada)
      }
      if (state.view === 'more') renderMore();
    }).catch(() => { state.prefs.notifications = false; persistPrefs(); });
  };
  document.addEventListener('pointerdown', ask, true);
}

/* O browser passou a permitir instalar a app: mostra a linha no ecrã "Mais". */
document.addEventListener('pwa-installable', () => {
  if (state.view === 'more') renderMore();
});

const ACTIONS = {

  /* --- Navegação --- */
  'go': (d) => showView(d.view),

  /* --- Filtros --- */
  'open-filters':  () => openFiltersSheet(),
  'set-period':    (d) => { state.period = d.value;   onFiltersChanged(); },
  'set-category':  (d) => { state.category = d.value; onFiltersChanged(); },
  'clear-filters': () => { state.period = 'Todos'; state.category = 'Todos'; onFiltersChanged(); },

  /* --- Produtos e carrinho --- */
  'show-item':   (d) => openItemSheet(findItem(d.id)),
  'open-rating': (d) => openRatingSheet(d.id),
  'set-rating-stars': (d) => {
    const stars = Number(d.value);
    state.ratingDraft.stars = stars;
    document.querySelectorAll('#rating-stars [data-action="set-rating-stars"]').forEach((button) => {
      const selected = Number(button.dataset.value) === stars;
      button.classList.toggle('on', Number(button.dataset.value) <= stars);
      button.setAttribute('aria-pressed', String(selected));
    });
  },
  'submit-rating': guarded(() => `rating:${state.ratingDraft.productId}`, async () => {
    const { productId, stars } = state.ratingDraft;
    if (!productId || !stars) return toast('Escolhe de 1 a 5 estrelas');
    const comment = document.getElementById('rating-comment')?.value || '';
    const result = await Store.rateProduct({ productId, stars, comment });
    if (!result.ok) return toast(result.reason === 'rating_forbidden'
      ? 'Só podes avaliar pratos de pedidos entregues'
      : 'Não foi possível guardar a avaliação');
    closeSheet();
    toast('Avaliação guardada');
  }),
  'add-to-cart': (d, el) => {
    if (canAddMore(d.id) <= 0) return toast(stockOf(d.id) === 0 ? 'Este produto esgotou' : `Só há ${stockOf(d.id)} em stock`);
    state.cart[d.id] = inCart(d.id) + 1;
    renderTray();
    flashAdded(el);
  },
  'open-cart': () => {
    state.checkout.mode = isPaused() ? 'reserve' : 'now';     // com o bar em pausa, sugere reservar
    openCartSheet();
  },
  'change-qty': (d) => {
    if (+d.delta > 0 && canAddMore(d.id) <= 0) return toast(`Só há ${stockOf(d.id)} em stock`);
    state.cart[d.id] += +d.delta;
    if (state.cart[d.id] <= 0) delete state.cart[d.id];
    renderTray();
    refreshCartSheet();
  },

  /* --- Pedir agora / reservar (no painel do carrinho) --- */
  'set-mode': (d) => { state.checkout.mode = d.mode; syncCheckout(); },
  'set-time': (d) => { state.checkout.time = d.value; syncCheckout(); },

  'pay': guarded(() => 'pay', async () => {
    const total = cartTotal();
    const mode = state.checkout.mode;
    if (!total) return;
    if (mode === 'now' && isPaused()) return toast('O bar pausou os pedidos na hora. Podes reservar.');
    if (total > balance()) return toast('Carrega o saldo para continuar');
    if (mode === 'reserve') {
      // O tempo passou enquanto o carrinho estava aberto: volta a validar a hora (só hoje, até às 18:00).
      const days = ensureCheckoutDay();
      if (!days.length) { renderSlots(); syncCheckout(); return toast('Já não há horas de reserva para hoje'); }
      if (!state.checkout.time) { renderSlots(); syncCheckout(); return toast('Escolhe uma hora de levantamento'); }
    }
    const { day, time } = state.checkout;

    const result = await Store.placeOrder({
      ...ME,
      mine: true,
      type: mode === 'reserve' ? 'reservation' : 'now',
      items: { ...state.cart },
      pickupKey: day,
      pickupTime: time,
    });

    if (!result.ok) {
      if (result.reason === 'stock') {
        // alguém levou o último: ajusta o carrinho ao que ainda há
        for (const id of Object.keys(state.cart)) {
          state.cart[id] = Math.min(state.cart[id], stockOf(id));
          if (state.cart[id] <= 0) delete state.cart[id];
        }
        renderTray();
        refreshCartSheet();
        return toast(`Já não há ${findItem(result.itemId)?.name || 'um produto'} suficiente`);
      }
      if (result.reason === 'paused') { syncCheckout(); return toast('O bar acabou de pausar os pedidos na hora'); }
      if (result.reason === 'slot_full') { ensureCheckoutDay(); renderSlots(); syncCheckout(); return toast('Essa hora acabou de esgotar. Escolhe outra'); }
      if (result.reason === 'lead') { ensureCheckoutDay(); renderSlots(); syncCheckout(); return toast(`Essa hora já não tem ${RESERVATION.minLeadMin} min de antecedência. Escolhe outra`); }
      if (result.reason === 'pickup') { renderSlots(); syncCheckout(); return toast(`Só podes reservar para hoje, até às ${RESERVATION.todayUntil}`); }
      return toast('Não foi possível concluir o pedido');
    }

    state.cart = {};
    state.checkout = { mode: 'now', day: null, time: null };
    renderTray();
    openConfirmationSheet(result.order);
  }),

  /* --- Pedidos e reservas --- */
  'show-ticket':  (d) => openTicketSheet(d.id),
  'repeat-order': (d) => {
    const order = db().orders.find((o) => o.number == d.id);
    if (!order) return;
    let skipped = false;
    for (const id in order.items) {
      const add = Math.min(order.items[id], Math.max(0, canAddMore(id)));
      if (add < order.items[id]) skipped = true;
      if (add > 0) state.cart[id] = inCart(id) + add;
    }
    showView('bar');
    toast(skipped ? 'Alguns itens esgotaram e não foram adicionados' : 'Pedido adicionado ao carrinho');
  },
  'cancel-reservation': (d) => {
    const order = db().orders.find((o) => o.number == d.id);
    if (order && canCancel(order)) openCancelSheet(order);
    else toast('Já não é possível cancelar esta reserva');
  },
  'confirm-cancel': guarded((d) => `cancel:${d.id}`, async (d) => {
    const order = db().orders.find((o) => o.number == d.id);
    const result = order ? await Store.cancelOrder(order._id) : { ok: false };
    closeSheet();
    toast(result.ok ? `Reserva cancelada · ${eur(result.order.total)} devolvidos` : 'Já não é possível cancelar esta reserva');
  }),

  /* --- Saldo --- */
  'set-topup': (d) => { state.topupAmount = +d.value; syncTopup(); },
  'topup': guarded(() => 'topup', async () => {
    const r = await Store.topup(state.topupAmount);
    toast(r.ok ? 'Saldo carregado: +' + eur(state.topupAmount) : 'Não foi possível carregar o saldo');
  }),

  /* --- Café oferecido (issue #11) --- */
  'open-gift': () => {
    // "Voltar" do 2.º passo preserva o email e a mensagem já escritos.
    if (!state.gift) state.gift = { email: '', message: '', contact: null };
    openGiftEmailSheet();
  },
  'gift-lookup': guarded(() => 'gift-lookup', async () => {
    const email = document.getElementById('gift-email')?.value.trim() || '';
    if (!email) return setGiftError('Introduz o email do colega');
    state.gift.email = email;
    const r = await Store.lookupGiftContact(email);
    if (!r || !r.ok) return setGiftError(giftError(r && r.reason));
    state.gift.contact = r.contact;
    openGiftConfirmSheet();
  }),
  'gift-send': guarded(() => 'gift-send', async () => {
    const message = document.getElementById('gift-message')?.value.trim() || '';
    state.gift.message = message;
    const r = await Store.sendGift({ email: state.gift.email, message });
    if (!r || !r.ok) return setGiftError(giftError(r && r.reason));
    const name = r.gift?.toName || state.gift.contact?.name || 'um colega';
    state.gift = { email: '', message: '', contact: null };
    closeSheet();
    if (state.view === 'more') renderMore();
    toast(`Café oferecido a ${name}`, 3000);
  }),
  'claim-gift': (d) => {
    const gift = receivedGifts().find((g) => g.code === d.code);
    if (gift) openClaimSheet(gift);
    else toast('Esse café já não está disponível');
  },
  'confirm-claim': guarded((d) => `claim:${d.code}`, async (d) => {
    const r = await Store.claimGift(d.code);
    closeSheet();
    if (!r || !r.ok) {
      if (state.view === 'more') renderMore();
      return toast(giftError(r && r.reason), 4000);
    }
    toast('Café na fila do bar · mostra a senha no balcão', 4000);
    openConfirmationSheet(r.order);
  }),

  /* --- Mais --- */
  'toggle-pref': guarded((d) => 'pref:' + d.key, async (d, el) => {
    const turningOn = !state.prefs[d.key];

    // Ativar os avisos precisa de permissão do sistema (pedida neste clique).
    if (turningOn && d.key === 'notifications') {
      const result = await Notifications.requestPermission();
      if (result !== 'granted') {
        state.prefs.notifications = false;
        persistPrefs();
        el.classList.remove('on');
        el.setAttribute('aria-checked', 'false');
        const hint = el.closest('.mrow')?.querySelector('small');
        if (hint) hint.textContent = Notifications.statusHint();
        return toast(result === 'denied'
          ? 'Notificações bloqueadas nas definições do browser'
          : 'Este dispositivo não suporta notificações');
      }
    }

    state.prefs[d.key] = turningOn;
    persistPrefs();                                          // mantém a escolha ao recarregar
    el.classList.toggle('on', state.prefs[d.key]);            // no sítio → o interruptor desliza
    el.setAttribute('aria-checked', state.prefs[d.key]);
    if (d.key === 'notifications') {
      const hint = el.closest('.mrow')?.querySelector('small');
      if (hint) hint.textContent = Notifications.statusHint();
      if (state.prefs.notifications) {
        Notifications.syncPush();                // passa a receber avisos com a app fechada
        toast('Avisos do sistema ativados');
      } else {
        Notifications.stopPush();
      }
    }
  }),
  'test-notification': guarded(() => 'test-notification', async () => {
    if (!Notifications.supported()) return toast('Este dispositivo não suporta notificações');
    const result = await Notifications.requestPermission();
    if (result !== 'granted') {
      return toast(result === 'denied'
        ? 'Notificações bloqueadas nas definições do browser'
        : 'Não foi possível ativar as notificações');
    }
    const shown = await Notifications.show('Break+ESTG · teste', {
      body: 'Se vês isto, as notificações do sistema estão a funcionar.',
      tag: 'bp-test',
    });
    toast(shown ? 'Notificação de teste enviada' : 'Não foi possível mostrar a notificação');
  }),
  'test-push': guarded(() => 'test-push', async () => {
    if (!Notifications.supported()) return toast('Este dispositivo não suporta notificações');
    const result = await Notifications.requestPermission();
    if (result !== 'granted') {
      return toast(result === 'denied'
        ? 'Notificações bloqueadas nas definições do browser'
        : 'Não foi possível ativar as notificações');
    }
    const subscribed = await Notifications.syncPush();
    const r = await Auth.api('/api/push/test', {});
    if (!r || !r.ok) {
      return toast(r && r.reason === 'not_found'
        ? 'A API ainda não tem o Web Push (falta atualizar o servidor no Render)'
        : 'Não foi possível enviar o aviso pelo servidor');
    }
    if (!r.sent) {
      return toast(subscribed
        ? 'O servidor não encontrou nenhum dispositivo subscrito'
        : 'Este dispositivo ainda não está subscrito. Tenta outra vez daqui a pouco');
    }
    toast(`Aviso enviado pelo servidor para ${r.sent} dispositivo${r.sent === 1 ? '' : 's'}`);
  }),
  'install-pwa': guarded(() => 'install', async () => {
    const installed = await PWA.promptInstall();
    toast(installed
      ? 'Break+ instalado no ecrã principal'
      : 'No iPhone/iPad: Partilhar → Adicionar ao ecrã principal');
  }),
  'logout': () => {
    try { localStorage.removeItem('bp_state_student'); } catch { /* sem armazenamento */ }
    Auth.logout();
  },

  /* --- Painel --- */
  'close-sheet': () => closeSheet(),
};

/* Um único listener para toda a app (event delegation). */
document.addEventListener('click', (event) => {
  const el = event.target.closest('[data-action]');
  if (el && !el.disabled) {
    const action = ACTIONS[el.dataset.action];
    if (action) {
      // Qualquer erro inesperado vira uma mensagem amigável (nunca um erro cru na consola).
      Promise.resolve(action(el.dataset, el)).catch(() => toast('Não foi possível concluir. Tenta outra vez.'));
    }
    return;
  }
  // Clicar no fundo escuro fecha o painel
  if (event.target.id === 'sheet') closeSheet();
});

// Esc fecha o painel; Enter no email da oferta avança para o contacto.
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeSheet();
  if (event.key === 'Enter' && event.target.id === 'gift-email') {
    event.preventDefault();
    ACTIONS['gift-lookup']();
  }
});


/* ==========================================================================
   Store → ecrã: sempre que algo muda (aqui ou no terminal), redesenha só o
   que mudou e avisa o aluno do que o bar fez.
   ========================================================================== */

const lastSeen = {};          // assinatura do último desenho de cada zona
let lastMine = null;          // estado anterior dos meus pedidos (para detetar mudanças do bar)
let lastTxCount = null;

/** true se `value` for diferente do que desenhámos da última vez. */
function changed(zone, value) {
  const signature = JSON.stringify(value);
  if (lastSeen[zone] === signature) return false;
  lastSeen[zone] = signature;
  return true;
}

const mySignature = () => myOrders().map((o) => [o.number, o.status, o.notifiedAt || 0, o.pickupTime]);

/* Café oferecido: avisa assim que aparece uma oferta nova (o Web Push cobre a app fechada). */
let knownGiftIds = null;
function announceGifts() {
  const received = db().gifts?.received || [];
  const ids = new Set(received.map((g) => g.id));
  if (knownGiftIds) {
    for (const g of received) {
      if (knownGiftIds.has(g.id)) continue;
      const from = g.fromName || 'um colega';
      toast(`Tens um café oferecido por ${from}`, 5000);
      notifySystem(`Tens um café oferecido por ${from}`,
        g.message ? `Mensagem: “${g.message}” · levanta no bar quando quiseres` : 'Abre a app para o levantar no bar.',
        `bp-gift-${g.code}`);
      if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
    }
  }
  knownGiftIds = ids;
}

/** Avisa o aluno do que o bar fez aos pedidos dele (pronto, chamada, anulação). */
function announceBarActions() {
  const mine = myOrders();
  if (lastMine) {
    for (const o of mine) {
      const before = lastMine[o.number];
      if (!before) continue;
      if (o.status !== before.status) {
        if (o.status === 'ready' && state.prefs.notifications) {
          toast(`Pedido #${o.ticket} pronto! Levanta no balcão`, 4000);
          notifySystem(`Pedido #${o.ticket} pronto!`, 'Levanta no balcão e mostra a senha.', `bp-order-${o.number}-ready`);
          if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
        } else if (o.status === 'preparing' && before.status === 'reserved') {
          toast(`A tua reserva #${o.ticket} já está a ser preparada`, 3000);
          notifySystem(`Reserva #${o.ticket} a preparar`, `Já estamos a preparar o teu pedido para ${o.pickupTime || 'hoje'}.`, `bp-order-${o.number}-preparing`);
        } else if (o.status === 'cancelled' && o.cancelledBy === 'staff') {
          toast(`Pedido #${o.ticket} anulado pelo bar · ${eur(o.total)} devolvidos`, 4000);
          notifySystem(`Pedido #${o.ticket} anulado pelo bar`, `${eur(o.total)} devolvidos ao teu saldo.`, `bp-order-${o.number}-cancelled`);
        }
      } else if ((o.notifiedAt || 0) > before.notified && state.prefs.notifications) {
        toast(`O bar está a chamar a senha #${o.ticket}`, 4000);
        notifySystem(`Senha #${o.ticket} chamada`, 'Dirige-te ao balcão do bar.', `bp-order-${o.number}-call`);
      }
    }
  }
  lastMine = Object.fromEntries(mine.map((o) => [o.number, { status: o.status, notified: o.notifiedAt || 0 }]));
}

function onStoreChange() {
  const d = db();
  renderHeader();
  renderBarInfo();

  if (changed('menu', [d.stock, d.paused])) {
    renderMenu();
    syncCheckout();                       // se o carrinho estiver aberto: botão e nota (pausa)
  }

  if (changed('mine', mySignature())) {
    announceBarActions();
    renderTicketBanner();
    renderReservationBanner();
    renderOrders();
  }

  if (changed('wallet', d.wallet)) {
    renderWallet({ fresh: lastTxCount !== null && d.wallet.transactions.length > lastTxCount });
    syncPayButton();
  }
  lastTxCount = d.wallet.transactions.length;

  if (changed('gifts', d.gifts)) {
    announceGifts();
    if (state.view === 'more') renderMore();
  }
}

/** Regista o estado inicial (sem desenhar) para o primeiro evento só reagir a mudanças reais. */
function primeStore() {
  const d = db();
  changed('menu', [d.stock, d.paused]);
  changed('mine', mySignature());
  changed('wallet', d.wallet);
  changed('gifts', d.gifts);
  lastTxCount = d.wallet.transactions.length;
  announceBarActions();
  announceGifts();       // regista as ofertas atuais sem avisar (já estavam no estado inicial)
}

Auth.start({
  key: 'bp_token_student',
  roles: ['student', 'teacher'],
  onEnter: async (user) => {
    Object.assign(ME, { customer: user.name, role: user.roleLabel, avatar: user.avatar || '' });
    setPrefsUser(user);                    // preferências desta conta (não da anterior)
    document.getElementById('greet-name').textContent = user.name.split(' ')[0];
    await Store.start();
    renderAll(); primeStore(); Store.subscribe(onStoreChange);
    updateConnectionBanner();
    armNotificationPermission();
    Notifications.syncPush();              // mantém a subscrição Web Push deste dispositivo
    if (!window.bpClockTimer) window.bpClockTimer = setInterval(renderBarInfo, 30000);
  },
});
