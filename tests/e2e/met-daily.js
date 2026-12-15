// 0477: until a device has met a Daily, its Daily is the starter ("Land it on The Show", src/daily.js deviceObjective). A spec
// that reads the day's real goal plays a device that met one long ago: a completed day far in the past (the streak lapsed to 0,
// so "Start a streak today" and a met day's "streak 1" read as on a device that never met one). Once: a reload keeps what it set.
export const metDaily = (target) => target.addInitScript(() => {
  try { if (!localStorage.getItem('coldgas_daily')) localStorage.setItem('coldgas_daily', JSON.stringify({ last: '2026-01-01', streak: 1, best: 1 })); } catch { /* storage blocked */ }
});
