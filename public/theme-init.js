// Apply the saved theme before first paint to avoid a flash.
// A separate file (not inline) so the Content-Security-Policy can forbid inline scripts.
(function () {
  var theme = null;
  try {
    theme = localStorage.getItem('slotly-theme');
  } catch (e) {}
  if (theme !== 'light' && theme !== 'dark') {
    theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  document.documentElement.setAttribute('data-theme', theme);
})();
