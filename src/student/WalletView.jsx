/* Separador Saldo: saldo, carregamento e movimentos. */
import { useState } from 'react';
import { TOPUP_AMOUNTS } from '../../shared/data.js';
import { eur } from '../../shared/util.js';
import { Chip, Tween } from './components.jsx';
import { useApp } from './context.js';
import { balance, db } from './logic.js';

export function WalletView() {
  const { topup } = useApp();
  const [amount, setAmount] = useState(10);
  const { transactions } = db().wallet;
  const [initialCount] = useState(transactions.length);      // os que chegarem depois entram destacados

  return (
    <section className="view" id="view-wallet">
      <h1 className="view-title">Saldo</h1>
      <div className="body">
        <div className="bigbal">
          <span className="bigbal-tag">SAS - IPVC</span>
          <small>Saldo disponível</small>
          <b><Tween id="wallet-balance" value={balance()} format={eur} duration={800} /></b>
        </div>

        <div className="cl sec">Carregar saldo</div>
        <div className="chips">
          {TOPUP_AMOUNTS.map((v) => <Chip key={v} on={v === amount} onClick={() => setAmount(v)}>{eur(v)}</Chip>)}
        </div>
        <button className="cta cta-full cta-spaced" id="topup-btn" onClick={() => topup(amount)}>Carregar {eur(amount)}</button>

        <div className="cl sec">Movimentos</div>
        {transactions.length
          ? transactions.map((t, i) => {
            const position = transactions.length - i;        // o mais recente vem primeiro
            return (
              <div key={position} className={`rw ${position > initialCount ? 'row-new' : ''}`}>
                <div><b>{t.label}</b><small>{t.when}</small></div>
                <b className={t.value > 0 ? 'pos' : ''}>{t.value > 0 ? '+' : '−'}{eur(Math.abs(t.value))}</b>
              </div>
            );
          })
          : <div className="card empty-inline">Ainda não há movimentos. Carrega saldo para começares a pedir no bar.</div>}
      </div>
    </section>
  );
}
