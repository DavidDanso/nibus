try {
  var saved = localStorage.getItem('nimbus-color-scheme');
  if (saved === 'light' || saved === 'dark') {
    var meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.content = saved;
    document.documentElement.dataset.theme = saved;
  }
} catch (_) {}
