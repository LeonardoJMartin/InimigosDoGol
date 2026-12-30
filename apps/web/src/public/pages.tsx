import { formatRating } from '../lib/format-rating';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { Trophy } from 'lucide-react';
import type { Composition, HomeSummary, PublicLineup, PublicMatch, PublicSeason, PublicPlayer, PublicStatistics, MatchStrength, RatingModel, TeamNames } from '@idg/shared';
import { Card } from '../components/ui/card';
import { Home } from '../components/pages';
import type { NavigationItem } from '../components/shell';
import { api } from '../management/api';
import { RatingInfo } from '../management/players';
import { KeeperPanel, PairPanel, StatisticInfo, RatingEvolution } from './statistics';
import { DetailsToggle } from './details-toggle';
import { RankingPlace } from './ranking-place';
import { defaultTeamNames, formatMatchScore, teamNamesFor } from '../lib/team-names';
import { lineupSummary } from '../lib/lineup-summary';
import { keeperModeLabels } from '../lib/keeper-modes';

const sides = ['A', 'B'] as const;
const statusLabels = { confirmed: 'Escalação confirmada', finalized: 'Finalizada', cancelled: 'Cancelada',
  rescheduled: 'Remarcada · nova confirmação pendente', pending: 'Nova confirmação pendente' };
const date = (value: string) => value.split('-').reverse().join('/');
const points = (value: number | null | undefined) => value == null ? 'Indisponível' : value.toFixed(1).replace('.', ',');
const displayName = (p: PublicPlayer | undefined, id: number) => p ? p.nickname || p.name : '#' + id;
const metrics = [
  ['games', 'Partidas'], ['wins', 'Vitórias'], ['draws', 'Empates'], ['losses', 'Derrotas'],
  ['goals', 'Gols'], ['assists', 'Assistências'], ['rating', 'Rating'], ['scored', 'Gols do time'],
  ['conceded', 'Gols sofridos pelo time'], ['margin', 'Saldo'], ['goalAverage', 'Média de gols por jogo'],
  ['assistAverage', 'Média de assistências por jogo'], ['contributions', 'Participações em gols'], ['contributionAverage', 'Média de participações em gols por jogo'],
  ['pointsRate', 'Aproveitamento'], ['bestWinStreak', 'Melhor sequência de vitórias'], ['ratingChange', 'Evolução no rating'],
] as const;
type Metric = typeof metrics[number][0];
const rankingMetrics = [
  ['goals', 'Gols'], ['wins', 'Vitórias'], ['assists', 'Assistências'], ['games', 'Partidas'],
  ['bestWinStreak', 'Melhor sequência de vitórias'], ['goalAverage', 'Média de gols por jogo'], ['ratingChange', 'Evolução no rating'],
] as const satisfies readonly (readonly [Metric, string])[];
type RankingMetric = typeof rankingMetrics[number][0];

function useLineupRefresh(lineupKey?: string) {
  const { key } = useLocation();
  const [focus, setFocus] = useState(0);
  useEffect(() => {
    if (lineupKey === undefined) return;
    const refresh = () => setFocus(previous => previous + 1);
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [lineupKey]);
  return lineupKey === undefined ? undefined : key + '/' + focus + '/' + lineupKey;
}

export function PublicData({ title, children, annual = false, admin = false, lineupKey }: { title?: string; children: (data: PublicSeason) => ReactNode; annual?: boolean; admin?: boolean; lineupKey?: string }) {
  const [search, setSearch] = useSearchParams();
  const { hash } = useLocation();
  const requested = search.get('temporada');
  const season = annual && requested === 'all' ? '' : requested ?? '';
  const [state, setState] = useState<{ data?: PublicSeason; error?: string; season: string }>({ season });
  const [retry, setRetry] = useState(0);
  const refresh = useLineupRefresh(lineupKey);
  useEffect(() => {
    const controller = new AbortController();
    const path = (admin ? 'admin/statistics' : 'public/season') + (season ? '?season=' + encodeURIComponent(season) : '');
    void api<PublicSeason>(path, 'GET', undefined, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        // Uma resposta antiga com texto binário não deve derrubar os demais perfis.
        const players = data.players.map(player => ({
          ...player,
          name: typeof player.name === 'string' && player.name.trim() ? player.name : 'Jogador #' + player.id,
          nickname: typeof player.nickname === 'string' ? player.nickname : '',
        }));
        setState({ data: { ...data, players }, season });
      })
      .catch(() => { if (!controller.signal.aborted) setState({ error: 'Não foi possível carregar as informações.', season }); });
    return () => controller.abort();
  }, [season, retry, admin, refresh]);
  const data = state.season === season ? state.data : undefined;
  useEffect(() => {
    if (data && hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [data, hash]);
  return <>{title && <h1 className="page-title">{title}</h1>}
    {data && <><label className="public-filter">Temporada
      <select value={String(data.season)} onChange={(e) => setSearch((previous) => {
        const next = new URLSearchParams(previous); next.set('temporada', e.target.value); return next;
      })}>{!annual && <option value="all">Todo o histórico</option>}
        {data.seasons.map((year) => <option key={year}>{year}</option>)}
        {data.season !== 'all' && !data.seasons.includes(data.season) && <option>{data.season}</option>}
      </select></label>{children(data)}</>}
    {!data && (state.season === season && state.error ? <Card className="management-card" role="alert">
      <p>{state.error}</p><button className="public-link" onClick={() => { setState({ season }); setRetry(retry + 1); }}>Tentar novamente</button>
    </Card> : <p className="public-loading" role="status">Carregando informações…</p>)}
  </>;
}

function Calibration({ data }: { data: PublicSeason | HomeSummary }) {
  if (data.drawAvailable) return <p className="calibration-note">Modelo de escalação validado · {data.validMatches} partidas válidas no histórico.</p>;
  return <p className="calibration-note">Fase de calibração · {data.validMatches} partidas válidas coletadas (amostra inicial de {'requiredMatches' in data ? data.requiredMatches : data.model.calibrationGames}).
    {' '}Sorteio inteligente indisponível até a validação do modelo.</p>;
}
function playerPath(id: number, season: PublicSeason['season']) { return '/jogadores?atleta=' + id + '&temporada=' + season; }
function PlayerLink({ id, data }: { id: number; data: PublicSeason }) {
  const p = data.players.find((p) => p.id === id);
  return <Link className="public-link" to={playerPath(id, data.season)}>{displayName(p, id)}</Link>;
}
function Pitch({ composition, data, preferences, teamNames = defaultTeamNames }: {
  composition: Composition; data: PublicSeason; preferences?: PublicLineup['preferences']; teamNames?: TeamNames;
}) {
  return <div className="management-pitch">{sides.map((side) => {
    const team = composition[side];
    const crossed = team.players.filter((id) => composition[side === 'A' ? 'B' : 'A'].players.includes(id));
    const order = [...team.players].sort((a, b) => Number(b === team.keeper) - Number(a === team.keeper));
    return <section key={side} className="pitch-team"><h3>{teamNames[side]}</h3><p>{keeperModeLabels[team.mode]}</p>
      <div className="pitch-markers">{order.map((id, index) => {
        const player = data.players.find((p) => p.id === id);
        const positions = preferences?.[id];
        const position = id === team.keeper ? 'Goleiro' : crossed.includes(id) ? 'Troca de time' : index >= composition.format ? 'Reserva' :
          team.positions?.[id] || positions?.join(' / ') || 'Linha';
        return <div className="public-marker" key={id}>
          {player?.photo && <img className="avatar pitch-avatar" src={player.photo} alt="" loading="lazy" referrerPolicy="no-referrer" />}
          <Link className="public-link" to={playerPath(id, data.season)}>{displayName(player, id)}</Link> <small>({position})</small>
        </div>;
      })}</div><p>{lineupSummary(team.players.length, composition.format)}</p>
    </section>;
  })}</div>;
}
function Strength({ strength, model, teamNames = defaultTeamNames }: { strength: MatchStrength; model: RatingModel; teamNames?: TeamNames }) {
  if (![model?.weights?.line, model?.weights?.goalkeeper, model?.keeperReferences?.fixed,
    model?.keeperReferences?.hired, model?.keeperReferences?.rotation].every(Number.isFinite)) {
    return <p className="muted">Parâmetros de força indisponíveis para esta partida.</p>;
  }
  const line = model.weights.line;
  const keeper = model.weights.goalkeeper;
  return <section className="strength-panel"><div className="row strength-row">
    {sides.map((side) => <div key={side}><small>Força - {teamNames[side]}</small><strong>{formatRating(strength[side].total)}</strong></div>)}
    <div><small>Diferença</small><strong>{formatRating(strength.difference)}</strong></div></div>
    <details className="info-panel"><summary>Como os times são calculados?</summary>
      <p>{line * 100}% × média dos ratings de todos os jogadores de linha, incluindo rodízio + {keeper * 100}% × força do goleiro.
        No revezamento, todos entram na média de linha. O goleiro fixo fica fora dessa média.</p>
      {sides.map((side) => <p key={side}>{teamNames[side]} · linha {formatRating(strength[side].line)} × {line} + gol {formatRating(strength[side].keeper)} × {keeper} = {formatRating(strength[side].total)}</p>)}
      <p>Referências iniciais no gol: fixo {formatRating(model.keeperReferences.fixed)} ({formatRating(model.keeperReferences.hired)} para goleiro de aluguel), revezamento {formatRating(model.keeperReferences.rotation)}. Modelo {model.version}.</p>
    </details>
  </section>;
}
function MatchHeading({ match }: { match: PublicMatch }) {
  return <div className="row public-match-heading"><h2>{date(match.date)}</h2><span className="public-badge">{statusLabels[match.status]}</span></div>;
}
function MatchDates({ match }: { match: PublicMatch }) {
  return <>{match.originalDate && match.originalDate !== match.date && <p className="muted">Data divulgada originalmente: {date(match.originalDate)}.</p>}
    {match.lineup && match.lineup.date !== match.date && match.lineup.date !== match.originalDate &&
      <p className="muted">Última escalação divulgada para {date(match.lineup.date)}.</p>}
  </>;
}
function PublishedTeams({ lineup, data }: { lineup: PublicLineup; data: PublicSeason }) {
  return <><Pitch composition={lineup.composition} preferences={lineup.preferences} data={data} />
    <Strength strength={lineup.strength} model={lineup.model} /></>;
}
function OriginalLineup({ match, data }: { match: PublicMatch; data: PublicSeason }) {
  const original = match.originalLineup;
  if (!original || JSON.stringify(original) === JSON.stringify(match.lineup)) return null;
  return <details className="info-panel"><summary>Escalação original de {date(original.date)}</summary>
    <PublishedTeams lineup={original} data={data} /></details>;
}
function LineupCard({ match, data }: { match: PublicMatch; data: PublicSeason }) {
  return <Card className="management-card"><MatchHeading match={match} /><MatchDates match={match} />
    {match.lineup && match.status === 'confirmed' && <><p>Formato {match.lineup.composition.format} × {match.lineup.composition.format}</p>
      <PublishedTeams lineup={match.lineup} data={data} /></>}
    {match.status !== 'confirmed' && <p className="muted">{match.status === 'cancelled' ? 'A partida não será contabilizada.' : 'A escalação atual aguarda confirmação da gestão.'}</p>}
    {match.status !== 'confirmed' && match.lineup && <details className="info-panel"><summary>Última escalação divulgada em {date(match.lineup.date)}</summary>
      <PublishedTeams lineup={match.lineup} data={data} /></details>}
    <OriginalLineup match={match} data={data} />
  </Card>;
}
function Empty({ children }: { children: ReactNode }) { return <Card className="empty-state"><p>{children}</p></Card>; }

export function PublicHome({ items, lineupKey }: { items: NavigationItem[]; lineupKey: string }) {
  const refresh = useLineupRefresh(lineupKey);
  const [data, setData] = useState<HomeSummary>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void api<HomeSummary>('public/home', 'GET', undefined, controller.signal)
      .then(summary => { if (!controller.signal.aborted) { setData(summary); setFailed(false); } })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [retry, refresh]);
  const { next, latest } = data ?? {};
  return <Home items={items}>
    {failed ? <p role="alert">Não foi possível carregar o resumo. <button className="public-link"
      onClick={() => { setFailed(false); setRetry(retry + 1); }}>Tentar novamente</button></p>
      : !data ? <p role="status">Carregando informações…</p> : <section className="public-stack"><Calibration data={data} /><div className="team-grid">
      <Card className="management-card"><h2>Próxima partida</h2>{next ? <><p>{date(next.date)} · {statusLabels[next.status]}</p><Link className="public-link" to={'/escalacao?temporada=' + next.date.slice(0, 4)}>Consultar escalação</Link></> : <p className="muted">Nenhuma escalação divulgada.</p>}</Card>
      <Card className="management-card"><h2>Último resultado</h2>{latest?.played ? <><p>{date(latest.date)} · {formatMatchScore(latest.played)}</p><Link className="public-link" to={'/partidas?temporada=' + latest.date.slice(0, 4) + '#partida-' + latest.id}>Ver histórico</Link></> : <p className="muted">Nenhuma partida finalizada.</p>}</Card>
    </div></section>}
  </Home>;
}
export function LineupsPage({ lineupKey }: { lineupKey: string }) {
  return <PublicData title="Escalação" lineupKey={lineupKey}>{(data) => {
    const matches = data.matches.filter((match) => match.status !== 'finalized');
    return <div className="public-stack"><Calibration data={data} />{matches.length ? matches.map((match) => <LineupCard key={match.id} match={match} data={data} />) : <Empty>Nenhuma escalação divulgada no período.</Empty>}</div>;
  }}</PublicData>;
}
function StatValue({ stats, metric }: { stats: PublicStatistics; metric: Metric }) {
  const value = stats[metric];
  if (metric === 'ratingChange') return <>{formatRating(value)}</>;
  return <>{metric === 'rating' ? <>{formatRating(stats.rating)} {stats.rating !== null && stats.provisional && <small className="public-badge">Provisório</small>}</> :
    value === null ? 'Indisponível' : metric === 'pointsRate' ? points(value) + '%' : Number.isInteger(value) ? value : points(value)}</>;
}
export function RankingsPage({ lineupKey }: { lineupKey: string }) {
  const [metric, setMetric] = useState<RankingMetric>('goals');
  return <PublicData title="Ranking" lineupKey={lineupKey}>{(data) => {
    const ranked = data.players.filter((p) => p.statistics[metric] !== null && p.statistics.games > 0)
      .sort((a, b) => (b.statistics[metric] ?? 0) - (a.statistics[metric] ?? 0) || a.name.localeCompare(b.name));
    return <div className="public-stack"><Calibration data={data} /><RatingInfo model={data.model} /><StatisticInfo />
      <label className="public-filter">Classificação por<select value={metric} onChange={(e) => setMetric(e.target.value as RankingMetric)}>
        {rankingMetrics.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      {ranked.length ? <Card className="management-card"><ol className="ranking-list">{ranked.map((p) =>
        <li key={p.id}><RankingPlace place={ranked.findIndex((other) => other.statistics[metric] === p.statistics[metric]) + 1} />
          <div><Link className="public-link" to={playerPath(p.id, data.season)}>{p.name}{p.nickname && ' (' + p.nickname + ')'}</Link>
            <p className="muted">{p.statistics.games} partidas · {p.active ? 'Ativo' : 'Inativo'}</p></div>
          <strong><StatValue stats={p.statistics} metric={metric} /></strong></li>)}</ol></Card> : <Empty>Nenhum jogador com dados neste período.</Empty>}
      <PairPanel data={data} /><KeeperPanel data={data} />
    </div>;
  }}</PublicData>;
}
export function PublicPlayersPage({ showTrophies, lineupKey }: { showTrophies: boolean; lineupKey: string }) {
  const [search] = useSearchParams();
  const id = Number(search.get('atleta'));
  return <PublicData key={String(Boolean(id) && showTrophies)} title="Jogadores" lineupKey={lineupKey}>{(data) => {
    const player = data.players.find((p) => p.id === id);
    if (id && !player) return <Empty>Jogador indisponível. <Link className="public-link" to="/jogadores">Ver jogadores</Link></Empty>;
    if (!player) return <div className="public-stack">{data.players.length ? <div className="section-grid">{data.players.map((p) =>
      <Card className="management-card" key={p.id}><Link className="row public-link" to={playerPath(p.id, data.season)}>{p.photo && <img className="avatar" loading="lazy" src={p.photo} alt="" referrerPolicy="no-referrer" />} {p.name}{p.nickname && ' (' + p.nickname + ')'}</Link>
        <p className="muted">{p.active ? 'Ativo' : 'Inativo'} · Rating <StatValue stats={p.statistics} metric="rating" /></p></Card>)}</div> : <Empty>Nenhum jogador cadastrado.</Empty>}</div>;
    const trophies = showTrophies && data.trophiesPublic && data.season !== 'all' ? data.trophies ?? [] : [];
    const achievements = trophies.filter((trophy) => trophy.entries.some((entry) => entry.place === 1 && entry.players.includes(player.id)));
    return <div className="public-stack"><Link className="public-link" to={'/jogadores?temporada=' + data.season}>← Todos os jogadores</Link>
      <Card className="management-card"><div className="row">{player.photo && <img className="avatar profile-avatar" src={player.photo} alt="" referrerPolicy="no-referrer" />}
        <div><h2>{player.name}{player.nickname && ' (' + player.nickname + ')'}</h2><p className="muted">{player.active ? 'Ativo' : 'Inativo'} · {player.positions.join(' / ') || 'Posições não informadas'}</p></div></div>
        <div className="public-stats">{metrics.map(([metric, label]) => <div key={metric}><span>{label}</span><strong><StatValue stats={player.statistics} metric={metric} /></strong></div>)}</div>
        <p>Forma recente · {player.statistics.recent.length ? player.statistics.recent.map((v) => ({ win: 'V', draw: 'E', loss: 'D' })[v]).join(' · ') : 'Indisponível'}</p>
        <p>Rating atual: {formatRating(player.rating)} {player.provisional && '· Provisório'}</p><Calibration data={data} /><RatingInfo model={data.model} /><StatisticInfo />
        {player.provisional && data.season === 'all' && !player.history.length && <p className="muted">Antes da estreia, o rating é uma estimativa pela função do cadastro. A escalação usa a função e a data da partida.</p>}
      </Card>
      {trophies.length > 0 && <Card className="management-card"><h2>Conquistas na temporada</h2>
        {achievements.length ? achievements.map((trophy) => <p className="row" key={trophy.id}><Trophy size={18} aria-hidden="true" />{trophy.name}</p>) :
          <p className="muted">Nenhuma liderança no período.</p>}
        <Link to={'/trofeus?temporada=' + data.season} className="public-link">Ver rankings da temporada</Link>
      </Card>}
      <RatingEvolution player={player} /><KeeperPanel data={data} playerId={player.id} /><PairPanel data={data} playerId={player.id} />
      <Card className="management-card"><h2>Histórico de partidas e rating</h2>{player.history.length ? [...player.history].reverse().map((entry) => {
        const match = data.matches.find((m) => m.id === entry.matchId);
        const participant = match?.played?.participants.find((p) => p.player === player.id);
        return <div className="record" key={entry.matchId}><Link className="public-link" to={'/partidas?temporada=' + data.season + '#partida-' + entry.matchId}>{date(entry.date)}</Link>
          {match?.played && participant && <p>{teamNamesFor(match.played)[participant.reference]} · {formatMatchScore(match.played)}</p>}
          <p>Rating {formatRating(entry.before)} → {formatRating(entry.after)}</p></div>;
      }) : <p className="muted">Nenhuma participação no período.</p>}</Card>
    </div>;
  }}</PublicData>;
}
function PublicMatchCard({ match, data }: { match: PublicMatch; data: PublicSeason }) {
  const [expanded, setExpanded] = useState(false);
  const teamNames = teamNamesFor(match.played);
  const detailsId = 'detalhes-partida-' + match.id;
  const hasDetails = match.played || (match.originalDate && match.originalDate !== match.date) ||
    (match.lineup && match.lineup.date !== match.date && match.lineup.date !== match.originalDate) ||
    (match.originalLineup && JSON.stringify(match.originalLineup) !== JSON.stringify(match.lineup));

  return <Card id={'partida-' + match.id} className="management-card">
    <MatchHeading match={match} />
    {match.played && <div className="public-score"><span>{teamNames.A}</span><strong>{match.played.score.A} × {match.played.score.B}</strong><span>{teamNames.B}</span></div>}
    {match.status === 'cancelled' && <p>Partida cancelada. Fora das estatísticas.</p>}
    {hasDetails && <><DetailsToggle expanded={expanded} controls={detailsId} onToggle={() => setExpanded((current) => !current)} />
      <div id={detailsId} className="public-details-content" hidden={!expanded}>
        <MatchDates match={match} />
        {match.played && <><Pitch composition={match.played.composition} preferences={match.lineup?.preferences} data={data} teamNames={teamNames} />
          {match.effectiveStrength && match.model && <Strength strength={match.effectiveStrength} model={match.model} teamNames={teamNames} />}
          {match.recalculatedAt && <p className="muted">Ratings recalculados em {new Date(match.recalculatedAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.</p>}
          <h3>Gols e assistências</h3>{match.played.counts ? (match.played.counts.length ? <ul className="record-list">{match.played.counts.map((row) => <li className="record" key={row.side + ':' + row.player}>
            <span>{teamNames[row.side]} · <PlayerLink id={row.player} data={data} /></span>
            <p>{row.goals} gol(s) · {row.assists} assistência(s){row.ownGoals ? ' · ' + row.ownGoals + ' gol(s) contra' : ''}</p>
          </li>)}</ul> : <p className="muted">Nenhum gol registrado.</p>) : match.played.goals.length ? <ul className="record-list">{match.played.goals.map((goal, index) => <li className="record" key={index}>
            <span>{teamNames[goal.side]} · <PlayerLink id={goal.author} data={data} />{goal.own && ' (gol contra)'}</span>
            {!goal.own && <p>Assistência: {goal.assist === null ? 'Sem assistência' : <PlayerLink id={goal.assist} data={data} />}</p>}</li>)}</ul> : <p className="muted">Nenhum gol registrado.</p>}
          {match.lineup && <details className="info-panel"><summary>Escalação divulgada em {date(match.lineup.date)}</summary>
            <PublishedTeams lineup={match.lineup} data={data} /></details>}
        </>}<OriginalLineup match={match} data={data} />
      </div>
    </>}
  </Card>;
}
export function PublicMatchesPage({ lineupKey }: { lineupKey: string }) {
  return <PublicData title="Partidas" lineupKey={lineupKey}>{(data) => {
    const matches = data.matches.filter((match) => match.status === 'finalized' || match.status === 'cancelled').reverse();
    return <div className="public-stack">{matches.length ? matches.map((match) => <PublicMatchCard key={match.id} match={match} data={data} />) : <Empty>Nenhuma partida finalizada ou cancelada divulgada no período.</Empty>}</div>;
  }}</PublicData>;
}
