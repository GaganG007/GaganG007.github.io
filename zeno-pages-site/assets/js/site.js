(() => {
  const root = document.body.dataset.root || '';
  const installUrl = `${root}get-zeno.html`;
  const headerHost = document.getElementById('site-header');
  const footerHost = document.getElementById('site-footer');
  const links = [
    ['Home','index.html'],['Product','product.html'],['How It Works','how-it-works.html'],
    ['Your Journey','journey.html'],['Community','community.html'],['Journal','journal/index.html'],['About','about.html'],['FAQ','faq.html']
  ];
  const current = location.pathname.split('/').filter(Boolean).pop() || 'index.html';
  const navHtml = links.map(([label,href]) => {
    const expectedPath = new URL(root + href, location.href).pathname;
    const isCurrent = location.pathname === expectedPath || (label === 'Home' && location.pathname.endsWith('/')) || (label === 'Journal' && location.pathname.includes('/journal/'));
    return `<a class="nav-link" href="${root}${href}" ${isCurrent ? 'aria-current="page"' : ''}>${label}</a>`;
  }).join('');
  if (headerHost) {
    headerHost.innerHTML = `
      <a class="skip-link" href="#main">Skip to content</a>
      <div class="scroll-progress" aria-hidden="true"></div>
      <header class="site-header">
        <div class="nav-wrap">
          <a class="brand" href="${root}index.html" aria-label="Zeno home"><span class="brand-mark" aria-hidden="true"><img src="${root}assets/images/zeno-app-mark-192.png" alt=""></span><span>ZENO.</span></a>
          <nav class="nav-panel" id="primary-navigation" aria-label="Main navigation">${navHtml}</nav>
          <div class="nav-actions">
            <a class="btn nav-cta" href="${installUrl}">Install Zeno <span class="btn-arrow">↗</span></a>
            <button class="menu-toggle" type="button" aria-label="Open navigation" aria-expanded="false" aria-controls="primary-navigation"><span aria-hidden="true">☰</span></button>
          </div>
        </div>
      </header>`;
    const menuButton = headerHost.querySelector('.menu-toggle');
    const nav = headerHost.querySelector('.nav-panel');
    const closeMenu = () => {
      nav.classList.remove('open'); document.body.classList.remove('menu-open');
      menuButton.setAttribute('aria-expanded','false'); menuButton.setAttribute('aria-label','Open navigation');
      menuButton.querySelector('span').textContent = '☰';
    };
    menuButton.addEventListener('click', () => {
      const open = !nav.classList.contains('open');
      nav.classList.toggle('open',open); document.body.classList.toggle('menu-open',open);
      menuButton.setAttribute('aria-expanded',String(open)); menuButton.setAttribute('aria-label',open?'Close navigation':'Open navigation');
      menuButton.querySelector('span').textContent = open ? '×' : '☰';
    });
    nav.querySelectorAll('a').forEach(a => a.addEventListener('click',closeMenu));
    document.addEventListener('keydown',e => { if(e.key === 'Escape') closeMenu(); });
    document.addEventListener('click',e => { if(nav.classList.contains('open') && !nav.contains(e.target) && !menuButton.contains(e.target)) closeMenu(); });
  }
  if (footerHost) {
    footerHost.innerHTML = `
      <footer class="site-footer">
        <div class="container">
          <div class="footer-top">
            <div class="footer-brand"><a class="brand" href="${root}index.html"><span class="brand-mark"><img src="${root}assets/images/zeno-app-mark-192.png" alt=""></span><span>ZENO.</span></a><p>A personal progression system for building discipline, focus and consistency — one deliberate day at a time.</p></div>
            <div class="footer-col"><h4>Explore</h4><a href="${root}product.html">Product</a><a href="${root}how-it-works.html">How it works</a><a href="${root}journey.html">Your journey</a><a href="${root}community.html">Community</a></div>
            <div class="footer-col"><h4>Discover</h4><a href="${root}journal/index.html">Journal</a><a href="${root}about.html">About Zeno</a><a href="${root}faq.html">FAQ</a><a href="${installUrl}">Install Zeno</a></div>
            <div class="footer-col"><h4>Connect</h4><a href="${root}contact.html">Contact</a><a href="${root}legal/privacy.html">Privacy</a><a href="${root}legal/terms.html">Terms</a><a href="${root}legal/cookies.html">Cookies</a></div>
          </div>
          <div class="footer-bottom"><span>© <span data-year></span> Zeno. Built for the next version of you.</span><span>DISCIPLINE · FOCUS · PROGRESS</span></div>
        </div>
      </footer>`;
    footerHost.querySelector('[data-year]').textContent = new Date().getFullYear();
  }
  // Scroll reveal, with a visible fallback when IntersectionObserver is unavailable.
  const revealItems = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) { entry.target.classList.add('is-visible'); observer.unobserve(entry.target); }
    }),{threshold:0.12,rootMargin:'0px 0px -40px 0px'});
    revealItems.forEach(item => observer.observe(item));
  } else revealItems.forEach(item => item.classList.add('is-visible'));
  // Low-motion parallax: only a handful of images opt in.
  const parallaxItems = [...document.querySelectorAll('[data-parallax]')];
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let ticking = false;
  const updateScroll = () => {
    const hero = document.querySelector('.hero');
    if (hero && !reduceMotion) hero.style.setProperty('--hero-shift', `${Math.min(window.scrollY * 0.09, 90).toFixed(1)}px`);
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const progress = max > 0 ? (window.scrollY / max) * 100 : 0;
    document.querySelectorAll('.scroll-progress').forEach(el => el.style.width = `${progress}%`);
    if (!reduceMotion) parallaxItems.forEach(el => {
      const speed = Number(el.dataset.parallax || .08);
      const rect = el.getBoundingClientRect();
      if (rect.bottom > -100 && rect.top < window.innerHeight + 100) {
        const shift = (rect.top + rect.height/2 - window.innerHeight/2) * speed;
        el.style.transform = `translate3d(0,${shift.toFixed(1)}px,0)`;
      }
    });
    ticking = false;
  };
  window.addEventListener('scroll',() => { if(!ticking){window.requestAnimationFrame(updateScroll);ticking=true;} },{passive:true});
  updateScroll();
  // Accessible accordions.
  document.querySelectorAll('.faq-question').forEach(button => button.addEventListener('click',() => {
    const expanded = button.getAttribute('aria-expanded') === 'true';
    button.setAttribute('aria-expanded',String(!expanded));
    const panel = button.nextElementSibling;
    panel.style.maxHeight = expanded ? '0px' : `${panel.scrollHeight}px`;
  }));
  // Current journey stage marker.
  const stages = document.querySelectorAll('.journey-stage');
  if(stages.length && 'IntersectionObserver' in window){
    const stageObserver = new IntersectionObserver(entries => entries.forEach(entry => {if(entry.isIntersecting){stages.forEach(s=>s.classList.remove('active'));entry.target.classList.add('active');}}),{threshold:.55});
    stages.forEach(s=>stageObserver.observe(s));
  }
  // Product access always routes through the install-first page.
  // Dynamic meta and social URL for the canonical production domain to be configured later.
  const pageUrl = location.href.split('#')[0];
  const ogUrl = document.querySelector('meta[property="og:url"]');
  if (ogUrl) ogUrl.setAttribute('content',pageUrl);
  let canonical = document.querySelector('link[rel="canonical"]');
  if (!canonical) { canonical = document.createElement('link'); canonical.rel = 'canonical'; document.head.appendChild(canonical); }
  canonical.href = pageUrl;
  document.querySelectorAll('meta[property="og:image"],meta[name="twitter:image"]').forEach(meta => {
    try { meta.setAttribute('content', new URL(meta.getAttribute('content'), location.href).href); } catch (_) {}
  });
})();
