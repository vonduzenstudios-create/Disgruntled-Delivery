// The Amazone Shift Report: an official performance review in a dry,
// passive-aggressive corporate HR voice, with a Manager's Comment that reacts
// to the player's actual stats.
import { CONFIG } from '../config.js';
import { totalDamages, deliveryGrade, chaosGrade, driverTitle } from '../scoring.js';
import { logoSVG } from './hud.js';

const money = (n) => '$' + n.toLocaleString('en-US');
const pct = (n) => (isFinite(n) ? Math.round(n * 100) : 0) + '%';

const DAMAGE_ROWS = [
  ['window', 'Windows broken'],
  ['flowerpot', 'Flowerpots destroyed'],
  ['gnome', 'Lawn gnomes toppled'],
  ['mailbox', 'Mailboxes damaged'],
  ['trashcan', 'Trash cans upended'],
  ['flowerbed', 'Flower beds flattened'],
  ['fence', 'Fences compromised'],
  ['carDent', 'Cars dented'],
  ['windshield', 'Windshields cracked'],
  ['carAlarm', 'Car alarms triggered'],
  ['roof', 'Packages on roofs'],
  ['fragile', 'Fragile items destroyed'],
  ['copDent', 'Police cars dented'],
  ['copWreck', 'Police cruisers totaled'],
];

function managerComment(s, accuracy) {
  const d = s.damage;
  const lines = [];
  const push = (prio, text) => lines.push({ prio, text });
  if (d.window >= 6) push(9, `I counted ${d.window} broken windows. We are a delivery company, not a home renovation service.`);
  else if (d.window >= 2) push(5, `${d.window} windows were "opened" by your packages. Doors exist for a reason.`);
  if (d.pedestrian >= 4) push(10, `${d.pedestrian} members of the public were struck by merchandise. Customers are supposed to receive packages, not absorb them.`);
  else if (d.pedestrian >= 1) push(6, `A pedestrian reported being "bonked." Please stop bonking the community.`);
  if (d.roof >= 4) push(8, `${d.roof} packages are now on roofs. We will not be providing ladders.`);
  else if (d.roof >= 1) push(4, `One customer's order is on their roof. Technically on the property. Technically.`);
  if (d.fragile >= 2) push(7, `You destroyed ${d.fragile} FRAGILE items. The label was not a dare.`);
  if (d.gnome >= 4) push(6, `The gnome community has filed a formal grievance (${d.gnome} casualties).`);
  if (d.carAlarm >= 3) push(6, `${d.carAlarm} car alarms. The neighborhood thought it was under siege.`);
  if (s.missed >= 8) push(7, `${s.missed} customers waited by the window all day. They waited for nothing.`);
  if (s.wrong >= 6) push(6, `${s.wrong} packages went to the wrong address. The neighbors now own several things they didn't order.`);
  if (accuracy >= 0.75) push(5, `Delivery accuracy of ${pct(accuracy)} is, frankly, suspicious. Are you okay?`);
  if (s.porch >= 15) push(4, `${s.porch} perfect porch drops. See? You CAN do it.`);
  if (s.maxCombo >= 8) push(8, `Our records indicate a ${s.maxCombo}-event "chaos combo." We don't know what that is and we're afraid to ask.`);
  if (s.damage.stopSign >= 6) push(5, `You ran ${s.damage.stopSign} stop signs. The van is self-driving, but we're blaming you anyway.`);
  if (s.busted) push(11, `You were pulled over mid-shift with ${s.thrown} packages thrown. The police have your van. We have your badge.`);
  if (s.copsWrecked >= 3) push(10, `${s.copsWrecked} police cruisers were forced off the road by our merchandise. Legal would like a word. Several words.`);
  else if (s.copsWrecked >= 1) push(7, `A police cruiser was "delivered" into a ditch. That is not a delivery option we offer.`);
  if (s.stars >= 5) push(9, `You reached a five-star complaint rating. Unfortunately, that is not the five stars we track.`);
  else if (s.stars >= 3) push(6, `The city has filed ${s.stars} stars' worth of complaints against one (1) delivery van.`);
  if (s.roadblocksHit >= 1) push(6, `You drove through a police roadblock. The van is not a battering ram, no matter what the dent says.`);
  if (!lines.length) push(1, `Your performance was unremarkable in every measurable way. We'll circle back.`);
  lines.sort((a, b) => b.prio - a.prio);
  const picked = lines.slice(0, 2).map((l) => l.text);
  const signoff = s.chaosScore > s.deliveryScore * 2
    ? 'Your break has been rescheduled to never.'
    : s.deliveryScore > 2500 ? 'Keep up the bare minimum.' : 'Let\'s touch base. Soon. In my office.';
  return picked.join(' ') + ' ' + signoff;
}

export function buildReport(s) {
  const thrown = Math.max(1, s.thrown);
  const delivered = s.porch + s.yard + s.window;
  const accuracy = delivered / thrown;
  const dmgTotal = totalDamages(s);
  let mostHouse = null, mostVal = 0;
  for (const [addr, v] of s.houseChaos) if (v > mostVal) { mostVal = v; mostHouse = addr; }
  const dGrade = deliveryGrade(s), cGrade = chaosGrade(s);
  const title = driverTitle(s);
  const minutes = Math.max(1, Math.round((s.endTime - s.startTime) / 60000));
  const empId = 'AZ-' + (40000 + Math.floor(Math.random() * 59999));

  const row = (label, value, note = '') => `<tr><td>${label}${note ? `<span class="note">${note}</span>` : ''}</td><td>${value}</td></tr>`;
  const dmgRows = DAMAGE_ROWS.map(([k, label]) => {
    const n = s.damage[k] || 0;
    const cost = n * (CONFIG.chaos[k]?.cost || 0);
    return `<tr class="${n ? '' : 'zero'}"><td>${label}</td><td>${n}</td><td>${money(cost)}</td></tr>`;
  }).join('');

  return `
  <div class="report-header">
    <div class="report-logo">${logoSVG()}</div>
    <div class="report-title">
      <h1>Amazone Shift Report</h1>
      <div class="report-sub">Associate Performance Review &middot; Last-Mile Fulfillment Division</div>
    </div>
  </div>
  <div class="report-meta">
    <span>Associate ID: <b>${empId}</b></span>
    <span>Route: Maple / Oak / Elm / Birch</span>
    <span>Shift length: ${minutes} min (unpaid overtime: ${minutes} min)</span>
  </div>

  <div class="report-grid">
    <section>
      <h2>1. Deliveries</h2>
      <table>
        ${row('Perfect porch drops', s.porch)}
        ${row('Yard drops', s.yard, 'Customer may need to "look around"')}
        ${row('Through-the-window deliveries', s.window, 'Technically indoors')}
        ${row('Wrong addresses', s.wrong)}
        ${row('Missed customers', s.missed)}
        ${row('Lost in transit', s.lost, 'Road, sidewalk, or the void')}
        ${row('Delivery accuracy', `<b>${pct(accuracy)}</b>`)}
      </table>
    </section>

    <section>
      <h2>2. Property Damage, Itemized</h2>
      <table class="dmg">
        <tr class="th"><td>Item</td><td>Qty</td><td>Cost</td></tr>
        ${dmgRows}
        <tr class="total"><td>Total Damages</td><td></td><td>${money(dmgTotal)}</td></tr>
      </table>
      <div class="deduct">To be deducted from your paycheck.</div>
    </section>

    <section>
      <h2>3. Public Relations</h2>
      <table>
        ${row('Pedestrians bonked', s.damage.pedestrian)}
        ${row('Near-misses', s.damage.nearMiss, 'Still counts as "engagement"')}
        ${row('Stop signs run', s.damage.stopSign)}
        ${row('Honks received', s.honks)}
        ${row('Complaint rating', s.stars ? '&#9733;'.repeat(s.stars) + '&#9734;'.repeat(5 - s.stars) : 'None filed', s.stars ? `${s.complaints.toLocaleString()} complaints` : '')}
        ${row('Cruisers run off the road', s.copsWrecked)}
        ${row('Spike strips / roadblocks hit', `${s.spikesHit} / ${s.roadblocksHit}`)}
        ${row('Shift ended by', s.busted ? '<b>POLICE (BUSTED)</b>' : 'Running out of boxes')}
      </table>
      <h2>4. Highlights</h2>
      <table>
        ${row('Longest throw', s.longestThrow ? `${s.longestThrow.toFixed(1)} m` : '&mdash;', s.longestThrowType)}
        ${row('Biggest chaos combo', s.maxCombo ? `${s.maxCombo}&times;` : '&mdash;')}
        ${row('Most damaged house', mostHouse ? `#${mostHouse}` : 'None. Suspicious.', mostHouse ? `${money(mostVal)} in damages` : '')}
      </table>
    </section>

    <section class="ratings">
      <h2>5. Final Ratings</h2>
      <div class="rating-boxes">
        <div class="rating"><div class="r-label">Delivery Score</div><div class="r-score">${s.deliveryScore.toLocaleString()}</div><div class="r-grade">${dGrade}</div></div>
        <div class="rating chaos"><div class="r-label">Chaos Score</div><div class="r-score">${s.chaosScore.toLocaleString()}</div><div class="r-grade">${cGrade}</div></div>
      </div>
      <div class="title-box">Driver Title: <b>${title}</b></div>
    </section>
  </div>

  <div class="manager">
    <div class="m-head">Manager's Comment</div>
    <p>&ldquo;${managerComment(s, accuracy)}&rdquo;</p>
    <div class="m-sign">&mdash; Brenda K., Regional Fulfillment Manager &middot; <i>Welcome to the Zone.</i></div>
  </div>
  <div class="report-actions">
    <button id="restart-btn" class="btn-primary">Clock In Again</button>
  </div>`;
}
