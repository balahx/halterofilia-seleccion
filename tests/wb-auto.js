/* 4.23.0: la encuesta de bienestar es obligatoria antes de cada sesión. Las pruebas de OTRAS funciones la responden solas
   con este guion (todas las respuestas en 4, acepta el aviso la primera vez y toca «Comenzar sesión"), así siguen probando
   lo suyo. La encuesta misma se prueba en wellness-e2e.js (sin este guion).
   Uso: const wbAuto = require('./wb-auto.js'); await wbAuto(ctx);   (ctx = contexto o página de Playwright, antes de navegar) */
module.exports = function wbAuto(target) {
  return target.addInitScript(() => {
    setInterval(() => {
      const d = document.querySelector('#dlg[open]');
      if (!d || !d.querySelector('.wbq')) return;
      const ok = d.querySelector('[data-f="wbok"]'); if (ok && !ok.checked) ok.click();
      d.querySelectorAll('.wbq').forEach(q => { const r = q.querySelector('input[value="4"]'); if (r && !r.checked) r.click(); });
      const go = d.querySelector('[data-act="wb-go"]'); if (go && !go.disabled) go.click();
    }, 40);
  });
};
