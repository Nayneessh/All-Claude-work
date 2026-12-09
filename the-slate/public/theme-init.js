/* THE SLATE — applies the saved day/night choice before the first paint, so the page never flashes the wrong theme.
   An external file (not inline) because the Content-Security-Policy allows scripts from this site only. Night is the default. */
(function () {
  var t = 'dark';
  try { var s = localStorage.getItem('slate.theme'); if (s === 'light' || s === 'dark') t = s; } catch (e) { /* storage blocked: night */ }
  var d = document.documentElement; d.setAttribute('data-theme', t);
  var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', t === 'light' ? '#F6F1DF' : '#050E08');
  var c = document.querySelector('meta[name="color-scheme"]'); if (c) c.setAttribute('content', t === 'light' ? 'light' : 'dark');
})();
