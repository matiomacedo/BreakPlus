/* Hooks usados pelas duas apps. */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

/** Estado do servidor (shared/api.js). O componente redesenha sempre que a store muda. */
export function useStore(store) {
  useSyncExternalStore(store.subscribe, store.version);
  return store.get();
}

/** Redesenha de `ms` em `ms`: relógio, "Há 3 min", aberto/fechado. */
export function useTick(ms) {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), ms);
    return () => clearInterval(timer);
  }, [ms]);
}

/** Classe no <body> enquanto `on` for verdadeiro. */
export function useBodyClass(name, on) {
  useEffect(() => {
    document.body.classList.toggle(name, on);
    return () => document.body.classList.remove(name);
  }, [name, on]);
}

/** Chama `onEscape` quando se carrega em Esc. O listener é sempre o mesmo: se fosse trocado a cada
    desenho, a reação de um componente ao Esc podia tirar o listener de outro antes de este ser chamado. */
export function useEscape(onEscape) {
  const latest = useRef(onEscape);
  useEffect(() => { latest.current = onEscape; });
  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') latest.current(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}
