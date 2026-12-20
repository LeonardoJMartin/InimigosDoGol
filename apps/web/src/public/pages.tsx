import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import type { Composition, PublicMatch, PublicSeason, PublicPlayer, PublicStatistics, MatchStrength, RatingModel } from '@idg/shared';
import { Card } from '../components/ui/card';
import { Home } from '../components/pages';
import type { NavigationItem } from '../components/shell';
import { api } from '../management/api';
import { RatingInfo } from '../management/players';
import { KeeperPanel, PairPanel, StatisticInfo, RatingEvolution } from './statistics';

const sides = ['A', 'B'] as const;
const modeLabels = { hired: 'Goleiro de aluguel', fixed: 'Goleiro fixo do grupo', rotation: 'Revezamento' };
const statusLabels = { confirmed: 'Escalação confirmada', finalized: 'Finalizada', cancelled: 'Cancelada',
  rescheduled: 'Remarcada · nova confirmação pendente', pending: 'Nova confirmação pendente' };
const date = (value: string) => value.split('-').reverse().join('/');
const points = (value: number | null | undefined) => value == null ? 'Indisponível' : value.toFixed(1).replace('.', ',');
const displayName = (p: PublicPlayer | undefined, id: number) => p ? p.nickname || p.name : '#' + id;
const metrics = [
  ['games', 'Partidas'], ['wins', 'Vitórias'], ['draws', 'Empates'], ['losses', 'Derrotas'],
  ['goals', 'Gols'], ['assists', 'Assistências'], ['rating', 'Rating'], ['scored', 'Gols da equipe'],
  ['conceded', 'Gols sofridos pela equipe'], ['margin', 'Saldo'], ['goalAverage', 'Média de gols'],
  ['assistAverage', 'Média de assistências'], ['contributions', 'Participações em gols'], ['contributionAverage', 'Média de participações em gols'],
  ['pointsRate', 'Aproveitamento'], ['bestWinStreak', 'Melhor sequência de vitórias'], ['ratingChange', 'Evolução do rating'],
] as const;
type Metric = typeof metrics[number][0];

export function PublicData({ title, children, filter = true, annual = false, admin = false }: { title?: string; children: (data: PublicSeason) => ReactNode; filter?: boolean; annual?: boolean; admin?: boolean }) {
  const [search, setSearch] = useSearchParams();
  const { hash } = useLocation();
  const requested = search.get('temporada');
  const season = filter ? (annual && requested === 'all' ? '' : requested ?? '') : 'all';
  const [state, setState] = useState<{ data?: PublicSeason; error?: string; season: string }>({ season });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let current = true;
    void api<PublicSeason>((admin ? 'admin/statistics' : 'public/season') + (season ? '?season=' + encodeURIComponent(season) : ''))
      .then((data) => { if (current) setState({ data, season }); })
      .catch(() => { if (current) setState({ error: 'Não foi possível carregar as informações.', season }); });
    return () => { current = false; };
  }, [season, retry, admin]);
  const data = state.season === season ? state.data : undefined;
  useEffect(() => {
    if (data && hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [data, hash]);
  return <>{title && <h1 className="page-title">{title}</h1>}
    {data && <>{filter && <label className="public-filter">Temporada
      <select value={String(data.season)} onChange={(e) => setSearch((previous) => {
        const next = new URLSearchParams(previous); next.set('temporada', e.target.value); return next;
      })}>{!annual && <option value="all">Todo o histórico</option>}
        {data.seasons.map((year) => <option key={year}>{year}</option>)}
        {data.season !== 'all' && !data.seasons.includes(data.season) && <option>{data.season}</option>}
      </select></label>}{children(data)}</>}
    {!data && (state.season === season && state.error ? <Card className="management-card" role="alert">
      <p>{state.error}</p><button className="public-link" onClick={() => { setState({ season }); setRetry(retry + 1); }}>Tentar novamente</button>
    </Card> : <p className="public-loading" role="status">Carregando informações…</p>)}
  </>;
}

function Calibration({ data }: { data: PublicSeason }) {
  if (data.drawAvailable) return <p className="calibration-note">Modelo de escalação validado · {data.validMatches} partidas válidas no histórico.</p>;
  return <p className="calibration-note">Fase de calibração · {data.validMatches} partidas válidas coletadas (amostra inicial de {data.model.calibrationGames}).
    {' '}Sorteio inteligente indisponível até a validação do modelo.</p>;
}
function playerPath(id: number, season: PublicSeason['season']) { return '/jogadores?atleta=' + id + '&temporada=' + season; }
function PlayerLink({ id, data }: { id: number; data: PublicSeason }) {
  const p = data.players.find((p) => p.id === id);
  return <Link className="public-link" to={playerPath(id, data.season)}>{displayName(p, id)}</Link>;
}
function Pitch({ composition, data }: { composition: Composition; data: PublicSeason }) {
  return <div className="management-pitch">{sides.map((side) => {
    const team = composition[side];
    const crossed = team.players.filter((id) => composition[side === 'A' ? 'B' : 'A'].players.includes(id));
    const order = [...team.players].sort((a, b) => Number(b === team.keeper) - Number(a === team.keeper));
    return <section key={side} className="pitch-team"><h3>Equipe {side}</h3><p>{modeLabels[team.mode]}</p>
      <div className="pitch-markers">{order.map((id, index) => <div className="public-marker" key={id}>
        <PlayerLink id={id} data={data} /><small>{id === team.keeper ? 'Gol' : crossed.includes(id) ? 'Troca de equipe' : index >= composition.format ? 'Rodízio' :
          team.positions?.[id] || data.players.find((p) => p.id === id)?.positions.join(' / ') || 'Linha'}</small>
      </div>)}</div><p>{team.players.length} atletas · {crossed.length ? crossed.length + ' com troca de equipe' : Math.max(0, team.players.length - composition.format) + ' em rodízio'}</p>
    </section>;
  })}</div>;
}
function Strength({ strength, model }: { strength: MatchStrength; model: RatingModel }) {
  const line = model.weights.line;
  const keeper = model.weights.goalkeeper;
  return <section className="strength-panel"><div className="row strength-row">
    {sides.map((side) => <div key={side}><small>Força equipe {side}</small><strong>{points(strength[side].total)}</strong></div>)}
    <div><small>Diferença</small><strong>{points(strength.difference)}</strong></div></div>
    <details className="info-panel"><summary>Como os times são calculados?</summary>
      <p>{line * 100}% × média dos ratings de todos os jogadores de linha, incluindo rodízio + {keeper * 100}% × força do goleiro.
        No revezamento, todos entram na média de linha. O goleiro fixo fica fora dessa média.</p>
      {sides.map((side) => <p key={side}>Equipe {side} · linha {points(strength[side].line)} × {line} + gol {points(strength[side].keeper)} × {keeper} = {points(strength[side].total)}</p>)}
      <p>Referências iniciais no gol: aluguel {model.keeperReferences.hired}, fixo {model.keeperReferences.fixed}, revezamento {model.keeperReferences.rotation}. Modelo {model.version}.</p>
    </details>
  </section>;
}
function MatchHeading({ match }: { match: PublicMatch }) {
  return <><div className="row public-match-heading"><h2>{date(match.date)}</h2><span className="public-badge">{statusLabels[match.status]}</span></div>
    {match.originalDate && match.originalDate !== match.date && <p className="muted">Data divulgada originalmente: {date(match.originalDate)}.</p>}
    {match.lineup && match.lineup.date !== match.date && match.lineup.date !== match.originalDate &&
      <p className="muted">Última escalação divulgada para {date(match.lineup.date)}.</p>}
  </>;
}
function OriginalLineup({ match, data }: { match: PublicMatch; data: PublicSeason }) {
  const original = match.originalLineup;
  if (!original || JSON.stringify(original) === JSON.stringify(match.lineup)) return null;
  return <details className="info-panel"><summary>Escalação original de {date(original.date)}</summary>
    <Pitch composition={original.composition} data={data} /><Strength strength={original.strength} model={original.model} /></details>;
}
function LineupCard({ match, data }: { match: PublicMatch; data: PublicSeason }) {
  return <Card className="management-card"><MatchHeading match={match} />
    {match.lineup && match.status === 'confirmed' && <><p>Formato {match.lineup.composition.format} × {match.lineup.composition.format}</p>
      <Pitch composition={match.lineup.composition} data={data} /><Strength strength={match.lineup.strength} model={match.lineup.model} /></>}
    {match.status !== 'confirmed' && <p className="muted">{match.status === 'cancelled' ? 'A partida não será contabilizada.' : 'A escalação atual aguarda confirmação da gestão.'}</p>}
    {match.status !== 'confirmed' && match.lineup && <details className="info-panel"><summary>Última escalação divulgada em {date(match.lineup.date)}</summary>
      <Pitch composition={match.lineup.composition} data={data} /><Strength strength={match.lineup.strength} model={match.lineup.model} /></details>}
    <OriginalLineup match={match} data={data} />
  </Card>;
}
function Empty({ children }: { children: ReactNode }) { return <Card className="empty-state"><p>{children}</p></Card>; }

export function PublicHome({ items }: { items: NavigationItem[] }) {
  return <Home items={items}><PublicData filter={false}>{(data) => {
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
    const next = data.matches.find((match) => match.date >= today && (match.status === 'confirmed' || match.status === 'rescheduled' || match.status === 'pending'));
    const latest = data.matches.filter((match) => match.played).at(-1);
    return <section className="public-stack"><Calibration data={data} /><div className="team-grid">
      <Card className="management-card"><h2>Próxima partida</h2>{next ? <><p>{date(next.date)} · {statusLabels[next.status]}</p><Link className="public-link" to={'/escalacao?temporada=' + next.date.slice(0, 4)}>Consultar escalação</Link></> : <p className="muted">Nenhuma escalação divulgada.</p>}</Card>
      <Card className="management-card"><h2>Último resultado</h2>{latest?.played ? <><p>{date(latest.date)} · Equipe A {latest.played.score.A} × {latest.played.score.B} Equipe B</p><Link className="public-link" to={'/partidas?temporada=' + latest.date.slice(0, 4) + '#partida-' + latest.id}>Ver histórico</Link></> : <p className="muted">Nenhuma partida finalizada.</p>}</Card>
    </div></section>;
  }}</PublicData></Home>;
}
export function LineupsPage() {
  return <PublicData title="Escalação">{(data) => {
    const matches = data.matches.filter((match) => match.status !== 'finalized');
    return <div className="public-stack"><Calibration data={data} />{matches.length ? matches.map((match) => <LineupCard key={match.id} match={match} data={data} />) : <Empty>Nenhuma escalação divulgada no período.</Empty>}</div>;
  }}</PublicData>;
}
function StatValue({ stats, metric }: { stats: PublicStatistics; metric: Metric }) {
  const value = stats[metric];
  return <>{metric === 'rating' ? <>{points(stats.rating)} {stats.provisional && <small className="public-badge">Provisório</small>}</> :
    value === null ? 'Indisponível' : metric === 'pointsRate' ? points(value) + '%' : Number.isInteger(value) ? value : points(value)}</>;
}
export function RankingsPage() {
  const [metric, setMetric] = useState<Metric>('rating');
  return <PublicData title="Ranking">{(data) => {
    const ranked = data.players.filter((p) => p.statistics[metric] !== null && (p.statistics.games > 0 || (metric === 'rating' && p.active &&
      (data.season === 'all' || data.season === data.currentSeason)))).sort((a, b) => (b.statistics[metric] ?? 0) - (a.statistics[metric] ?? 0) || a.name.localeCompare(b.name));
    return <div className="public-stack"><Calibration data={data} /><RatingInfo model={data.model} /><StatisticInfo />
      <label className="public-filter">Classificação por<select value={metric} onChange={(e) => setMetric(e.target.value as Metric)}>
        {metrics.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      {ranked.length ? <Card className="management-card"><ol className="ranking-list">{ranked.map((p) =>
        <li key={p.id}><span className="ranking-place">{ranked.findIndex((other) => other.statistics[metric] === p.statistics[metric]) + 1}º</span>
          <div><Link className="public-link" to={playerPath(p.id, data.season)}>{p.name}{p.nickname && ' (' + p.nickname + ')'}</Link>
            <p className="muted">{p.statistics.games} partidas · {p.active ? 'Ativo' : 'Inativo'}</p></div>
          <strong><StatValue stats={p.statistics} metric={metric} /></strong></li>)}</ol></Card> : <Empty>Nenhum jogador com dados neste período.</Empty>}
      <KeeperPanel data={data} /><PairPanel data={data} />
    </div>;
  }}</PublicData>;
}
export function PublicPlayersPage() {
  const [search] = useSearchParams();
  const id = Number(search.get('atleta'));
  return <PublicData title="Jogadores">{(data) => {
    const player = data.players.find((p) => p.id === id);
    if (id && !player) return <Empty>Jogador indisponível. <Link className="public-link" to="/jogadores">Ver jogadores</Link></Empty>;
    if (!player) return <div className="public-stack">{data.players.length ? <div className="section-grid">{data.players.map((p) =>
      <Card className="management-card" key={p.id}><Link className="row public-link" to={playerPath(p.id, data.season)}>{p.photo && <img className="avatar" src={p.photo} alt="" referrerPolicy="no-referrer" />} {p.name}{p.nickname && ' (' + p.nickname + ')'}</Link>
        <p className="muted">{p.active ? 'Ativo' : 'Inativo'} · Rating <StatValue stats={p.statistics} metric="rating" /></p></Card>)}</div> : <Empty>Nenhum jogador cadastrado.</Empty>}</div>;
    return <div className="public-stack"><Link className="public-link" to={'/jogadores?temporada=' + data.season}>← Todos os jogadores</Link>
      <Card className="management-card"><div className="row">{player.photo && <img className="avatar" src={player.photo} alt="" referrerPolicy="no-referrer" />}
        <div><h2>{player.name}{player.nickname && ' (' + player.nickname + ')'}</h2><p className="muted">{player.active ? 'Ativo' : 'Inativo'} · {player.positions.join(' / ') || 'Posições não informadas'}</p></div></div>
        <div className="public-stats">{metrics.map(([metric, label]) => <div key={metric}><span>{label} do período</span><strong><StatValue stats={player.statistics} metric={metric} /></strong></div>)}</div>
        <p>Forma recente · {player.statistics.recent.length ? player.statistics.recent.map((v) => ({ win: 'V', draw: 'E', loss: 'D' })[v]).join(' · ') : 'Indisponível'}</p>
        <p>Rating atual: {points(player.rating)} {player.provisional && '· Provisório'}</p><Calibration data={data} /><RatingInfo model={data.model} /><StatisticInfo />
      </Card><RatingEvolution player={player} /><KeeperPanel data={data} playerId={player.id} /><PairPanel data={data} playerId={player.id} />
      <Card className="management-card"><h2>Histórico de partidas e rating</h2>{player.history.length ? [...player.history].reverse().map((entry) => {
        const match = data.matches.find((m) => m.id === entry.matchId);
        const participant = match?.played?.participants.find((p) => p.player === player.id);
        return <div className="record" key={entry.matchId}><Link className="public-link" to={'/partidas?temporada=' + data.season + '#partida-' + entry.matchId}>{date(entry.date)}</Link>
          {match?.played && participant && <p>Equipe {participant.reference} · {match.played.score.A} × {match.played.score.B}</p>}
          <p>Rating {points(entry.before)} → {points(entry.after)}</p></div>;
      }) : <p className="muted">Nenhuma participação no período.</p>}</Card>
    </div>;
  }}</PublicData>;
}
export function PublicMatchesPage() {
  return <PublicData title="Partidas">{(data) => {
    const matches = data.matches.filter((match) => match.status === 'finalized' || match.status === 'cancelled').reverse();
    return <div className="public-stack">{matches.length ? matches.map((match) => <Card key={match.id} id={'partida-' + match.id} className="management-card">
      <MatchHeading match={match} />{match.played && <><div className="public-score">Equipe A <strong>{match.played.score.A} × {match.played.score.B}</strong> Equipe B</div>
        <p>Formato efetivo {match.played.composition.format} × {match.played.composition.format}</p><Pitch composition={match.played.composition} data={data} />
        {match.effectiveStrength && match.model && <Strength strength={match.effectiveStrength} model={match.model} />}
        {match.recalculatedAt && <p className="muted">Ratings recalculados em {new Date(match.recalculatedAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.</p>}
        <h3>Gols e assistências</h3>{match.played.goals.length ? <ul className="record-list">{match.played.goals.map((goal, index) => <li className="record" key={index}>
          <span>Equipe {goal.side} · <PlayerLink id={goal.author} data={data} />{goal.own && ' (gol contra)'}</span>
          {!goal.own && <p>Assistência: {goal.assist === null ? 'Sem assistência' : <PlayerLink id={goal.assist} data={data} />}</p>}</li>)}</ul> : <p className="muted">Nenhum gol registrado.</p>}
        {match.lineup && <details className="info-panel"><summary>Escalação divulgada em {date(match.lineup.date)}</summary><Pitch composition={match.lineup.composition} data={data} />
          <Strength strength={match.lineup.strength} model={match.lineup.model} /></details>}
      </>}<OriginalLineup match={match} data={data} />{match.status === 'cancelled' && <p>Partida cancelada. Fora das estatísticas.</p>}</Card>) : <Empty>Nenhuma partida finalizada ou cancelada divulgada no período.</Empty>}</div>;
  }}</PublicData>;
}
