import {nativeApp, nativeCall} from './save.js';

export function attachTextClipboard(editor, toolbar, enterEditor, leaveEditor) {
  const textarea = editor.tagName === 'TEXTAREA';
  const notice = toolbar.querySelector('[role=status]');
  let saved = null, session = 0, pending = false;
  const value = () => textarea ? editor.value : editor.innerText;

  function selection() {
    if (textarea) return {start: editor.selectionStart, end: editor.selectionEnd};
    const selected = window.getSelection();
    if (!selected.rangeCount) return null;
    const range = selected.getRangeAt(0).cloneRange();
    if (!range.intersectsNode(editor)) return null;
    // A mobile selection handle can cross the start or end of the editable element.
    if (!editor.contains(range.startContainer)) range.setStart(editor, 0);
    if (!editor.contains(range.endContainer)) range.setEnd(editor, editor.childNodes.length);
    return range;
  }

  function restore(range) {
    editor.focus({preventScroll: true});
    if (textarea) editor.setSelectionRange(range.start, range.end);
    else {
      const selected = window.getSelection();
      selected.removeAllRanges();
      selected.addRange(range);
    }
  }

  function sameSelection(a, b) {
    if (!a || !b) return false;
    return textarea ? a.start === b.start && a.end === b.end :
        a.startContainer === b.startContainer && a.startOffset === b.startOffset &&
        a.endContainer === b.endContainer && a.endOffset === b.endOffset;
  }

  function replace(range, text) {
    restore(range);
    // Browser editing commands preserve keyboard undo and handle multiline DOM ranges.
    if (document.execCommand?.(text ? 'insertText' : 'delete', false, text)) return;
    if (textarea) editor.setRangeText(text, range.start, range.end, 'end');
    else {
      range.deleteContents();
      if (text) {
        const node = document.createTextNode(text);
        range.insertNode(node);
        range.setStartAfter(node);
      }
      range.collapse(true);
      restore(range);
    }
    editor.dispatchEvent(new Event('input', {bubbles: true}));
  }

  function remember() {
    if (!toolbar.hidden && document.activeElement === editor) saved = selection() || saved;
  }
  document.addEventListener('selectionchange', remember);
  editor.addEventListener('select', remember);
  toolbar.onpointerdown = e => {
    if (!e.target.closest('button')) return;
    remember();
    e.preventDefault(); // Keep the keyboard and text selection while tapping a command.
  };
  toolbar.onfocusout = e => {
    if (e.relatedTarget !== editor && !toolbar.contains(e.relatedTarget)) leaveEditor();
  };
  editor.addEventListener('keydown', e => {
    if (e.key === 'Tab' && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && !e.isComposing) {
      e.preventDefault();
      remember();
      toolbar.querySelector('button').focus();
    }
  });
  toolbar.onkeydown = e => {
    if (e.key === 'Tab' && e.shiftKey && e.target === toolbar.querySelector('button') && saved) {
      e.preventDefault();
      restore(saved);
    }
  };
  toolbar.onclick = async e => {
    const action = e.target.closest('button')?.dataset.clip;
    if (!action || pending || toolbar.hidden) return;
    notice.textContent = '';
    const fromObject = editor.hidden;
    if (fromObject) enterEditor();
    if (action === 'select' || (fromObject && action !== 'paste')) {
      editor.focus({preventScroll:true});
      if (textarea) editor.select();
      else {
        const range = document.createRange();
        range.selectNodeContents(editor);
        restore(range);
      }
      remember();
      if (action === 'select') return;
    }
    const before = value(), activeSession = session;
    const range = document.activeElement === editor ? selection() || saved : saved;
    if (!range) { notice.textContent = 'Tap in the text first.'; return; }
    restore(range);
    const text = textarea ? before.slice(range.start, range.end) : window.getSelection().toString();
    if (action !== 'paste' && !text) { notice.textContent = 'Select text first.'; return; }
    pending = true;
    try {
      let replacement = '';
      if (action === 'paste') {
        replacement = nativeApp ? await nativeCall('clipboardRead') : await navigator.clipboard.readText();
        if (!replacement) {
          if (session === activeSession) notice.textContent = 'Clipboard has no text.';
          return;
        }
      } else if (nativeApp) {
        await nativeCall('clipboardWrite', {text});
      } else {
        try {
          await navigator.clipboard.writeText(text);
        } catch (error) {
          if (session !== activeSession || value() !== before || !sameSelection(range, selection()) ||
              !document.execCommand?.('copy')) throw error;
        }
      }
      if (session !== activeSession) return;
      if (action !== 'copy') {
        if (value() !== before || !sameSelection(range, selection())) return;
        replace(range, replacement.replace(/\r\n?/g, '\n'));
      }
      notice.textContent = {copy:'Copied', cut:'Cut', paste:'Pasted'}[action];
    } catch {
      if (session === activeSession) notice.textContent = action === 'paste' ?
        'Use Paste in your keyboard or browser menu.' : 'Copy unavailable. Your text is still here.';
    } finally {
      if (session === activeSession) pending = false;
    }
  };
  return {
    reset() {session++; pending = false; saved = null; notice.textContent = '';},
    remember
  };
}
