/* Synchronous pre-first-paint backdrop hydration (MV3 CSP compliant, <0.5ms)
 * Eliminates the glaring white flash when opening a new Chrome tab before
 * ES modules, bookmarks JSON, and WebGL2 shaders finish initializing. */
(function () {
  var root = document.documentElement;
  var bgColor = '#111318';
  var isDark = true;
  var snapshot = '';

  try {
    var raw = localStorage.getItem('lg_newtab_boot_bg_v1');
    if (raw) {
      var data = JSON.parse(raw);
      if (data && typeof data === 'object') {
        if (typeof data.bgColor === 'string' && data.bgColor) bgColor = data.bgColor;
        if (typeof data.isDark === 'boolean') isDark = data.isDark;
        if (typeof data.snapshot === 'string' && data.snapshot.indexOf('data:image/') === 0) {
          snapshot = data.snapshot;
        }
      }
    } else {
      var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      isDark = prefersDark;
      bgColor = prefersDark ? '#121318' : '#E7EAF0';
    }
  } catch (e) {}

  root.dataset.bootTone = isDark ? 'dark' : 'light';
  root.style.colorScheme = isDark ? 'dark' : 'light';
  root.style.backgroundColor = bgColor;

  if (snapshot) {
    root.style.backgroundImage = 'url("' + snapshot + '")';
    root.style.backgroundSize = 'cover';
    root.style.backgroundPosition = 'center center';
    root.style.backgroundRepeat = 'no-repeat';
    root.style.backgroundAttachment = 'fixed';
  }
})();
