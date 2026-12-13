/* O que os ecrãs do terminal partilham: avisos, confirmação e navegação (ver App.jsx). */
import { createContext, useContext } from 'react';

export const TerminalContext = createContext(null);
export const useTerminal = () => useContext(TerminalContext);
