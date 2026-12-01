// Complaint stars (top right), the pull-over meter, the rear-door DROP button
// and touch lane buttons. Builds its own DOM inside #hud.
const STAR = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.8l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.9l-6.4 3.5L7 14.3l-5.3-5 7.2-.9z"/></svg>`;

export class WantedHUD {
  constructor({ onLane, onDrop } = {}) {
    const hud = document.getElementById('hud');
    const el = document.createElement('div');
    el.className = 'scanner wanted';
    el.innerHTML = `
      <div class="lbl">COMPLAINTS FILED</div>
      <div class="stars">${STAR.repeat(5)}</div>
      <div class="star-progress"><div></div></div>
      <div class="bust hidden"><div class="bust-fill"></div><span>PULL-OVER</span></div>`;
    hud.appendChild(el);
    this.el = el;
    this.stars = [...el.querySelectorAll('.stars svg')];
    this.progress = el.querySelector('.star-progress div');
    this.bust = el.querySelector('.bust');
    this.bustFill = el.querySelector('.bust-fill');

    const drop = document.createElement('button');
    drop.className = 'drop-btn hidden';
    drop.innerHTML = 'DROP BOX <small>S / &darr; / Space</small>';
    drop.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); onDrop?.(); });
    hud.appendChild(drop);
    this.drop = drop;

    const lanes = document.createElement('div');
    lanes.className = 'lane-btns';
    lanes.innerHTML = '<button data-d="-1" aria-label="Lane left">&#9664;</button><button data-d="1" aria-label="Lane right">&#9654;</button>';
    lanes.querySelectorAll('button').forEach((b) => b.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); onLane?.(+b.dataset.d); }));
    hud.appendChild(lanes);

    this.shown = -1;
    this.shownBust = -1;
  }

  setStars(n, progress) {
    if (n !== this.shown) {
      this.stars.forEach((s, i) => s.classList.toggle('on', i < n));
      if (n > this.shown && this.shown >= 0) { this.el.classList.remove('flash'); void this.el.offsetWidth; this.el.classList.add('flash'); }
      this.el.classList.toggle('hot', n >= 3);
      this.shown = n;
    }
    this.progress.style.width = (n >= 5 ? 100 : progress * 100) + '%';
  }

  setBust(v, active) {
    const pct = Math.round(v);
    const show = active || pct > 0;
    if (pct === this.shownBust && show === this.bustShown) return;
    this.shownBust = pct; this.bustShown = show;
    this.bust.classList.toggle('hidden', !show);
    this.bustFill.style.width = pct + '%';
    this.bust.classList.toggle('danger', pct >= 70);
  }

  setDrop(visible) { this.drop.classList.toggle('hidden', !visible); }
}
