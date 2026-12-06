import * as pdfjs from './vendor/pdf.mjs';
globalThis.pdfjsLib = pdfjs;
const { EventBus, PDFViewer, PDFLinkService, PDFFindController } = await import('./vendor/pdf_viewer.mjs');
pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.mjs', import.meta.url).href;

const $ = (id) => document.getElementById(id);
const bus = new EventBus();
const links = new PDFLinkService({ eventBus: bus, externalLinkTarget: 2, externalLinkRel: 'noopener noreferrer' });
const find = new PDFFindController({ eventBus: bus, linkService: links });
const viewer = new PDFViewer({ container: $('pdf-container'), viewer: $('pdf-pages'), eventBus: bus, linkService: links, findController: find, textLayerMode: 1, annotationMode: pdfjs.AnnotationMode.ENABLE, enableScripting: false, maxCanvasPixels: 16_000_000 });
links.setViewer(viewer);
let current = null;
let loadingTask = null;
let abort = null;
let firstPage = null;
let loaded = false;
let docxPages = [];
let docxScale = 1;
let searchTimer;
let passwordCallback;
let generation = 0;

function notify(type, extra = {}) { if (current) parent.postMessage({ type: 'semestra-reader:' + type, id: current.id, ...extra }, location.origin); }
function status(message = '') { $('status').textContent = message; resize(); }
function fail(message = 'This document could not be opened. Refresh its link or open the original.') { status(message); notify('error'); }
function resize() {
  $('viewport').style.height = Math.max(100, innerHeight - document.querySelector('.toolbar').offsetHeight - $('status').offsetHeight - ($('password-panel').hidden ? 0 : $('password-panel').offsetHeight)) + 'px';
  if (current?.kind !== 'docx' && viewer.pdfDocument && $('zoom').value === 'page-width') viewer.currentScaleValue = 'page-width';
  if (current?.kind === 'docx' && ['page-width', 'page-fit'].includes($('zoom').value)) zoom($('zoom').value);
}
new ResizeObserver(resize).observe(document.querySelector('.toolbar'));
addEventListener('resize', resize);
function pageState(page, total) {
  $('page').value = page; $('page').max = total; $('total').textContent = '/ ' + total;
  $('previous').disabled = page <= 1; $('next').disabled = page >= total;
}
function go(page) {
  const max = current?.kind === 'docx' ? docxPages.length : viewer.pagesCount;
  const target = Math.max(1, Math.min(max, Math.floor(Number(page) || 1)));
  if (!max) return;
  if (current.kind === 'docx') { docxPages[target - 1].scrollIntoView({ block: 'start' }); pageState(target, max); }
  else viewer.currentPageNumber = target;
}
function zoom(value) {
  if (current?.kind === 'docx') {
    const natural = docxPages[0]?.offsetWidth || 800;
    docxScale = value === 'page-width' || value === 'page-fit' ? Math.min(2, ($('docx-container').clientWidth - 40) / natural) : Math.max(.3, Math.min(5, Number(value) || 1));
    const wrapper = $('docx-container').querySelector('.docx-wrapper');
    if (wrapper) wrapper.style.zoom = String(docxScale);
  } else if (viewer.pdfDocument) viewer.currentScaleValue = value;
}
$('previous').onclick = () => go(Number($('page').value) - 1);
$('docx-container').addEventListener('scroll', () => {
  if (!docxPages.length) return;
  const top = $('docx-container').getBoundingClientRect().top;
  let page = 1;
  for (let index = 0; index < docxPages.length; index++) {
    if (docxPages[index].getBoundingClientRect().top <= top + 40) page = index + 1;
    else break;
  }
  pageState(page, docxPages.length);
}, { passive: true });
$('next').onclick = () => go(Number($('page').value) + 1);
$('page').onchange = () => go($('page').value);
$('zoom').onchange = () => zoom($('zoom').value);
$('zoom-in').onclick = () => zoom(current?.kind === 'docx' ? docxScale * 1.2 : viewer.currentScale * 1.2);
$('zoom-out').onclick = () => zoom(current?.kind === 'docx' ? docxScale / 1.2 : viewer.currentScale / 1.2);
$('rotate').onclick = () => { if (current?.kind !== 'docx' && viewer.pdfDocument) viewer.pagesRotation = (viewer.pagesRotation + 90) % 360; };
$('fullscreen').onclick = async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); } catch { status('Full screen is unavailable in this browser.'); } };
bus.on('pagesinit', () => { viewer.currentScaleValue = 'page-width'; pageState(1, viewer.pagesCount); });
bus.on('pagechanging', ({ pageNumber }) => pageState(pageNumber, viewer.pagesCount));
bus.on('pagerendered', (event) => {
  if (!loaded && event.source?.pdfPage === firstPage) {
    if (event.error) return fail();
    loaded = true; status(); notify('loaded');
  }
});
bus.on('updatefindmatchescount', ({ matchesCount }) => { $('matches').textContent = matchesCount.total ? matchesCount.current + '/' + matchesCount.total : 'No matches'; });
bus.on('updatefindcontrolstate', ({ state, matchesCount }) => {
  if (state === 1) $('matches').textContent = 'No matches';
  else if (matchesCount?.total) $('matches').textContent = matchesCount.current + '/' + matchesCount.total;
  else if (!$('search').value.trim()) $('matches').textContent = '';
});

function search(previous = false, again = false) {
  const query = $('search').value.trim();
  if (current?.kind === 'docx') {
    // Search Word text without replacing original images/layout or parsing HTML.
    $('docx-container').querySelectorAll('mark').forEach((mark) => mark.replaceWith(document.createTextNode(mark.textContent)));
    const walker = document.createTreeWalker($('docx-container'), NodeFilter.SHOW_TEXT);
    const nodes = []; while (walker.nextNode()) { const node = walker.currentNode; if (node.parentElement?.closest('style,script')) continue; nodes.push(node); }
    let hits = 0;
    if (query) for (const node of nodes) {
      const text = node.textContent; const lower = text.toLowerCase(); let offset = 0; let found = lower.indexOf(query.toLowerCase());
      if (found < 0) continue;
      const fragment = document.createDocumentFragment();
      while (found >= 0 && hits < 1000) { fragment.append(text.slice(offset, found)); const mark = document.createElement('mark'); mark.textContent = text.slice(found, found + query.length); fragment.append(mark); offset = found + query.length; hits++; found = lower.indexOf(query.toLowerCase(), offset); }
      fragment.append(text.slice(offset)); node.replaceWith(fragment);
    }
    const marks = [...$('docx-container').querySelectorAll('mark')];
    const old = Number($('matches').dataset.index || -1);
    const index = again && marks.length ? (old + (previous ? -1 : 1) + marks.length) % marks.length : 0;
    $('matches').dataset.index = index; $('matches').textContent = query ? marks.length ? (index + 1) + '/' + marks.length : 'No matches' : '';
    marks[index]?.scrollIntoView({ block: 'center' });
  } else bus.dispatch('find', { source: window, type: again ? 'again' : '', query, phraseSearch: true, caseSensitive: false, entireWord: false, highlightAll: true, findPrevious: previous, matchDiacritics: false });
}
$('search').oninput = () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => search(), 200); };
$('search').onkeydown = (event) => { if (event.key === 'Enter') { event.preventDefault(); search(event.shiftKey, true); } };
$('find-next').onclick = () => search(false, true); $('find-previous').onclick = () => search(true, true);
addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') { event.preventDefault(); $('search').focus(); return; }
  if (event.target.matches('input,select,button')) return;
  if (event.key === 'ArrowLeft' || event.key === 'PageUp') { event.preventDefault(); go(Number($('page').value) - 1); }
  if (event.key === 'ArrowRight' || event.key === 'PageDown') { event.preventDefault(); go(Number($('page').value) + 1); }
});
$('unlock').onclick = () => { if (passwordCallback) { passwordCallback($('password').value); $('password').value = ''; $('password-panel').hidden = true; status('Unlocking PDF…'); } };

async function openDocument(init) {
  const run = ++generation;
  abort?.abort(); if (loadingTask) await loadingTask.destroy().catch(() => {});
  viewer.setDocument(null); firstPage = null; loaded = false; docxPages = []; passwordCallback = null;
  current = init; abort = new AbortController();
  $('password-panel').hidden = true; $('search').value = ''; $('matches').textContent = ''; $('zoom').value = 'page-width';
  $('docx-container').replaceChildren(); $('docx-container').hidden = init.kind !== 'docx'; $('pdf-container').hidden = init.kind === 'docx'; $('rotate').disabled = init.kind === 'docx';
  pageState(1, 1); status('Opening your document…');
  try {
    if (init.kind === 'docx') {
      let response = await fetch(init.url, { headers: init.headers, signal: abort.signal, credentials: 'omit', cache: 'no-store' });
      // Older backends lack this endpoint. A fresh, already-authorized signed
      // URL remains usable if bucket CORS permits it. Never forward its token.
      if (response.status === 404 && init.fallbackUrl) {
        response = await fetch(init.fallbackUrl, { signal: abort.signal, credentials: 'omit', cache: 'no-store' });
      }
      if (!response.ok) throw new Error('Document unavailable');
      if (Number(response.headers.get('content-length') || 0) > 30_000_000) throw new Error('Word preview is too large');
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.byteLength > 30_000_000) throw new Error('Word preview is too large');
      const zip = await JSZip.loadAsync(bytes);
      if (!zip.file('word/document.xml')) throw new Error('Not a modern Word document');
      const files = Object.values(zip.files);
      if (files.length > 5000 || files.reduce((sum, file) => sum + (file._data?.uncompressedSize || 0), 0) > 100_000_000) throw new Error('Word preview is too large');
      const staging = document.createElement('div');
      await docx.renderAsync(bytes, staging, staging, { inWrapper: true, breakPages: true, ignoreLastRenderedPageBreak: false, renderHeaders: true, renderFooters: true, renderFootnotes: true, renderEndnotes: true, useBase64URL: false });
      if (run !== generation) return;
      DOMPurify.sanitize(staging, { IN_PLACE: true, ADD_TAGS: ['style'], ADD_ATTR: ['target'], FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'input'], FORBID_ATTR: ['srcdoc'] });
      $('docx-container').append(...staging.childNodes);
      $('docx-container').querySelectorAll('a').forEach((link) => { link.target = '_blank'; link.rel = 'noopener noreferrer'; });
      docxPages = [...$('docx-container').querySelectorAll('section.docx')];
      if (!docxPages.length) throw new Error('Word preview unavailable');
      pageState(1, docxPages.length); zoom('page-width'); status('Word preview — pagination may differ slightly from the original.'); notify('loaded');
      return;
    }
    loadingTask = pdfjs.getDocument({ url: init.url, httpHeaders: init.headers || {}, withCredentials: false,
      cMapUrl: new URL('./vendor/cmaps/', import.meta.url).href, cMapPacked: true,
      standardFontDataUrl: new URL('./vendor/standard_fonts/', import.meta.url).href, wasmUrl: new URL('./vendor/wasm/', import.meta.url).href,
      isEvalSupported: false, enableXfa: false, disableAutoFetch: true, disableStream: true, rangeChunkSize: 1048576 });
    loadingTask.onPassword = (update, reason) => { passwordCallback = update; $('password-panel').hidden = false; notify('password'); status(reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD ? 'That password didn’t work. Try again.' : 'Enter the password to open this PDF.'); $('password').focus(); resize(); };
    const pdf = await loadingTask.promise;
    if (run !== generation) { await pdf.destroy(); return; }
    if (pdf.numPages > 5000) throw new Error('Document has too many pages');
    firstPage = await pdf.getPage(1);
    links.setDocument(pdf); find.setDocument(pdf); viewer.setDocument(pdf);
  } catch (error) {
    if (run !== generation || abort.signal.aborted) return;
    if (init.kind === 'pdf' && error?.status === 404 && init.fallbackUrl) {
      void openDocument({ ...init, url: init.fallbackUrl, headers: {}, fallbackUrl: undefined });
      return;
    }
    fail();
  }
}
addEventListener('message', (event) => {
  if (event.source !== parent || event.origin !== location.origin || event.data?.type !== 'semestra-reader:init') return;
  const init = event.data;
  if (typeof init.id !== 'string' || typeof init.url !== 'string' || !['pdf', 'docx'].includes(init.kind)) return;
  try { if (!['https:', 'http:', 'blob:'].includes(new URL(init.url).protocol)) return; } catch { return; }
  if (current?.id === init.id && current.url === init.url) return;
  void openDocument(init);
});
addEventListener('pagehide', () => { generation++; abort?.abort(); void loadingTask?.destroy(); });
parent.postMessage({ type: 'semestra-reader:ready' }, location.origin);
resize();
