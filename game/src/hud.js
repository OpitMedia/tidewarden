// The HUD: tide dial, breath, bell compass, hotbar and the two end cards.
import { BLOCKS, HOTBAR } from './blocks.js';

const css = (color) => `rgb(${Math.round(color[0] * 255)},${Math.round(color[1] * 255)},${Math.round(color[2] * 255)})`;

export class Hud {
  constructor() {
    this.el = {
      hud: document.getElementById('hud'),
      phase: document.getElementById('tidephase'),
      next: document.getElementById('tidenext'),
      count: document.getElementById('tidecount'),
      bar: document.getElementById('tidebar'),
      depth: document.getElementById('depth'),
      objective: document.getElementById('objective'),
      oxy: document.getElementById('oxytext'),
      oxybar: document.getElementById('oxybar'),
      oxyfill: document.querySelector('#oxybar > i'),
      compass: document.getElementById('compass'),
      arrow: document.getElementById('compassarrow'),
      cname: document.getElementById('compassname'),
      cdist: document.getElementById('compassdist'),
      marks: document.getElementById('bellmarks'),
      score: document.getElementById('scorenum'),
      salt: document.getElementById('saltline'),
      hotbar: document.getElementById('hotbar'),
      prompt: document.getElementById('prompt'),
      toast: document.getElementById('toast'),
      title: document.getElementById('title'),
      end: document.getElementById('end'),
      endTitle: document.getElementById('endtitle'),
      endSub: document.getElementById('endsub'),
      endScore: document.getElementById('endscore'),
      endStats: document.getElementById('endstats'),
      best: document.getElementById('bestnum'),
      loading: document.getElementById('loading'),
      vignette: document.getElementById('vignette'),
      err: document.getElementById('err'),
    };
    this.slots = [];
    this.buildHotbar();
    this.toastTimer = 0;
  }

  buildHotbar() {
    this.el.hotbar.innerHTML = '';
    HOTBAR.forEach((id, i) => {
      const slot = document.createElement('div');
      slot.className = 'slot';
      const sw = document.createElement('div');
      sw.className = 'swatch';
      sw.style.background = css(BLOCKS[id].color);
      sw.style.boxShadow = `inset 0 1px 0 rgba(255,255,255,.4), inset 0 -4px 8px rgba(0,0,0,.35), 0 0 12px ${css(BLOCKS[id].color)}55`;
      const key = document.createElement('div');
      key.className = 'key';
      key.textContent = String(i + 1);
      const count = document.createElement('div');
      count.className = 'count';
      count.textContent = '0';
      slot.append(sw, key, count);
      this.el.hotbar.append(slot);
      this.slots.push({ slot, count });
    });
  }

  showTitle(best) {
    this.el.title.classList.remove('hidden');
    this.el.hud.classList.remove('on');
    this.el.best.textContent = String(best);
    this.el.vignette.classList.add('hidden');
  }

  hideTitle() {
    this.el.title.classList.add('hidden');
    this.el.hud.classList.add('on');
    this.el.vignette.classList.remove('hidden');
  }

  setLoading(on) {
    this.el.loading.classList.toggle('hidden', !on);
  }

  error(message) {
    this.el.err.classList.remove('hidden');
    this.el.err.textContent = message;
    this.el.loading.classList.add('hidden');
  }

  update(state) {
    const { tide, player, bellsRung, score, saltglass, target, selected, inventory, depth, nearestBell } = state;

    const ph = tide.phase;
    this.el.phase.textContent = ph.name;
    this.el.phase.className = ph.name === 'FLOOD' ? 'flood' : ph.name === 'LOW TIDE' ? 'low' : ph.name === 'HIGH TIDE' ? 'high' : '';
    this.el.next.textContent = `${ph.next.toLowerCase()} in`;
    const secs = Math.max(0, Math.ceil(ph.until));
    this.el.count.textContent = `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
    this.el.bar.style.width = `${Math.round(tide.breath * 100)}%`;
    this.el.depth.textContent = depth > 0.4
      ? `SEA ${tide.level.toFixed(1)}  ·  ${depth.toFixed(1)}m BELOW`
      : `SEA ${tide.level.toFixed(1)}  ·  ABOVE TIDE`;

    const oxygenPct = Math.max(0, Math.round((player.oxygen / player.maxOxygen) * 100));
    this.el.oxy.textContent = String(oxygenPct);
    this.el.oxyfill.style.width = `${oxygenPct}%`;
    this.el.oxybar.classList.toggle('low', oxygenPct < 30);

    this.el.objective.textContent = bellsRung >= 6
      ? 'Climb the Bellspire · ring the Great Bell'
      : `Ring the six bells · ${bellsRung} of 6`;
    this.el.score.textContent = score.toLocaleString('en-US');
    this.el.salt.textContent = `SALTGLASS ${saltglass}`;
    const marks = this.el.marks.children;
    for (let i = 0; i < marks.length; i++) marks[i].classList.toggle('on', i < bellsRung);

    // compass points at the closest un-rung bell
    if (nearestBell) {
      const dx = nearestBell.x + 0.5 - player.pos[0];
      const dz = nearestBell.z + 0.5 - player.pos[2];
      const dy = nearestBell.y + 0.5 - (player.pos[1] + 1.5);
      const dist = Math.hypot(dx, dz, dy);
      const bearing = Math.atan2(dx, dz);
      let rel = bearing - player.yaw;
      while (rel > Math.PI) rel -= Math.PI * 2;
      while (rel < -Math.PI) rel += Math.PI * 2;
      this.el.arrow.style.transform = `rotate(${rel}rad)`;
      this.el.cname.textContent = nearestBell.name;
      this.el.cdist.textContent = `${dist.toFixed(0)}m${nearestBell.y > tide.level + 1 ? ' ↑' : ''}`;
    } else {
      this.el.arrow.style.transform = 'rotate(0rad)';
      this.el.cname.textContent = 'The Bellspire';
      const dx = state.spire.x - player.pos[0];
      const dz = state.spire.z - player.pos[2];
      this.el.cdist.textContent = `${Math.hypot(dx, dz).toFixed(0)}m`;
    }

    // hotbar
    for (let i = 0; i < this.slots.length; i++) {
      const { slot, count } = this.slots[i];
      slot.classList.toggle('sel', i === selected);
      const n = inventory[HOTBAR[i]] ?? 0;
      count.textContent = String(n);
      count.style.color = n === 0 ? '#8d8271' : '#f4ead6';
    }

    // mine prompt
    if (target) {
      const name = BLOCKS[target.id].name.toLowerCase();
      this.el.prompt.classList.add('on');
      this.el.prompt.innerHTML = `Hold <b>LMB</b> to mine ${name}`;
    } else if (nearestBell && nearestBell.near) {
      this.el.prompt.classList.add('on');
      this.el.prompt.innerHTML = `<b>E</b> — ring ${nearestBell.name}`;
    } else {
      this.el.prompt.classList.remove('on');
    }
  }

  toast(text, seconds = 3) {
    this.el.toast.textContent = text;
    this.el.toast.classList.add('on');
    this.toastTimer = seconds;
  }

  tickToast(dt) {
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.el.toast.classList.remove('on');
    }
  }

  showEnd(win, score, stats) {
    this.el.end.classList.remove('hidden');
    this.el.hud.classList.remove('on');
    this.el.endTitle.textContent = win ? 'THE TIDE ANSWERS' : 'THE SEA KEPT YOU';
    this.el.endSub.textContent = win
      ? 'All six bells are ringing over the drowned city.'
      : 'Your breath ran out below the waterline. The atoll keeps its bells.';
    this.el.endScore.textContent = score.toLocaleString('en-US');
    this.el.endStats.innerHTML = stats.map(([k, v]) => `<span>${k}</span><b>${v}</b>`).join('');
    this.el.vignette.classList.remove('hidden');
  }

  hideEnd() {
    this.el.end.classList.add('hidden');
  }
}
