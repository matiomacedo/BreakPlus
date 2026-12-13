/* Separador Mais: perfil, café oferecido, preferências, notificações e conta. */
import { useEffect, useState } from 'react';
import { eur } from '../../shared/util.js';
import { Icon } from '../common/ui.jsx';
import { Avatar } from './components.jsx';
import { useApp } from './context.js';
import { giftPrice, giftStatusText, receivedGifts, sentGifts } from './logic.js';
import { Notifications } from './notifications.js';
import { PWA } from './pwa.js';
import { logout } from './store.js';

/** Quantas ofertas aparecem antes de "Ver todas" (uma lista longa não empurra o resto do ecrã). */
const GIFT_PREVIEW = 3;

function GiftSection({ title, gifts, children }) {
  const [expanded, setExpanded] = useState(false);
  if (!gifts.length) return null;
  return (
    <>
      <div className="cl sec">{title}</div>
      <div className="stack">
        {(expanded ? gifts : gifts.slice(0, GIFT_PREVIEW)).map(children)}
        {gifts.length > GIFT_PREVIEW && (
          <button className="ghost cta-full" onClick={() => setExpanded(!expanded)}>
            {expanded ? 'Ver menos' : `Ver todas (${gifts.length})`}
          </button>
        )}
      </div>
    </>
  );
}

function Switch({ name, label, hint }) {
  const { prefs, togglePref } = useApp();
  const on = prefs[name];
  return (
    <div className="mrow">
      <div><b>{label}</b>{hint && <small>{hint}</small>}</div>
      <button className={`sw ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} data-key={name} onClick={() => togglePref(name)} />
    </div>
  );
}

/** O browser pode passar a permitir (ou deixar de permitir) instalar a app a qualquer momento. */
function useCanInstall() {
  const [canInstall, setCanInstall] = useState(PWA.canInstall());
  useEffect(() => {
    const update = () => setCanInstall(PWA.canInstall());
    document.addEventListener('pwa-installable', update);
    return () => document.removeEventListener('pwa-installable', update);
  }, []);
  return canInstall;
}

export function MoreView() {
  const { user, prefs, openSheet, openGift, install } = useApp();
  const canInstall = useCanInstall();
  return (
    <section className="view" id="view-more">
      <h1 className="view-title">Mais</h1>
      <div className="body">
        <div className="card prof">
          <Avatar name={user.name} avatar={user.avatar} />
          <div><b>{user.name}</b><small>{user.roleLabel} · IPVC ESTG</small></div>
        </div>

        <div className="cl sec">Café para um colega</div>
        <div className="card">
          <button className="mrow gift-promo" onClick={openGift}>
            <span className="mrow-ic"><Icon name="gift" /></span>
            <div><b>Oferecer um café</b><small>Pagas {eur(giftPrice())} e um colega levanta quando quiser</small></div>
          </button>
        </div>

        <GiftSection title="Cafés que te ofereceram" gifts={receivedGifts()}>
          {(g) => (
            <div key={g.id} className="card gift-card">
              <div className="row">
                <div>
                  <div className="cl">Recebido · {g.when}</div>
                  <h3>Café oferecido por {g.fromName || 'um colega'}</h3>
                  {g.message && <p className="gift-note">“{g.message}”</p>}
                </div>
                <span className="b v">Por levantar</span>
              </div>
              <button className="cta cta-full cta-spaced" onClick={() => openSheet('claim', { gift: g })}>Levantar café agora</button>
            </div>
          )}
        </GiftSection>

        <GiftSection title="Cafés que ofereceste" gifts={sentGifts()}>
          {(g) => (
            <div key={g.id} className="card gift-card">
              <div className="mrow">
                <div><b>Para {g.toName || g.toEmail}</b><small>{g.when}{g.message && ` · “${g.message}”`}</small></div>
                <span className={`b ${g.status === 'pending' ? '' : 'v'}`}>{giftStatusText(g)}</span>
              </div>
            </div>
          )}
        </GiftSection>

        <div className="cl sec">Preferências alimentares</div>
        <div className="card">
          <Switch name="vegetarian" label="Vegetariano" />
          <Switch name="glutenFree" label="Sem glúten" />
          <Switch name="lactoseFree" label="Sem lactose" />
        </div>

        <div className="cl sec">Notificações</div>
        <div className="card">
          <Switch name="notifications" label="Aviso de pedido pronto" hint={Notifications.statusHint(prefs.notifications)} />
        </div>

        {canInstall && (
          <>
            <div className="cl sec">Aplicação</div>
            <div className="card">
              <button className="mrow" onClick={install}>
                <div><b>Instalar no ecrã principal</b><small>Abre em ecrã completo, como uma app</small></div>
              </button>
            </div>
          </>
        )}
        <p className="desc desc-flush">No iPhone/iPad: Partilhar → Adicionar ao ecrã principal.</p>

        <div className="cl sec">Conta</div>
        <div className="card">
          <div className="mrow"><div><b>Sobre o Break+</b><small>Versão 1.0</small></div></div>
          <button className="mrow" onClick={logout}><div><b>Terminar sessão</b></div></button>
        </div>
      </div>
    </section>
  );
}
