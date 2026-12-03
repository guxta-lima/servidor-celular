// Escolhe a versão dos scripts: navegadores atuais usam os arquivos normais; navegadores antigos
// (ex.: o WebView do Android 7 no app do A5, Chrome 64) usam a cópia ".legado", gerada por painel/bin/gerar-legado.sh.
(function () {
  var novo = typeof String.prototype.replaceAll === 'function';
  if (!novo) document.documentElement.className += ' legado';
  ['app', 'extras', 'extras2', 'extras3', 'extras4', 'extras5', 'extras6', 'extras7', 'extras8'].forEach(function (n) {
    var s = document.createElement('script');
    s.src = n + (novo ? '' : '.legado') + '.js?v=36';
    s.async = false;
    document.body.appendChild(s);
  });
})();
