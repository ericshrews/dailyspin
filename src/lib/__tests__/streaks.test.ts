import { describe, expect, it } from 'vitest';
import { calculateStreaks } from '../streaks';
import type { ListenLog } from '../../types/models';

function makeLog(date: string, genres: string[] = ['jazz']): ListenLog {
  return {
    id: `log_${date}`,
    date,
    albumId: `alb_${date}`,
    artistId: 'art_1',
    albumName: 'Test Album',
    artistName: 'Test Artist',
    genres,
    rating: 4,
    notes: '',
    createdAt: `${date}T12:00:00.000Z`,
  };
}

describe('calculateStreaks', () => {
  it('starts with 0 streak and 1 free freeze when no logs exist', () => {
    const state = calculateStreaks([], '2026-12-10');
    expect(state.currentStreak).toBe(0);
    expect(state.longestStreak).toBe(0);
    expect(state.freezesAvailable).toBe(1);
    expect(state.atRiskToday).toBe(false);
  });

  it('counts consecutive days and marks atRiskToday when yesterday listened but not today', () => {
    const logs = [makeLog('2026-12-07'), makeLog('2026-12-08'), makeLog('2026-12-09')];
    const state = calculateStreaks(logs, '2026-12-10');
    expect(state.currentStreak).toBe(3);
    expect(state.longestStreak).toBe(3);
    expect(state.listenedToday).toBe(false);
    expect(state.atRiskToday).toBe(true);
  });

  it('auto-consumes 1 freeze to preserve streak across a single missed day', () => {
    // Listened Dec 7, 8, missed Dec 9 (frozen), listened Dec 10
    const logs = [makeLog('2026-12-07'), makeLog('2026-12-08'), makeLog('2026-12-10')];
    const state = calculateStreaks(logs, '2026-12-10');
    expect(state.currentStreak).toBe(3);
    expect(state.freezesAvailable).toBe(0);
    expect(state.frozenDates).toEqual(['2026-12-09']);
    expect(state.listenedToday).toBe(true);
  });

  it('breaks streak when 2 days are missed and only 1 freeze is available', () => {
    const logs = [makeLog('2026-12-06'), makeLog('2026-12-07'), makeLog('2026-12-10')];
    const state = calculateStreaks(logs, '2026-12-10');
    expect(state.currentStreak).toBe(1);
    expect(state.longestStreak).toBe(2);
    expect(state.frozenDates).toEqual(['2026-12-08']);
  });

  it('earns +1 freeze every 7 consecutive listened days up to max 3', () => {
    const logs = [
      makeLog('2026-12-01'),
      makeLog('2026-12-02'),
      makeLog('2026-12-03'),
      makeLog('2026-12-04'),
      makeLog('2026-12-05'),
      makeLog('2026-12-06'),
      makeLog('2026-12-07'),
    ];
    const state = calculateStreaks(logs, '2026-12-07');
    expect(state.currentStreak).toBe(7);
    expect(state.freezesAvailable).toBe(2); // 1 starting + 1 earned
    expect(state.milestones.find((m) => m.id === 'streak-7')?.unlocked).toBe(true);
  });

  it('unlocks Genre Hopper milestone across 5 unique genres', () => {
    const logs = [
      makeLog('2026-12-06', ['jazz']),
      makeLog('2026-12-07', ['rock']),
      makeLog('2026-12-08', ['hip hop']),
      makeLog('2026-12-09', ['electronic']),
      makeLog('2026-12-10', ['soul']),
    ];
    const state = calculateStreaks(logs, '2026-12-10');
    expect(state.milestones.find((m) => m.id === 'genre-5')?.unlocked).toBe(true);
  });

  it('preserves streak across multiple Vacation Mode paused days without consuming freezes', () => {
    const logs = [makeLog('2026-12-05'), makeLog('2026-12-06'), makeLog('2026-12-10')];
    const vacationDates = ['2026-12-07', '2026-12-08', '2026-12-09'];
    const state = calculateStreaks(logs, '2026-12-10', vacationDates);
    expect(state.currentStreak).toBe(3);
    expect(state.freezesAvailable).toBe(1); // No freeze burned
    expect(state.pausedDates).toEqual(vacationDates);
    expect(state.frozenDates).toEqual([]);
  });
});
