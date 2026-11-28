(() => {
  'use strict';

  const app = document.getElementById('app');
  const gate = document.getElementById('installGate');
  const installButton = document.getElementById('installZenoButton');
  const status = document.getElementById('installGateStatus');
  const manualSteps = document.getElementById('installManualSteps');
  const updateNotice = document.getElementById('zenoUpdateNotice');
  const updateButton = document.getElementById('zenoUpdateNow');
  const laterButton = document.getElementById('zenoUpdateLater');

  const standaloneQuery = window.matchMedia?.('(display-mode: standalone)');
  const userAgent = navigator.userAgent || '';
  const isMobilePlatform = /Android|iPhone|iPad|iPod/i.test(userAgent);
  const isDesktopPlatform = !isMobilePlatform && (
    window.matchMedia?.('(pointer: fine)').matches ||
    /Windows NT|Macintosh|Mac OS X|X11; Linux|CrOS/i.test(userAgent)
  );
  const isStandalone = isDesktopPlatform && Boolean(
    standaloneQuery?.matches || window.navigator.standalone === true
  );

  // Only an installed standalone desktop window may initialise the workspace.
  window.ZENO_ALLOW_WORKSPACE = isStandalone;
  if (isStandalone) {
    if (app) app.hidden = false;
    if (gate) gate.hidden = true;
    document.body.classList.add('zeno-installed');
  } else {
    if (app) app.hidden = true;
    if (gate) gate.hidden = false;
    document.body.classList.add('install-required');
    if (!isDesktopPlatform) {
      if (installButton) installButton.hidden = true;
      if (status) status.textContent = 'Zeno is currently a desktop prototype. Open this page on your PC to install and use the workspace.';
    }
  }

  let deferredInstallPrompt = null;
  window.addEventListener('beforeinstallprompt', event => {
    if (!isDesktopPlatform) return;
    event.preventDefault();
    deferredInstallPrompt = event;
    if (installButton) {
      installButton.disabled = false;
      installButton.textContent = 'Install Zeno on this PC';
    }
    if (status) status.textContent = 'Zeno is ready to install. Select the button to add it to your PC.';
  });

  installButton?.addEventListener('click', async () => {
    if (!deferredInstallPrompt) {
      if (manualSteps) manualSteps.hidden = false;
      if (status) status.textContent = 'Your browser has not opened the install prompt. Use the browser menu and choose its install-app option.';
      return;
    }
    installButton.disabled = true;
    try {
      deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (status) status.textContent = choice?.outcome === 'accepted'
        ? 'Zeno is installing. When it finishes, open it from your desktop or installed-apps menu.'
        : 'Installation was not completed. You can try again from your browser menu.';
    } catch (error) {
      console.warn('Zeno install prompt could not be opened:', error);
      if (manualSteps) manualSteps.hidden = false;
      if (status) status.textContent = 'Use the browser menu to install Zeno on this PC.';
    } finally {
      deferredInstallPrompt = null;
      installButton.disabled = false;
    }
  });

  window.addEventListener('appinstalled', () => {
    if (status) status.textContent = 'Zeno has been installed. Open it from your desktop or installed-apps menu.';
    if (installButton) {
      installButton.textContent = 'Zeno installed';
      installButton.disabled = true;
    }
  });

  function setupInAppUpdates(registration) {
    if (!isStandalone || !updateNotice || !updateButton) return;

    let applyingUpdate = false;
    let reloadRequested = false;

    const showUpdate = () => {
      if (registration.waiting && navigator.serviceWorker.controller) {
        updateNotice.hidden = false;
        updateButton.disabled = false;
        updateButton.textContent = 'Update now';
      }
    };

    const watchInstallingWorker = worker => {
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed') showUpdate();
      });
    };

    // An update may already be waiting when the installed app opens.
    showUpdate();

    registration.addEventListener('updatefound', () => {
      watchInstallingWorker(registration.installing);
    });

    if (registration.installing) watchInstallingWorker(registration.installing);

    updateButton.addEventListener('click', () => {
      const waitingWorker = registration.waiting;
      if (!waitingWorker) {
        updateButton.disabled = true;
        updateButton.textContent = 'Checking…';
        registration.update().catch(() => {}).finally(() => {
          showUpdate();
          if (!registration.waiting) {
            updateButton.disabled = false;
            updateButton.textContent = 'Update now';
          }
        });
        return;
      }

      applyingUpdate = true;
      updateButton.disabled = true;
      updateButton.textContent = 'Updating…';
      waitingWorker.postMessage({ type: 'ZENO_SKIP_WAITING' });
    });

    laterButton?.addEventListener('click', () => {
      updateNotice.hidden = true;
    });

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!applyingUpdate || reloadRequested) return;
      reloadRequested = true;
      window.location.reload();
    });

    // Check on launch, when returning to the app, after reconnecting,
    // and periodically while the app remains open.
    const checkForUpdate = () => {
      if (document.visibilityState === 'hidden' || !navigator.onLine) return;
      registration.update().catch(() => {});
    };

    checkForUpdate();
    document.addEventListener('visibilitychange', checkForUpdate);
    window.addEventListener('online', checkForUpdate);
    window.setInterval(checkForUpdate, 30 * 60 * 1000);
  }

  // Register on both the install page and installed app so the PWA remains
  // installable. Only the installed app displays the in-app update control.
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
        .then(registration => {
          setupInAppUpdates(registration);
          // Explicit first check; the browser also checks during registration.
          registration.update().catch(() => {});
        })
        .catch(error => {
          console.warn('Zeno app shell registration failed:', error);
        });
    }, { once: true });
  }
})();
