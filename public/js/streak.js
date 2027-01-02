// Days in a row on which at least `goal` questions were answered. Today only adds to it: an unfinished day doesn't break the run.
import { localISO } from './model.js';

export const GOAL_DEFAULT = 10;
export const dailyGoal = v => Math.min(500, Math.max(1, Math.round(+v) || GOAL_DEFAULT));
// A streak freeze is earned for every 50 questions answered, up to 3 held. A missed day uses one by itself.
export const FREEZE_EVERY = 50, FREEZE_HELD = 3;
export function streak(sessions, goal, now = new Date()) {
  const per = new Map();
  for (const s of sessions) for (const i of s.items || []) if (i.choice && i.at) { const d = localISO(new Date(i.at)); per.set(d, (per.get(d) || 0) + 1); }
  const today = localISO(now), goalOn = d => typeof goal === 'function' ? goal(d) : goal;
  let days = 0, freezes = 0, total = 0, spent = 0; // spent: used in the gap being crossed now
  const first = [...per.keys()].sort()[0] || today;
  for (let day = new Date(first + 'T12:00'), d = first; d <= today; day.setDate(day.getDate() + 1), d = localISO(day)) {
    const n = per.get(d) || 0, need = goalOn(d);
    if (need > 0 && n >= need) { days++; spent = 0; }
    else if (need > 0 && d < today && days) {
      if (freezes) { freezes--; spent++; }
      else { days = 0; freezes += spent; spent = 0; } // a gap too long to cover costs nothing
    }
    const earned = Math.floor((total + n) / FREEZE_EVERY) - Math.floor(total / FREEZE_EVERY);
    freezes = Math.min(FREEZE_HELD, freezes + earned); total += n;
  }
  return { days, today: per.get(today) || 0, freezes };
}
