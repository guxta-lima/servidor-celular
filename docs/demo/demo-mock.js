// Demonstração do painel no GitHub Pages: responde às chamadas da API com dados fictícios (demo-dados.js).
// Nada é enviado a lugar nenhum; ações (salvar, excluir, reiniciar…) só mostram um aviso.
(function () {
  const D = window.DEMO || {};
  const t0 = Date.now();
  const ondas = (n, base, amp) => Math.max(1, Math.min(99, Math.round(base + amp * Math.sin((Date.now() - t0) / 9000 + n) + (Math.random() - 0.5) * amp)));
  function status() {
    const s = JSON.parse(JSON.stringify(D.status));
    s.cpu = ondas(1, 18, 12); s.uptime = Math.round(9940 + (Date.now() - t0) / 1000);
    s.mem.livre = Math.round(s.mem.total * (0.38 + 0.05 * Math.sin((Date.now() - t0) / 15000)));
    s.alertas = 2; s.dominio = 'painel.meuservidor.com.br'; s.nome = 'meu-servidor';
    return s;
  }
  const respostaGet = a => {
    if (a === 'status') return status();
    if (a === 'login') return { ok: true, user: 'root', papel: 'admin', csrf: 'demo', senha_fraca: false };
    return D[a] || { ok: true };
  };
  const ACOES = { comp_criar: () => ({ ok: true, url: 'https://painel.meuservidor.com.br/c/DemoDemoDemoDemoDemo12/', pagina: 'https://painel.meuservidor.com.br/compartilhado.html?t=DemoDemoDemoDemoDemo12' }),
                  mestre_salvar: () => ({ ok: true, msg: 'Demonstração: login mestre cadastrado em 2 de 2 sistemas.', resultados: { 'api-spring': { ok: true }, loja: { ok: true } } }),
                  mestre_aplicar: () => ({ ok: true, resultados: { 'api-spring': { ok: true, msg: 'Demonstração: login mestre atualizado.' } } }),
                  pub_salvar: () => ({ ok: true, url: 'https://painel.meuservidor.com.br/exemplo/' }),
                  acesso_testar: () => ({ ok: true, dns: 'painel.meuservidor.com.br aponta para 203.0.113.10', vps: 'a VPS 203.0.113.10 responde na porta 2222 ✔', estado: D.status.acesso }),
                  alertas_seguranca: () => D.alertas_seguranca, alertas_lidos: () => ({ ok: true }), alertas_vigiar: () => ({ ok: true, abertos: 1, novos: [] }) };
  const fetchReal = window.fetch.bind(window);
  window.fetch = async function (url, opt = {}) {
    const u = String(url);
    if (!u.startsWith('api?')) return fetchReal(url, opt);
    const p = new URLSearchParams(u.slice(4)), a = p.get('a') || '';
    await new Promise(r => setTimeout(r, 120 + Math.random() * 180));   // parece rede de verdade
    let j;
    if ((opt.method || 'GET') === 'GET') j = respostaGet(a);
    else if (ACOES[a]) j = ACOES[a]();
    else j = { ok: true, msg: 'Demonstração: nada foi alterado (no servidor de verdade, esta ação funcionaria).' };
    return new Response(JSON.stringify(j), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  // faixa avisando que é demonstração
  addEventListener('DOMContentLoaded', () => {
    const b = document.createElement('div');
    b.className = 'demo-faixa';
    b.innerHTML = '🧪 <b>Demonstração</b> — dados fictícios, nada é salvo. <a href="https://github.com/guxta-lima/servidor-celular" target="_blank" rel="noopener">ver o projeto ↗</a>';
    document.body.prepend(b);
  });
})();
