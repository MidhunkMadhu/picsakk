import {nativeApp, nativeCall} from './save.js';

export function attachWindowControls(flushDraft, report) {
  const header = document.querySelector('header'), main = document.querySelector('main');
  const controls = document.getElementById('window-controls');
  if (nativeApp === 'Android' || nativeApp === 'macOS') {
    controls.remove();
    if (nativeApp === 'macOS') {
      const expanded = on => document.body.classList.toggle('expanded-editor', on);
      window.carouselFullScreen = expanded;
      nativeCall('windowState').then(expanded).catch(report);
    }
    return;
  }
  const close = document.getElementById('mac-close'), minimize = document.getElementById('mac-min');
  const expand = document.getElementById('mac-zoom'), resume = document.getElementById('resume-editor');
  const macBrowser = !nativeApp && /^Mac/.test(navigator.platform) && navigator.maxTouchPoints < 2;

  function label(button, text) {
    button.title = text;
    button.setAttribute('aria-label', text);
  }
  function expanded(on) {
    controls.hidden = macBrowser;
    document.body.classList.toggle('expanded-editor', on);
    label(expand, on ? 'Restore window size' : 'Expand window');
    expand.setAttribute('aria-pressed', String(on));
  }
  label(close, nativeApp ? 'Close window' : 'Close editor');
  label(minimize, nativeApp ? 'Minimize window' : 'Minimize editor');
  expanded(false);

  function restore() {
    main.hidden = false;
    document.getElementById('editor-rest').hidden = true;
    header.querySelector('.top-actions').hidden = false;
  }
  resume.onclick = restore;
  async function leave(action) {
    if (!await flushDraft()) return;
    if (nativeApp) {
      await nativeCall(action);
      return;
    }
    const minimized = action === 'minimize';
    if (!minimized && window.opener) window.close();
    main.hidden = true;
    header.querySelector('.top-actions').hidden = true;
    document.getElementById('editor-rest').hidden = false;
    document.getElementById('rest-title').textContent = minimized ? 'Editor minimized' : 'Editor closed';
    resume.textContent = minimized ? 'Restore editor' : 'Reopen editor';
    resume.focus();
  }
  close.onclick = () => leave('close').catch(report);
  minimize.onclick = () => leave('minimize').catch(report);
  expand.onclick = async () => {
    try {
      if (main.hidden) restore();
      if (nativeApp) {
        await nativeCall('fullscreen');
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (document.body.classList.contains('expanded-editor')) {
        expanded(false);
      } else if (document.fullscreenEnabled) {
        try { await document.documentElement.requestFullscreen(); }
        catch { expanded(true); }
      } else expanded(true);
    } catch (error) { report(error); }
  };
  document.addEventListener('fullscreenchange', () => expanded(!!document.fullscreenElement));
  window.carouselFullScreen = expanded;
  if (nativeApp) nativeCall('windowState').then(expanded).catch(report);
}
