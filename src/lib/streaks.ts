import type { ListenLog, Milestone, StreakState } from '../types/models';
import { addDays, toLocalDateKey } from './dates';

const STARTING_FREEZES = 1;
const MAX_FREEZES = 3;
const DAYS_PER_FREEZE = 7;

/**
 * Computes streak metrics, automatic freeze usage, and milestones from listen logs.
 *
 * Rules:
 * - Users start with 1 free Streak Freeze (capped at 3).
 * - Every 7 consecutive *listened* days awards +1 Streak Freeze (up to max 3).
 * - If a single calendar day is missed and a freeze is available, it is automatically
 *   applied to bridge the gap without resetting the streak (though frozen days do not
 *   increment the streak count itself).
 * - Today is never penalized while still in progress (`atRiskToday` indicates the user
 *   has an active streak from yesterday and hasn't listened yet today).
 */
export function calculateStreaks(
  logs: ListenLog[],
  todayKey: string = toLocalDateKey(),
  vacationDates: string[] = [],
): StreakState {
  const listenedDateSet = new Set(logs.map((l) => l.date).filter((d) => d <= todayKey));
  const vacationDateSet = new Set(vacationDates.filter((d) => d <= todayKey));
  const listenedDates = Array.from(listenedDateSet).sort();

  const uniqueGenres = new Set<string>();
  for (const log of logs) {
    for (const g of log.genres) {
      uniqueGenres.add(g.toLowerCase());
    }
  }

  if (listenedDates.length === 0) {
    return {
      currentStreak: 0,
      longestStreak: 0,
      freezesAvailable: STARTING_FREEZES,
      maxFreezes: MAX_FREEZES,
      daysUntilNextFreeze: DAYS_PER_FREEZE,
      frozenDates: [],
      pausedDates: Array.from(vacationDateSet).sort(),
      listenedDates: [],
      totalListened: logs.length,
      listenedToday: false,
      atRiskToday: false,
      milestones: buildMilestones(0, logs.length, uniqueGenres.size),
    };
  }

  let freezes = STARTING_FREEZES;
  let runningStreak = 0;
  let longestStreak = 0;
  let consecutiveListenedSinceFreeze = 0;
  const frozenDates: string[] = [];
  const pausedDates: string[] = [];

  const firstDate = listenedDates[0];
  let cursor = firstDate;

  while (cursor <= todayKey) {
    const isToday = cursor === todayKey;

    if (listenedDateSet.has(cursor)) {
      runningStreak += 1;
      consecutiveListenedSinceFreeze += 1;
      if (runningStreak > longestStreak) {
        longestStreak = runningStreak;
      }
      if (consecutiveListenedSinceFreeze >= DAYS_PER_FREEZE) {
        consecutiveListenedSinceFreeze = 0;
        if (freezes < MAX_FREEZES) {
          freezes += 1;
        }
      }
    } else if (vacationDateSet.has(cursor)) {
      // Vacation / Pause day preserves streak without consuming a freeze
      pausedDates.push(cursor);
    } else if (!isToday) {
      // Missed a past day
      if (runningStreak > 0 && freezes > 0) {
        freezes -= 1;
        frozenDates.push(cursor);
      } else {
        runningStreak = 0;
        consecutiveListenedSinceFreeze = 0;
      }
    }

    cursor = addDays(cursor, 1);
  }

  const listenedToday = listenedDateSet.has(todayKey);
  const pausedToday = vacationDateSet.has(todayKey);
  const atRiskToday = !listenedToday && !pausedToday && runningStreak > 0;
  const daysUntilNextFreeze =
    freezes >= MAX_FREEZES ? 0 : DAYS_PER_FREEZE - consecutiveListenedSinceFreeze;

  return {
    currentStreak: runningStreak,
    longestStreak,
    freezesAvailable: freezes,
    maxFreezes: MAX_FREEZES,
    daysUntilNextFreeze,
    frozenDates,
    pausedDates,
    listenedDates,
    totalListened: logs.length,
    listenedToday,
    atRiskToday,
    milestones: buildMilestones(longestStreak, logs.length, uniqueGenres.size),
  };
}

function buildMilestones(
  longestStreak: number,
  totalListened: number,
  uniqueGenreCount: number,
): Milestone[] {
  return [
    {
      id: 'first-spin',
      label: 'First Spin',
      description: 'Complete your first daily album',
      unlocked: totalListened >= 1,
    },
    {
      id: 'streak-3',
      label: '3-Day Groove',
      description: 'Reach a 3-day listening streak',
      unlocked: longestStreak >= 3,
    },
    {
      id: 'streak-7',
      label: 'Weekly Ritual',
      description: 'Reach a 7-day listening streak',
      unlocked: longestStreak >= 7,
    },
    {
      id: 'streak-14',
      label: 'Fortnight Collector',
      description: 'Reach a 14-day listening streak',
      unlocked: longestStreak >= 14,
    },
    {
      id: 'streak-30',
      label: 'Vinyl Devotee',
      description: 'Reach a 30-day listening streak',
      unlocked: longestStreak >= 30,
    },
    {
      id: 'genre-5',
      label: 'Genre Hopper',
      description: 'Listen to albums across 5+ genres',
      unlocked: uniqueGenreCount >= 5,
    },
  ];
}
