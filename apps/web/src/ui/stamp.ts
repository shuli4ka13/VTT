export const whenOf = (iso: string, lang: string, now: Date = new Date()): string => {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  const tag = lang === 'en' ? 'en-US' : 'ru-RU';
  const clock = new Intl.DateTimeFormat(tag, { hour: '2-digit', minute: '2-digit' }).format(at);
  const same = (x: Date, y: Date) => x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();
  if (same(at, now)) return `${new Intl.RelativeTimeFormat(tag, { numeric: 'auto' }).format(0, 'day')}, ${clock}`;
  const date = new Intl.DateTimeFormat(tag, at.getFullYear() === now.getFullYear()
    ? { day: 'numeric', month: 'short' }
    : { day: 'numeric', month: 'short', year: 'numeric' }).format(at).replace(/\.$/, '');
  return date;
};
