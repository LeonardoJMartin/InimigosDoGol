import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { PublicSeason, TrophyRanking } from '@idg/shared';
import { Trophy } from 'lucide-react';
import { Card } from '../components/ui/card';
import { NotFound } from '../components/pages';
import { PublicData } from './pages';
import { athleteName, number, percent, RatingEvolution, StatisticInfo } from './statistics';

function TrophyCard({ trophy, data }: { trophy: TrophyRanking; data: PublicSeason }) {
  return <Card className="management-card"><div className="row"><Trophy size={22} aria-hidden="true" /><h2>{trophy.name}</h2></div>
    <details className="info-panel"><summary>Critério e elegibilidade</summary><p>{trophy.criterion}</p><p>Mínimo na temporada: {trophy.eligibility}. Unidade: {trophy.unit}. Empates usam o valor antes do arredondamento e compartilham a colocação.</p></details>
    {trophy.entries.length ? <ol className="ranking-list">{trophy.entries.map((entry) => <li key={entry.players.join(':')}><span className="ranking-place">{entry.place}º</span>
      <div><strong className="trophy-name">{entry.players.map((id) => athleteName(data, id)).join(' e ')}</strong><p className="muted">{entry.sample} participações elegíveis{entry.place === 1 && ' · Liderança'}</p></div>
      <strong>{trophy.unit === '%' ? percent(entry.value) : number(entry.value)}<small>{trophy.unit === '%' ? '' : trophy.unit}</small></strong></li>)}</ol> : <p className="muted">Amostra insuficiente.</p>}
  </Card>;
}

export function TrophiesPage({ admin = false }: { admin?: boolean }) {
  return <PublicData title={admin ? 'Troféus' : undefined} annual admin={admin}>{(data) => {
    if (!admin && !data.trophiesPublic) return <NotFound />;
    return <div className="public-stack">{!admin && <h1 className="page-title">Troféus</h1>}
      {admin && <p className="calibration-note">Divulgação pública {data.trophiesPublic ? 'habilitada' : 'desabilitada'}. <Link className="public-link" to="/configuracoes">Alterar visibilidade</Link></p>}
      <div className="section-grid trophy-grid">{data.trophies?.map((trophy) => <TrophyCard key={trophy.id} trophy={trophy} data={data} />)}</div></div>;
  }}</PublicData>;
}

export function RetrospectivePage({ admin = false, showTrophies = false }: { admin?: boolean; showTrophies?: boolean }) {
  const [selected, setSelected] = useState('');
  return <PublicData title="Retrospectiva" annual admin={admin}>{(data) => {
    const players = data.players.filter((p) => p.statistics.games > 0);
    const player = players.find((p) => p.id === Number(selected)) ?? players[0];
    const trophies = admin || showTrophies && data.trophiesPublic ? data.trophies ?? [] : [];
    return <div className="public-stack"><Card className="management-card"><h2>Temporada {data.season}</h2><p>{data.matches.filter((m) => m.played).length} partidas finalizadas · {players.length} atletas com participação</p>
      {!player ? <p className="muted">Ainda não há partidas finalizadas nesta temporada.</p> : <label>Atleta<select value={String(player.id)} onChange={(e) => setSelected(e.target.value)}>{players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
      <StatisticInfo /></Card>{player && <><Card className="management-card"><h2>{player.name}</h2><div className="public-stats">
      {([['Partidas', player.statistics.games], ['Vitórias', player.statistics.wins], ['Empates', player.statistics.draws], ['Derrotas', player.statistics.losses], ['Gols', player.statistics.goals], ['Assistências', player.statistics.assists], ['Saldo', player.statistics.margin], ['Média de gols', player.statistics.goalAverage], ['Média de assistências', player.statistics.assistAverage], ['Participações em gols', player.statistics.contributions], ['Média de participações', player.statistics.contributionAverage], ['Melhor sequência de vitórias', player.statistics.bestWinStreak], ['Rating do período', player.statistics.rating], ['Evolução', player.statistics.ratingChange], ['Partidas no gol', player.goalkeeper.games], ['Jogos sem sofrer gols (integrais)', player.goalkeeper.cleanSheets]] as const).map(([label, value]) => <div key={label}><span>{label}</span><strong>{number(value)}</strong></div>)}
      <div><span>Aproveitamento</span><strong>{percent(player.statistics.pointsRate)}</strong></div></div>
      {!admin && <Link className="public-link" to={'/jogadores?atleta=' + player.id + '&temporada=' + data.season}>Ver perfil e histórico completo</Link>}
      </Card><RatingEvolution player={player} />{trophies.length > 0 && <Card className="management-card"><h2>Conquistas na temporada</h2>
        {trophies.filter((t) => t.entries.some((e) => e.place === 1 && e.players.includes(player.id))).map((t) => <p className="row" key={t.id}><Trophy size={18} aria-hidden="true" />{t.name}</p>)}
        {!trophies.some((t) => t.entries.some((e) => e.place === 1 && e.players.includes(player.id))) && <p className="muted">Nenhuma liderança no período.</p>}
        <Link to={'/trofeus?temporada=' + data.season} className="public-link">Ver rankings da temporada</Link></Card>}
      <Card className="management-card"><h2>Participações na temporada</h2>{[...player.history].reverse().map((entry) => <div key={entry.matchId} className="record"><p>{entry.date.split('-').reverse().join('/')} · Rating {number(entry.before)} → {number(entry.after)}</p></div>)}</Card></>}
    </div>;
  }}</PublicData>;
}
