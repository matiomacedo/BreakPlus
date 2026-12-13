/* Resumo do dia: painel só de leitura. A fila continua a atualizar por trás. */
import { useEffect, useState } from 'react';
import { eur, findItem, pad, plural } from '../../shared/util.js';
import { useEscape } from '../common/hooks.js';
import { Store } from './store.js';
import { fmtDuration, lisbonToday } from './time.js';

const Metric = ({ label, value, note }) => (
  <div className="summary-metric"><span>{label}</span><b>{value}</b><small>{note}</small></div>
);

function Report({ data: d }) {
  const maxOrders = Math.max(1, ...d.byHour.map((h) => h.orders));
  return (
    <>
      <div className="summary-metrics">
        <Metric label="Pedidos" value={d.orders} note="criados neste dia" />
        <Metric label="Faturação" value={eur(d.revenue)} note="cancelados não faturam" />
        <Metric label="Cancelados" value={d.cancelled} note="reembolsados no balcão" />
        <Metric label="Prep. média" value={d.avgPrepSec == null ? '–' : fmtDuration(d.avgPrepSec)} note="da fila à senha pronta" />
        <Metric label="Reservas por levantar" value={d.pendingReservations} note={`${eur(d.pendingReservationsValue)} já pagos`} />
      </div>
      <div className="summary-grid">
        <section className="summary-block">
          <h3>Produtos mais vendidos</h3>
          <div className="summary-list">
            {d.products.length
              ? d.products.map((p) => <div key={p.id} className="summary-row"><span>{findItem(p.id).name}</span><b>{p.qty} un.</b></div>)
              : <p className="summary-note">Sem vendas neste dia.</p>}
          </div>
          <p className="summary-note">Unidades de pedidos não cancelados.</p>
        </section>
        <section className="summary-block">
          <h3>Pedidos por hora</h3>
          <div className="chart" role="img" aria-label="Pedidos por hora">
            {d.byHour.map((h) => (
              <div key={h.hour} className="chart-col" title={`${pad(h.hour)}h · ${plural(h.orders, 'pedido', 'pedidos')} · ${eur(h.revenue)}`}>
                <div className="chart-bar" style={{ height: h.orders ? Math.round(10 + (h.orders / maxOrders) * 130) : 3 }} />
                <span className="chart-hour">{h.hour % 3 === 0 ? pad(h.hour) : ''}</span>
              </div>
            ))}
          </div>
          <p className="summary-note">Horas de Lisboa. A barra mostra o nº de pedidos; o título mostra a faturação da hora.</p>
        </section>
      </div>
    </>
  );
}

export function Summary({ onClose }) {
  const today = lisbonToday();
  const [day, setDay] = useState(today);
  const [result, setResult] = useState(null);       // null = a calcular
  const [show, setShow] = useState(false);          // a classe entra depois de montar, para haver transição
  useEscape(onClose);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setShow(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    let current = true;                             // ignora a resposta de um dia que já não está escolhido
    Store.summary(day).then((r) => { if (current) setResult(r); });
    return () => { current = false; };
  }, [day]);

  // O max do input não impede um valor escrito à mão.
  const pickDay = (value) => setDay(!value || value > today ? today : value);

  return (
    <div className={`summary ${show ? 'show' : ''}`} id="summary" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="summary-sheet" role="dialog" aria-modal="true" aria-labelledby="summary-title">
        <header className="summary-head">
          <div>
            <span className="cl">Fecho do turno</span>
            <h2 id="summary-title">Resumo do dia</h2>
          </div>
          <div className="summary-tools">
            <label className="summary-date"><span>Dia</span><input type="date" id="summary-day" max={today} value={day} onChange={(event) => pickDay(event.target.value)} /></label>
            <button className="btn soft" onClick={onClose}>Fechar</button>
          </div>
        </header>
        <div className="summary-body" id="summary-body" aria-live="polite">
          {!result ? <p className="summary-empty">A calcular o resumo…</p>
            : result.ok === false ? (
              <div className="summary-empty">
                <b>Sem ligação ao servidor</b>
                <span>Não foi possível calcular o resumo. Tenta outra vez.</span>
              </div>
            ) : <Report data={result} />}
        </div>
      </div>
    </div>
  );
}
