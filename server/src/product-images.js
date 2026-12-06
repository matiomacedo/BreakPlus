const path = require('path');

/* No desenvolvimento, as fotos ficam na pasta images da raiz do projeto.
   Em produção pode ser apontado para uma pasta persistente por variável de ambiente. */
const PRODUCT_IMAGES_DIR = process.env.PRODUCT_IMAGES_DIR || path.resolve(__dirname, '../../images');

module.exports = { PRODUCT_IMAGES_DIR };
