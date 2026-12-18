// Schliesst Hinweisfenster (ohne Inline-Skript, wegen Content-Security-Policy)
document.addEventListener('click', function (e) {
  var b = e.target.closest('[data-close-modal]');
  if (!b) return;
  var m = document.getElementById(b.getAttribute('data-close-modal'));
  if (m) m.classList.remove('open');
});
