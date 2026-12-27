// Achievements. Each has a test over the game's stats; unlocking is checked once per tick.
export const ACHIEVEMENTS = [
  { id: 'first_steps', name: 'First steps', text: 'Walk around the forest.', test: (s) => s.distanceM >= 20 },
  { id: 'sky_climber', name: 'Sky climber', text: 'Ride a lift to a sky isle.', test: (s) => s.islandsVisited >= 1 },
  { id: 'shard_hunter', name: 'Shard hunter', text: 'Collect 10 ember shards.', test: (s) => s.shardsFound >= 10 },
  { id: 'shard_master', name: 'Shard master', text: 'Collect every ember shard.', test: (s) => s.shardsFound >= s.shardTotal && s.shardTotal > 0 },
  { id: 'first_drive', name: 'Behind the wheel', text: 'Drive a car.', test: (s) => s.drives >= 1 },
  { id: 'crash_test', name: 'Crash test', text: 'Crash a car into something.', test: (s) => s.crashes >= 1 },
  { id: 'shopper', name: 'Shopper', text: 'Buy something from a shop.', test: (s) => s.purchases >= 1 },
  { id: 'mission_one', name: 'Mission one', text: 'Finish the main mission.', test: (s) => s.missionsDone >= 3 },
  { id: 'side_quest', name: 'Good neighbour', text: 'Finish a side quest.', test: (s) => s.sideDone >= 1 },
  { id: 'level_5', name: 'Seasoned', text: 'Reach level 5.', test: (s) => s.level >= 5 },
];

export function checkAchievements(unlocked, stats) {
  const fresh = [];
  for (const a of ACHIEVEMENTS) {
    if (unlocked.includes(a.id)) continue;
    if (a.test(stats)) { unlocked.push(a.id); fresh.push(a); }
  }
  return fresh;
}
