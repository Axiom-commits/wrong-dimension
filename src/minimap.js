import { CITY, ROADS_X, ROADS_Z, HALF_ROAD } from './cityLayout.js';

// Top-down map centred on the player, north up. Heading arrow shows which way the player or car faces.
export class Minimap {
  constructor(canvas) {
    this.c = canvas;
    this.g = canvas.getContext('2d');
    this.S = 0.9; // pixels per metre
  }

  draw(px, pz, heading, plat, vehicles, target, driving) {
    const g = this.g, W = this.c.width, H = this.c.height;
    const cx = W / 2, cy = H / 2, S = this.S, R = W / 2 - 3;
    const X = (x) => cx + (x - px) * S;
    const Z = (z) => cy + (z - pz) * S;

    g.clearRect(0, 0, W, H);
    g.save();
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = 'rgba(10,22,26,0.85)';
    g.fillRect(0, 0, W, H);

    g.fillStyle = 'rgba(70,74,80,0.95)';
    g.fillRect(X(CITY.cx - CITY.hw), Z(CITY.cz - CITY.hd), 2 * CITY.hw * S, 2 * CITY.hd * S);
    g.fillStyle = 'rgba(28,28,32,1)';
    for (const r of ROADS_X) g.fillRect(X(CITY.cx + r - HALF_ROAD), Z(CITY.cz - CITY.hd), 2 * HALF_ROAD * S, 2 * CITY.hd * S);
    for (const r of ROADS_Z) g.fillRect(X(CITY.cx - CITY.hw), Z(CITY.cz + r - HALF_ROAD), 2 * CITY.hw * S, 2 * HALF_ROAD * S);

    g.fillStyle = 'rgba(150,220,170,0.75)';
    for (const d of plat.discs) {
      g.beginPath();
      g.arc(X(d.x), Z(d.z), Math.max(1.5, Math.sqrt(d.r2) * S), 0, Math.PI * 2);
      g.fill();
    }

    g.fillStyle = 'rgba(235,235,235,0.75)';
    for (const v of vehicles) g.fillRect(X(v.x) - 2, Z(v.z) - 2, 4, 4);

    if (target) {
      let tx = X(target.x), tz = Z(target.z);
      const dx = tx - cx, dy = tz - cy, L = Math.hypot(dx, dy);
      if (L > R - 10) { const k = (R - 10) / L; tx = cx + dx * k; tz = cy + dy * k; }
      g.fillStyle = '#ffd23f';
      g.beginPath();
      g.moveTo(tx, tz - 6); g.lineTo(tx + 6, tz); g.lineTo(tx, tz + 6); g.lineTo(tx - 6, tz);
      g.closePath();
      g.fill();
    }

    const sx = Math.sin(heading), sz = Math.cos(heading);
    const bx = cx - sx * 4, by = cy - sz * 4;
    g.fillStyle = driving ? '#7dffb0' : '#ffffff';
    g.beginPath();
    g.moveTo(cx + sx * 9, cy + sz * 9);
    g.lineTo(bx + sz * 5, by - sx * 5);
    g.lineTo(bx - sz * 5, by + sx * 5);
    g.closePath();
    g.fill();
    g.restore();

    g.strokeStyle = 'rgba(180,255,230,0.6)';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.stroke();
  }
}
