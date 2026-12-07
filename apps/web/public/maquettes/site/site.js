// Maquette : barre qui prend son filet au défilement, apparitions, onglets Femmes / Hommes.
(() => {
  const nav = document.getElementById('nav');
  const sc = () => nav && nav.classList.toggle('sc', scrollY > 8);
  addEventListener('scroll', sc, { passive: true }); sc();
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll('[data-r]').forEach((el) => io.observe(el));
  document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => {
    b.parentElement.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    document.querySelectorAll('[data-g]').forEach((g) => { g.hidden = g.dataset.g !== b.dataset.t; });
  }));
})();
