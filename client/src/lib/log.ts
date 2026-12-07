/**
 * Geliştirme günlükleri: üretim derlemesinde sessiz, geliştirmede normal çalışır.
 * Konsolu müşteriye/tarayıcıya gereksiz kayıtla doldurmamak için kullanılır.
 */
export const devLog: (...args: unknown[]) => void =
  process.env.NODE_ENV === 'production' ? () => {} : (...args: unknown[]) => console.log(...args);

export const devWarn: (...args: unknown[]) => void =
  process.env.NODE_ENV === 'production' ? () => {} : (...args: unknown[]) => console.warn(...args);
