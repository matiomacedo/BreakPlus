/* Configuração da app dos alunos (sem segredos: pode ir para o git).
   apiUrl: endereço da API, ex.: 'https://api.bar.escola.pt'.
   Em desenvolvimento a API está no mesmo computador, na porta 3000 — qualquer
   que seja a porta/origem usada para servir as páginas (8000, 5500, IP da rede
   local, etc.). Fora da rede local usa a API publicada no Render. */
const apiHost = window.location.hostname.replace(/^\[|\]$/g, '');
const isLocal =
  apiHost === 'localhost' ||
  apiHost === '127.0.0.1' ||
  apiHost === '::1' ||
  apiHost === '0.0.0.0' ||
  apiHost.endsWith('.localhost') ||
  apiHost.endsWith('.local') ||
  /^10\./.test(apiHost) ||
  /^192\.168\./.test(apiHost) ||
  /^172\.(1[6-9]|2\d|3[01])\./.test(apiHost);

const apiHostForUrl = apiHost.includes(':') ? `[${apiHost}]` : apiHost;

window.BREAKPLUS_CONFIG = {
  apiUrl: isLocal
    ? `http://${apiHostForUrl}:3000`
    : 'https://breakplus.onrender.com',
};
