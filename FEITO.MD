# Issues marcadas como feitas — verificação no código

Auditoria feita a 30 de novembro de 2026 sobre o estado atual do projeto (inclui as correções pós-merge ainda sem commit). Lista segundo o PDF `Issues · matiomacedo_BreakPlus.pdf`: 19 issues fechadas (#1–5, #7–13, #15–21).

> **Atualização de 13 de dezembro de 2026:** as duas apps foram reescritas em React (PR #43) e a coluna de evidência já aponta para os ficheiros novos em `src/`. A issue #14 também foi fechada (PR #42). A API tem agora 143 testes.

**Resultado: 19/19 presentes.** As notas assinalam pormenores e limitações, não funcionalidades em falta.

| Issue | Estado | Evidência no código / nota |
|---|---|---|
| #1 Atualização em tempo real (Socket.IO) | ✅ | `server/src/realtime.js`, ligado em `server/src/index.js`; cliente em `shared/api.js`; eventos `order` ao dono/terminal e `queue` aos outros; 5 testes em `realtime.test.js` |
| #2 Validar as reservas no servidor | ✅ | `server/src/student.js`: `pickupError()`, `pickupAtFor()` e validação na rota; `pickupAt` do cliente é ignorado; preços e stock vêm da BD dentro da transação |
| #3 Disponibilidade real dos horários | ✅ | Coleção `Slot` com índice único, `takeSlot()` atómico com `count < slotCapacity`, libertação no cancelamento; UI desativa horas esgotadas. A grelha da UI usa a hora do browser; o servidor valida sempre em `Europe/Lisbon` |
| #4 Aviso de pedido pronto como notificação do sistema | ✅ | `src/student/notifications.js`, disparo em `src/student/useBarNews.js` ao passar a `ready`, handler `push` em `sw.js` e `server/src/push.js` para app fechada |
| #5 Reservas não levantadas e passagem automática para a fila | ✅ | `server/src/reservations.js`: entra na fila 10 min antes (`auto_queued`), cancela e reembolsa 30 min depois (`no_show`); nunca cancela `preparing`/`ready`/`done`; 6 testes em `reservations.test.js` |
| #7 Menu e preços servidos pela API (uma só fonte) | ✅ | `GET /api/menu` e `GET /api/terminal/menu` usam `productOut`; `refreshMenu()` em `shared/api.js` atualiza o catálogo (fonte de `allItems()`); `findItem()` devolve *Produto indisponível*; `npm run products:update` |
| #8 Horário de funcionamento real (aberto/fechado) | ✅ | `BAR.open`/`BAR.close` em `shared/data.js`, cálculo em `src/student/logic.js` e `server/src/student.js`; pedido `now` fora do horário → `400 closed`; teste em `student.test.js` |
| #9 Preferências alimentares a funcionar e guardadas | ✅ | `src/student/prefs.js` e `src/student/App.jsx`: interruptores guardados no dispositivo por conta; filtros vegetariano, *Sem glúten* e *Sem lactose* usam `dietary`/`allergens` reais |
| #10 Avaliar os pratos | ✅ | Modelo `Rating` com unicidade por utilizador/produto; só com pedido `done`; upsert edita; média/contagem no menu; `GET /api/products/:id/ratings`; moderação no terminal. Nota: o autor ainda vê o próprio comentário oculto e reeditar mantém `commentHidden` |
| #11 Oferecer um café | ✅ | `server/src/gifts.js` (lookup, gift, claim e reembolso de ofertas não levantadas), `src/student/logic.js` e `src/student/sheets.jsx` |
| #12 “Mais pedido” calculado a partir dos pedidos reais | ✅ | Agregação sobre pedidos concluídos dos últimos 7 dias em `server/src/orders.js`, exposta em `/api/state` com cache invalidada a cada pedido |
| #13 Informação de alergénios nos pratos | ✅ | 14 alergénios da UE em `shared/data.js`, `allergens` no produto/API, nota no cartão e lista no detalhe, filtros por `gluten`/`milk`. **Valores provisórios: confirmar com o bar** |
| #15 Login das funcionárias no terminal | ✅ | Papel `staff`, login em 2 passos, `staffAuth` em todas as rotas `/api/terminal/*` (outros papéis → 403) |
| #16 Painel com o resumo do dia no terminal | ✅ | `server/src/summary.js` com agregações em Lisboa, rota `GET /api/terminal/summary?day=...`, painel com métricas e gráfico em `src/terminal/Summary.jsx` |
| #17 Instalar a app no telemóvel (PWA) | ✅ | `manifest.webmanifest`, `src/student/pwa.js`, `sw.js`, ícones em `icons/` e botão no ecrã **Mais** |
| #18 Senhas a recomeçar todos os dias | ✅ | `ticketDay`/`lastTicket` em `server/src/orders.js` com chave de dia em Lisboa; testes em `student.test.js` e `terminal.test.js` |
| #19 Mensagem “Conta bloqueada” depois de um bloqueio já expirado | ✅ | `server/src/auth.js` limpa o bloqueio expirado em `takeAttempt()`; teste confirma `401 pin`, não `429 locked` |
| #20 Sem rede, a app termina a sessão do aluno | ✅ | `src/common/AuthGate.jsx` só faz logout em `401` explícito; cache de `/api/state` em `shared/api.js`; aviso *Sem ligação · a mostrar os últimos dados* |
| #21 Escapar o texto vindo da API antes de o pôr no ecrã | ✅ | O React escapa todo o texto mostrado nas duas apps; não se usa `dangerouslySetInnerHTML` |

## Correções aplicadas depois do merge

> Registo histórico de 30 de novembro: os ficheiros `terminal/js/` já não existem e a versão da cache passou a ser automática.

O merge das quatro issues do colega tinha deixado o projeto estranho. Não era falta de código: eram estragos de conflito que impediam as apps de arrancar.

- `server/src/terminal.js`: faltava o `}))` a fechar a rota de moderação das avaliações — a API não arrancava.
- `server/test/student.test.js`: faltava um `);` a fechar o teste das avaliações — erro de sintaxe na suite.
- `shared/util.js`: tinha desaparecido `allItems()` — o frontend rebentava antes de desenhar; reposto, com `findItem()` a devolver *Produto indisponível* para ids antigos.
- Testes com relógio simulado fixado às 10:00 de Lisboa (`terminal.test.js`, `realtime.test.js`, `server.test.js`) para não dependerem da hora a que correm.
- `terminal/css/terminal.css`: indicador das abas dimensionado para 3 abas (`/ 3`) com 4 abas no HTML — passou a usar `--tab-count: 4`.
- `terminal/js/ui.js`: `renderStock()` tinha perdido `Store.get().stock` e ficado com um bloco que referenciava `menuSignature` (inexistente no terminal) — quantidades, badges e botões já voltam a aparecer.
- `#7` fechado de vez: `refreshMenu()` também atualiza `BREAKPLUS_PRODUCTS` e o `/api/terminal/menu` usa o mesmo formato do `/api/menu`.
- `sw.js`: `CACHE_VERSION` subido para `breakplus-v32` para os browsers apanharem as alterações de CSS/JS do terminal.

Verificação: `node --check` em 48 ficheiros JS sem falhas e `node --test --test-concurrency=1 server/test/*.test.js` com **132/132** testes a passar. Guia de teste manual em `docs/testes.md`. Sem commit e sem deploy.
