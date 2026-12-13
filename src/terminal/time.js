/* Textos de tempo do terminal. */
import { pad } from '../../shared/util.js';

export const minutesSince = (ts) => Math.floor((Date.now() - ts) / 60000);

export const lisbonClock = (ms) => new Intl.DateTimeFormat('pt-PT', {
  timeZone: 'Europe/Lisbon', hour: '2-digit', minute: '2-digit',
}).format(new Date(ms));

/** Dia de Lisboa ("2026-12-13"), independentemente do fuso do computador do balcão. */
export const lisbonToday = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());

export function sinceText(ts) {
  const m = minutesSince(ts);
  if (m < 1) return 'Agora';
  if (m < 60) return `Há ${m} min`;
  const h = Math.floor(m / 60);
  return h < 24 ? `Há ${h} h` : `Há ${Math.floor(h / 24)} d`;
}

export function untilText(date) {
  const m = Math.round((date - Date.now()) / 60000);
  if (m < 0) return `Em atraso ${-m} min`;
  if (m < 1) return 'Agora';
  if (m < 60) return `Daqui a ${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return `Daqui a ${h} h${r ? ` ${r} min` : ''}`;
}

export const fmtDuration = (seconds) => `${Math.floor(seconds / 60)}m ${pad(Math.round(seconds % 60))}s`;
