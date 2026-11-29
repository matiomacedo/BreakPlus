/* Configuração da app dos alunos (sem segredos: pode ir para o git).
   apiUrl: endereço da API, ex.: 'https://api.bar.escola.pt'.
   Vazio = o mesmo computador que serve a página, na porta 3000. */
const isLocal =
  window.location.host === 'localhost:8000' ||
  window.location.host === '127.0.0.1:8000';

window.BREAKPLUS_CONFIG = {
  apiUrl: isLocal
    ? 'http://localhost:3000'
    : 'https://breakplus.onrender.com',
};