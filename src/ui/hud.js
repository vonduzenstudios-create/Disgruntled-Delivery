// Scanner-style HUD in Amazone teal and yellow.
const BOLT = `<svg class="bolt" viewBox="0 0 100 100" aria-hidden="true"><polygon points="8,12 92,12 42,50 72,50 12,98 34,60 8,60 46,26 8,26"/></svg>`;
export function logoSVG() {
  return `<span class="logo"><span>ama</span>${BOLT}<span>one</span></span>`;
}

const MORALE = [
  { at: 0, label: 'Dead Inside', face: 'tired' },
  { at: 300, label: 'Detached', face: 'meh' },
  { at: 900, label: 'Unbothered', face: 'smirk' },
  { at: 2000, label: 'Feral', face: 'grin' },
  { at: 3800, label: 'UNHINGED', face: 'unhinged' },
];

function faceSVG(kind) {
  const skin = { tired: '#f7e3a1', meh: '#f9dc7a', smirk: '#ffd23f', grin: '#ffb23f', unhinged: '#ff7a59' }[kind];
  let eyes = '', mouth = '', extra = '';
  switch (kind) {
    case 'tired':
      eyes = `<path d="M27 42 h14 M59 42 h14" stroke="#333" stroke-width="5" stroke-linecap="round"/><path d="M27 48 q7 5 14 0 M59 48 q7 5 14 0" stroke="#8a6d3b" stroke-width="3" fill="none"/>`;
      mouth = `<path d="M36 72 h28" stroke="#333" stroke-width="5" stroke-linecap="round"/>`;
      break;
    case 'meh':
      eyes = `<circle cx="34" cy="42" r="5" fill="#333"/><circle cx="66" cy="42" r="5" fill="#333"/><path d="M26 34 l16 3 M74 34 l-16 3" stroke="#333" stroke-width="4" stroke-linecap="round"/>`;
      mouth = `<path d="M36 72 q14 -4 28 2" stroke="#333" stroke-width="5" fill="none" stroke-linecap="round"/>`;
      break;
    case 'smirk':
      eyes = `<path d="M27 42 q7 -6 14 0" stroke="#333" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="66" cy="41" r="5" fill="#333"/>`;
      mouth = `<path d="M34 68 q18 10 32 -6" stroke="#333" stroke-width="5" fill="none" stroke-linecap="round"/>`;
      break;
    case 'grin':
      eyes = `<circle cx="34" cy="40" r="8" fill="#fff" stroke="#333" stroke-width="3"/><circle cx="66" cy="40" r="8" fill="#fff" stroke="#333" stroke-width="3"/><circle cx="35" cy="41" r="3.5" fill="#333"/><circle cx="64" cy="39" r="3.5" fill="#333"/>`;
      mouth = `<path d="M26 62 q24 26 48 0 z" fill="#fff" stroke="#333" stroke-width="4" stroke-linejoin="round"/><path d="M38 64 v8 M50 65 v10 M62 64 v8" stroke="#333" stroke-width="2"/>`;
      break;
    case 'unhinged':
      eyes = `<circle cx="33" cy="40" r="11" fill="#fff" stroke="#333" stroke-width="3"/><circle cx="68" cy="38" r="7" fill="#fff" stroke="#333" stroke-width="3"/><path d="M33 40 m-6 0 a6 6 0 1 0 6 -6 a3 3 0 1 0 -3 3" stroke="#333" stroke-width="2.5" fill="none"/><circle cx="68" cy="38" r="2.5" fill="#333"/>`;
      mouth = `<path d="M22 60 q28 34 56 -2 z" fill="#5a1010" stroke="#333" stroke-width="4" stroke-linejoin="round"/><path d="M24 61 h54" stroke="#fff" stroke-width="5"/><ellipse cx="54" cy="78" rx="8" ry="6" fill="#ff6b8a"/>`;
      extra = `<path d="M78 18 q4 8 0 14" stroke="#4dc3ff" stroke-width="3" fill="#bfe9ff"/>`;
      break;
  }
  return `<svg viewBox="0 0 100 100" class="face face-${kind}"><circle cx="50" cy="52" r="44" fill="${skin}" stroke="#05393b" stroke-width="5"/>${eyes}${mouth}${extra}<rect x="20" y="4" width="60" height="16" rx="6" fill="#0aa5a5" stroke="#05393b" stroke-width="3"/><rect x="40" y="9" width="20" height="7" rx="2" fill="#ffd21f"/></svg>`;
}

export class HUD {
  constructor() {
    this.el = document.getElementById('hud');
    this.pkgCount = document.getElementById('pkg-count');
    this.pkgBar = document.getElementById('pkg-bar');
    this.nextPkg = document.getElementById('next-pkg');
    this.delivery = document.getElementById('delivery-score');
    this.chaos = document.getElementById('chaos-score');
    this.comboFill = document.getElementById('combo-fill');
    this.comboLabel = document.getElementById('combo-label');
    this.morale = document.getElementById('morale-face');
    this.moraleLabel = document.getElementById('morale-label');
    this.banner = document.getElementById('combo-banner');
    this.hint = document.getElementById('hint');
    this.flash = document.getElementById('flash');
    document.querySelectorAll('[data-logo]').forEach((n) => { n.innerHTML = logoSVG(); });
    this.moraleLevel = -1;
    this.shownDelivery = 0; this.shownChaos = 0;
  }

  show(v) { this.el.classList.toggle('hidden', !v); }

  setPackages(n, total, nextName) {
    this.pkgCount.textContent = String(n).padStart(2, '0');
    this.pkgBar.style.width = (n / total) * 100 + '%';
    this.nextPkg.textContent = n > 0 ? nextName : 'EMPTY';
    this.nextPkg.classList.toggle('fragile', /FRAGILE/.test(nextName));
  }

  bump(el) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }

  setScores(d, c) {
    if (d !== this.shownDelivery) { this.delivery.textContent = d.toLocaleString(); this.bump(this.delivery.parentElement); this.delivery.parentElement.classList.toggle('neg', d < this.shownDelivery); this.shownDelivery = d; }
    if (c !== this.shownChaos) { this.chaos.textContent = c.toLocaleString(); this.bump(this.chaos.parentElement); this.shownChaos = c; }
    let lvl = 0;
    MORALE.forEach((m, i) => { if (c >= m.at) lvl = i; });
    if (lvl !== this.moraleLevel) {
      this.moraleLevel = lvl;
      this.morale.innerHTML = faceSVG(MORALE[lvl].face);
      this.moraleLabel.textContent = MORALE[lvl].label;
      this.bump(this.morale);
    }
  }

  setCombo(count, timerFrac, mult) {
    this.comboFill.style.width = (count > 1 ? timerFrac * 100 : 0) + '%';
    this.comboLabel.textContent = count > 1 ? `COMBO ×${mult.toFixed(1)}  (${count})` : 'COMBO';
    this.comboLabel.parentElement.classList.toggle('active', count > 1);
  }

  showBanner(text, level) {
    const b = this.banner;
    b.textContent = text;
    b.className = 'combo-banner lvl' + level;
    void b.offsetWidth;
    b.classList.add('show');
  }

  setHint(text) { this.hint.textContent = text; this.hint.classList.toggle('hidden', !text); }

  flashScreen(color = 'rgba(255,255,255,0.35)') {
    this.flash.style.background = color;
    this.flash.classList.remove('go'); void this.flash.offsetWidth; this.flash.classList.add('go');
  }
}
