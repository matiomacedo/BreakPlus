/* Preferências guardadas no dispositivo. A chave inclui o id da conta: trocar de
   aluno no mesmo telemóvel não herda as escolhas do anterior. */
const DEFAULT_PREFS = { vegetarian: false, glutenFree: false, lactoseFree: false, notifications: true };

const keyOf = (user) => `bp_prefs_student_${encodeURIComponent(String(user.id || user.email || user.name))}`;

export function loadPrefs(user) {
  const prefs = { ...DEFAULT_PREFS };
  try {
    const saved = JSON.parse(localStorage.getItem(keyOf(user)) || '{}');
    for (const key of Object.keys(DEFAULT_PREFS)) {
      if (typeof saved[key] === 'boolean') prefs[key] = saved[key];
    }
  } catch { /* localStorage indisponível: usa os valores por omissão */ }
  return prefs;
}

export function savePrefs(user, prefs) {
  try { localStorage.setItem(keyOf(user), JSON.stringify(prefs)); } catch { /* sem armazenamento */ }
}
