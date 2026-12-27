import * as THREE from 'three';
import { createCharacter, CharacterAnimator } from './character.js';

// Named NPCs at fixed spots in the city. Each has dialogue, a daily routine (where they stand by hour), and a side quest.
export const NPCS = [
  {
    id: 'mara', name: 'Mara', role: 'Cafe owner', gender: 'female',
    look: { hairStyle: 'bun', skin: '#c68c62', hair: '#1a1410', jacket: '#c9a227', pants: '#2b2f3a' },
    home: { x: -170, z: 50 }, work: { x: -175, z: 60 },
    routine: [[0, 'home'], [7, 'work'], [20, 'home']],
    lines: ['Coffee is on, Ember coffee. Six money.', 'Ridge sandwiches sell out by lunch.'],
    quest: {
      id: 'cafe_delivery', title: 'Cafe delivery',
      text: 'Mara needs a sandwich from the Night Market. Buy one, then bring it back to her.',
      steps: [{ kind: 'buy', item: 'sandwich' }, { kind: 'give', npc: 'mara' }],
      reward: { money: 60, xp: 40 },
    },
  },
  {
    id: 'deck', name: 'Deck', role: 'Mechanic', gender: 'male',
    look: { hairStyle: 'short', skin: '#8d5a3b', hair: '#2a2a35', jacket: '#7a2e2e', pants: '#383838' },
    home: { x: -250, z: 80 }, work: { x: -250, z: 66 },
    routine: [[0, 'home'], [8, 'work'], [19, 'home']],
    lines: ['Repair kits are on the garage shelf. Fuel too.', 'A car that hits a wall pays for it. Keep it on the road.'],
    quest: {
      id: 'parts_run', title: 'Parts run',
      text: 'Deck needs a repair kit for a customer. Buy one at the garage parts counter, then give it to him.',
      steps: [{ kind: 'buy', item: 'repair_kit' }, { kind: 'give', npc: 'deck' }],
      reward: { money: 80, xp: 60 },
    },
  },
  {
    id: 'ines', name: 'Ines', role: 'Tourist', gender: 'female',
    look: { hairStyle: 'long', skin: '#f1c7a5', hair: '#b8862f', jacket: '#2f4f6f', pants: '#4a4236' },
    home: { x: -200, z: 150 }, work: { x: -200, z: 150 },
    routine: [[0, 'home'], [10, 'work'], [22, 'home']],
    lines: ['Have you seen the sky isles? Take the lift by the temple.', 'Shards glow when you are close. Keep looking.'],
    quest: null,
  },
];

export const hourOf = (h) => h;

// Position for a routine at a given hour: the most recent routine entry before `h`.
export function routineSpot(npc, h) {
  let state = 'home';
  for (const [start, where] of npc.routine) if (h >= start) state = where;
  return npc[state] || npc.home;
}

export class NpcSystem {
  constructor(scene, groundAt) {
    this.groundAt = groundAt;
    this.list = NPCS.map((def) => {
      const model = createCharacter({ gender: def.gender, ...def.look, shoes: '#1d1c1b' });
      scene.add(model.root);
      const n = { def, root: model.root, anim: new CharacterAnimator(model.rig), x: def.home.x, z: def.home.z, moving: false };
      this.place(n, def.home.x, def.home.z);
      return n;
    });
  }

  place(n, x, z) {
    n.x = x; n.z = z;
    n.root.position.set(x, this.groundAt(x, z), z);
  }

  // Walks each NPC toward their routine spot. Slow and simple: no pathfinding yet.
  update(dt, hour) {
    for (const n of this.list) {
      const spot = routineSpot(n.def, hour);
      const dx = spot.x - n.x, dz = spot.z - n.z, d = Math.hypot(dx, dz);
      n.moving = d > 0.6;
      if (n.moving) {
        const s = Math.min(d, 1.3 * dt);
        this.place(n, n.x + (dx / d) * s, n.z + (dz / d) * s);
        n.root.rotation.y = Math.atan2(dx, dz);
      }
      n.anim.update(dt, n.moving ? 0.35 : 0, true);
    }
  }

  // Nearest NPC within reach of (x, z), or null.
  near(x, z, reach = 3) {
    let best = null, bd = reach;
    for (const n of this.list) {
      const d = Math.hypot(n.x - x, n.z - z);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }
}

// Dialogue and quest state. Pure logic.
export class QuestLog {
  constructor(data = {}) {
    this.active = data.active ?? null;   // { id, step }
    this.done = data.done ?? [];
  }

  // Returns the quest that npcId can offer or check, or null.
  offer(npcId) {
    const def = NPCS.find((n) => n.id === npcId);
    if (!def || !def.quest) return null;
    if (this.done.includes(def.quest.id)) return null;
    if (this.active && this.active.id !== def.quest.id) return null;
    return def.quest;
  }

  start(npcId) {
    const q = this.offer(npcId);
    if (!q) return false;
    if (!this.active) this.active = { id: q.id, step: 0, npc: npcId };
    return true;
  }

  currentStep(questId) {
    if (!this.active || this.active.id !== questId) return null;
    const def = NPCS.flatMap((n) => (n.quest ? [n.quest] : [])).find((q) => q.id === questId);
    return def ? def.steps[this.active.step] : null;
  }

  // Called after a purchase or a hand-over; advances the quest if the step matches.
  advance(kind, arg) {
    if (!this.active) return null;
    const step = this.currentStep(this.active.id);
    if (!step) return null;
    const ok = step.kind === kind && (step.item === arg || step.npc === arg);
    if (!ok) return null;
    this.active.step += 1;
    const def = NPCS.flatMap((n) => (n.quest ? [n.quest] : [])).find((q) => q.id === this.active.id);
    if (this.active.step >= def.steps.length) {
      this.done.push(def.id);
      this.active = null;
      return { finished: def.id, reward: def.reward };
    }
    return { progressed: def.id, step: this.active.step };
  }

  toJSON() { return { active: this.active, done: this.done }; }
}

export const NPC_LINE = (npc, i) => npc.lines[i % npc.lines.length];
