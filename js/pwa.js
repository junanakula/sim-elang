/* Pemasangan PWA pada browser yang mendukung; tidak mengubah sesi/login. */
(() => {
  'use strict';
  if (!window.isSecureContext || !('serviceWorker' in navigator)) return;

  const installButtons = [...document.querySelectorAll('[data-pwa-install]')];
  const dialog = document.getElementById('pwaHelpDialog');
  const instructions = document.getElementById('pwaHelpText');
  const standalone = window.matchMedia('(display-mode: standalone)');
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let pendingPrompt = null;
  let installed = false;
  let ready = false;

  function updateButtons() {
    const hide = installed || standalone.matches || navigator.standalone === true || (!ready && !pendingPrompt);
    installButtons.forEach(button => { button.hidden = hide; });
  }
  function help() {
    const message = isIOS
      ? 'Buka alamat SIMGURU di Safari. Ketuk Bagikan, lalu pilih Tambahkan ke Layar Utama dan Tambah.'
      : 'Buka SIMGURU di Chrome atau Edge. Gunakan menu browser, pilih Pasang aplikasi atau Tambahkan ke layar utama jika tersedia. Pada komputer, ikon pemasangan bisa muncul di bilah alamat.';
    if (dialog && instructions && typeof dialog.showModal === 'function') {
      instructions.textContent = message;
      if (!dialog.open) dialog.showModal();
    } else {
      window.alert(message);
    }
  }

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    pendingPrompt = event;
    updateButtons();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    pendingPrompt = null;
    updateButtons();
  });
  if (standalone.addEventListener) standalone.addEventListener('change', updateButtons);
  else if (standalone.addListener) standalone.addListener(updateButtons);

  installButtons.forEach(button => button.addEventListener('click', async () => {
    if (!pendingPrompt) { help(); return; }
    const prompt = pendingPrompt;
    pendingPrompt = null;
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice.outcome === 'accepted') installed = true;
    } catch (_) {
      help();
    }
    updateButtons();
  }));
  updateButtons();

  navigator.serviceWorker.register('./sw.js', {scope: './', updateViaCache: 'none'})
    .then(() => navigator.serviceWorker.ready)
    .then(() => { ready = true; updateButtons(); })
    .catch(error => console.warn('[SIMGURU PWA] Service worker belum siap:', error));
})();
