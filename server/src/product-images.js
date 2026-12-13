/* Fotos dos produtos em /api/product-images: as enviadas pelo terminal vêm da base de dados;
   as que fazem parte do repositório, da pasta images/. */
const express = require('express');
const path = require('path');
const { ProductImage } = require('./models');
const { wrap } = require('./http');

function productImagesRouter() {
  const r = express.Router();
  r.get('/:name', wrap(async (req, res, next) => {
    const image = await ProductImage.findOne({ name: req.params.name });
    if (!image) return next();
    // O nome é único por envio, por isso o conteúdo de um URL nunca muda.
    res.set({ 'Content-Type': image.mime, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=31536000, immutable' });
    res.send(image.data);
  }));
  r.use(express.static(path.resolve(__dirname, '../../images')));
  return r;
}

module.exports = { productImagesRouter };
