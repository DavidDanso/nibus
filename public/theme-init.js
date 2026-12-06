try {
  var saved = localStorage.getItem('nimbus-color-scheme');
  if (saved === 'light' || saved === 'dark') {
    var meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.content = saved;
    document.documentElement.dataset.theme = saved;
    var color = saved === 'dark' ? '#0A1220' : '#F3F7FB';
    var themeMetas = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < themeMetas.length; i++) {
      themeMetas[i].content = color;
    }
  }
} catch (_) {}
