/* Lê shared/data.js (o mesmo ficheiro que o browser usa) para o servidor não ter cópias das regras. */
const fs = require('fs'), path = require('path'), vm = require('vm');

function loadSharedData() {
  const src = fs.readFileSync(path.resolve(__dirname, '..', process.env.DATA_JS || '../shared/data.js'), 'utf8')
    .replace(/^export /gm, '');                // é um módulo ES (o frontend importa-o); aqui corre como script
  return vm.runInNewContext(src + '\n;({ ITEMS: typeof ITEMS!=="undefined"?ITEMS:[], RESERVATION, BAR, PERIODS, GIFT: typeof GIFT!=="undefined"?GIFT:null })', {});
}

module.exports = { loadSharedData };
