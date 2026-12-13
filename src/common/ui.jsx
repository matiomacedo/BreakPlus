/* Pequenos componentes usados pelas duas apps. */
import { useState } from 'react';

/** Ícone do sprite SVG que está no HTML de cada app (<symbol id="i-nome">). */
export const Icon = ({ name, className = '' }) => (
  <svg className={`ic ${className}`} aria-hidden="true"><use href={`#i-${name}`} /></svg>
);

/** Imagem que aparece com fade ao carregar e sai se falhar (fica o fallback que está por baixo). */
export function Photo({ src, alt = '' }) {
  const [status, setStatus] = useState('');
  if (!src || status === 'failed') return null;
  return (
    <img src={src} alt={alt} loading="lazy" decoding="async" className={status}
      onLoad={() => setStatus('loaded')} onError={() => setStatus('failed')} />
  );
}

export const Logo = () => (
  <picture>
    <source srcSet="/images/logo-break-estg-dark.png" media="(prefers-color-scheme: dark)" />
    <img className="logo" src="/images/logo-break-estg.png" alt="Break+ ESTG" width="119" height="41" />
  </picture>
);
