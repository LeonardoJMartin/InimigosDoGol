import type { KeeperMode } from '@idg/shared';

export const keeperModeLabels = { fixed: 'Goleiro fixo', rotation: 'Revezamento' };

export function keeperModeForDisplay(mode: KeeperMode): keyof typeof keeperModeLabels {
  return mode === 'rotation' ? 'rotation' : 'fixed';
}
