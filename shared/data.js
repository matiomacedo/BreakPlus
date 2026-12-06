/* ==========================================================================
   shared/data.js — conteúdo partilhado pelas duas apps (alunos e terminal).
   Para adicionar um prato: copia um objeto de ITEMS, muda o id e os campos.
   ========================================================================== */

/* O bar (único local). "prep" = tempo de preparação estimado de um pedido na hora.
   A fila atual (tempo de espera) é calculada pelo servidor a partir dos pedidos em curso (ver shared/api.js). */
const BAR = {
  name: 'Bar Central ESTG',
  open: '8:00',
  close: '20:00',
  prep: '~5 min',
};

/* Regras do café oferecido a um colega (o preço vem sempre do produto no servidor). */
const GIFT = {
  itemId: 7,          // "Café Espresso" no catálogo abaixo
  expireDays: 30,     // uma oferta não levantada é reembolsada ao autor passado este prazo
  maxMessage: 120,    // mensagem opcional curta
};

/* Regras das reservas (levantamento mais tarde, pago com saldo). */
const RESERVATION = {
  stepMin: 30,            // intervalo entre horas disponíveis
  minLeadMin: 30,         // antecedência mínima para reservar (só afeta "hoje")
  cancelBeforeMin: 30,    // até quanto tempo antes se pode cancelar com reembolso
  autoQueueBeforeMin: 10, // entra na fila sozinha 10 min antes da hora marcada
  noShowGraceMin: 30,     // não levantada 30 min depois da hora → cancela e reembolsa
  todayUntil: '18:00',    // no dia atual, a última hora de levantamento é 18:00
  slotCapacity: 10,       // máximo de reservas por hora de levantamento (o servidor recusa as seguintes)
};

const CATEGORIES = ['Todos', 'Tostas & Snacks', 'Pastelaria', 'Bebidas'];
const PERIODS    = ['Todos', 'Destaques', 'Almoço', 'Jantar', 'Bar'];

const ALLERGENS = [
  { id: 'gluten', name: 'Cereais com glúten', icon: '🌾' },
  { id: 'crustaceans', name: 'Crustáceos', icon: '🦐' },
  { id: 'eggs', name: 'Ovos', icon: '🥚' },
  { id: 'fish', name: 'Peixe', icon: '🐟' },
  { id: 'peanuts', name: 'Amendoins', icon: '🥜' },
  { id: 'soy', name: 'Soja', icon: '🫘' },
  { id: 'milk', name: 'Leite', icon: '🥛' },
  { id: 'nuts', name: 'Frutos de casca rija', icon: '🌰' },
  { id: 'celery', name: 'Aipo', icon: '🥬' },
  { id: 'mustard', name: 'Mostarda', icon: '🟡' },
  { id: 'sesame', name: 'Sementes de sésamo', icon: '🌱' },
  { id: 'sulphites', name: 'Dióxido de enxofre e sulfitos', icon: '♨️' },
  { id: 'lupin', name: 'Tremoço', icon: '🫛' },
  { id: 'molluscs', name: 'Moluscos', icon: '🐚' },
];
/* Pratos.
   - image:    caminho da foto, relativo à raiz do projeto (pasta images/).
               Se o ficheiro não existir, aparece um ícone neutro no lugar.
   - tag:      etiqueta na foto (opcional). "Mais pedido" não se escreve aqui: vem dos pedidos reais
               (servidor) e aparece nos produtos mais pedidos dos últimos dias.
   - tagStyle: 'green' para a etiqueta verde (omitir = etiqueta dourada).
   - meta:     texto no canto da imagem (tempo, volume...). Opcional.
   - badges:   [{ text, style }] — style: 'veg' (verde), 'warn' (amarelo) ou omitido.
   - allergens: identificadores da lista ALLERGENS; valores provisórios a validar com o bar.
   - periods:  em que filtros de "Período" o prato aparece ("Destaques" = os mais pedidos, calculado). */
let ITEMS = [
  {
    id: 1,
    complexity: 4,            // 1–5: usado pela fila com prioridade justa (shared/queue.js)
    prepMin: 4,               // minutos estimados de preparação
    image: 'images/tosta-mista-pão-rustico.png',
    category: 'Tostas & Snacks',
    subtitle: 'Tostas especiais',
    name: 'Tosta Mista em Pão Rústico',
    description: 'Pão alentejano tostado, queijo flamengo derretido e fiambre da perna.',
    allergens: ['gluten', 'milk'], // Provisório: confirmar ingredientes e contaminação cruzada com o bar.
    price: 2.20,
    priceLabel: 'Bar Estudante',
    meta: '~4 min',
    badges: [{ text: 'Pão Alentejano' }, { text: 'Favorito' }],
    periods: ['Almoço', 'Bar'],
  },
  {
    id: 2,
    complexity: 2,
    prepMin: 2,
    image: 'images/croissant-misto.png',
    category: 'Pastelaria',
    subtitle: 'Pastelaria salgada',
    name: 'Croissant Misto Quentinho',
    description: 'Massa folhada artesanal tostada, queijo derretido e fiambre.',
    allergens: ['gluten', 'milk'], // Provisório: confirmar ingredientes e contaminação cruzada com o bar.
    price: 1.60,
    priceLabel: 'Preço Bar',
    tag: 'Fornada recente',
    tagStyle: 'green',
    badges: [{ text: 'Folhado' }, { text: 'Na hora' }],
    periods: ['Bar'],
  },
  {
    id: 3,
    complexity: 1,
    prepMin: 1,
    image: 'images/donut-glaze-chocolate.png',
    category: 'Pastelaria',
    subtitle: 'Pastelaria doce',
    name: 'Donut Glaze com Cobertura de Chocolate',
    description: 'Massa fofa e macia com cobertura de cacau belga e acabamento nevado.',
    allergens: ['gluten'], // Provisório: confirmar ingredientes e contaminação cruzada com o bar.
    price: 1.30,
    priceLabel: 'Preço Bar',
    tag: 'Pastelaria do dia',
    badges: [{ text: 'Vegetariano', style: 'veg' }, { text: '280 kcal' }],
    periods: ['Bar'],
  },
  {
    id: 4,
    complexity: 3,
    prepMin: 3,
    image: 'images/sumo-laranja-natural.png',
    category: 'Bebidas',
    subtitle: 'Sumos & vitaminas',
    name: 'Sumo de Laranja Natural',
    description: 'Laranjas do Algarve espremidas no momento do pedido. Sem açúcares adicionados.',
    allergens: [], // Provisório: confirmar ingredientes e contaminação cruzada com o bar.
    price: 1.80,
    priceLabel: 'Preço Bar',
    tag: '100% fruta',
    tagStyle: 'green',
    meta: '300 ml',
    badges: [{ text: 'Natural', style: 'veg' }, { text: 'Sem açúcar adicionado' }],
    periods: ['Almoço', 'Jantar', 'Bar'],
  },
  {
    id: 5,
    complexity: 1,
    prepMin: 1,
    image: 'images/frize.png',
    category: 'Bebidas',
    subtitle: 'Bebidas frescas',
    name: 'Frize Limão / Groselha',
    description: 'Água mineral natural gaseificada com aroma refrescante de limão ou groselha.',
    allergens: [], // Provisório: confirmar ingredientes e contaminação cruzada com o bar.
    price: 1.35,
    priceLabel: 'Preço Bar',
    tag: 'Fresco',
    badges: [{ text: 'Sem álcool', style: 'veg' }, { text: 'Garrafa de vidro' }],
    periods: ['Almoço', 'Jantar', 'Bar'],
  },
  {
    id: 6,
    complexity: 2,
    prepMin: 2,
    image: 'images/cafe-nata.png',
    category: 'Pastelaria',
    subtitle: 'Menu pequeno-almoço / lanche',
    name: 'Café Espresso + Pastel de Nata',
    description: 'Espresso Delta de lote superior acompanhado pelo autêntico pastel de nata estaladiço com canela.',
    allergens: ['gluten', 'eggs', 'milk'], // Provisório: confirmar ingredientes e contaminação cruzada com o bar.
    price: 1.20,
    priceLabel: 'Preço Combo',
    tag: 'Combo económico',
    badges: [{ text: 'Delta Cafés' }, { text: 'Canela & Açúcar', style: 'warn' }],
    periods: ['Almoço'],
  },
  {
    id: 7,
    complexity: 1,
    prepMin: 1,
    image: 'images/cafe.png',  // foto do café; se faltar, aparece o ícone neutro
    category: 'Bebidas',
    subtitle: 'Café',
    name: 'Café Espresso',
    description: 'Espresso Delta de lote superior. Podes oferecer um a um colega na aba Mais.',
    allergens: [], // Provisório: confirmar ingredientes e contaminação cruzada com o bar.
    price: 0.80,
    priceLabel: 'Preço Bar',
    meta: '~1 min',
    badges: [{ text: 'Delta Cafés' }],
    periods: ['Almoço', 'Jantar', 'Bar'],
  },
];
const DEFAULT_ITEMS = new Map(ITEMS.map((item) => [String(item.id), item]));

/* Preferências alimentares de cada produto: alimentam os interruptores do ecrã "Mais". */
const DIETARY = {
  1: [],                                               // tosta com fiambre
  2: [],                                               // croissant com fiambre
  3: ['vegetarian'],                                   // donut
  4: ['vegetarian', 'glutenFree', 'lactoseFree'],       // sumo de laranja
  5: ['vegetarian', 'glutenFree', 'lactoseFree'],       // água com aroma
  6: ['vegetarian'],                                   // café + pastel de nata
  7: ['vegetarian', 'glutenFree', 'lactoseFree'],       // espresso
};
ITEMS.forEach((item) => { item.dietary = DIETARY[item.id] || []; });

const TOPUP_AMOUNTS = [5, 10, 20, 50];

/* As fotos estão em images/ na raiz do projeto. A app do terminal vive em terminal/,
   por isso o <html> dela tem data-base="../" para os caminhos continuarem a funcionar. */
const ASSET_BASE = document.documentElement.dataset.base || '';

/** Foto do produto: a foto da BD (`photo`) manda; `image` é só o fallback local. */
function imageUrl(item) {
  const src = String(item?.photo || item?.image || '').trim();
  if (!src) return '';
  if (src.startsWith('/api/product-images/')) {
    const apiBase = (window.BREAKPLUS_CONFIG || {}).apiUrl || `${location.protocol}//${location.hostname}:3000`;
    return apiBase + src;
  }
  // URLs completas, caminhos absolutos e data URIs não levam a pasta de assets.
  if (/^(?:[a-z]+:)?\/\//i.test(src) || src.startsWith('/') || src.startsWith('data:')) return src;
  return ASSET_BASE + src;
}
