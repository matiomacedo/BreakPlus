/* ==========================================================================
   AuthGate.jsx — só mostra a app depois do login: email + password, depois o
   PIN do cartão num keypad 0–9. Usado pela app dos alunos e pelo terminal.

   <AuthGate session={session} onEnter={carregarDados} intro="…" pinIntro="…">
     {(user) => <App user={user} />}
   </AuthGate>
   ========================================================================== */
import { useEffect, useRef, useState } from 'react';
import { Icon, Logo } from './ui.jsx';

const PIN_LENGTH = 4;
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
const NO_ACCESS = 'Esta conta não tem acesso a esta aplicação';
const OFFLINE = 'Sem ligação ao servidor';

export function AuthGate({ session, onEnter, intro, pinIntro, children }) {
  const [user, setUser] = useState(null);           // com sessão e dados carregados
  const [screen, setScreen] = useState(null);       // null | 'login' | 'pin'
  const [error, setError] = useState('');
  const [canRetry, setCanRetry] = useState(false);
  const [hello, setHello] = useState('');
  const [pin, setPin] = useState('');
  const [shakes, setShakes] = useState(0);
  const [bootMessage, setBootMessage] = useState('');
  const bootTimer = useRef(null);
  const busy = useRef(false);                       // duplo toque / Enter + toque: um só pedido
  const preToken = useRef(null);
  const authRef = useRef(null);

  /** O spinner só aparece se a resposta demorar (sem "flash" em pedidos rápidos). */
  const showBoot = (message, delay) => {
    clearTimeout(bootTimer.current);
    bootTimer.current = setTimeout(() => setBootMessage(message), delay);
  };
  const hideBoot = () => { clearTimeout(bootTimer.current); setBootMessage(''); };

  /** Corre `fn` uma vez de cada vez, com o spinner por cima se demorar. */
  const run = async (message, delay, fn) => {
    if (busy.current) return;
    busy.current = true;
    showBoot(message, delay);
    try { await fn(); } finally { busy.current = false; hideBoot(); }
  };

  async function enter(account) {
    setScreen(null);
    showBoot('A carregar os teus dados…', 350);
    await onEnter(account);
    setUser(account);
  }

  const goTo = (name, message = '') => {
    setScreen(name);
    setPin('');
    setError(message);
    setCanRetry(false);
  };

  /** Valida a sessão guardada. Rede em baixo não invalida a sessão. */
  const resume = () => run('A validar a sessão…', 350, async () => {
    const { status, data } = await session.check();
    if (data.ok && session.allowed(data.user)) {
      session.saveUser(data.user);
      return enter(data.user);
    }
    if (data.ok || (status === 401 && data.reason === 'unauthenticated')) {
      session.clear();                              // o servidor recusou mesmo a sessão
      return goTo('login', data.ok ? NO_ACCESS : '');
    }
    const cached = session.cachedUser();            // sem ligação: abre com a última conta conhecida
    if (cached && session.allowed(cached)) return enter(cached);
    goTo('login', OFFLINE);
    setCanRetry(true);
  });

  const submitLogin = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    run('A entrar…', 250, async () => {
      const r = await session.api('/api/auth/login', { email: form.get('email'), password: form.get('password') });
      if (r.ok) {
        preToken.current = r.preToken;
        setHello(r.name.split(' ')[0]);
        return goTo('pin');
      }
      setError(r.reason === 'locked' ? `Demasiadas tentativas. Tenta daqui a ${r.minutes} min`
        : r.reason === 'credentials' ? 'Email ou password incorretos' : OFFLINE);
    });
  };

  const submitPin = (value) => run('A confirmar o PIN…', 250, async () => {
    const r = await session.api('/api/auth/pin', { preToken: preToken.current, pin: value });
    if (r.ok) {
      if (!session.allowed(r.user)) return goTo('login', NO_ACCESS);
      session.setToken(r.token);
      session.saveUser(r.user);
      return enter(r.user);
    }
    if (r.reason === 'expired') return goTo('login', 'A sessão expirou. Entra outra vez');
    setPin('');
    setShakes((n) => n + 1);
    setError(r.reason === 'locked' ? `Conta bloqueada. Tenta daqui a ${r.minutes} min`
      : r.reason === 'pin' ? `PIN incorreto · ${r.attemptsLeft} tentativas` : OFFLINE);
  });

  const press = (key) => {
    if (busy.current) return;
    setError('');
    if (key === 'back') return setPin(pin.slice(0, -1));
    const next = pin + key;
    setPin(next);
    if (next.length === PIN_LENGTH) submitPin(next);
  };

  // Arranque: retoma a sessão guardada ou mostra o login.
  useEffect(() => {
    if (session.token()) resume();
    else setScreen('login');
  }, []);

  // A rede voltou: tenta sozinho.
  useEffect(() => {
    const onOnline = () => { if (session.token() && screen) resume(); };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  });

  // PIN também pelo teclado.
  useEffect(() => {
    if (screen !== 'pin') return undefined;
    const onKey = (event) => {
      if (/^\d$/.test(event.key)) press(event.key);
      else if (event.key === 'Backspace') press('back');
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  // Teclado do telemóvel: rola o campo focado para ficar acima do teclado.
  useEffect(() => {
    if (!screen) return undefined;
    const reveal = () => {
      const auth = authRef.current, field = document.activeElement;
      if (!auth || !auth.contains(field) || field.tagName !== 'INPUT') return;
      const vv = window.visualViewport;
      const top = vv ? vv.offsetTop : 0;
      const bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
      const rect = field.getBoundingClientRect();
      const margin = 16;
      if (rect.bottom > bottom - margin) auth.scrollTop += rect.bottom - (bottom - margin);
      else if (rect.top < top + margin) auth.scrollTop -= (top + margin) - rect.top;
    };
    const later = () => setTimeout(reveal, 320);    // espera o teclado abrir
    const auth = authRef.current;
    auth.addEventListener('focusin', later);
    window.visualViewport?.addEventListener('resize', reveal);
    return () => {
      auth.removeEventListener('focusin', later);
      window.visualViewport?.removeEventListener('resize', reveal);
    };
  }, [screen]);

  return (
    <>
      {user && children(user)}

      {bootMessage && (
        <div className="boot" id="boot" role="status" aria-live="polite">
          <span className="boot-spinner" aria-hidden="true" />
          <span>{bootMessage}</span>
        </div>
      )}

      {!user && screen && (
        <div className="auth" id="auth" ref={authRef}>
          <div className="auth-card">
            <Logo />

            {screen === 'login' && (
              <form className="auth-step" id="auth-s1" autoComplete="on" onSubmit={submitLogin}>
                <h1>Entrar</h1>
                <p>{intro}</p>
                <input className="auth-field" id="auth-email" name="email" type="email" placeholder="Email" aria-label="Email" autoComplete="username" required />
                <input className="auth-field" id="auth-pass" name="password" type="password" placeholder="Password" aria-label="Password" autoComplete="current-password" required />
                <button className="auth-btn" type="submit">Continuar</button>
              </form>
            )}

            {screen === 'pin' && (
              <div className="auth-step" id="auth-s2">
                <h1>Olá, {hello}</h1>
                <p>{pinIntro}</p>
                <div key={shakes} className={`pin-dots ${shakes ? 'shake' : ''}`} aria-label="PIN">
                  {Array.from({ length: PIN_LENGTH }, (_, i) => <i key={i} className={i < pin.length ? 'on' : ''} />)}
                </div>
                <div className="keypad">
                  {KEYS.map((key) => <button key={key} type="button" data-key={key} onClick={() => press(key)}>{key}</button>)}
                  <button type="button" className="spacer" tabIndex={-1} aria-hidden="true" />
                  <button type="button" data-key="0" onClick={() => press('0')}>0</button>
                  <button type="button" className="back" data-key="back" aria-label="Apagar" onClick={() => press('back')}><Icon name="backspace" /></button>
                </div>
                <button className="auth-link" type="button" onClick={() => goTo('login')}>Usar outra conta</button>
              </div>
            )}

            <div className="auth-err" id="auth-err" role="alert">{error}</div>
            {canRetry && (
              <button className="auth-link" type="button"
                onClick={() => { setCanRetry(false); setError('A tentar ligar…'); resume(); }}>
                Tentar outra vez
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
