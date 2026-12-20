// Design-Auswahl fuer Admin-Bereich und Anmeldung. Laeuft synchron im <head>, damit beim
// Laden nichts aufblitzt. Gespeichert im Browser; ohne Eintrag gilt "auto" (folgt dem System).
(function () {
  var ERLAUBT = ['auto', 'hell', 'dunkel', 'dunkelkammer', 'salbei'];
  var SCHLUESSEL = 'eventsnap-thema';
  function lese() {
    try { var w = localStorage.getItem(SCHLUESSEL); return ERLAUBT.indexOf(w) >= 0 ? w : 'auto'; } catch (e) { return 'auto'; }
  }
  function setze(w) {
    document.documentElement.setAttribute('data-thema', w);
    try { localStorage.setItem(SCHLUESSEL, w); } catch (e) { /* gesperrter Speicher: nur fuer diese Seite */ }
  }
  document.documentElement.setAttribute('data-thema', lese());
  document.addEventListener('DOMContentLoaded', function () {
    var felder = document.querySelectorAll('input[name="thema"]');
    for (var i = 0; i < felder.length; i++) {
      felder[i].checked = felder[i].value === lese();
      felder[i].addEventListener('change', function (e) { if (e.target.checked) setze(e.target.value); });
    }
  });
})();
