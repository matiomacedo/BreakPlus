# Testes manuais e guia para avaliadores (Fase 3)

Este ficheiro reúne **credenciais e instruções de teste**, um **percurso curto**, o **checklist manual** e as **limitações conhecidas**. A API tem 143 testes automáticos (`server/test/`); as duas apps frontend não têm suíte automatizada, por isso a validação da interface é manual.

## Credenciais e instruções de teste

| App | Nome | Email | Password | PIN |
|---|---|---|---|---|
| Alunos (demo) | Gonçalo Silva | `aluno@demo.pt` | `demo1234` | `1234` |
| Alunos (demo) | Ana Costa | `ana@demo.pt` | `demo1234` | `4321` |
| Terminal (staff) | Rosa Ferreira | `bar@demo.pt` | `demo1234` | `9999` |
| Alunos (IPVC) | Gonçalo Brito Rodrigues | `goncalo.rodrigues@ipvc.pt` | `Goncalo24brites$` | `6748` |
| Alunos (IPVC) | Tiago Amorim Jacome | `tiagojacome@ipvc.pt` | `tiago1234` | `1234` |
| Alunos (IPVC) | Matio Macedo | `matiomacedo@ipvc.pt` | `matio1234` | `1234` |

> São contas de teste fictícias, que também existem no site publicado. Para uso real, **trocar as passwords**.

### Site publicado

- app dos alunos: https://break-plus-server-beta.vercel.app/
- terminal: https://break-plus-server-beta.vercel.app/terminal/

Não é preciso instalar nada. A primeira chamada pode demorar enquanto a API acorda (plano gratuito do Render). Os pedidos na hora só são aceites das 8:00 às 20:00 e as reservas até às 18:00.

### Ambiente local

Preparar a API:

```sh
cd server
cp .env.example .env       # MONGODB_URI, JWT_SECRET, CORS_ORIGINS
npm install
npm run seed               # apaga tudo: cria produtos + estas 6 contas
npm run dev                # API em http://localhost:3000
```

Numa base de dados que já tenha dados (não apagar nada):

```sh
cd server
npm run products:update    # atualiza/cria produtos a partir de shared/data.js
npm run users:create       # cria as 3 contas IPVC que faltem; nas existentes não mexe em password, PIN, saldo nem pedidos
npm run create-staff       # conta do terminal, se não existir
npm run dev
```

Depois, na **raiz** do projeto, correr `npm install` e `npm run dev`, e abrir:

- app dos alunos: `http://localhost:8000/`
- terminal: `http://localhost:8000/terminal/`

`CORS_ORIGINS` no `server/.env` tem de incluir a origem exata das páginas, sem `/` no fim (ex.: `http://localhost:8000`). Se usares a API da Render em vez da local, reinicia o Render depois de alterar essa variável.

## Percurso de teste curto (avaliadores)

1. Abre a app dos alunos e entra com `aluno@demo.pt` → `demo1234` → PIN `1234`.
2. Confirma que o cartão mostra nome, preço, alergénios e avaliação vindos da API. Escolhe um prato e carrega em **Adicionar**.
3. Abre o terminal noutro separador e entra com `bar@demo.pt` → `demo1234` → PIN `9999`.
4. Na app, abre **Ver pedido** e carrega em **Pagar com saldo**. O pedido aparece no terminal sem recarregar (Socket.IO).
5. No terminal, carrega em **Iniciar preparação** e depois em **Marcar pronto**: o aluno recebe o aviso. Carrega em **Entregar pedido** para o fechar.
6. Na app, separador **Pedidos**, avalia o prato (estrelas + comentário curto). Volta ao terminal → separador **Avaliações** e oculta/mostra o comentário.
7. Opcional: no botão **Resumo**, escolhe a data de hoje e confirma pedidos, faturação e gráfico por hora.

O mapa completo do que está implementado está em `FEITO.MD`.

## Checklist manual

| # | Cenário | Passos | Resultado esperado |
|---|---|---|---|
| 1 | Login (password + PIN) e bloqueio | Password + PIN corretos; depois 5 PINs errados; esperar 5 min e tentar de novo | Entra só com os dois passos; após 5 falhas aparece **Conta bloqueada** (429); passado o bloqueio volta a aceitar o PIN, sem mensagem de bloqueio expirado |
| 2 | Pedido na hora | Dentro do horário (08:00–20:00, Lisboa), adicionar prato e **Pagar com saldo**; repetir fora do horário | Saldo e stock descem, pedido chega ao terminal; fora de horário o botão está desativado e a API devolve `400 closed` |
| 3 | Reserva | Escolher hora disponível de hoje até às 18:00 (grelha de 30 em 30 min) e pagar | Reserva aparece no terminal por hora; horas esgotadas ficam desativadas; o servidor recusa datas/horas inválidas mesmo que o cliente as envie |
| 4 | Cancelamento pelo aluno | Cancelar a reserva com mais de 30 min de antecedência | Saldo reembolsado, stock reposto e hora libertada; depois dos 30 min já não há botão de cancelamento |
| 5 | Stock esgotado | Terminal → **Stock** → **Marcar como esgotado**; ver a app; depois **Reativar (+10)** | Cartão mostra *Esgotado*, a app não deixa adicionar; reativar repõe 10 unidades e a quantidade/badge/botão atualizam sem recarregar |
| 6 | Pausa | Terminal → **Pausar**; tentar pedir na app; **Retomar** | App mostra aviso de pausa, desativa *Pedir agora* e só deixa reservar; ao retomar volta ao normal |
| 7 | Anulação pelo bar | Terminal anula um pedido da fila | Saldo devolvido, stock reposto, transação registada e aviso enviado ao aluno |
| 8 | Saldo insuficiente | Com `ana@demo.pt` (8 €), tentar pagar 4 tostas (8,80 €) | Erro claro **Saldo insuficiente**; nenhum valor é descontado e nenhum pedido é criado |
| 9 | Sessão expirada / sem rede | Limpar o token guardado (ou esperar 8 h); desligar a rede e recarregar | Sessão expirada → volta ao login sem ecrã vazio; sem rede → mantém a conta em cache e mostra **Sem ligação · a mostrar os últimos dados** |
| 10 | Reserva não levantada (extra) | Criar reserva, deixar chegar a hora sem o balcão carregar em *Preparar agora* | 10 min antes entra na fila; 30 min depois é cancelada, reembolsada e o stock reposto; se já estiver `preparing`/`ready`/`done`, nunca é cancelada |
| 11 | Menu da BD (extra) | Mudar um preço diretamente na BD e recarregar a app; ver um pedido antigo com produto removido | Preço e total mudam sem tocar no código; produto antigo aparece como **Produto indisponível**, sem erro na consola |
| 12 | Avaliações e alergénios (extra) | Avaliar um prato já entregue; ativar *Sem glúten* / *Sem lactose* em **Mais** | Média e contagem aparecem no cartão; filtros escondem pratos com `gluten` / `milk`; preferências persistem ao recarregar |
| 13 | Oferecer um café (extra) | **Mais** → **Oferecer um café**, com o email de um colega; entrar com a conta dele e **Levantar café agora** | O valor sai do saldo de quem oferece; o pedido do colega chega ao terminal **sem custo** |
| 14 | Produto novo (extra) | Terminal → **Stock** → **+**; preencher, enviar foto e guardar; depois **Editar** e **Desativar** | O produto aparece na app com a foto; as alterações chegam sem recarregar; desativado, deixa de aparecer aos alunos |

## Funcionalidades implementadas

- **App dos alunos:** menu e preços da API, horário real, carrinho, pedido agora, reservas, cancelamento, carteira (carregamento fictício), oferta de café, avaliações, alergénios, preferências, notificações do sistema, PWA e modo offline.
- **Terminal:** login de funcionárias, fila com prioridade justa, reservas, stock, criação e edição de produtos com foto, pausa, anulações, avaliações com moderação e painel de resumo do dia.
- **API:** transações MongoDB, validação no servidor, Socket.IO, Web Push, regra de reservas não levantadas e agregações do resumo.

O detalhe issue a issue (com evidência no código) está em `FEITO.MD`.

## Limitações conhecidas

- **O carregamento de saldo é fictício**: não há integração com MB WAY, cartão ou outro pagamento real.
- Os **alergénios são provisórios** (`shared/data.js`); é preciso confirmar a informação real com o bar antes de usar a app como fonte oficial.
- As **preferências alimentares são guardadas no dispositivo**, por conta, não na conta do servidor. Os filtros ativos cobrem vegetariano, **Sem glúten** e **Sem lactose**; os restantes alergénios aparecem no detalhe mas não têm filtro próprio.
- As **reservas são só para o dia de hoje** e a regra de não levantamento cancela apenas pedidos ainda `reserved` ou `received`; se o balcão já começou a preparar, não cancela.
- **Não há testes automatizados de frontend.** Os testes Playwright eram opcionais na issue e não foram incluídos; o checklist acima é o artefacto de validação da Fase 3. A automação existente cobre a API (`node --test --test-concurrency=1 server/test/*.test.js`).
- No iPhone, o Web Push com a app fechada exige instalar a PWA no ecrã principal (iOS 16.4+).
