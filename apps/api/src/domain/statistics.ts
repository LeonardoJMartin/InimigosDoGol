import type { Match, Outcome, PairStatistics, Player, PublicPlayerSummary, TrophyRanking } from '@idg/shared';
import { effectiveKeepers, keeperMeasurement, model, opposite } from './rating.js';

const divide = (total: number, count: number) => count ? total / count : null;
const rate = (wins: number, draws: number, games: number) => divide(100 * (3 * wins + draws), 3 * games);
const outcome = (margin: number): Outcome => margin > 0 ? 'win' : margin < 0 ? 'loss' : 'draw';

function summary(player: Player, estimate: number | null): PublicPlayerSummary {
  const { id, name, nickname, photo, positions, active, rating, provisional } = player;
  return { id, name, nickname, photo, positions, active, rating, provisional, history: [],
    statistics: { games: 0, wins: 0, draws: 0, losses: 0, goals: 0, assists: 0,
      rating: estimate, provisional: true,
      scored: 0, conceded: 0, margin: 0, goalAverage: null, assistAverage: null, contributions: 0, contributionAverage: null,
      pointsRate: null, recent: [], bestWinStreak: 0, ratingChange: null },
    goalkeeper: { games: 0, fullGames: 0, partialGames: 0, conceded: 0, completeConceded: 0, fullAverage: null,
      average60: null, measuredMinutes: 0, pointsRate: null, cleanSheets: 0, history: [] } };
}

export function statistics(players: Player[], matches: Match[], season: number | 'all', currentYear: number,
  estimates: ReadonlyMap<number, number> = new Map()) {
  // O último snapshot até o fim do período sempre prevalece sobre a estimativa.
  const summaries = players.map((player) => summary(player, season !== 'all' && season < currentYear
    ? estimates.get(player.id) ?? null : player.rating));
  const byId = new Map(summaries.map((player) => [player.id, player]));
  const pairs = new Map<string, PairStatistics>();
  const state = new Map(players.map((player) => [player.id, { streak: 0, drought: 0, keeperWins: 0, keeperDraws: 0,
    lineGames: 0, lineGoals: 0, lineAssists: 0, bestDrought: 0, losingGoals: 0,
    measuredGoals: 0, opening: null as number | null, revelation: null as number | null }]));
  const ordered = matches.filter((match) => match.status === 'finalized' && match.result)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  for (const match of ordered) {
    const inPeriod = season === 'all' || match.season === season;
    const result = match.result!;
    for (const snapshot of match.ratings) {
      const player = byId.get(snapshot.player)!;
      const progress = state.get(snapshot.player)!;
      const provisionalGames = (match.model ?? model).provisionalGames;
      if (season === 'all' || match.season <= season) {
        player.statistics.rating = snapshot.after;
        player.statistics.provisional = snapshot.appearances < provisionalGames;
      }
      if (!inPeriod) continue;
      if (progress.opening === null) {
        progress.opening = snapshot.before;
        if (snapshot.appearances > provisionalGames) progress.revelation = snapshot.before;
      }
      if (snapshot.appearances === provisionalGames) progress.revelation = snapshot.after;
      player.history.push({ matchId: match.id, date: match.date, before: snapshot.before, after: snapshot.after });
    }
    if (!inPeriod) continue;
    const keepers = effectiveKeepers(result);
    const participants = [...result.participants].sort((a, b) => a.player - b.player);
    for (const participant of participants) {
      const player = byId.get(participant.player)!;
      const progress = state.get(participant.player)!;
      const stats = player.statistics;
      const keeper = player.goalkeeper;
      const reference = participant.reference;
      const scored = result.score[reference];
      const conceded = result.score[opposite(reference)];
      const outcomeValue = outcome(scored - conceded);
      const goals = result.counts ? result.counts.filter((row) => row.player === player.id).flatMap((row) => Array.from({ length: row.goals }, () => ({ side: row.side }))) : result.goals.filter((goal) => !goal.own && goal.author === player.id);
      const assists = result.counts ? result.counts.filter((row) => row.player === player.id).reduce((sum, row) => sum + row.assists, 0) : result.goals.filter((goal) => !goal.own && goal.assist === player.id).length;
      const appearances = keepers.filter((entry) => entry.player === player.id);
      stats.games++;
      stats.scored += scored;
      stats.conceded += conceded;
      stats.goals += goals.length;
      stats.assists += assists;
      progress.losingGoals += goals.filter((goal) => result.score[goal.side] < result.score[opposite(goal.side)]).length;
      stats.recent = [...stats.recent, outcomeValue].slice(-5);
      if (outcomeValue === 'win') stats.wins++;
      else if (outcomeValue === 'draw') stats.draws++;
      else stats.losses++;
      progress.streak = outcomeValue === 'win' ? progress.streak + 1 : 0;
      stats.bestWinStreak = Math.max(stats.bestWinStreak, progress.streak);
      // Inclui históricos com dois períodos de 30 minutos em equipes diferentes.
      const timeInGoal = appearances.reduce((total, entry) => total + (entry.full ? 60 : entry.minutes ?? 0), 0);
      if (timeInGoal < 60) {
        progress.lineGames++;
        progress.lineGoals += goals.length;
        progress.lineAssists += assists;
        progress.drought = goals.length ? 0 : progress.drought + 1;
        progress.bestDrought = Math.max(progress.bestDrought, progress.drought);
      }
      if (!appearances.length) continue;
      keeper.games++;
      if (outcomeValue === 'win') progress.keeperWins++;
      if (outcomeValue === 'draw') progress.keeperDraws++;
      if (appearances.some((entry) => entry.full)) keeper.fullGames++;
      else keeper.partialGames++;
      for (const entry of appearances) {
        const { conceded: count, minutes, attributionComplete, measuredMinutes } = keeperMeasurement(result, entry);
        keeper.conceded += count;
        if (entry.full) {
          keeper.completeConceded += count;
          if (!count) keeper.cleanSheets++;
        }
        if (measuredMinutes !== null) {
          keeper.measuredMinutes += measuredMinutes;
          progress.measuredGoals += count;
        }
        keeper.history.push({ matchId: match.id, date: match.date, side: entry.side, full: entry.full, minutes,
          conceded: attributionComplete || count > 0 ? count : null, average60: measuredMinutes === null ? null : divide(count * 60, measuredMinutes) });
      }
    }
    participants.forEach((first, index) => {
      for (const second of participants.slice(index + 1)) {
        const key = `${first.player}:${second.player}`;
        let pair = pairs.get(key);
        if (!pair) {
          pair = { players: [first.player, second.player], together: { games: 0, wins: 0, draws: 0, losses: 0, pointsRate: null, matchIds: [] },
            against: { games: 0, firstWins: 0, draws: 0, secondWins: 0, matchIds: [] } };
          pairs.set(key, pair);
        }
        const resultValue = outcome(result.score[first.reference] - result.score[opposite(first.reference)]);
        if (first.reference === second.reference) {
          pair.together.games++;
          pair.together.matchIds.push(match.id);
          if (resultValue === 'win') pair.together.wins++;
          else if (resultValue === 'loss') pair.together.losses++;
          else pair.together.draws++;
        } else {
          pair.against.games++;
          pair.against.matchIds.push(match.id);
          if (resultValue === 'win') pair.against.firstWins++;
          else if (resultValue === 'loss') pair.against.secondWins++;
          else pair.against.draws++;
        }
      }
    });
  }
  for (const player of summaries) {
    const stats = player.statistics;
    const keeper = player.goalkeeper;
    const progress = state.get(player.id)!;
    stats.margin = stats.scored - stats.conceded;
    stats.goalAverage = divide(stats.goals, stats.games);
    stats.assistAverage = divide(stats.assists, stats.games);
    stats.contributions = stats.goals + stats.assists;
    stats.contributionAverage = divide(stats.contributions, stats.games);
    stats.pointsRate = rate(stats.wins, stats.draws, stats.games);
    stats.ratingChange = progress.opening === null || stats.rating === null ? null : stats.rating - progress.opening;
    keeper.pointsRate = rate(progress.keeperWins, progress.keeperDraws, keeper.games);
    keeper.fullAverage = divide(keeper.completeConceded, keeper.fullGames);
    keeper.average60 = divide(progress.measuredGoals * 60, keeper.measuredMinutes);
  }
  for (const { together } of pairs.values()) together.pointsRate = rate(together.wins, together.draws, together.games);
  return { players: summaries, pairs: [...pairs.values()], trophyMetrics: state, revelation: new Map(summaries.map((player) => {
    const baseline = state.get(player.id)!.revelation;
    return [player.id, baseline === null || player.statistics.rating === null ? null : player.statistics.rating - baseline];
  })) };
}

type Candidate = { players: number[]; value: number | null; sample: number };
export function trophies(data: ReturnType<typeof statistics>): TrophyRanking[] {
  const rankings: TrophyRanking[] = [];
  function rank(id: string, name: string, criterion: string, unit: string, minimum: number, sampleName: string, candidates: Candidate[], ascending = false) {
    const eligible = candidates.filter((entry): entry is Candidate & { value: number } => entry.sample >= minimum && entry.value !== null)
      .sort((a, b) => (ascending ? a.value - b.value : b.value - a.value) || a.players[0]! - b.players[0]!);
    rankings.push({ id, name, criterion, unit, eligibility: `${minimum} ${sampleName}`, entries: eligible.map((entry, index) => ({ ...entry,
      place: index && eligible[index - 1]!.value === entry.value ? eligible.findIndex((other) => other.value === entry.value) + 1 : index + 1 })) });
  }
  const individual = (value: (p: PublicPlayerSummary) => number | null, sample = (p: PublicPlayerSummary) => p.statistics.games) =>
    data.players.map((p) => ({ players: [p.id], value: value(p), sample: sample(p) }));
  const metrics = (p: PublicPlayerSummary) => data.trophyMetrics.get(p.id)!;
  const line = (p: PublicPlayerSummary) => metrics(p).lineGames;
  const full = (p: PublicPlayerSummary) => p.goalkeeper.fullGames;
  const duos = data.pairs.map((pair) => ({ players: pair.players, value: pair.together.pointsRate, sample: pair.together.games }));
  const games = 'partida(s) disputada(s)';
  const lineGames = 'partidas na linha';
  const keeperGames = 'partidas completas no gol';
  const pairGames = 'partidas juntos';
  rank('goleador', 'Goleador do Ano', 'Maior quantidade de gols válidos.', 'gols', 1, games, individual(p => p.statistics.goals));
  rank('garcom', 'Garçom do Ano', 'Maior quantidade de assistências válidas.', 'assistências', 1, games, individual(p => p.statistics.assists));
  rank('craque', 'Craque do Ano', 'Maior rating geral do período.', 'pontos de rating', 15, games, individual(p => p.statistics.rating));
  rank('vencedor', 'Vencedor do Ano', 'Maior quantidade de vitórias.', 'vitórias', 1, games, individual(p => p.statistics.wins));
  rank('matador', 'Matador', 'Maior média de gols por partida.', 'gols/partida', 15, games, individual(p => p.statistics.goalAverage));
  rank('muralha', 'Muralha', 'Menor média de gols sofridos em partidas completas no gol.', 'gols/partida', 10, keeperGames, individual(p => p.goalkeeper.fullAverage, full), true);
  rank('melhor-dupla', 'Melhor Dupla', 'Maior aproveitamento juntos pelo time de referência.', '%', 10, pairGames, duos);
  rank('presenca', 'Presença Garantida', 'Maior quantidade de participações efetivas.', 'partidas', 1, games, individual(p => p.statistics.games));
  rank('revelacao', 'Revelação do Ano', 'Maior evolução do rating desde a abertura da temporada ou desde a quinta participação quando provisório.', 'pontos de rating', 15, games, individual(p => data.revelation.get(p.id) ?? null));
  rank('inimigo', 'Inimigo do Gol', 'Menor média de gols nas partidas em que atuou na linha.', 'gols/partida', 15, lineGames, individual(p => divide(metrics(p).lineGoals, line(p)), line), true);
  rank('importante', 'O Importante É Participar', 'Maior quantidade de derrotas.', 'derrotas', 1, games, individual(p => p.statistics.losses));
  rank('pe-frio', 'Pé Frio', 'Menor aproveitamento de pontos.', '%', 15, games, individual(p => p.statistics.pointsRate), true);
  rank('garcom-ferias', 'Garçom de Férias', 'Menor média de assistências nas partidas em que atuou na linha.', 'assistências/partida', 15, lineGames, individual(p => divide(metrics(p).lineAssists, line(p)), line), true);
  rank('mao-alface', 'Mão de Alface', 'Maior média de gols sofridos em partidas completas no gol.', 'gols/partida', 10, keeperGames, individual(p => p.goalkeeper.fullAverage, full));
  rank('dupla-zica', 'Dupla da Zica', 'Menor aproveitamento juntos pelo time de referência.', '%', 10, pairGames, duos, true);
  rank('jejum', 'Jejum Eterno', 'Maior sequência de partidas na linha sem marcar gol.', 'partidas', 15, lineGames, individual(p => metrics(p).bestDrought, line));
  rank('prejuizo', 'Artilheiro do Prejuízo', 'Maior quantidade de gols válidos pelo time que perdeu, conforme o time do evento.', 'gols', 1, games, individual(p => metrics(p).losingGoals));
  rank('empate', 'Rei do Empate', 'Maior quantidade de empates.', 'empates', 1, games, individual(p => p.statistics.draws));
  return rankings;
}
