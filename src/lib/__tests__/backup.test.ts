import { describe, expect, it } from 'vitest';
import { parseBackup, serializeBackup } from '../storage';
import { DEFAULT_SETTINGS } from '../../types/models';

describe('backup serialization & validation', () => {
  it('round-trips a valid DailySpin backup payload', () => {
    const json = serializeBackup({
      settings: { ...DEFAULT_SETTINGS, popularityWeight: 'balanced' },
      artists: [],
      albums: [],
      dailyPicks: [],
      listenLogs: [],
    });

    const parsed = parseBackup(json);
    expect(parsed.version).toBe(1);
    expect(parsed.settings.popularityWeight).toBe('balanced');
    expect(parsed.artists).toEqual([]);
  });

  it('throws on invalid backup payloads', () => {
    expect(() => parseBackup('{"version": 99}')).toThrow(/Invalid DailySpin backup/);
    expect(() => parseBackup('not json')).toThrow();
  });
});
