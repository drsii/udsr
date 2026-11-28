/*
  page.js: the reading page's three conveniences. None of them carries text.

  Purpose: (1) the light / dark / auto switch, (2) the Contents panel the top
  bar opens, (3) the reading-progress line and the back-to-top button.
  Used by: index.html, loaded at the end of <body>.

  With this file missing or blocked the page still reads in full: the theme
  follows the system, and the Contents button is a plain link to the list at
  the foot of the page.
*/
(function () {
  var root = document.documentElement;

  /* ---- 1. Theme switch --------------------------------------------------- */
  var themeBtn = document.getElementById('themeBtn');
  var themeLabel = document.getElementById('themeLabel');
  var themeIcon = document.getElementById('themeIcon');

  var icons = {
    auto: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" stroke="none"/>',
    light: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    dark: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>'
  };
  var labels = { auto: 'Auto', light: 'Light', dark: 'Dark' };
  var order = ['auto', 'light', 'dark'];

  // Storage can throw in private windows; the page must work without it.
  function readTheme() {
    try { return localStorage.getItem('udsr-theme'); } catch (e) { return null; }
  }
  function saveTheme(v) {
    try { localStorage.setItem('udsr-theme', v); } catch (e) {}
  }
  function applyTheme(v) {
    root.setAttribute('data-theme', v);
    themeLabel.textContent = labels[v];
    themeIcon.innerHTML = icons[v];
  }

  // The <head> already set data-theme before first paint (see index.html), so
  // this only brings the button's label and icon into line with it.
  var theme = readTheme();
  if (order.indexOf(theme) === -1) theme = 'auto';
  applyTheme(theme);
  themeBtn.hidden = false;

  themeBtn.addEventListener('click', function () {
    theme = order[(order.indexOf(theme) + 1) % order.length];
    applyTheme(theme);
    saveTheme(theme);
  });

  /* ---- 2. Contents panel ------------------------------------------------- */
  // The list of sections lives once in the page, at the foot. The panel is a
  // copy of it, made here, so the document itself is not cluttered with a
  // second list for readers and machines that take the page top to bottom.
  var contentsBtn = document.getElementById('contentsBtn');
  var source = document.querySelector('nav.toc ol');

  if (contentsBtn && source && typeof HTMLDialogElement === 'function') {
    var panel = document.createElement('dialog');
    panel.className = 'toc';
    panel.setAttribute('aria-label', 'Contents');
    panel.innerHTML =
      '<div class="toc-head"><h2>Contents</h2>' +
      '<button class="btn" type="button" data-close>Close</button></div>';
    panel.appendChild(source.cloneNode(true));
    document.body.appendChild(panel);

    contentsBtn.addEventListener('click', function (e) {
      e.preventDefault();          // otherwise the link jumps to the foot list
      panel.showModal();
    });
    panel.addEventListener('click', function (e) {
      // Close on the Close button, on any link, and on the dimmed backdrop
      // (a click on the backdrop reports the dialog itself as its target).
      if (e.target === panel || e.target.closest('[data-close], a')) panel.close();
    });
  }

  /* ---- 3. Progress line and back-to-top ---------------------------------- */
  var bar = document.getElementById('progress');
  var toTop = document.getElementById('toTop');

  function onScroll() {
    var max = root.scrollHeight - root.clientHeight;
    bar.style.width = (max > 0 ? (root.scrollTop / max) * 100 : 0) + '%';
    // 600px is about one screen: the button appears once the masthead is gone.
    toTop.classList.toggle('show', root.scrollTop > 600);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  toTop.addEventListener('click', function () {
    window.scrollTo({ top: 0 });   // smoothness comes from the CSS, which
  });                              // also honors reduced-motion
})();
