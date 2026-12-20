import { lazy, Suspense, useState } from 'react';
import { Link } from 'react-router-dom';
import type { PublicPlayerSummary, PublicSeason, KeeperStatistics } from '@idg/shared';
import { Card } from '../components/ui/card';

const RatingChart = lazy(() => import('./rating-chart'));

export const number = (value: number | null, digits = 2) => value === null ? 'Indisponível' : value.toLocaleString('pt-BR', { maximumFractionDigits: digits });
export const percent = (value: number | null) => value === null ? 'Indisponível' : number(value) + '%';
export const athleteName = (data: PublicSeason, id: number) => {
  const athlete = data.players.find((p) => p.id === id);
  return athlete?.nickname || athlete?.name || '#' + id;
};

export function StatisticInfo() {
  return <details className="info-panel"><summary>Como as estatísticas são calculadas?</summary>
    <p>Somente partidas finalizadas e participações efetivas. Resultado, gols da equipe e saldo usam a equipe de referência do atleta. Gols contra ficam fora da contagem individual.</p>
    <p>Médias dividem o total de eventos pelas partidas disputadas. Participações em gols somam gols e assistências. Aproveitamento = 100 × (3 × vitórias + empates) ÷ (3 × partidas).</p>
    <p>Forma recente considera as últimas cinco participações (V = vitória, E = empate, D = derrota). Ausências e cancelamentos preservam as sequências. A evolução usa a diferença entre o rating inicial e final do período.</p>
  </details>;
}

export function RatingEvolution({ player }: { player: PublicPlayerSummary }) {
  if (!player.history.length) return null;
  return <Card className="management-card"><h2>Evolução do rating</h2><p>Variação no período: {number(player.statistics.ratingChange)} pontos.</p>
    <div className="rating-chart" role="img" aria-label="Gráfico da evolução do rating. Os valores individuais estão no histórico de partidas.">
      <Suspense fallback={<p className="muted">Carregando gráfico…</p>}><RatingChart history={player.history} /></Suspense>
    </div></Card>;
}

const keeperMetrics = [ ['games', 'Partidas no gol'], ['conceded', 'Gols atribuíveis'], ['average60', 'Média por 60 minutos'],
  ['fullAverage', 'Média em partidas completas'], ['pointsRate', 'Aproveitamento'], ['cleanSheets', 'Partidas completas sem sofrer gols'] ] as const;
type KeeperMetric = typeof keeperMetrics[number][0];

function KeeperValues({ keeper }: { keeper: KeeperStatistics }) {
  return <div className="public-stats">{keeperMetrics.map(([key, label]) => <div key={key}><span>{label}</span><strong>{key === 'pointsRate' ? percent(keeper[key]) : number(keeper[key])}</strong></div>)}
    <div><span>Partidas integrais / parciais</span><strong>{keeper.fullGames} / {keeper.partialGames}</strong></div>
    <div><span>Minutos com dados completos</span><strong>{keeper.measuredMinutes}</strong></div></div>;
}
export function KeeperPanel({ data, playerId }: { data: PublicSeason; playerId?: number }) {
  const [metric, setMetric] = useState<KeeperMetric>('games');
  const ranked = data.players.filter((p) => p.goalkeeper.games && (playerId === undefined || p.id === playerId));
  if (playerId !== undefined && !ranked.length) return null;
  const ascending = metric === 'average60' || metric === 'fullAverage' || metric === 'conceded';
  ranked.sort((a, b) => {
    const first = a.goalkeeper[metric]; const second = b.goalkeeper[metric];
    if (first === null) return second === null ? a.name.localeCompare(b.name) : 1;
    if (second === null) return -1;
    return (ascending ? first - second : second - first) || a.name.localeCompare(b.name);
  });
  return <Card className="management-card"><h2>{playerId === undefined ? 'Ranking de goleiros' : 'Desempenho no gol'}</h2>
    <details className="info-panel"><summary>Como são calculados os indicadores no gol?</summary><p>Atuação integral recebe todos os gols sofridos pela equipe. Em atuação parcial são contados somente gols identificados; a média por 60 minutos usa exclusivamente atuações com tempo e atribuição completos. A média integral considera todas as partidas completas. O aproveitamento utiliza o resultado único da equipe de referência.</p></details>
    {playerId === undefined && <label>Classificação de goleiros<select value={metric} onChange={(e) => setMetric(e.target.value as KeeperMetric)}>{keeperMetrics.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>}
    {!ranked.length && <p className="muted">Nenhuma atuação identificada no período.</p>}
    {ranked.map((p) => <div className="record" key={p.id}>
      {playerId === undefined && <><Link className="public-link" to={'/jogadores?atleta=' + p.id + '&temporada=' + data.season}>{p.name}</Link><strong>{metric === 'pointsRate' ? percent(p.goalkeeper[metric]) : number(p.goalkeeper[metric])}</strong></>}
      <KeeperValues keeper={p.goalkeeper} />
      <details className="info-panel" open={playerId !== undefined}><summary>Histórico e evolução no gol</summary>{p.goalkeeper.history.map((entry) => <p key={entry.matchId + entry.side}>{entry.date.split('-').reverse().join('/')} · Equipe {entry.side} · {entry.full ? 'Integral' : 'Parcial'} · {entry.minutes ?? 'Tempo indisponível'}{entry.minutes !== null && ' min'} · {entry.conceded} gols atribuídos · Média/60 min: {number(entry.average60)}</p>)}</details>
    </div>)}
  </Card>;
}

export function PairPanel({ data, playerId }: { data: PublicSeason; playerId?: number }) {
  const [selected, setSelected] = useState('');
  const [mode, setMode] = useState<'together' | 'against'>('together');
  const athlete = playerId ?? (selected ? Number(selected) : null);
  const pairs = data.pairs.filter((pair) => pair[mode].games && (athlete === null || pair.players.includes(athlete)))
    .sort((a, b) => mode === 'together' ? (b.together.pointsRate ?? 0) - (a.together.pointsRate ?? 0) || b.together.games - a.together.games : b.against.games - a.against.games);
  return <Card className="management-card"><h2>Duplas e confrontos diretos</h2><details className="info-panel"><summary>Como as duplas são calculadas?</summary><p>Uma dupla conta uma vez a cada partida finalizada. A equipe de referência de cada atleta determina se jogaram juntos ou como adversários. O aproveitamento juntos usa a mesma fórmula de pontos das estatísticas individuais.</p></details>
    <div className="team-grid">{playerId === undefined && <label>Atleta<select value={selected} onChange={(e) => setSelected(e.target.value)}><option value="">Todos os atletas</option>{data.players.filter((p) => p.statistics.games).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
      <label>Histórico de<select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}><option value="together">Duplas</option><option value="against">Confrontos diretos</option></select></label></div>
    {!pairs.length && <p className="muted">Nenhuma partida em comum no período.</p>}
    {pairs.map((pair) => <div className="record" key={pair.players.join(':')}><strong>{pair.players.map((id) => athleteName(data, id)).join(' e ')}</strong>
      {mode === 'together' ? <p>{pair.together.games} juntos · {pair.together.wins} V · {pair.together.draws} E · {pair.together.losses} D · {percent(pair.together.pointsRate)}</p> : <p>{pair.against.games} confrontos · {athleteName(data, pair.players[0])}: {pair.against.firstWins} V · {pair.against.draws} E · {athleteName(data, pair.players[1])}: {pair.against.secondWins} V</p>}
      <details className="info-panel"><summary>Partidas</summary>{pair[mode].matchIds.map((id) => { const match = data.matches.find((m) => m.id === id); return <p key={id}><Link className="public-link" to={'/partidas?temporada=' + data.season + '#partida-' + id}>{match?.date.split('-').reverse().join('/')}</Link></p>; })}</details></div>)}
  </Card>;
}
