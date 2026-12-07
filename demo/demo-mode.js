// FacilITy — DEMO PUBBLICA (GitHub Pages): non c'è il server. Le pagine leggono le risposte registrate dalla vista
// pubblica di un FacilITy di esempio (demo/api.json); ogni comando del Boss risponde che nella demo si guarda soltanto.
(() => {
  const SOLO_GUARDARE = 'Questa è una demo: qui si guarda soltanto. Nella versione vera questi comandi li usa il Boss.';
  const realFetch = window.fetch.bind(window);
  let table;
  const load = () => (table ??= realFetch('/demo/api.json').then(r => r.json()).catch(() => ({})));
  const reply = (status, body) => new Response(typeof body === 'string' ? body : JSON.stringify(body),
    { status, headers: { 'Content-Type': typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8' } });

  window.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? String(input) : input.url, location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return realFetch(input, init);
    const method = String(init.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') return reply(403, { error: SOLO_GUARDARE });
    const t = await load(), hit = t[`GET ${url.pathname}${url.search}`] ?? t[`GET ${url.pathname}`];
    // come la vista pubblica vera: ciò che non è pubblico chiede l'accesso del Boss
    return hit ? reply(hit.status, hit.body) : reply(401, { error: 'Autenticazione Boss richiesta' });
  };

  // niente service worker: la demo resta sempre aggiornata e non riempie la cache del visitatore
  try { if (navigator.serviceWorker) Object.defineProperty(navigator.serviceWorker, 'register', { value: () => Promise.resolve({ unregister: async () => true }) }); } catch { }

  const ribbon = () => {
    if (document.querySelector('.demo-ribbon')) return;
    const box = document.createElement('aside');
    box.className = 'demo-ribbon'; box.setAttribute('role', 'note');
    box.innerHTML = '<b>Demo</b><span class="demo-long">Un’azienda di esempio da visitare: campus, reparti e agenti. I comandi del Boss sono spenti.</span>'
      + '<span class="demo-short">sola lettura</span>'
      + '<a href="https://github.com/katiagesuero-ship-it/katiagesuero-ship-it.github.io#readme" target="_blank" rel="noopener">Cos’è FacilITy</a>'
      + '<button type="button" aria-label="Chiudi l’avviso">✕</button>';
    box.querySelector('button').addEventListener('click', () => box.remove());
    document.body.append(box);
  };
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', ribbon) : ribbon();
})();
