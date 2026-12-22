import type { Result, TeamNames } from '@idg/shared';

export const defaultTeamNames: TeamNames = { A: 'Time colete', B: 'Time sem colete' };

export function teamNamesFor(result?: Pick<Result, 'teamNames'> | null): TeamNames {
  return {
    A: result?.teamNames?.A.trim() || defaultTeamNames.A,
    B: result?.teamNames?.B.trim() || defaultTeamNames.B,
  };
}

export function formatMatchScore(result: Pick<Result, 'score' | 'teamNames'>) {
  const names = teamNamesFor(result);
  return `${names.A} ${result.score.A} × ${result.score.B} ${names.B}`;
}
