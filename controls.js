// controls.js – führt Tastatur, Maus und das Touch-HUD (ui.input) zu einem Eingabezustand zusammen
// und liefert die Kamera-Drehung (Maus mit Pointer-Lock, Wischen auf dem Touchscreen, Pfeiltasten).
// Tasten: WASD bewegen · Q sprinten · Leertaste springen · Linksklick/Rechtsklick Hände (halten = greifen)
//         Shift Kopfstoß · E oder Strg halten = bewusstlose Gegner hochheben, loslassen = werfen
//         Maus oder Pfeiltasten drehen die Kamera, Mausrad zoomt.
import { ui } from './ui.js';

const KEYS = {
  KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
  ArrowLeft: 'camL', ArrowRight: 'camR', ArrowUp: 'camU', ArrowDown: 'camD',
  Space: 'jump', ShiftLeft: 'head', ShiftRight: 'head',
  KeyE: 'lift', ControlLeft: 'lift', ControlRight: 'lift', KeyQ: 'sprint',
};

export class Controls {
  constructor() {
    this.keys = new Set();
    this.mouse = { lh: false, rh: false };
    this.look = { x: 0, y: 0 }; this.zoom = 0;
    this.canvas = document.getElementById('game-canvas');
    this.out = { moveX: 0, moveY: 0, sprint: false, lh: false, rh: false, jump: false, head: false, lift: false };

    addEventListener('keydown', e => {
      const a = KEYS[e.code]; if (!a) return;
      if (ui.inHUD) e.preventDefault();
      this.keys.add(a);
    });
    addEventListener('keyup', e => { const a = KEYS[e.code]; if (a) this.keys.delete(a); });
    addEventListener('blur', () => { this.keys.clear(); this.mouse.lh = this.mouse.rh = false; });

    addEventListener('mousedown', e => {
      if (!ui.inHUD || ui.screen !== null || e.target.closest('button')) return;
      // Erster Klick im Spiel fängt die Maus ein (Kamera per Mausbewegung).
      if (ui.inputMode === 'desktop' && !document.pointerLockElement && this.canvas.requestPointerLock) this.canvas.requestPointerLock();
      if (e.button === 0) this.mouse.lh = true;
      if (e.button === 2) this.mouse.rh = true;
      e.preventDefault();
    });
    addEventListener('mouseup', e => {
      if (e.button === 0) this.mouse.lh = false;
      if (e.button === 2) this.mouse.rh = false;
    });
    addEventListener('mousemove', e => {
      if (document.pointerLockElement) { this.look.x += e.movementX; this.look.y += e.movementY; }
    });
    addEventListener('wheel', e => { if (ui.inHUD && ui.screen === null) this.zoom += e.deltaY * .004; }, { passive: true });
    // Esc gibt die Maus frei: dann öffnet sich die Pause.
    document.addEventListener('pointerlockchange', () => {
      if (!document.pointerLockElement && ui.inHUD && ui.screen === null) ui.pause();
    });
  }

  // Kamera-Drehung seit dem letzten Aufruf: { yaw, pitch, zoom } in Radiant bzw. Metern.
  takeLook(dt) {
    const k = this.keys, m = this.look, t = ui.takeLook ? ui.takeLook() : { x: 0, y: 0 };
    const yaw = -(m.x * .0035) - t.x * .006 + ((k.has('camL') ? 1 : 0) - (k.has('camR') ? 1 : 0)) * 2.2 * dt;
    const pitch = m.y * .003 + t.y * .005 + ((k.has('camD') ? 1 : 0) - (k.has('camU') ? 1 : 0)) * 1.4 * dt;
    const zoom = this.zoom; m.x = m.y = 0; this.zoom = 0;
    return { yaw, pitch, zoom };
  }

  // Wird pro Frame aufgerufen. Touch-HUD und Tastatur funktionieren gleichzeitig.
  poll() {
    const k = this.keys, t = ui.input, o = this.out;
    const clamp = v => Math.max(-1, Math.min(1, v));
    o.moveX = clamp((k.has('right') ? 1 : 0) - (k.has('left') ? 1 : 0) + t.moveX);
    o.moveY = clamp((k.has('up') ? 1 : 0) - (k.has('down') ? 1 : 0) + t.moveY);
    o.sprint = k.has('sprint') || t.sprint;
    o.jump = k.has('jump') || t.jump;
    o.head = k.has('head') || t.head;
    o.lift = k.has('lift') || t.lift;
    o.lh = this.mouse.lh || t.lh;
    o.rh = this.mouse.rh || t.rh;
    return o;
  }
}
