(() => {
  'use strict';

  const bridge = window.zanzhongDesktop;
  if (!bridge) return; // plain browser preview: desktop features stay hidden

  document.body.classList.add('is-desktop');
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('view') === 'pet') document.body.dataset.view = 'widget';
  } catch { /* ignore */ }

  const stage = document.getElementById('petStage');
  const jar = document.getElementById('jarWrap');

  function currentView() {
    return document.body.dataset.view || 'settings';
  }

  function notifyMode() {
    // Renderer view names: 'settings' | 'widget'; main modes: 'settings' | 'pet'.
    bridge.send('mode-changed', currentView() === 'widget' ? 'pet' : 'settings');
  }

  // Watch view changes made by app.js and mirror them to the main process,
  // which switches frame / transparency / always-on-top accordingly.
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.attributeName === 'data-view') notifyMode();
    }
  });
  observer.observe(document.body, { attributes: true, attributeFilter: ['data-view'] });

  function setView(view) {
    document.body.dataset.view = view;
  }

  function clickMainAction() {
    const btn = document.getElementById('mainButton');
    if (btn) btn.click();
  }

  function clickReset() {
    const btn = document.getElementById('resetButton');
    if (btn) btn.click();
  }

  // Commands coming from the tray / main process.
  bridge.onCommand((command) => {
    if (command === 'show-pet') {
      setView('widget');
    } else if (command === 'show-settings' || command === 'focus-settings') {
      setView('settings');
    } else if (command === 'pause') {
      if (currentView() === 'widget') {
        // In pet mode there is no visible main button; reuse its handler
        // by temporarily treating the click as the pause action.
        clickMainAction();
      } else {
        clickMainAction();
      }
    } else if (command === 'resume') {
      clickMainAction();
    } else if (command === 'reset') {
      clickReset();
    }
  });

  // Settings window controls.
  const btnMinimize = document.getElementById('btnMinimize');
  const btnClose = document.getElementById('btnClose');
  if (btnMinimize) {
    btnMinimize.addEventListener('click', () => bridge.send('window-minimize'));
  }
  if (btnClose) {
    btnClose.addEventListener('click', () => bridge.send('window-close'));
  }

  // Click (single) on the jar in pet mode toggles pause/resume, matching
  // the prototype hint; double-click returns to settings (handled in app.js,
  // but we also guard here so a dblclick does not toggle twice).
  let lastClickAt = 0;
  const dragTarget = jar || stage;
  if (dragTarget) {
    dragTarget.addEventListener('click', (event) => {
      if (currentView() !== 'widget') return;
      const now = Date.now();
      if (now - lastClickAt < 350) return; // second half of a double-click
      lastClickAt = now;
      // Only toggle when the timer is actually running/paused.
      const status = document.body.dataset.status;
      if (status === 'running' || status === 'paused') {
        // Delay slightly so a double-click can cancel it.
        window.setTimeout(() => {
          if (Date.now() - lastClickAt >= 320 && currentView() === 'widget') {
            clickMainAction();
          }
        }, 330);
      }
      event.preventDefault();
    });
  }

  // Right-click in pet mode opens settings (desktop convenience).
  if (stage) {
    stage.addEventListener('contextmenu', (event) => {
      if (currentView() === 'widget') {
        event.preventDefault();
        setView('settings');
      }
    });
  }

  // Dragging: use Electron's -webkit-app-region for native feel, and also
  // forward movement deltas as a fallback for Linux window managers that
  // ignore app-region on transparent windows.
  let dragging = null;
  if (dragTarget) {
    dragTarget.addEventListener('pointerdown', (event) => {
      if (currentView() !== 'widget') return;
      if (event.button !== 0) return;
      dragging = { x: event.clientX, y: event.clientY, moved: false };
    });
    window.addEventListener('pointermove', (event) => {
      if (!dragging || currentView() !== 'widget') return;
      const dx = event.clientX - dragging.x;
      const dy = event.clientY - dragging.y;
      if (Math.abs(dx) + Math.abs(dy) < 2) return;
      dragging.moved = true;
      bridge.send('pet-drag-move', { dx, dy });
      dragging.x = event.clientX;
      dragging.y = event.clientY;
    });
    window.addEventListener('pointerup', () => {
      dragging = null;
    });
  }

  // Periodically report a lightweight snapshot for the tray tooltip/menu.
  function snapshot() {
    const earned = document.getElementById('earnedAmount');
    const percent = document.getElementById('percentLabel');
    bridge.send('state-snapshot', {
      status: document.body.dataset.status || 'idle',
      earnedText: earned ? earned.textContent : '',
      percent: percent ? parseInt(percent.textContent, 10) || 0 : 0,
      view: currentView(),
    });
  }
  window.setInterval(snapshot, 2000);
  window.addEventListener('pagehide', snapshot);

  // Announce initial snapshot only; the main process already knows the
  // window mode it created, so no mode-changed is sent on startup.
  window.setTimeout(snapshot, 300);
})();
