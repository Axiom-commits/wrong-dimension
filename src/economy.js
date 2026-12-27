// Money, shop catalogue, inventory and character progression. Pure logic: no three.js, so it can be tested directly.

export const SHOPS = {
  cafe: {
    name: 'Ember Cafe', items: [
      { id: 'coffee', name: 'Ember coffee', price: 6, heal: 20 },
      { id: 'sandwich', name: 'Ridge sandwich', price: 12, heal: 45 },
    ],
  },
  market: {
    name: 'Night Market', items: [
      { id: 'map', name: 'District map', price: 25 },
      { id: 'flare', name: 'Signal flare', price: 15 },
    ],
  },
  garage_parts: {
    name: 'Garage parts', items: [
      { id: 'repair_kit', name: 'Repair kit', price: 40, repair: 50 },
      { id: 'fuel', name: 'Fuel can', price: 18, fuel: 100 },
    ],
  },
};

export const ITEMS = Object.fromEntries(
  Object.values(SHOPS).flatMap((s) => s.items).map((i) => [i.id, i]),
);

// XP needed to reach each level. Level 1 starts at 0 XP.
export const LEVEL_XP = [0, 50, 120, 220, 360, 540, 760, 1020, 1320, 1680];

export function levelFor(xp) {
  let lv = 1;
  for (let i = 1; i < LEVEL_XP.length; i++) if (xp >= LEVEL_XP[i]) lv = i + 1;
  return lv;
}

export function xpToNext(xp) {
  const lv = levelFor(xp);
  if (lv >= LEVEL_XP.length) return 0;
  return LEVEL_XP[lv] - xp;
}

export class Economy {
  constructor(data = {}) {
    this.money = data.money ?? 120;
    this.xp = data.xp ?? 0;
    this.inventory = { ...(data.inventory || {}) };
    this.stats = { ...{ crashes: 0, shardsFound: 0, missionsDone: 0, distanceM: 0, purchases: 0 }, ...(data.stats || {}) };
  }

  level() { return levelFor(this.xp); }

  buy(itemId) {
    const it = ITEMS[itemId];
    if (!it) return { ok: false, reason: 'unknown item' };
    if (this.money < it.price) return { ok: false, reason: 'Not enough money' };
    this.money -= it.price;
    this.inventory[itemId] = (this.inventory[itemId] || 0) + 1;
    this.stats.purchases += 1;
    return { ok: true, item: it };
  }

  // Uses one item from the inventory. Returns what it did, or an error.
  use(itemId, ctx = {}) {
    const it = ITEMS[itemId];
    if (!it) return { ok: false, reason: 'unknown item' };
    if (!this.inventory[itemId]) return { ok: false, reason: 'You do not have this item' };
    if (it.heal !== undefined && ctx.health !== undefined && ctx.health >= 100) return { ok: false, reason: 'Health is already full' };
    this.inventory[itemId] -= 1;
    if (this.inventory[itemId] <= 0) delete this.inventory[itemId];
    return { ok: true, heal: it.heal || 0, repair: it.repair || 0, fuel: it.fuel || 0 };
  }

  // Adds XP and returns the level-up if one happened.
  award(xp, reason = '') {
    const before = this.level();
    this.xp += xp;
    const after = this.level();
    return { gained: xp, reason, levelUp: after > before ? after : null };
  }

  reward(amount) { this.money += amount; }
}
