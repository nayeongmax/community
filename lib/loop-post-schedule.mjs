import { randomInt } from 'node:crypto';

const initials = ['차분한', '느긋한', '부지런한', '따뜻한', '반가운', '소소한', '느린', '파란'];
const names = ['종이배', '책갈피', '늦은오후', '모닝커피', '산책길', '새벽별', '동그라미', '나무그늘'];
const minute = 60_000;

export function randomPostSchedule(schedule, now = Date.now()) {
  const { date, period } = schedule ?? {};
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !['am', 'pm'].includes(period)) return null;
  const utcMidnight = Date.parse(date + 'T00:00:00Z');
  if (!Number.isFinite(utcMidnight) || new Date(utcMidnight).toISOString().slice(0, 10) !== date) return null;
  const koreaMidnight = utcMidnight - 9 * 60 * minute;
  const start = koreaMidnight + (period === 'pm' ? 12 * 60 * minute : 0);
  const firstMinute = Math.max(start / minute, Math.floor(now / minute) + 1);
  const endMinute = start / minute + 12 * 60;
  if (firstMinute >= endMinute || koreaMidnight > now + 366 * 24 * 60 * minute) return null;
  return {
    publishAt: randomInt(firstMinute, endMinute) * minute,
    nickname: initials[randomInt(initials.length)] + names[randomInt(names.length)] + randomInt(10, 100),
  };
}

export function awaitingPublication(record, now = Date.now()) {
  return Number.isSafeInteger(record?.publishAt) && record.publishAt > now;
}
