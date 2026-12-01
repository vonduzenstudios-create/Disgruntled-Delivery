// Bootstraps the game and handles the three screens:
// Title → gameplay → Amazone Shift Report.
import { Game } from './game.js';
import { preloadModels } from './assets/assets.js';
import { initAudio, play, setMuted } from './assets/audio.js';
import { buildReport } from './ui/report.js';

const $ = (id) => document.getElementById(id);

async function boot() {
  await preloadModels();
  const game = new Game($('game'), {
    onShiftOver: (stats) => {
      setTimeout(() => {
        $('report').innerHTML = buildReport(stats);
        $('report-wrap').classList.remove('hidden');
        requestAnimationFrame(() => $('report-wrap').classList.add('show'));
        play('scannerBeep');
        $('restart-btn').addEventListener('click', clockIn);
      }, 900);
    },
  });
  window.__game = game; // handy for debugging in the console

  function clockIn() {
    initAudio();
    play('scannerBeep');
    $('title').classList.add('hidden');
    $('report-wrap').classList.remove('show');
    $('report-wrap').classList.add('hidden');
    game.start();
  }
  $('clockin-btn').addEventListener('click', clockIn);
  $('loading').classList.add('hidden');
  $('clockin-btn').disabled = false;

  let muted = false;
  $('mute-btn').addEventListener('click', () => {
    muted = !muted; setMuted(muted);
    $('mute-btn').textContent = muted ? '🔇' : '🔊';
  });

  let last = performance.now();
  function frame(now) {
    const dt = (now - last) / 1000;
    last = now;
    game.update(dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error(err);
  $('loading').textContent = 'Something broke before the shift even started: ' + err.message;
});
