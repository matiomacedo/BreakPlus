/* Stock e produtos: quantidades, esgotar/reativar, criar, editar e desativar. */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ALLERGENS, CATEGORIES, PERIODS } from '../../shared/data.js';
import { allItems, eur, guarded, imageUrl, plural } from '../../shared/util.js';
import { useBodyClass, useEscape } from '../common/hooks.js';
import { Icon, Photo } from '../common/ui.jsx';
import { Head } from './components.jsx';
import { useTerminal } from './context.js';
import { Store } from './store.js';

const LOW_STOCK = 5;                                             // "pouco stock" até esta quantidade

function stockState(qty) {
  if (qty === 0) return { key: 'out', label: 'Esgotado' };
  if (qty <= LOW_STOCK) return { key: 'low', label: `Pouco stock (≤ ${LOW_STOCK})` };
  return { key: 'ok', label: 'Em stock' };
}

const stockOf = (item) => Store.get().stock[item.id] ?? 0;

function shorten(text, max = 110) {
  const chars = Array.from(text);
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : text;
}

function StockCard({ item, onEdit }) {
  const { toast, failed } = useTerminal();
  const qty = stockOf(item);
  const state = stockState(qty);
  const inactive = item.active === false;
  const src = imageUrl(item);

  const adjust = guarded(() => `stock:${item.id}`, async (delta) => { failed(await Store.adjustStock(item.id, delta)); });
  const toggle = guarded(() => `stock:${item.id}`, async () => {
    const out = qty > 0;
    if (failed(await Store.setStock(item.id, out ? 0 : 10))) return;
    toast(out ? 'Produto esgotado' : 'Produto reativado (+10)',
      out ? `${item.name} já não aparece como disponível na app.` : `${item.name} está outra vez disponível na app.`);
  });
  const setActive = guarded(() => `product-active:${item.id}`, async (active) => {
    if (failed(await Store.setProductActive(item.id, active))) return;
    toast(active ? 'Produto ativado' : 'Produto desativado');
  });

  return (
    <article className={`stock stock-product ${inactive ? 'is-inactive' : ''}`} data-id={item.id} data-state={state.key}>
      <div className="stock-head">
        <div className="thumb">
          <span className="thumb-fallback"><Icon name="utensils" /></span>
          <Photo key={src} src={src} />
        </div>
        <div className="stock-name"><b>{item.name}</b><small>{item.subtitle || item.category}</small></div>
        <div className="stock-badges">
          <span className={`pill state st-${state.key}`}>{state.label}</span>
          {inactive && <span className="pill st-out">Desativado</span>}
        </div>
      </div>
      <div className="stock-meta-line">{inactive ? 'Fora do menu dos alunos.' : shorten(item.description)}</div>
      <div className="stock-meta price-line">{eur(item.price)}{item.category && ` · ${item.category}`}</div>
      <div className="stepper">
        <button className="step" aria-label="Menos uma unidade" onClick={() => adjust(-1)}><Icon name="minus" /></button>
        <div className="qty"><b>{qty}</b><small>unidades</small></div>
        <button className="step plus" aria-label="Mais uma unidade" onClick={() => adjust(1)}><Icon name="plus" /></button>
      </div>
      <button className={`btn wide ${qty === 0 ? 'ready' : 'soft'}`} onClick={toggle}>
        {qty === 0 ? <><Icon name="check-circle" />Reativar (+10)</> : <><Icon name="ban" />Marcar como esgotado</>}
      </button>
      <div className="stock-actions-row">
        <button className="btn soft" onClick={() => onEdit(item)}>Editar</button>
        <button className={`btn ${inactive ? 'soft' : 'soft-danger'}`} onClick={() => setActive(inactive)}>{inactive ? 'Ativar no menu' : 'Desativar'}</button>
      </div>
    </article>
  );
}

const Checks = ({ name, className = '', options, selected = [] }) => (
  <div className={`product-checks ${className}`}>
    {options.map(([value, label]) => (
      <label key={value}><input type="checkbox" name={name} value={value} defaultChecked={selected.includes(value)} />{label}</label>
    ))}
  </div>
);

/** Criar (product = null) ou editar um produto. */
function ProductForm({ product, onClose }) {
  const { toast, failed } = useTerminal();
  const nameField = useRef(null);
  useEffect(() => nameField.current.focus(), []);
  useEscape(onClose);

  const products = Store.get().products;
  const categories = [...new Set([...CATEGORIES.filter((c) => c !== 'Todos'), ...products.map((p) => p.category).filter(Boolean)])];
  const photos = [...new Map(products.filter((p) => p.photo).map((p) => [p.photo, p])).values()];
  const periods = PERIODS.filter((period) => !['Todos', 'Destaques'].includes(period));

  const save = guarded(() => `product-save:${product?.itemId}`, async (form) => {
    const payload = {
      ...Object.fromEntries(['name', 'price', 'category', 'photo', 'description'].map((field) => [field, form.get(field)])),
      periods: form.getAll('periods'),
      allergens: form.getAll('allergens'),
    };
    const file = form.get('photoFile');
    if (file.size) {
      const uploaded = await Store.uploadProductPhoto(file);
      if (failed(uploaded)) return;
      payload.photo = uploaded.photo;
    }
    if (failed(product ? await Store.updateProduct(product.itemId, payload) : await Store.createProduct(payload))) return;
    onClose();
    toast(product ? 'Produto atualizado' : 'Produto criado', `${payload.name} já está no menu dos alunos.`);
  });

  return (
    <div className="modal show" id="product-modal" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="modal-card product-modal-card" role="dialog" aria-modal="true" aria-labelledby="product-form-title">
        <div className="product-form-title">
          <h2 id="product-form-title">{product ? 'Editar produto' : 'Novo produto'}</h2>
          <button className="btn ghost" type="button" onClick={onClose}>Fechar</button>
        </div>
        <form id="product-form" className="product-form" onSubmit={(event) => { event.preventDefault(); save(new FormData(event.currentTarget)); }}>
          <label>Nome<input ref={nameField} name="name" required maxLength={100} autoComplete="off" defaultValue={product?.name} /></label>
          <label>Preço (€)<input name="price" required type="number" min="0.01" step="0.01" defaultValue={product?.price.toFixed(2)} /></label>
          <label>Categoria
            <select name="category" defaultValue={product?.category}>
              <option value="">Sem categoria</option>
              {categories.map((category) => <option key={category}>{category}</option>)}
            </select>
          </label>
          <label>Foto
            <select name="photo" defaultValue={product?.photo}>
              <option value="">Sem foto</option>
              {photos.map((p) => <option key={p.photo} value={p.photo}>{p.name}</option>)}
            </select>
          </label>
          <label className="product-form-wide">Enviar nova foto<input name="photoFile" type="file" accept="image/jpeg,image/png,image/webp" /><small>JPG, PNG ou WebP, até 5 MB.</small></label>
          <label className="product-form-wide">Descrição<textarea name="description" maxLength={1000} rows={3} defaultValue={product?.description} /></label>
          <fieldset className="product-form-wide"><legend>Períodos</legend>
            <Checks name="periods" options={periods.map((period) => [period, period])} selected={product?.periods} />
          </fieldset>
          <fieldset className="product-form-wide"><legend>Alergénios</legend>
            <Checks name="allergens" className="allergens" options={ALLERGENS.map((a) => [a.id, `${a.icon} ${a.name}`])} selected={product?.allergens} />
          </fieldset>
          <div className="product-form-actions product-form-wide">
            <button type="button" className="btn ghost" onClick={onClose}>Cancelar</button>
            <button type="submit" className="btn primary">Guardar produto</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function StockView() {
  useBodyClass('view-stock-active', true);          // mostra o botão flutuante
  const [editing, setEditing] = useState(null);     // null | { product } (product = null: novo)
  const items = allItems();
  const count = (key) => items.filter((item) => stockState(stockOf(item)).key === key).length;
  const low = count('low'), out = count('out');

  return (
    <>
      <section className="view enter" id="view-stock">
        <Head icon="package" title="Stock do balcão">
          <div className="legend">
            <span><i className="dot s-ready" />{plural(count('ok'), 'disponível', 'disponíveis')}</span>
            {low > 0 && <span><i className="dot s-received" />{low} com pouco stock</span>}
            <span><i className="dot st-out" />{plural(out, 'esgotado', 'esgotados')}</span>
          </div>
        </Head>
        <div className="stock-grid">
          {items.map((item) => <StockCard key={item.id} item={item} onEdit={(product) => setEditing({ product })} />)}
        </div>
      </section>

      {/* No <body>: dentro do <main> ficavam por baixo da barra de topo. */}
      {createPortal(
        <>
          <button className="fab-add-product" id="fab-add-product" type="button" title="Criar novo produto" aria-label="Criar novo produto"
            onClick={() => setEditing({ product: null })}><Icon name="plus" /></button>
          {editing && <ProductForm product={editing.product} onClose={() => setEditing(null)} />}
        </>,
        document.body,
      )}
    </>
  );
}
