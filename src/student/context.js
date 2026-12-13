/* O que os ecrãs e painéis partilham: estado do App.jsx e as ações do aluno. */
import { createContext, useContext } from 'react';

export const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);
