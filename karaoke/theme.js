// Shared by index.html/manage.html/guide-enregistrement.html -- each loads
// this as a plain blocking <script src> (no async/defer), in the exact spot
// the old per-page inline copy lived: before any stylesheet, for first paint.
// A render-blocking external script is just as synchronous as an inline one
// here -- the previous per-page duplication wasn't required by that
// constraint, just inherited from a time before this file existed.
(function () {
  var KEY = 'forcedTheme';
  var DEFAULT_THEME = 'dark';
  var CYCLE = ['dark', 'light', 'neutral'];

  function current() { return localStorage.getItem(KEY) || DEFAULT_THEME; }
  function apply() { document.documentElement.setAttribute('data-bs-theme', current()); }
  apply();

  // Fires on every OTHER same-origin document whenever ANY of them writes
  // KEY -- never on the one that made the write itself (e.g. manage.html's
  // own theme button takes effect on index.html live, with no reload, via
  // this; karaoke.js's KeyC shortcut goes the other way, into manage.html).
  window.addEventListener('storage', function (e) {
    if (e.key === KEY) apply();
  });

  window.KaraokeTheme = {
    current: current,
    // dark -> light -> neutral -> dark. Same API shape as before 'neutral'
    // existed (current()/toggle()) -- callers (karaoke.js's KeyC, manage.html's
    // button) don't need to know the cycle grew from 2 states to 3.
    toggle: function () {
      var next = CYCLE[(CYCLE.indexOf(current()) + 1) % CYCLE.length];
      if (next === DEFAULT_THEME) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, next);
      apply();
      return next;
    },
  };
})();
