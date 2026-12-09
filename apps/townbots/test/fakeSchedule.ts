// 2026-12-09 (bot service): a valid made-up play schedule for the tests (the real one is private, deploy/townbots).
export const SCHEDULE = {
  peak: 3, night: 2, loginsPerMinute: 3, rampMinutes: 60,
  curve: [0.7, 0.45, 0.3, 0.15, 0.05, 0, 0, 0.1, 0.2, 0.3, 0.35, 0.4, 0.45, 0.5, 0.45, 0.5, 0.55, 0.65, 0.8, 0.95, 1, 1, 0.9, 0.85],
  habits: {
    casual: { share: 40, dailyMinutes: [90, 150], sessionMinutes: [60, 100], daysOffPerWeek: [2, 4] },
    regular: { share: 40, dailyMinutes: [200, 320], sessionMinutes: [75, 200], daysOffPerWeek: [1, 3] },
    heavy: { share: 20, dailyMinutes: [420, 660], sessionMinutes: [150, 400], daysOffPerWeek: [0, 2] },
  },
  windows: [{ share: 55, from: 19, to: 1 }, { share: 30, from: 9, to: 15 }, { share: 15, from: 23, to: 5 }],
};
