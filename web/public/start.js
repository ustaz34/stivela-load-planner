// A browser that is too old cannot even read the program, and a line that breaks off brings only
// half of it: both would leave an empty page. This file is written so plainly that every browser
// can read it, and says what to do.
(function () {
  var words = {
    tr: 'Program açılamadı. Bağlantınızı denetleyip sayfayı yenileyin; yine olmazsa tarayıcınızı güncelleyin.',
    en: 'The program could not be opened. Check your connection and reload the page; if that does not help, update your browser.',
    de: 'Das Programm ließ sich nicht öffnen. Prüfen Sie die Verbindung und laden Sie die Seite neu; hilft das nicht, aktualisieren Sie den Browser.'
  }
  function tell() {
    var app = document.getElementById('app')
    if (!app || app.firstChild) return
    var p = document.createElement('p')
    p.setAttribute('role', 'alert')
    p.style.maxWidth = '34em'
    p.style.margin = '18vh auto'
    p.style.padding = '0 20px'
    p.style.font = '18px/1.5 sans-serif'
    p.appendChild(document.createTextNode(words[(navigator.language || 'tr').slice(0, 2)] || words.en))
    app.appendChild(p)
  }
  // A script that is not there or cannot be read; a missing picture stops nothing. A little
  // later, since the program may still draw something of its own.
  window.addEventListener('error', function (e) {
    if (e.target === window || e.target.tagName === 'SCRIPT') setTimeout(tell, 200)
  }, true)
  window.addEventListener('unhandledrejection', function () { setTimeout(tell, 200) })
  if (!('noModule' in document.createElement('script'))) window.addEventListener('load', tell)
})()
