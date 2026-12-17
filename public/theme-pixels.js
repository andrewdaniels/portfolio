// Pixel theme switch, shared by the portfolio (src/layouts/Shell.astro) and the platform (/sign/theme.js).
//
//   window.pixelThemeSwitch(button, apply, toDark)
//
// Going dark, square pixels of the dark page flip in from the switch toward the bottom left.
// Going light, the dark page dissolves pixel by pixel back toward the switch (top right).
// Both pages stay visible the whole time: it uses a View Transition, whose before and after
// snapshots are clipped with a per-frame clip-path. Browsers without View Transitions get a
// short colour fade; reduced motion gets an instant switch.
(function () {
  if (window.pixelThemeSwitch) return;
  var DUR = 900;
  var css = document.createElement('style');
  css.textContent =
    '::view-transition-old(root),::view-transition-new(root){animation:none;mix-blend-mode:normal}' +
    'html.px-out::view-transition-old(root){z-index:2}' +
    'html.px-out::view-transition-new(root){z-index:1}' +
    'html.theme-fade,html.theme-fade *{transition:background-color .35s ease,color .35s ease,border-color .35s ease,fill .35s ease,stroke .35s ease!important}';
  (document.head || document.documentElement).appendChild(css);

  function fade(apply) {
    var root = document.documentElement;
    root.classList.add('theme-fade');
    apply();
    setTimeout(function () { root.classList.remove('theme-fade'); }, 400);
  }

  window.pixelThemeSwitch = function (btn, apply, toDark) {
    var root = document.documentElement;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return apply();
    if (!document.startViewTransition || !window.CSS || !CSS.supports('clip-path', "path('M0 0h1v1z')")) return fade(apply);

    var W = innerWidth, H = innerHeight;
    var r = btn ? btn.getBoundingClientRect() : { left: W - 40, top: 0, width: 40, height: 40 };
    var x = r.left + r.width / 2, y = r.top + r.height / 2;
    var R = Math.hypot(Math.max(x, W - x), Math.max(y, H - y));
    var s = Math.max(20, Math.round(Math.max(W, H) / 60));
    var cols = Math.ceil(W / s), rows = Math.ceil(H / s), k = new Float32Array(cols * rows);
    for (var j = 0; j < rows; j++) for (var i = 0; i < cols; i++)
      k[j * cols + i] = Math.hypot(i * s + s / 2 - x, j * s + s / 2 - y) / R * 0.72 + Math.random() * 0.28;

    // The dark page's pixels at progress p (0 none, 1 all), merged into one rectangle per run in each row.
    function path(p) {
      var d = '', t = p * 1.02;
      for (var j = 0; j < rows; j++) {
        var start = -1;
        for (var i = 0; i <= cols; i++) {
          var on = i < cols && t > k[j * cols + i];
          if (on && start < 0) start = i;
          else if (!on && start >= 0) { d += 'M' + start * s + ' ' + j * s + 'h' + (i - start) * s + 'v' + s + 'h' + -(i - start) * s + 'z'; start = -1; }
        }
      }
      return d || 'M0 0z';
    }
    var clip = document.createElement('style');
    var target = toDark ? '::view-transition-new(root)' : '::view-transition-old(root)';
    var set = function (p) { clip.textContent = target + "{clip-path:path('" + path(p) + "')}"; };
    set(toDark ? 0 : 1);
    document.head.appendChild(clip);
    root.classList.add(toDark ? 'px-in' : 'px-out');

    var vt = document.startViewTransition(apply);
    var done = function () { clip.remove(); root.classList.remove('px-in', 'px-out'); };
    vt.ready.then(function () {
      // Keeps the transition open while the pixels run.
      root.animate({ opacity: [1, 1] }, { duration: DUR, pseudoElement: '::view-transition-group(root)' });
      var t0 = performance.now();
      (function tick(now) {
        var t = Math.min(1, (now - t0) / DUR), e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        set(toDark ? e : 1 - e);
        if (t < 1) requestAnimationFrame(tick);
      })(t0);
    }).catch(done);
    vt.finished.then(done, done);
  };
})();
