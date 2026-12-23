import { useEffect, useState } from 'react';
import type { CalibrationStatus, Composition, Match, MatchInput, MatchStatus, Player, Preview } from '@idg/shared';
import { api, message } from './api';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { CompositionEditor, DrawPanel, freshComposition, sides, StrengthPanel } from './composition';
import { playerName, RatingInfo } from './players';
import { initialResult, ResultEditor } from './result';
import { countsFit } from '../components/goal-counter';
import { defaultTeamNames, formatMatchScore, teamNamesFor } from '../lib/team-names';

const statusLabel: Record<MatchStatus, string> = { draft: 'Em preparação', confirmed: 'Confirmada', finalized: 'Finalizada', cancelled: 'Cancelada' };
const blank = (): MatchInput => ({ requestKey: crypto.randomUUID(), date: new Date().getFullYear() >= 2027 ? new Date().toLocaleDateString('sv-SE') : '2027-01-05',
  status: 'draft', selected: [], planned: freshComposition(), result: null, cancellation: '' });
function editable(match: Match): MatchInput {
  const { requestKey, date, status, selected, planned, result, cancellation } = match;
  return structuredClone({ requestKey, date, status, selected, planned, result, cancellation });
}

export function MatchesPage({ lineup = false }: { lineup?: boolean }) {
  const [players, setPlayers] = useState<Player[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [seasons, setSeasons] = useState<number[]>([2027]);
  const [year, setYear] = useState('');
  const [query, setQuery] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [id, setId] = useState<number | undefined>();
  const [form, setForm] = useState<MatchInput>(blank);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [effectivePreview, setEffectivePreview] = useState<Preview | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [pending, setPending] = useState(false);
  function refresh() {
    return Promise.all([api<Player[]>('admin/players'), api<Match[]>('admin/matches'), api<number[]>('admin/seasons')])
      .then(([players, matches, seasons]) => { setPlayers(players); setMatches(matches); setSeasons(seasons); });
  }
  useEffect(() => { void refresh().catch((failure: unknown) => setError(message(failure))); }, []);
  useEffect(() => {
    let current = true;
    if (!form.date || Number(form.date.slice(0, 4)) < 2027) return;
    setPreview(null);
    void api<Preview>('admin/preview', 'POST', { date: form.date, composition: form.planned, id })
      .then((result) => { if (current) setPreview(result); }).catch((failure: unknown) => { if (current) setError(message(failure)); });
    return () => { current = false; };
  }, [form.date, form.planned, id]);
  const actual = form.result?.composition;
  useEffect(() => {
    let current = true;
    if (!actual || !form.date || Number(form.date.slice(0, 4)) < 2027) return;
    setEffectivePreview(null);
    void api<Preview>('admin/preview', 'POST', { date: form.date, composition: actual, id, effective: true })
      .then((result) => { if (current) setEffectivePreview(result); }).catch((failure: unknown) => { if (current) setError(message(failure)); });
    return () => { current = false; };
  }, [form.date, actual, id]);
  function reset() { setId(undefined); setForm(blank()); setError(''); setSuccess(''); }
  function open(match: Match) { setId(match.id); setForm(editable(match)); setError(''); setSuccess(''); }
  function toggle(player: number, selected: boolean) {
    if (!selected && form.result?.participants.some((p) => p.player === player)) {
      setError('Remova primeiro a participação efetiva e os eventos associados ao jogador.'); return;
    }
    const planned: Composition = { ...form.planned };
    if (!selected) for (const side of sides) {
      const team = planned[side];
      planned[side] = { ...team, players: team.players.filter((id) => id !== player), keeper: team.keeper === player ? null : team.keeper };
      if (team.positions) planned[side].positions = Object.fromEntries(Object.entries(team.positions).filter(([id]) => Number(id) !== player));
    }
    setForm({ ...form, selected: selected ? [...form.selected, player] : form.selected.filter((id) => id !== player), planned });
  }
  async function beginResult() {
    if (!id) { setForm({ ...form, result: initialResult(form.planned) }); return; }
    setPending(true); setError('');
    try {
      const match = await api<Match>('admin/matches/' + id);
      const counts = match.liveCounts ?? [];
      if (counts.some((row) => !form.planned[row.side].players.includes(row.player))) {
        setError('A escalação editada não corresponde ao contador ao vivo. Abra a escalação salva e ajuste a composição efetiva no resultado.');
        return;
      }
      setForm((current) => current === form ? { ...current, result: initialResult(current.planned, counts) } : current);
    } catch (failure) { setError(message(failure)); }
    finally { setPending(false); }
  }
  async function save(status: MatchStatus) {
    setError(''); setSuccess(''); setPending(true);
    try {
      const match = await api<Match>('admin/matches' + (id ? '/' + id : ''), id ? 'PUT' : 'POST', { ...form, status });
      open(match); setSuccess('Partida salva. ' + statusLabel[match.status] + '.'); window.dispatchEvent(new Event('live-updated')); await refresh();
    } catch (failure) { setError(message(failure)); } finally { setPending(false); }
  }
  const saved = matches.find((match) => match.id === id);
  const final = saved?.status === 'finalized';
  const visible = matches.filter((match) => !year || String(match.season) === year).slice().reverse();
  return <>
    <h1 className="page-title">{lineup ? 'Escalação' : 'Partidas'}</h1>
    <p className="page-description">{lineup ? 'Lista semanal do WhatsApp, montagem manual e força dos times.' : 'Registro, histórico e correções dos resultados.'}</p>
    <div className="match-layout">
      <Card className="management-card match-history">
        <h2>Histórico de partidas</h2><Button onClick={reset}>Nova partida</Button>
        <label>Temporada<select value={year} onChange={(e) => setYear(e.target.value)}><option value="">Todas</option>{seasons.map((season) => <option key={season}>{season}</option>)}</select></label>
        <div className="record-list">{visible.map((match) => <button type="button" className={'history-item' + (match.id === id ? ' selected' : '')} key={match.id} onClick={() => open(match)}>
          <strong>{match.date.split('-').reverse().join('/')} · #{match.id}</strong><span>{statusLabel[match.status]} · {match.result?.composition.format ?? match.planned.format} × {match.result?.composition.format ?? match.planned.format}</span>
          {match.status === 'finalized' && match.result && <span>Placar {formatMatchScore(match.result)}</span>}
          {match.status === 'cancelled' && <span>{match.cancellation || 'Sem motivo informado'}</span>}
        </button>)}</div>
        {!visible.length && <p className="muted">Nenhuma partida registrada nesta temporada.</p>}
      </Card>
      <Card className="management-card match-editor">
        <h2>{id ? 'Partida #' + id + ' · ' + statusLabel[saved?.status ?? form.status] : 'Nova partida'}</h2>
        <label>Data local<input type="date" min="2027-01-01" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
        <p className="muted">Temporada {form.date.slice(0, 4) || '—'}. Altere a data para remarcar o mesmo registro.</p>
        <h3>Participantes confirmados pelo WhatsApp</h3>
        <p className="muted">Salve a preparação antes de cadastrar convidados em Jogadores e retorne para incluí-los na lista.</p>
        <label>Buscar na lista<input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nome ou apelido" /></label>
        <label className="check-label"><input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />Incluir inativos na consulta para lançamento retroativo</label><div className="roster">{players.filter((p) => (p.active || showInactive || form.selected.includes(p.id) || form.status === 'finalized') &&
          playerName(p).toLowerCase().includes(query.toLowerCase())).map((player) =>
          <label className="check-label roster-item" key={player.id}><input type="checkbox" checked={form.selected.includes(player.id)} onChange={(e) => toggle(player.id, e.target.checked)} />
            {playerName(player)}{!player.active && ' (inativo)'}</label>)}</div>
        <p>{form.selected.length} selecionados</p>
        <h3>Escalação planejada</h3>
        <CompositionEditor prefix="planejado" composition={form.planned} players={players} selected={form.selected} onChange={(planned) => setForm({ ...form, planned })} />
        <StrengthPanel preview={preview} /><RatingInfo model={preview?.model ?? null} />
        {!final && <DrawPanel key={id ?? form.requestKey} form={form} id={id} players={players} preview={preview}
          onSuggestion={(planned, requested) => setForm((current) => current === requested ? { ...current, planned } : current)} />}
        {saved?.published && <details className="info-panel"><summary>Escalação originalmente divulgada</summary>
          <p>{saved.published.date} · Modelo {saved.published.version} · {saved.published.composition.format} × {saved.published.composition.format}</p>
          {sides.map((side) => <div key={side}><strong>{defaultTeamNames[side]} · {saved.published?.strength[side].total?.toFixed(1) ?? '—'}</strong><p>{saved.published?.composition[side].players.map((id) => playerName(players.find((p) => p.id === id), id)).join(', ')}</p></div>)}
        </details>}
        {saved?.lastPublished && JSON.stringify(saved.lastPublished) !== JSON.stringify(saved.published) && <details className="info-panel"><summary>Última escalação divulgada</summary>
          <p>{saved.lastPublished.date} · {saved.lastPublished.composition.format} × {saved.lastPublished.composition.format}</p>
          {sides.map((side) => <p key={side}>{defaultTeamNames[side]} · {saved.lastPublished?.strength[side].total?.toFixed(1)} · {saved.lastPublished?.composition[side].players.map((id) => playerName(players.find((p) => p.id === id), id)).join(', ')}</p>)}
        </details>}
        {!final && <div className="row">
          <Button disabled={pending} variant="outline" onClick={() => void save('draft')}>Salvar preparação</Button>
          <Button disabled={pending} onClick={() => void save('confirmed')}>Confirmar escalação</Button>
        </div>}
        <hr />
        <h3>Registro de resultado</h3>
        {form.result ? <>
          <ResultEditor result={form.result} selected={form.selected} players={players} onChange={(result) => setForm({ ...form, result })} />
          <h3>Forças efetivas</h3><StrengthPanel preview={effectivePreview} teamNames={teamNamesFor(form.result)} />
          {final && <p className="muted">A correção é aplicada somente após finalização válida. O histórico posterior será recalculado.</p>}
          <Button disabled={pending || (!!form.result.counts && !countsFit(form.result.counts, form.result.score, true))} onClick={() => void save('finalized')}>{final ? 'Concluir correção' : 'Finalizar partida'}</Button>
        </> : <Button variant="outline" onClick={() => void beginResult()} disabled={pending}>Registrar resultado (inclusive retroativo)</Button>}
        {saved?.ratings.length ? <details className="info-panel"><summary>Ratings históricos</summary>
          {saved.ratings.map((rating) => <p key={rating.player}>{playerName(players.find((p) => p.id === rating.player), rating.player)} · {rating.before.toFixed(2)} → {rating.after.toFixed(2)} ({rating.appearances} partidas)</p>)}
          <p>Recalculado em {saved.recalculatedAt} · versão {saved.model?.version}</p></details> : null}
        <hr /><h3>Cancelamento / semana sem futebol</h3>
        <label>Motivo (opcional)<input value={form.cancellation} onChange={(e) => setForm({ ...form, cancellation: e.target.value })} /></label>
        <Button disabled={pending} variant="outline" onClick={() => void save('cancelled')}>Cancelar partida</Button>
        {error && <p role="alert" className="form-error">{error}</p>}{success && <p role="status" className="form-success">{success}</p>}
      </Card>
    </div>
  </>;
}

export function SeasonsPage() {
  const [seasons, setSeasons] = useState<number[]>([]);
  const [calibration, setCalibration] = useState<CalibrationStatus | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    void Promise.all([api<number[]>('admin/seasons'), api<CalibrationStatus>('admin/calibration')])
      .then(([years, status]) => { setSeasons(years); setCalibration(status); }).catch((failure: unknown) => setError(message(failure)));
  }, []);
  return <><h1 className="page-title">Configurações</h1><Card className="management-card"><h2>Temporadas anuais</h2>
    <p>As temporadas são criadas automaticamente pela data local de cada partida. O rating continua entre temporadas.</p>
    {seasons.map((year) => <p key={year}>{year} · 01/01 a 31/12</p>)}
    {error && <p role="alert">{error}</p>}
  </Card>{calibration && <Card className="management-card"><h2>Calibração da escalação</h2>
    <p>{calibration.validMatches} de {calibration.requiredMatches} partidas válidas · Modelo {calibration.modelVersion}</p>
    <p>{calibration.drawAvailable ? 'Sorteio liberado' : 'Sorteio indisponível'} · {calibration.approved ? 'Modelo aprovado' : 'Aguardando aprovação do modelo'}</p>
    <p>A expectativa do time A é comparada ao resultado observado (100 vitória, 50 empate, 0 derrota). A diferença indica a força A menos a força B.</p>
    {calibration.sample.map((entry) => <p key={entry.id}>{entry.date} · #{entry.id} · {entry.format} × {entry.format} · diferença {entry.difference.toFixed(1)}
      {' · expectativa '}{entry.predictedA.toFixed(1)} · resultado {entry.actualA} · saldo {entry.margin}</p>)}
  </Card>}</>;
}
