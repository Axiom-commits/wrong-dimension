// Main mission chain. Each step's completion check lives in main.js, where the game state is.
export const MISSIONS = [
  {
    id: 'car', title: 'Find a car',
    text: 'Follow the beacon to the city and get into a parked car (ENTER or F).',
    target: 'plaza',
  },
  {
    id: 'plaza', title: 'Drive to the plaza',
    text: 'Drive into the central plaza in the city.',
    target: 'plaza',
  },
  {
    id: 'garage', title: 'Park at the garage',
    text: 'Drive at least 30 m, park by the garage door and get out.',
    target: 'garage',
  },
];

export const FREE_ROAM = 'Free roam: explore, drive and collect shards.';
