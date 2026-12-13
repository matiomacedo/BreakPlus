/* Arranque da app dos alunos: login → dados do servidor → App. */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AuthGate } from '../common/AuthGate.jsx';
import { App } from './App.jsx';
import { Store, session } from './store.js';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AuthGate session={session} onEnter={() => Store.start()}
      intro="Usa a tua conta do IPVC." pinIntro="Introduz o PIN do cartão da escola.">
      {(user) => <App user={user} />}
    </AuthGate>
  </StrictMode>,
);
