/* ==========================================================================
   terminal/js/app.js — o que acontece quando a funcionária toca em algo.
   Cada botão no HTML tem data-act="nome"; a ação está em ACTIONS.
   Para adicionar uma funcionalidade: cria a ação aqui e usa data-act="..."
   no botão (os data-* chegam como argumento `d`).
   ========================================================================== */

const orderOf = (number) => Store.get().orders.find((o) => o.number === +number);
const writeFailed = (r) => {
  if (r && r.ok !== false) return false;
  console.warn('Falha ao gravar no servidor:', r);
  return true;
};
const writeError = () => {
  if (typeof toast === 'function') toast('Não foi possível gravar', 'A alteração não foi aceite. Tenta outra vez.');
  else alert('Não foi possível gravar. Tenta outra vez.');
};

/* Resumo do dia: pedido de leitura à API. A fila continua a atualizar por trás
   (Store.subscribe → render), por isso o painel nunca bloqueia o terminal. */
const loadSummary = guarded(() => 'summary', async () => {
  const today = summaryToday();
  let day = $('#summary-day').value || today;
  if (day > today) day = today;                    // max do input não impede valor escrito à mão
  $('#summary-day').value = day;
  const r = await Store.summary(day);
  if ($('#summary').hidden) return;                       // fechou enquanto a API respondia
  if (writeFailed(r)) return summaryUnavailable();
  renderSummary(r);
});

const ACTIONS = {

  /* --- Navegação --- */
  'tab': async (d) => {
    showTab(d.tab);
    if (d.tab === 'ratings') {
      const result = await Store.loadRatings();
      if (writeFailed(result)) return writeError();
      renderRatings();
    }
  },
  'goto-orders': () => showTab('orders'),

  'rating-visibility': guarded((d) => 'rating-visibility:' + d.id, async (d) => {
    const hidden = d.hidden !== 'true';
    const result = await Store.setCommentVisibility(d.id, hidden);
    if (writeFailed(result)) return writeError();
    renderRatings();
    toast(hidden ? 'Comentário ocultado' : 'Comentário visível');
  }),

  'product-new': () => openProductForm(),
  'product-edit': (d) => openProductForm(d.id),
  'product-close': () => closeProductForm(),
  'product-active': guarded((d) => 'product-active:' + d.id, async (d) => {
    const active = d.active === 'true';
    if (writeFailed(await Store.setProductActive(+d.id, active))) return writeError();
    renderProducts();
    toast(active ? 'Produto ativado' : 'Produto desativado');
  }),

  /* --- Fila de pedidos --- */

  // Avança para o passo seguinte: recebido → a preparar → pronto → entregue
  'advance': guarded((d) => 'advance:' + d.number, async (d, el) => {
    const o = orderOf(d.number);
    if (!o) return;
    if (o.status === 'received' || o.status === 'preparing') {
      const next = o.status === 'received' ? 'preparing' : 'ready';
      if (writeFailed(await Store.setStatus(o._id, next))) return writeError();
      if (next === 'ready') toast(`Pedido #${o.ticket} pronto`, `${o.customer} foi avisado na app. Chamada ativa no balcão.`);
      return;
    }
    // entregue: o cartão desvanece-se e depois sai da fila
    const card = el.closest('.order');
    if (card) card.classList.add('leaving');
    await new Promise((resolve) => setTimeout(resolve, card ? 280 : 0));
    if (writeFailed(await Store.setStatus(o._id, 'done'))) return writeError();
    toast(`Pedido #${o.ticket} entregue`, 'Passou para o histórico recente.');
  }),

  'notify': guarded((d) => 'notify:' + d.number, async (d) => {
    const o = orderOf(d.number);
    if (!o) return;
    if (writeFailed(await Store.notify(o._id))) return writeError();
    toast('Senha chamada outra vez', `Aviso reenviado ao ecrã e à app de ${o.customer}.`);
  }),

  // Cancelar um pedido da fila ou uma reserva (devolve o saldo e repõe o stock)
  'cancel': (d) => {
    const o = orderOf(d.number);
    if (!o) return;
    openConfirm({
      title: `Cancelar ${o.type === 'reservation' ? 'reserva' : 'pedido'} #${o.ticket}?`,
      text: `Devolve ${eur(o.total)} a ${o.customer} e repõe o stock.`,
      okLabel: 'Cancelar e reembolsar',
      onOk: guarded(() => 'cancel:' + o.number, async () => {
        if (writeFailed(await Store.cancelOrder(o._id))) return writeError();
        toast(`#${o.ticket} cancelado`, `${eur(o.total)} devolvidos a ${o.customer}.`);
      }),
    });
  },

  // Anular um pedido já entregue (engano)
  'undo': (d) => {
    const o = orderOf(d.number);
    if (!o) return;
    openConfirm({
      title: `Anular pedido #${o.ticket}?`,
      text: `Devolve ${eur(o.total)} a ${o.customer} e repõe os produtos no stock.`,
      okLabel: 'Anular pedido',
      onOk: guarded(() => 'cancel:' + o.number, async () => {
        if (writeFailed(await Store.cancelOrder(o._id))) return writeError();
        toast(`Pedido #${o.ticket} anulado`, `${eur(o.total)} devolvidos · stock reposto.`);
      }),
    });
  },

  /* --- Reservas --- */
  'start-reservation': guarded((d) => 'reservation:' + d.number, async (d) => {
    const o = orderOf(d.number);
    if (!o) return;
    if (writeFailed(await Store.setStatus(o._id, 'preparing'))) return writeError();
    toast(`Reserva #${o.ticket} na fila`, `${o.customer} foi avisado de que a preparação começou.`);
  }),

  /* --- Stock --- */
  'stock-adjust': guarded((d) => 'stock:' + d.id, async (d) => {
    if (writeFailed(await Store.adjustStock(+d.id, +d.delta))) writeError();
  }),
  'stock-toggle': guarded((d) => 'stock:' + d.id, async (d) => {
    const qty = findItem(d.id)?.stock ?? 0;
    const name = findItem(d.id)?.name || 'Produto';
    const out = qty > 0;
    if (writeFailed(await Store.setStock(+d.id, out ? 0 : 10))) return writeError();
    toast(out ? 'Produto esgotado' : 'Produto reativado (+10)',
      out ? `${name} já não aparece como disponível na app.` : `${name} está outra vez disponível na app.`);
  }),

  /* --- Terminal --- */
  'pause': guarded(() => 'pause', async () => {
    const paused = !Store.get().paused;
    if (writeFailed(await Store.setPaused(paused))) return writeError();
    toast(paused ? 'Pedidos na hora em pausa' : 'Balcão aberto', paused ? 'Os alunos só podem reservar até retomares.' : 'Os pedidos na hora voltaram a entrar.');
  }),
  /* --- Resumo do dia --- */
  'summary': () => { showSummary(); loadSummary(); },
  'summary-close': () => hideSummary(),
  'logout': () => Auth.logout(),
  'fullscreen': () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen();
  },

  /* --- Confirmação --- */
  'modal-close': () => closeConfirm(),
  'modal-ok': () => { const run = confirmCallback; closeConfirm(); if (run) run(); },
};

/* Um único listener para toda a app (event delegation). */
document.addEventListener('click', (event) => {
  const el = event.target.closest('[data-act]');
  if (el && !el.disabled) {
    const action = ACTIONS[el.dataset.act];
    if (action) Promise.resolve(action(el.dataset, el)).catch(() => writeError());
    return;
  }
  if (event.target.id === 'summary') hideSummary();
  else if (event.target.id === 'modal') closeConfirm();
  else if (event.target.id === 'product-modal') closeProductForm();
});

document.addEventListener('submit', (event) => {
  if (event.target.id !== 'product-form') return;
  event.preventDefault();
  const saveProduct = guarded((form) => 'product-save:' + form.dataset.productId, async (form) => {
    const productId = form.dataset.productId;
    const payload = {
      name: $('#product-name').value,
      price: $('#product-price').value,
      category: $('#product-category').value,
      photo: $('#product-photo').value,
      description: $('#product-description').value,
      periods: $$('#product-periods input:checked').map((input) => input.value),
      allergens: $$('#product-allergens input:checked').map((input) => input.value),
    };
    const photoFile = $('#product-photo-file').files[0];
    if (photoFile) {
      const uploaded = await Store.uploadProductPhoto(photoFile, payload.name);
      if (writeFailed(uploaded)) return writeError();
      payload.photo = uploaded.photo;
    }
    const result = productId
      ? await Store.updateProduct(+productId, payload)
      : await Store.createProduct(payload);
    if (writeFailed(result)) return writeError();
    closeProductForm();
    renderProducts();
    toast(productId ? 'Produto atualizado' : 'Produto criado', `${payload.name} já está no menu dos alunos.`);
  });
  saveProduct(event.target).catch(writeError);
});

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  const pm = $('#product-modal');
  if (pm && pm.classList.contains('show')) { closeProductForm(); return; }
  if ($('#modal').classList.contains('show')) closeConfirm();
  else if (!$('#summary').hidden) hideSummary();
});

/* ---------- Barra de estado (arrastar) ---------- */

const speedOf = (input) => input.closest('.speed');

// Enquanto se arrasta: só mexe na barra, sem gravar nada
document.addEventListener('input', (event) => {
  const input = event.target.closest('.speed-input');
  if (!input) return;
  const speed = speedOf(input);
  speed.style.setProperty('--p', input.value / 2);
  speed.querySelectorAll('.speed-labels span').forEach((label, i) => {
    label.classList.toggle('on', i === +input.value);
    label.innerHTML = (i === +input.value ? '<i class="step-dot"></i>' : '') + STEP_LABEL[STEPS[i]];
  });
});

// Ao largar: grava o novo estado
document.addEventListener('change', (event) => {
  const input = event.target.closest('.speed-input');
  if (!input) return;
  if (window.ui) window.ui.dragging = false;
  const o = orderOf(input.dataset.number);
  if (!o) return;                                   // o pedido pode ter saído da lista entretanto
  const status = STEPS[+input.value];
  guarded((id) => 'speed:' + id, async (id, s) => {
    if (writeFailed(await Store.setStatus(id, s))) writeError();
  })(o._id, status);
});

// Escolher outro dia no resumo recalcula na API (o painel mantém-se aberto).
document.addEventListener('change', (event) => {
  if (event.target.id !== 'summary-day') return;
  if (!event.target.value) event.target.value = summaryToday();
  loadSummary();
});

document.addEventListener('pointerdown', (event) => { if (event.target.closest('.speed-input') && window.ui) window.ui.dragging = true; });
const endDrag = () => {
  if (!window.ui || !window.ui.dragging) return;
  window.ui.dragging = false;
  if (window.ui.pending) { window.ui.pending = false; if (typeof render === 'function') render(); }
};
document.addEventListener('pointerup', endDrag);
document.addEventListener('pointercancel', endDrag);

/* ---------- Arranque ---------- */

/* A barra de topo pode ficar mais alta com letra maior ou ecrã mais estreito.
   Medir a altura impede que a faixa de pausa e o aviso passem por baixo dela. */
const topbar = document.querySelector('.topbar');
const syncTopbarHeight = () => {
  if (!topbar) return;
  document.documentElement.style.setProperty('--topbar-h', Math.ceil(topbar.getBoundingClientRect().height) + 'px');
};
syncTopbarHeight();
if (topbar && window.ResizeObserver) new ResizeObserver(syncTopbarHeight).observe(topbar);
else window.addEventListener('resize', syncTopbarHeight);

// Login das funcionárias (papel "staff"); só depois se carrega o estado do bar.
// O spinner de arranque é mostrado por Auth.start() apenas se a resposta demorar.
Auth.start({
  key: 'bp_token_staff',
  roles: ['staff'],
  onEnter: async (user) => {
    document.getElementById('staff-name').textContent = user.name;
    await Store.start();
    Store.subscribe(render); render(); showTab('orders');
    // Relógio, "Há N min" e prioridade (a espera muda a ordem sem novos pedidos).
    if (!window.bpTerminalClockTimer) {
      window.bpTerminalClockTimer = setInterval(() => { tickTimes(); renderTopbar(); refreshQueuePriority(); }, 15000);
    }
  },
});
