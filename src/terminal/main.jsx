/* Arranque do terminal: login de funcionária → estado do bar → App. */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AuthGate } from '../common/AuthGate.jsx';
import { App } from './App.jsx';
import { Store, session } from './store.js';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AuthGate session={session} onEnter={() => Store.start()}
      intro="Terminal do bar · usa a tua conta de funcionária." pinIntro="Introduz o teu PIN.">
      {(user) => <App user={user} />}
    </AuthGate>
  </StrictMode>,
);
