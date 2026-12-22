// Хранилище бывает запрещено (приватный режим, встроенная страница) — игра должна работать и без него.
export function read(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}
export function write(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* без сохранения */ }
}
