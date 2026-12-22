import type { Format } from '@idg/shared';

export function lineupSummary(total: number, format: Format) {
  const starters = Math.min(total, format);
  const reserves = total - starters;
  const reserveLabel = reserves === 0 ? 'sem reservas' : reserves === 1 ? '1 reserva' : `${reserves} reservas`;
  return `${starters} ${starters === 1 ? 'jogador' : 'jogadores'} · ${reserveLabel}`;
}
