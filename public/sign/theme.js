// Light/dark theme shared with the portfolio site (same localStorage key and data-theme attribute).
// Load in <head> without defer so the theme is set before the page paints.
(function () {
  var root = document.documentElement, t;
  try { t = localStorage.getItem('theme'); } catch (e) {}
  if (t !== 'light' && t !== 'dark') t = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  root.dataset.theme = t;
  var SUN = '<path d="M12 2v2m0 16v2M4 12H2m4.314-5.686L4.9 4.9m12.786 1.414L19.1 4.9M6.314 17.69 4.9 19.104m12.786-1.414 1.414 1.414M22 12h-2m-3 0a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z"/>';
  var MOON = '<path d="M22 15.844a10.424 10.424 0 0 1-4.306.925c-5.779 0-10.463-4.684-10.463-10.462 0-1.536.33-2.994.925-4.307A10.464 10.464 0 0 0 2 11.538C2 17.316 6.684 22 12.462 22c4.243 0 7.896-2.526 9.538-6.156Z"/>';
  var svg = function (p, cls) { return '<svg class="' + cls + '" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>'; };
  function mount() {
    document.querySelectorAll('.theme-slot').forEach(function (slot) {
      if (slot.querySelector('.theme-toggle')) return;
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'theme-toggle'; b.setAttribute('aria-label', 'Toggle light and dark mode'); b.title = 'Light / dark';
      b.innerHTML = svg(MOON, 'moon') + svg(SUN, 'sun');
      b.addEventListener('click', function () {
        var next = root.dataset.theme === 'dark' ? 'light' : 'dark';
        var apply = function () {
          root.dataset.theme = next;
          try { localStorage.setItem('theme', next); } catch (e) {}
        };
        if (window.pixelThemeSwitch) window.pixelThemeSwitch(b, apply, next === 'dark'); else apply();
      });
      slot.appendChild(b);
    });
  }
  // Pixel transition between themes (shared with the portfolio).
  var px = document.createElement('script'); px.src = '/theme-pixels.js'; px.async = true;
  document.head.appendChild(px);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
