(function () {
  try {
    var raw = localStorage.getItem('fably_fonia_state_v1');
    if (raw) {
      var parsed = JSON.parse(raw);
      var theme = parsed && parsed.profile && parsed.profile.theme === 'light' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', theme);
      var meta = document.getElementById('meta-theme-color');
      if (meta) meta.setAttribute('content', theme === 'light' ? '#F6F5F0' : '#111716');
    }
  } catch (_) {}
})();
