// bots.js – KI-Gegner für den Solo-Modus.
// Ein Bot sucht sich ein Ziel, läuft hin, schlägt abwechselnd mit beiden Händen, setzt Kopfstöße ein,
// greift Gegner, trägt sie zum nächsten Abgrund und wirft sie hinunter. Er erkennt Kanten und Gruben
// per Strahltest, springt über Hindernisse und über heranrasende Schilder und weckt sich im K.o. durch Hämmern.
// Schnittstelle (main.js): new Bot(ragdoll, getPlayers); bot.update(dt)
import { CANNON } from './physics.js';

const DIRS = Array.from({ length: 8 }, (_, k) => ({ x: Math.cos(k * Math.PI / 4), z: Math.sin(k * Math.PI / 4) }));
const blank = () => ({ moveX: 0, moveY: 0, sprint: false, lh: false, rh: false, jump: false, head: false, lift: false });

export class Bot {
  constructor(rag, getPlayers) {
    this.rag = rag; this.getPlayers = getPlayers;
    this.skill = .6 + Math.random() * .4;                      // 0.6 bis 1.0: wie schnell und treffsicher
    this.t = Math.random() * 5; this.mode = 'chase'; this.modeT = 0;
    this.target = null; this.retarget = 0; this.scanT = 0;
    this.nearW = Array(8).fill(0); this.near = Array(8).fill(true); this.far = Array(8).fill(true);   // true = sicherer Boden in dieser Richtung
    this.refY = 0; this.strafe = Math.random() < .5 ? 1 : -1; this.jumpCd = 0;
    this.lastX = 0; this.lastZ = 0; this.stuckT = 0; this.stuck = 0; this.punchSide = 0;
  }

  get G() { return window.__game; }

  ground(x, z) {                                            // Höhe des Bodens bei (x,z) oder null
    const p = this.rag.position;
    const hit = this.G.physics.raycast({ x, y: p.y + .5, z }, { x, y: p.y - 4.5, z });
    return hit ? hit.point.y : null;
  }
  unsafe(x, z) {
    const y = this.ground(x, z), killY = this.G.map ? this.G.map.killY : -50;
    return y === null || y < this.refY - 1 || y < killY;
  }
  scan() {
    const p = this.rag.position, own = this.ground(p.x, p.z);
    this.refY = own === null ? p.y - .95 : own;
    DIRS.forEach((d, k) => {
      const close = this.unsafe(p.x + d.x * 1.1, p.z + d.z * 1.1), mid = this.unsafe(p.x + d.x * 2.2, p.z + d.z * 2.2);
      this.near[k] = !(close || mid);
      this.nearW[k] = close ? 2 : (mid ? .7 : 0);        // naher Rand zählt stärker als ferner
      this.far[k] = !this.unsafe(p.x + d.x * 5, p.z + d.z * 5);
    });
  }

  pickTarget() {
    const r = this.rag, p = r.position; let best = null, bs = 1e9;
    for (const q of this.getPlayers()) {
      if (q.rag === r || !q.rag.alive || q.lives <= 0) continue;
      const d = Math.hypot(q.rag.position.x - p.x, q.rag.position.z - p.z);
      const s = d - Math.min(q.rag.stun, 100) * .04 - (q.rag.ko ? 4 : 0);
      if (s < bs) { bs = s; best = q; }
    }
    this.target = best;
  }

  // Schnell heranfliegendes Hindernis (Schild, Zug): springen, wenn es gleich ankommt.
  incoming() {
    const p = this.rag.position;
    for (const l of this.G.physics.links) {
      const b = l.body; if (b.type !== CANNON.Body.KINEMATIC) continue;
      const v = b.velocity, sp = Math.hypot(v.x, v.z); if (sp < 8) continue;
      const rx = p.x - b.position.x, rz = p.z - b.position.z, vx = v.x / sp, vz = v.z / sp;
      const along = rx * vx + rz * vz, perp = Math.abs(-rx * vz + rz * vx);
      if (along > 1.2 && along < 4.5 && perp < 6 && Math.abs(b.position.y - p.y) < 2.5) return true;
    }
    return false;
  }

  update(dt) {
    const r = this.rag, I = blank(); this.t += dt;
    if (!r.alive) return r.setInput(I, 0);
    if (r.ko) {                                                              // aufwachen durch Hämmern
      const f = Math.floor(this.t * (7 + this.skill * 3)) % 2 === 0;
      I.jump = f; I.lh = !f; return r.setInput(I, 0);
    }
    const p = r.position;
    this.scanT -= dt; if (this.scanT <= 0) { this.scanT = .12; this.scan(); }
    this.retarget -= dt;
    if (this.retarget <= 0 || !this.target || !this.target.rag.alive || this.target.lives <= 0) { this.retarget = .5 + (1 - this.skill) * 1.2; this.pickTarget(); }
    this.jumpCd -= dt; this.modeT -= dt;

    const tp = this.target;
    let dx = 0, dz = 0, d = 99;
    if (tp) { dx = tp.rag.position.x - p.x; dz = tp.rag.position.z - p.z; d = Math.hypot(dx, dz) || 1; }
    let mx = tp ? dx / d : 0, mz = tp ? dz / d : 0;

    // Bewusstlosen Gegner in Reichweite: hochheben und zum Abgrund tragen
    if (tp && tp.rag.ko && !tp.rag.carriedBy && d < 2.6 && this.mode !== 'carry') { this.mode = 'carry'; this.modeT = 7; }

    // Zustandsmaschine
    if (this.mode === 'chase') {
      if (tp && d < 1.7) { this.mode = 'fight'; this.modeT = 1 + Math.random() * 1.5; }
      if (d > 5) I.sprint = true;
    } else if (this.mode === 'fight') {
      if (!tp || d > 2.6) this.mode = 'chase';
      else {
        mx = -dz / d * this.strafe * .4; mz = dx / d * this.strafe * .4;       // seitlich kreisen
        const c = (this.t * (2.2 + this.skill)) % 2;
        if (c < .45) I.lh = true; else if (c > 1 && c < 1.45) I.rh = true;     // abwechselnd schlagen
        if (d < 1.3 && Math.random() < .01 + .01 * this.skill) I.head = true;
        if (this.modeT <= 0) {
          this.strafe *= -1; this.modeT = 1 + Math.random() * 1.5;
          if (tp.rag.ko || Math.random() < .12 + .18 * this.skill) { this.mode = 'grab'; this.modeT = 1; }
        }
      }
    } else if (this.mode === 'grab') {
      I.lh = I.rh = true; mx = dx / d * .3; mz = dz / d * .3;
      if (r.hands && r.hands.some(h => h.grip)) { this.mode = 'carry'; this.modeT = 5; }
      else if (this.modeT <= 0 || !tp || d > 2.4) { this.mode = 'fight'; this.modeT = 1; }
    } else if (this.mode === 'carry') {
      const holding = r.carry || (r.hands && r.hands.some(h => h.grip)), age = 7 - this.modeT;
      I.lift = true; if (!r.carry) I.lh = I.rh = true;
      const k = this.far.findIndex(s => !s);                                   // Richtung zum nächsten Abgrund
      if (k >= 0) { mx = DIRS[k].x; mz = DIRS[k].z; }
      else {                                                                  // kein Abgrund in Sicht: nach außen laufen
        const sp = (this.G.map && this.G.map.spawns) || [[0, 0, 0]];
        const cx = sp.reduce((a, q) => a + q[0], 0) / sp.length, cz = sp.reduce((a, q) => a + q[2], 0) / sp.length;
        const ox = p.x - cx, oz = p.z - cz, ol = Math.hypot(ox, oz) || 1; mx = ox / ol; mz = oz / ol;
      }
      const kn = this.near.findIndex(s => !s);
      if (age > .4 && (this.modeT <= 0 || kn >= 0 || !holding)) {              // loslassen = werfen
        I.lift = false; I.lh = I.rh = false; this.mode = 'fight'; this.modeT = .6;
      }
    }

    // Schmale Lücken Richtung Ziel (z. B. zwischen den LKWs) überspringen, wenn dahinter sicherer Boden liegt
    let cross = -1;
    if (this.mode === 'chase' && tp && d < 9 && r.grounded) {
      const kk = ((Math.round(Math.atan2(mz, mx) / (Math.PI / 4)) % 8) + 8) % 8;
      if (this.far[kk] && this.nearW[kk] > 0) cross = kk;
    }
    if (cross >= 0) { I.sprint = true; if (this.nearW[cross] >= 2 && this.jumpCd <= 0) { I.jump = true; this.jumpCd = .9; } }

    // Kanten und Gruben meiden (nicht beim Tragen zum Abgrund)
    if (this.mode !== 'carry') {
      DIRS.forEach((dir, k) => { const w = this.nearW[k]; if (w && k !== cross) { mx -= dir.x * w; mz -= dir.z * w; } });
    }
    if (r.stun > 70 && tp) { mx = -dx / d; mz = -dz / d; }                    // angeschlagen: zurückweichen
    const m = Math.hypot(mx, mz); if (m > 1) { mx /= m; mz /= m; }

    // Springen: Hindernis vor den Füßen, Schild im Anflug, festgesteckt
    const ahead = this.G.physics.raycast({ x: p.x, y: p.y - .5, z: p.z }, { x: p.x + mx * 1.1, y: p.y - .5, z: p.z + mz * 1.1 });
    if (this.jumpCd <= 0 && r.grounded && ((m > .3 && ahead) || this.incoming() || this.stuck > 1)) { I.jump = true; this.jumpCd = .9; this.stuck = 0; }
    this.stuckT += dt;
    if (this.stuckT >= .5) {
      this.stuckT = 0;
      const moved = Math.hypot(p.x - this.lastX, p.z - this.lastZ);
      this.stuck = (m > .5 && moved < .25 && this.mode === 'chase') ? this.stuck + .5 : 0;
      if (this.stuck > 1.5) this.strafe *= -1;
      this.lastX = p.x; this.lastZ = p.z;
    }

    I.moveX = mx;                                                             // Kamera-Yaw 0: vorwärts = −z
    I.moveY = -mz;
    r.setInput(I, 0);
  }
}
