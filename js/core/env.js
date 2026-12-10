/* Entorno: ¿estamos dentro de Claude o en un navegador normal (GitHub Pages, servidor local)?
   - Dentro de Claude no cambia nada: el modo local solo se activa en los hosts de esta lista (o con ?local),
     nunca porque window.claude tarde en aparecer.
   - ?claude fuerza el comportamiento de Claude (útil para comprobar ese camino en local).
   Si publicas la demo en un dominio propio, añádelo a LOCAL_HOSTS. */
(function () {
  const Cu = (window.Cu = window.Cu || {});
  const LOCAL_HOSTS = [/\.github\.io$/, /^localhost$/, /^127\.0\.0\.1$/, /^\[::1\]$/];
  const q = new URLSearchParams(location.search);
  const hostOK = location.protocol === 'file:' || LOCAL_HOSTS.some((re) => re.test(location.hostname));
  const local = !window.claude && !q.has('claude') && (hostOK || q.has('local'));
  Cu.env = { local, AI_NOTICE: 'Las funciones de IA solo están disponibles en la versión dentro de Claude' };
  if (local) {
    document.documentElement.classList.add('is-local');
    const showNote = () => { const n = document.getElementById('ai-off-note'); if (n) n.hidden = false; };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', showNote); else showNote();
  }
})();
