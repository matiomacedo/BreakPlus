/* Blocos reutilizados pelos vários ecrãs da app dos alunos. */
import { useLayoutEffect, useRef } from 'react';
import { ALLERGENS } from '../../shared/data.js';
import { plural } from '../../shared/util.js';
import { Photo } from '../common/ui.jsx';

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Número que desliza do valor anterior para o novo (saldos). */
export function Tween({ value, format, duration = 700, ...props }) {
  const el = useRef(null);
  const shown = useRef(value);
  useLayoutEffect(() => {
    const from = shown.current;
    shown.current = value;
    if (from === value || reducedMotion()) { el.current.textContent = format(value); return undefined; }
    const start = performance.now();
    let frame = 0;
    const step = (now) => {
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      el.current.textContent = format(from + (value - from) * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    step(start);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <span ref={el} {...props} />;
}

export const Chip = ({ on, children, ...props }) => (
  <button type="button" className={`chip ${on ? 'on' : ''}`} aria-pressed={on} {...props}>{children}</button>
);

export const Badges = ({ badges }) => (
  <div className="bd">
    {badges.map((badge, i) => <span key={i} className={`b ${badge.style || ''}`}>{badge.text}</span>)}
  </div>
);

/** Inicial do nome com a fotografia por cima. Aceita um URL/path completo ou só o nome em ProfilePictureUser/. */
export function Avatar({ name, avatar }) {
  let src = String(avatar || '').trim();
  if (src && !/^(?:(?:[a-z]+:)?\/\/|\/|data:)/i.test(src)) src = `/ProfilePictureUser/${src}`;
  return <span className="av" aria-hidden="true">{(name || '?')[0]}<Photo key={src} src={src} /></span>;
}

export function Allergens({ item, compact = false }) {
  // Falta de informação nunca pode parecer "sem alergénios".
  if (!Array.isArray(item.allergens)) return <p className="allergen-note">Informação de alergénios indisponível</p>;

  const entries = item.allergens.map((id) => ALLERGENS.find((a) => a.id === id)).filter(Boolean);
  if (!entries.length) return <p className="allergen-note">Sem alergénios registados</p>;

  if (compact) {
    return (
      <p className="allergen-note">
        <b>Contém:</b>
        {entries.map((a, i) => <span key={a.id}>{i ? ' · ' : ' '}<span aria-hidden="true">{a.icon}</span> {a.name}</span>)}
      </p>
    );
  }
  return (
    <div className="allergen-list">
      <div className="cl">Alergénios</div>
      <ul>{entries.map((a) => <li key={a.id}><span aria-hidden="true">{a.icon}</span> {a.name}</li>)}</ul>
    </div>
  );
}

export function RatingSummary({ item }) {
  const count = Number(item.ratingCount) || 0;
  const average = (Number(item.ratingAverage) || 0).toFixed(1);
  if (!count) return <p className="rating-summary muted">Ainda sem avaliações</p>;
  return (
    <p className="rating-summary" aria-label={`${average} em 5, ${count} avaliações`}>
      <span aria-hidden="true">★</span> {average} · {plural(count, 'avaliação', 'avaliações')}
    </p>
  );
}
