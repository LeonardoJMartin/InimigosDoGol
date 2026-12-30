const brasilia = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: 'America/Sao_Paulo' });

export function localMatchDate() {
  const today = brasilia.format(new Date());
  return today < '2027-01-01' ? '2027-01-05' : today;
}
