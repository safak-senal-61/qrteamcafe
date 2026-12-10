/**
 * Kota pencereleri Europe/Istanbul saatine göre hesaplanır.
 * Türkiye 2016'dan beri yaz saati uygulamadığı için sabit UTC+3 kullanılır.
 */

const ISTANBUL_OFFSET_MS = 3 * 60 * 60 * 1000;

export interface WindowInfo {
  /** YYYY-MM-DD (Istanbul) */
  day: string;
  /** YYYY-MM (Istanbul) */
  month: string;
  /** Günün sonu (Istanbul 00:00) ISO. */
  nextDailyReset: string;
  /** Ayın sonu (Istanbul 00:00) ISO. */
  nextMonthlyReset: string;
}

export function istanbulWindow(now = new Date()): WindowInfo {
  const shifted = new Date(now.getTime() + ISTANBUL_OFFSET_MS);
  const day = shifted.toISOString().slice(0, 10);
  const month = day.slice(0, 7);
  const [year, monthIndex] = month.split('-').map(Number);

  const nextDaily = new Date(Date.UTC(year, monthIndex - 1, Number(day.slice(8, 10)) + 1) - ISTANBUL_OFFSET_MS);
  const nextMonthly = new Date(Date.UTC(year, monthIndex, 1) - ISTANBUL_OFFSET_MS);

  return {
    day,
    month,
    nextDailyReset: nextDaily.toISOString(),
    nextMonthlyReset: nextMonthly.toISOString(),
  };
}
