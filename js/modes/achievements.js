// Achievements, in separate sets: Free Roam, Tricks, Challenges and Story. Each one reads a
// number (from the player's lifetime stats, Free Swim progress or challenge results) and unlocks
// when it reaches its goal. Pure logic (no three.js), so it can be tested in Node.
import { PLACES } from '../world/heights.js';
import { CHALLENGES } from './challenges.js';

const KEY = 'dolphin-days-achievements-v1';

export const SETS = [
  { id: 'roam', name: 'Free Roam', icon: '🧭' },
  { id: 'tricks', name: 'Tricks', icon: '🐬' },
  { id: 'challenges', name: 'Challenges', icon: '🏅' },
  { id: 'story', name: 'Story', icon: '📖' },
];

// how many challenges have at least `medal` (0 gold, 1 silver, 2 bronze)
const medalsAtLeast = (c, m) => CHALLENGES.filter((d) => { const p = c.progress[d.id]; return p && p.medal >= 0 && p.medal <= m; }).length;
const best = (c, id) => c.progress[id] || {};

// v(stats, ctx) -> current value; unlocked when it reaches goal
export const ACHIEVEMENTS = [
  // ---- Free Roam ----
  { id: 'explorer', set: 'roam', icon: '🗺️', name: 'Explorer', desc: 'Discover 4 places', goal: 4, v: (s, c) => c.explore.placeCount },
  { id: 'cartographer', set: 'roam', icon: '🧭', name: 'Cartographer', desc: `Discover all ${PLACES.length} places`, goal: PLACES.length, v: (s, c) => c.explore.placeCount },
  { id: 'shell1', set: 'roam', icon: '🐚', name: 'Shiny!', desc: 'Find a golden shell', goal: 1, v: (s, c) => c.explore.shellCount },
  { id: 'shell20', set: 'roam', icon: '🐚', name: 'Shell Collector', desc: 'Find 20 golden shells', goal: 20, v: (s, c) => c.explore.shellCount },
  { id: 'shell40', set: 'roam', icon: '👑', name: 'Treasure Hunter', desc: 'Find all 40 golden shells', goal: 40, v: (s, c) => c.explore.shellCount },
  { id: 'deep', set: 'roam', icon: '🌀', name: 'Into the Deep', desc: 'Dive 40 m down', goal: 40, v: (s) => Math.floor(s.maxDepth || 0) },
  { id: 'arch', set: 'roam', icon: '🌉', name: 'Through the Arch', desc: 'Leap through Arch Rock', goal: 1, v: (s) => s.arch || 0 },
  { id: 'helper1', set: 'roam', icon: '💛', name: 'Good Friend', desc: 'Help an animal in Open World', goal: 1, v: (s) => s.openQuests || 0 },
  { id: 'helper10', set: 'roam', icon: '🤗', name: 'Everyone\'s Hero', desc: 'Help 10 animals in Open World', goal: 10, v: (s) => s.openQuests || 0 },
  { id: 'marathon', set: 'roam', icon: '🏊', name: 'Marathon', desc: 'Swim 10 km in total', goal: 10000, unit: 'm', v: (s) => Math.floor(s.distance || 0) },

  // ---- Tricks ----
  { id: 'leap', set: 'tricks', icon: '💦', name: 'First Leap', desc: 'Jump out of the water', goal: 1, v: (s) => s.jumps || 0 },
  { id: 'spin1', set: 'tricks', icon: '🌀', name: 'Spin Doctor', desc: 'Spin in the air', goal: 1, v: (s) => s.maxSpins || 0 },
  { id: 'spin2', set: 'tricks', icon: '🌪️', name: 'Double Trouble', desc: 'Two spins in one jump', goal: 2, v: (s) => s.maxSpins || 0 },
  { id: 'spin3', set: 'tricks', icon: '🌪️', name: 'Triple Threat', desc: 'Three spins in one jump (dive deep!)', goal: 3, v: (s) => s.maxSpins || 0 },
  { id: 'air4', set: 'tricks', icon: '🚀', name: 'Big Air', desc: 'Jump 4 m high', goal: 4, unit: 'm', v: (s) => Math.floor((s.maxHeight || 0) * 10) / 10 },
  { id: 'air65', set: 'tricks', icon: '☁️', name: 'Sky Dolphin', desc: 'Jump 6.5 m high', goal: 6.5, unit: 'm', v: (s) => Math.floor((s.maxHeight || 0) * 10) / 10 },
  { id: 'hang', set: 'tricks', icon: '⏱️', name: 'Hang Time', desc: 'Stay in the air for 1.8 seconds', goal: 1.8, unit: 's', v: (s) => Math.floor((s.maxAir || 0) * 10) / 10 },
  { id: 'jumps100', set: 'tricks', icon: '🐬', name: 'Frequent Flyer', desc: 'Jump 100 times', goal: 100, v: (s) => s.jumps || 0 },
  { id: 'spins100', set: 'tricks', icon: '💫', name: 'Spin Cycle', desc: 'Spin 100 times in total', goal: 100, v: (s) => s.spinsTotal || 0 },

  // ---- Challenges ----
  { id: 'firstChallenge', set: 'challenges', icon: '🏁', name: 'First Steps', desc: 'Finish a challenge', goal: 1, v: (s) => s.challengesDone || 0 },
  { id: 'gold1', set: 'challenges', icon: '🥇', name: 'Golden Fin', desc: 'Win a gold medal', goal: 1, v: (s, c) => medalsAtLeast(c, 0) },
  { id: 'rio', set: 'challenges', icon: '🐬', name: 'Faster than Rio', desc: 'Beat Rio in Race Rio', goal: 1, v: (s, c) => (best(c, 'rio-race').place === 1 ? 1 : 0) },
  { id: 'cup', set: 'challenges', icon: '🏆', name: 'Reef Cup Champion', desc: 'Win the Reef Cup', goal: 1, v: (s, c) => (best(c, 'reef-cup').place === 1 ? 1 : 0) },
  { id: 'show', set: 'challenges', icon: '⭐', name: 'Showstopper', desc: 'Score 20,000 in the Trick Show', goal: 20000, v: (s, c) => best(c, 'trick-show').best || 0 },
  { id: 'combo', set: 'challenges', icon: '✨', name: 'Combo Star', desc: 'Land a x3 combo in the Trick Show', goal: 3, v: (s) => s.maxCombo || 0 },
  { id: 'rush', set: 'challenges', icon: '⚡', name: 'Rush Hour', desc: 'Reach 40 rings in Ring Rush', goal: 40, v: (s, c) => best(c, 'ring-rush').best || 0 },
  { id: 'medals', set: 'challenges', icon: '🎖️', name: 'Medal Collector', desc: 'Win a medal in every challenge', goal: CHALLENGES.length, v: (s, c) => medalsAtLeast(c, 2) },
  { id: 'allGold', set: 'challenges', icon: '👑', name: 'Perfectionist', desc: 'Win gold in every challenge', goal: CHALLENGES.length, v: (s, c) => medalsAtLeast(c, 0) },

  // ---- Story (unlock once Story mode arrives) ----
  { id: 'story1', set: 'story', icon: '📖', name: 'A Name of Your Own', desc: 'Finish chapter 1 of the story', goal: 1, v: (s) => s.storyStarted || 0 },
  { id: 'story2', set: 'story', icon: '🤝', name: 'New Friends', desc: 'Meet Shelly, Rio and Zip', goal: 1, v: (s) => s.storyFriends || 0 },
  { id: 'story3', set: 'story', icon: '🌅', name: 'Happily Ever After', desc: 'Finish the story', goal: 1, v: (s) => s.storyDone || 0 },
];

export function loadAchievements() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* private mode etc. */ }
  return { unlocked: s.unlocked || {}, stats: s.stats || {} };
}

export class Achievements {
  constructor(save = { unlocked: {}, stats: {} }) {
    this.save = save;
    this.dirty = false;
  }
  get stats() { return this.save.stats; }
  isUnlocked(id) { return !!this.save.unlocked[id]; }
  progress(a, ctx) { return Math.min(a.goal, a.v(this.save.stats, ctx)); }
  count(set) {
    const list = ACHIEVEMENTS.filter((a) => !set || a.set === set);
    return { got: list.filter((a) => this.isUnlocked(a.id)).length, total: list.length };
  }

  // ---- stats ----
  add(key, n = 1) { this.save.stats[key] = (this.save.stats[key] || 0) + n; this.dirty = true; }
  max(key, v) { if (v > (this.save.stats[key] || 0)) { this.save.stats[key] = v; this.dirty = true; } }
  // a jump landed (the controller's splash event)
  onSplash(e) {
    if (e.airTime < 0.45) return;
    this.add('jumps');
    if (e.spins) this.add('spinsTotal', e.spins);
    this.max('maxSpins', e.spins); this.max('maxHeight', e.height); this.max('maxAir', e.airTime);
  }

  // Unlock anything whose goal has been reached; returns the newly unlocked achievements.
  check(ctx) {
    const out = [];
    for (const a of ACHIEVEMENTS) {
      if (this.isUnlocked(a.id)) continue;
      if (a.v(this.save.stats, ctx) >= a.goal) { this.save.unlocked[a.id] = Date.now(); out.push(a); }
    }
    if (out.length) this.dirty = true;
    return out;
  }
  persist(force = false) {
    if (!this.dirty && !force) return;
    this.dirty = false;
    try { localStorage.setItem(KEY, JSON.stringify(this.save)); } catch { /* ignore */ }
  }
}
