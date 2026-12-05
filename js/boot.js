// Runs before the app (classic script, no inline code so the Content-Security-Policy can forbid inline scripts).
(function () {
  var root = document.documentElement;
  // Apply the saved theme before first paint.
  try { var t = localStorage.getItem('fk-theme'); if (t) root.dataset.theme = t; } catch (e) {}
  // Tool pages carry their tool id as <html data-tool="...">.
  window.FK_TOOL = root.dataset.tool || '';

  // Anonymous visit counter: a GoatCounter image request with only the page path and title.
  // No third-party script, no cookies. Disabled in the Android app and on local copies.
  var off = window.FileKoshAndroid || /^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(location.hostname) || location.protocol === 'file:';
  window.fkCount = function (path, title, isEvent) {
    if (off) return;
    try {
      var q = 'p=' + encodeURIComponent(path) + '&t=' + encodeURIComponent(title || '') +
        (isEvent ? '&e=true' : '&r=' + encodeURIComponent((document.referrer || '').split('?')[0])) +
        '&rnd=' + Math.random().toString(36).slice(2);
      new Image().src = 'https://filekosh.goatcounter.com/count?' + q;
    } catch (e) {}
  };
  window.addEventListener('load', function () { window.fkCount(location.pathname, document.title); });
})();
