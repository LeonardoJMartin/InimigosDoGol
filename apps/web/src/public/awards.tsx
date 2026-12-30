import { Link } from 'react-router-dom';
import type { PublicSeason, TrophyRanking } from '@idg/shared';
import { Trophy } from 'lucide-react';
import { Card } from '../components/ui/card';
import { NotFound } from '../components/pages';
import { PublicData } from './pages';
import { athleteName, number, percent } from './statistics';
import { RankingPlace } from './ranking-place';
import { formatRating } from '../lib/format-rating';

function TrophyCard({ trophy, data }: { trophy: TrophyRanking; data: PublicSeason }) {
  const format = trophy.id === 'craque' || trophy.id === 'revelacao' ? formatRating : trophy.unit === '%' ? percent : number;
  return <Card className="management-card"><div className="row"><Trophy size={22} aria-hidden="true" /><h2>{trophy.name}</h2></div>
    <details className="info-panel"><summary>Critério e elegibilidade</summary><p>{trophy.criterion}</p><p>Mínimo na temporada: {trophy.eligibility}. Unidade: {trophy.unit}. Empates usam o valor antes do arredondamento e compartilham a colocação.</p></details>
    {trophy.entries.length ? <ol className="ranking-list">{trophy.entries.map((entry) => <li key={entry.players.join(':')}><RankingPlace place={entry.place} />
      <div><strong className="trophy-name">{entry.players.map((id) => athleteName(data, id)).join(' e ')}</strong><p className="muted">{entry.sample} participações elegíveis{entry.place === 1 && ' · Liderança'}</p></div>
      <strong>{format(entry.value)}<small>{trophy.unit === '%' ? '' : trophy.unit}</small></strong></li>)}</ol> : <p className="muted">Amostra insuficiente.</p>}
  </Card>;
}

export function TrophiesPage({ admin = false, lineupKey }: { admin?: boolean; lineupKey?: string }) {
  return <PublicData title={admin ? 'Troféus' : undefined} annual admin={admin} lineupKey={lineupKey}>{(data) => {
    if (!admin && !data.trophiesPublic) return <NotFound />;
    return <div className="public-stack">{!admin && <h1 className="page-title">Troféus</h1>}
      {admin && <p className="calibration-note">Divulgação pública {data.trophiesPublic ? 'habilitada' : 'desabilitada'}. <Link className="public-link" to="/configuracoes">Alterar visibilidade</Link></p>}
      <div className="section-grid trophy-grid">{data.trophies?.map((trophy) => <TrophyCard key={trophy.id} trophy={trophy} data={data} />)}</div></div>;
  }}</PublicData>;
}
