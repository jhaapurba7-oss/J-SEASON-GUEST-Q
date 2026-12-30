// Motion: button ripple, fly-to-cart, scroll reveal and back to top.
(() => {
  const top = document.createElement('button');
  top.type = 'button'; top.className = 'fab top-fab noprint'; top.textContent = '↑'; top.setAttribute('aria-label', 'Back to top'); top.hidden = true;
  document.body.append(top);
  top.onclick = () => scrollTo({ top: 0, behavior: 'smooth' });
  addEventListener('scroll', () => { top.hidden = scrollY < 600; }, { passive: true });
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !window.IntersectionObserver || !Element.prototype.animate) return;
  const dot = (x, y, cls) => { const d = document.createElement('i'); d.className = cls; d.style.left = x + 'px'; d.style.top = y + 'px'; document.body.append(d); return d; };
  document.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || !e.clientX) return;
    const r = dot(e.clientX, e.clientY, 'ripple');
    r.animate([{ transform: 'scale(.2)', opacity: .5 }, { transform: 'scale(3)', opacity: 0 }], 450).onfinish = () => r.remove();
    if (b.dataset.d === '1' && b.closest('#menu')) {
      const f = dot(e.clientX, e.clientY, 'flyer');
      f.animate([{ transform: 'translate(0,0) scale(1)' }, { transform: `translate(${innerWidth / 2 - e.clientX}px,${innerHeight - 40 - e.clientY}px) scale(.3)` }], { duration: 600, easing: 'cubic-bezier(.5,-.3,.7,1)' }).onfinish = () => f.remove();
    }
  }, true);
  const menu = document.getElementById('menu');
  if (!menu) return;
  const shown = new Set();
  const watch = new IntersectionObserver(list => list.forEach(x => {
    if (!x.isIntersecting) return;
    x.target.animate([{ opacity: 0, transform: 'translateY(24px)' }, { opacity: 1, transform: 'none' }], { duration: 400, easing: 'ease-out' });
    shown.add(x.target.querySelector('[data-fav]')?.dataset.fav);
    watch.unobserve(x.target);
  }), { threshold: .1 });
  new MutationObserver(() => {
    watch.disconnect();
    menu.querySelectorAll('.guest-menu-item').forEach(el => { if (!shown.has(el.querySelector('[data-fav]')?.dataset.fav)) watch.observe(el); });
  }).observe(menu, { childList: true });
})();
// Keep the floating buttons off the order form: hide them while it fills the upper half of the screen.
(() => {
  const cart = document.getElementById('cart');
  if (cart && window.IntersectionObserver) new IntersectionObserver(([x]) => document.body.classList.toggle('in-cart', x.isIntersecting), { rootMargin: '0px 0px -50% 0px' }).observe(cart);
})();
