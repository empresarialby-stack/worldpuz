// Pone el modo elegido antes de pintar la página, para que no parpadee. El resto está en src/theme.js.
try { if (localStorage.getItem('wp_theme') === 'dark') document.documentElement.dataset.theme = 'dark'; } catch { /* sin almacenamiento, modo claro */ }
