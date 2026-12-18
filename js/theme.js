// Runs before the page paints, so a saved theme doesn't flash the wrong colours.
// Plain script on purpose: modules load too late for this. Keep the key in step with config.js.
(function () {
  var setting = 'auto';
  try {
    var saved = JSON.parse(localStorage.getItem('daily-car-game:v1') || 'null');
    var theme = saved && saved.settings && saved.settings.theme;
    if (theme === 'light' || theme === 'dark') setting = theme;
  } catch (error) {
    // Storage is blocked. Follow the system setting.
  }
  var prefersDark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  var dark = setting === 'dark' || (setting === 'auto' && prefersDark);
  var root = document.documentElement;
  root.setAttribute('data-theme', dark ? 'dark' : 'light');
  root.setAttribute('data-theme-setting', setting);
})();
