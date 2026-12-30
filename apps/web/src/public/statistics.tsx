import { formatRating } from '../lib/format-rating';
import { Component, lazy, Suspense, useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { PublicPlayerSummary, PublicSeason, KeeperStatistics, PairStatistics } from '@idg/shared';
import { Card } from '../components/ui/card';
import { DetailsToggle } from './details-toggle';
import { RankingPlace } from './ranking-place';
import { teamNamesFor } from '../lib/team-names';

const RatingChart = lazy(() => import('./rating-chart'));

class ChartBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <p role="alert">Não foi possível carregar o gráfico. Os valores continuam no histórico.{' '}
      <button className="public-link" onClick={() => window.location.reload()}>Recarregar página</button></p>;
  }
}

export const number = (value: number | null, digits = 2) => value === null ? 'Indisponível' : value.toLocaleString('pt-BR', { maximumFractionDigits: digits });
export const percent = (value: number | null) => value === null ? 'Indisponível' : number(value) + '%';
export const athleteName = (data: PublicSeason, id: number) => {
  const athlete = data.players.find((p) => p.id === id);
  return athlete?.nickname || athlete?.name || '#' + id;
};

export function StatisticInfo() {
  return <details className="info-panel"><summary>Como as estatísticas são calculadas?</summary>
    <p>Somente partidas finalizadas e participações efetivas. Resultado, gols do time e saldo usam o time de referência do jogador. Gols contra ficam fora da contagem individual.</p>
    <p>Médias dividem o total de eventos pelas partidas disputadas. Participações em gols somam gols e assistências. Aproveitamento = 100 × (3 × vitórias + empates) ÷ (3 × partidas).</p>
    <p>Forma recente considera as últimas cinco participações (V = vitória, E = empate, D = derrota). Ausências e cancelamentos preservam as sequências. A evolução usa a diferença entre o rating inicial e final do período.</p>
  </details>;
}

export function RatingEvolution({ player }: { player: PublicPlayerSummary }) {
  if (!player.history.length) return null;
  return <Card className="management-card"><h2>Evolução no rating</h2><p>Variação no período: {formatRating(player.statistics.ratingChange)} pontos.</p>
    <ChartBoundary key={player.id}>
      <div className="rating-chart" role="img" aria-label="Gráfico da evolução no rating. Os valores individuais estão no histórico de partidas.">
        <Suspense fallback={<p className="muted">Carregando gráfico…</p>}><RatingChart history={player.history} /></Suspense>
      </div>
    </ChartBoundary></Card>;
}

const keeperMetrics = [ ['games', 'Partidas no gol'], ['conceded', 'Gols sofridos'],
  ['fullAverage', 'Média de gols sofridos por partida'], ['pointsRate', 'Aproveitamento'] ] as const;
type KeeperMetric = typeof keeperMetrics[number][0];

function keeperValue(keeper: KeeperStatistics, metric: KeeperMetric) {
  if (metric === 'conceded' && keeper.history.every((entry) => entry.conceded === null)) return null;
  return keeper[metric];
}

function KeeperValues({ keeper, firstMetric }: { keeper: KeeperStatistics; firstMetric?: KeeperMetric }) {
  const orderedMetrics = [...keeperMetrics].sort(([a], [b]) => Number(b === firstMetric) - Number(a === firstMetric));
  return <div className="public-stats">{orderedMetrics.map(([key, label]) => <div key={key}><span>{label}</span><strong>{key === 'pointsRate' ? percent(keeper[key]) : number(keeperValue(keeper, key))}</strong></div>)}</div>;
}
export function KeeperPanel({ data, playerId }: { data: PublicSeason; playerId?: number }) {
  const [metric, setMetric] = useState<KeeperMetric>('fullAverage');
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const isRanking = playerId === undefined;
  const ranked = data.players.filter((p) => p.goalkeeper.games && (playerId === undefined || p.id === playerId));
  if (!isRanking && !ranked.length) return null;
  const ascending = metric === 'fullAverage' || metric === 'conceded';
  ranked.sort((a, b) => {
    const first = keeperValue(a.goalkeeper, metric); const second = keeperValue(b.goalkeeper, metric);
    if (first === null) return second === null ? a.name.localeCompare(b.name) : 1;
    if (second === null) return -1;
    return (ascending ? first - second : second - first) || a.name.localeCompare(b.name);
  });
  return <Card className="management-card"><div className="row justify-between"><h2>{isRanking ? 'Ranking de goleiros' : 'Desempenho no gol'}</h2>
    {isRanking && <DetailsToggle expanded={expanded} controls={detailsId} onToggle={() => setExpanded((current) => !current)} />}
    </div>
    <div id={detailsId} className="public-details-content" hidden={isRanking && !expanded}>
      <details className="info-panel"><summary>Como são calculados os indicadores no gol?</summary><p>Goleiros fixos recebem todos os gols sofridos pelo time. No revezamento, todos contam como jogadores de linha. Em registros parciais antigos contam apenas gols identificados. A média de gols sofridos por partida considera apenas partidas completas no gol. O aproveitamento utiliza o resultado único do time de referência.</p></details>
      {isRanking && <label>Classificação de goleiros<select value={metric} onChange={(e) => setMetric(e.target.value as KeeperMetric)}>{keeperMetrics.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>}
      {!ranked.length && <p className="muted">Nenhuma atuação identificada no período.</p>}
      {ranked.map((p) => <div className="record" key={p.id}>
        {isRanking && <div className="ranking-name"><RankingPlace place={keeperValue(p.goalkeeper, metric) === null ? null : ranked.findIndex((other) => keeperValue(other.goalkeeper, metric) === keeperValue(p.goalkeeper, metric)) + 1} />
          <Link className="public-link" to={'/jogadores?atleta=' + p.id + '&temporada=' + data.season}>{p.name}</Link></div>}
        <KeeperValues keeper={p.goalkeeper} firstMetric={isRanking ? metric : undefined} />
        {!isRanking && <div className="public-stats">
          <div><span>Partidas completas sem sofrer gols</span><strong>{p.goalkeeper.cleanSheets}</strong></div>
          {p.goalkeeper.partialGames > 0 && p.goalkeeper.average60 !== null && <div>
            <span>Gols sofridos por 60 minutos ({p.goalkeeper.measuredMinutes} min avaliados)</span>
            <strong>{number(p.goalkeeper.average60)}</strong>
          </div>}
        </div>}
        <details className="info-panel" open={!isRanking}><summary>Histórico e evolução no gol</summary>{p.goalkeeper.history.map((entry) => <p key={entry.matchId + entry.side}>{entry.date.split('-').reverse().join('/')} · {teamNamesFor(data.matches.find((match) => match.id === entry.matchId)?.played)[entry.side]} · {entry.full ? 'Integral' : 'Parcial'} · {entry.conceded === null ? 'Sem atribuição individual' : entry.conceded + ' gols sofridos'}</p>)}</details>
      </div>)}
    </div>
  </Card>;
}

export function PairPanel({ data, playerId }: { data: PublicSeason; playerId?: number }) {
  const [selected, setSelected] = useState('');
  const [mode, setMode] = useState<'together' | 'against'>('together');
  const athlete = playerId ?? (selected ? Number(selected) : null);
  const showPlaces = athlete === null && mode === 'together';
  const needsAthlete = mode === 'against' && athlete === null;
  const comparePairs = (a: PairStatistics, b: PairStatistics) => mode === 'together' ? (b.together.pointsRate ?? 0) - (a.together.pointsRate ?? 0) || b.together.games - a.together.games : b.against.games - a.against.games;
  const pairs = needsAthlete ? [] : data.pairs.filter((pair) => pair[mode].games && (athlete === null || pair.players.includes(athlete))).sort(comparePairs);
  const visiblePairs = athlete === null ? pairs.slice(0, 5) : pairs;
  return <Card className="management-card"><h2>Duplas e confrontos diretos</h2><details className="info-panel"><summary>Como as duplas são calculadas?</summary><p>Uma dupla conta uma vez a cada partida finalizada. O time de referência de cada jogador determina se jogaram juntos ou como adversários. O aproveitamento juntos usa a mesma fórmula de pontos das estatísticas individuais.</p></details>
    <div className="team-grid"><label>Histórico de<select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}><option value="together">Duplas</option><option value="against">Confrontos diretos</option></select></label>
      {playerId === undefined && <label>Jogador<select value={selected} onChange={(e) => setSelected(e.target.value)}><option value="">{mode === 'against' ? 'Selecione um jogador' : 'Todos os jogadores'}</option>{data.players.filter((p) => p.statistics.games).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}</div>
    {needsAthlete ? <p className="muted">Selecione um jogador para consultar os confrontos diretos.</p> : !pairs.length && <p className="muted">Nenhuma partida em comum no período.</p>}
    {visiblePairs.map((pair) => {
      const reversed = athlete === pair.players[1];
      const first = athleteName(data, pair.players[reversed ? 1 : 0]);
      const second = athleteName(data, pair.players[reversed ? 0 : 1]);
      const firstWins = reversed ? pair.against.secondWins : pair.against.firstWins;
      const secondWins = reversed ? pair.against.firstWins : pair.against.secondWins;
      return <div className="record" key={pair.players.join(':')}><div className={showPlaces ? 'ranking-name' : undefined}>
        {showPlaces && <RankingPlace place={pairs.findIndex((other) => comparePairs(other, pair) === 0) + 1} />}
        <strong>{first}{mode === 'together' ? ' e ' : ' vs '}{second}</strong></div>
        {mode === 'together' ? <p>{pair.together.games} juntos · {pair.together.wins} V · {pair.together.draws} E · {pair.together.losses} D · {percent(pair.together.pointsRate)}</p> : <p>{pair.against.games} confrontos · {first}: {firstWins} V · {pair.against.draws} E · {second}: {secondWins} V</p>}
        <details className="info-panel"><summary>Partidas</summary>{pair[mode].matchIds.map((id) => { const match = data.matches.find((m) => m.id === id); return <p key={id}><Link className="public-link" to={'/partidas?temporada=' + data.season + '#partida-' + id}>{match?.date.split('-').reverse().join('/')}</Link></p>; })}</details></div>;
    })}
  </Card>;
}
