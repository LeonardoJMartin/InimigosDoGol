import { formatRating } from '../lib/format-rating';
import { localMatchDate } from '../lib/local-date';
import { useEffect, useRef, useState } from 'react';
import type { Composition, CountField, Match, MatchInput, MatchStatus, Player, Preview, Side } from '@idg/shared';
import { CalibrationPanel } from './calibration';
import { api, CreationConflict, message } from './api';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { CompositionEditor, DrawPanel, type DrawHistory, freshComposition, sides, StrengthPanel } from './composition';
import { playerName, RatingInfo } from './players';
import { importLiveResult, initialResult, ResultEditor, unassignedResultEntries } from './result';
import { countScore, countsFit, GoalCounter } from '../components/goal-counter';
import { defaultTeamNames, formatMatchScore, teamNamesFor } from '../lib/team-names';

const statusLabel: Record<MatchStatus, string> = { draft: 'Em preparação', confirmed: 'Confirmada', finalized: 'Finalizada', cancelled: 'Cancelada' };
type MatchForm = MatchInput & { revision?: number; plannedEditVersion?: number; drawHistory?: DrawHistory };
const blank = (): MatchInput => ({ requestKey: crypto.randomUUID(), date: localMatchDate(),
  status: 'draft', selected: [], planned: freshComposition(), result: null, cancellation: '' });
function cancellationReason(value: unknown) {
  return typeof value === 'string' && value.trim().length <= 500 ? value : null;
}
function editable(match: Match): MatchForm {
  const { requestKey, revision, date, status, selected, planned, result, cancellation } = match;
  return structuredClone({ requestKey, revision, date, status, selected, planned, result, cancellation: cancellationReason(cancellation) ?? '' });
}

function editingRoster(players: Player[], historical?: Composition) {
  if (!historical) return players;
  const group = new Set(sides.flatMap((side) => historical[side].players.filter((id) =>
    historical[side].mode !== 'hired' || historical[side].keeper !== id)));
  return players.map((p) => p.hired && group.has(p.id) ? { ...p, hired: false } : p);
}

function OpeningReview({ match, disabled, onReview }: {
  match: Match; disabled: boolean; onReview: (activeIds: number[] | null) => void;
}) {
  const [ids, setIds] = useState('');
  const samples = match.ratings.filter(row => row.openingActiveIds !== undefined);
  if (samples.some(({ openingActiveIds: list }) => !Array.isArray(list) || new Set(list).size !== list.length ||
    list.some(id => !Number.isSafeInteger(id) || id <= 0))) {
    return <p role="alert" className="form-error">Amostra de estreia inválida na partida #{match.id}. Confira a cópia de segurança antes de continuar.</p>;
  }
  const valid = /^\s*[1-9]\d*(\s*,\s*[1-9]\d*)*\s*$/.test(ids);
  return <fieldset className="event-card" disabled={disabled}>
    <legend>Conferir amostras de estreia</legend>
    <p>A lista de ativos da data do jogo pode estar ausente ou desatualizada. Compare as amostras com o backup da partida. As amostras atuais continuam em uso.</p>
    {samples.map(row => <p key={row.player}>Estreante #{row.player} · IDs ativos {row.openingActiveIds!.join(', ') || 'nenhum'}</p>)}
    {!samples.length && <p>Esta partida não usa uma média de estreia no cálculo atual.</p>}
    {match.status !== 'finalized' ? <p>Conclua a recuperação do resultado para conferir as amostras ou remarque com limpeza.</p> : <>
      <Button variant="outline" onClick={() => onReview(null)}>Confirmar amostras salvas</Button>
      <details><summary>Corrigir com a lista do backup</summary>
        <label>IDs de todos os jogadores ativos na data do jogo, separados por vírgulas
          <input value={ids} onChange={e => setIds(e.target.value)} placeholder="1, 2, 3" /></label>
        <Button disabled={!valid} onClick={() => onReview(ids.split(',').map(Number))}>Substituir todas as amostras desta partida</Button>
      </details>
    </>}
  </fieldset>;
}

function usePreview(date: string, composition: Composition | undefined, id: number | undefined,
  effective: boolean, onError: (message: string) => void) {
  const [loaded, setLoaded] = useState<{ date: string; composition: Composition; id?: number; preview: Preview }>();
  useEffect(() => {
    setLoaded(undefined);
    if (!composition || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date < '2027-01-01') return;
    const controller = new AbortController();
    void api<Preview>('admin/preview', 'POST', { date, composition, id, effective }, controller.signal)
      .then(preview => { if (!controller.signal.aborted) setLoaded({ date, composition, id, preview }); })
      .catch((failure: unknown) => { if (!controller.signal.aborted) onError(message(failure)); });
    return () => controller.abort();
  }, [date, composition, id, effective, onError]);
  return loaded && loaded.date === date && loaded.composition === composition && loaded.id === id ? loaded.preview : null;
}

export function MatchesPage({ lineup = false }: { lineup?: boolean }) {
  const [players, setPlayers] = useState<Player[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [seasons, setSeasons] = useState<number[]>([2027]);
  const [year, setYear] = useState('');
  const [query, setQuery] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  // A versão aberta no formulário independe da última leitura da lista.
  const [saved, setSaved] = useState<Match>();
  const id = saved?.id;
  const [form, setForm] = useState<MatchForm>(blank);
  const [editSession, setEditSession] = useState(0);
  const [error, setError] = useState('');
  const actual = form.result?.composition;
  const preview = usePreview(form.date, form.planned, id, false, setError);
  const effectivePreview = usePreview(form.date, actual, id, true, setError);
  const [success, setSuccess] = useState('');
  const [pending, setPending] = useState(false);
  const listRevision = useRef(0);
  async function refresh() {
    const request = ++listRevision.current;
    try {
      const [players, matches, seasons] = await Promise.all([
        api<Player[]>('admin/players'), api<Match[]>('admin/matches'), api<number[]>('admin/seasons'),
      ]);
      if (request !== listRevision.current) return;
      setPlayers(players); setMatches(matches); setSeasons(seasons);
    } catch (failure) {
      if (request === listRevision.current) throw failure;
    }
  }
  useEffect(() => { void refresh().catch((failure: unknown) => setError(message(failure))); }, []);
  function reset() { setSaved(undefined); setForm(blank()); setError(''); setSuccess(''); }
  function remember(match: Match) {
    setSaved(match);
    setMatches(current => current.includes(match) ? current : [...current.filter(entry => entry.id !== match.id), match]
      .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id));
  }
  function open(match: Match, drawHistory?: DrawHistory) {
    remember(match); setForm({ ...editable(match), drawHistory }); setEditSession((session) => session + 1); setError(''); setSuccess('');
  }
  async function reopen() {
    if (id === undefined || !window.confirm('Reabrir a versão salva e descartar as alterações deste formulário?')) return;
    listRevision.current++;
    setPending(true); setError('');
    try {
      const [match, roster, years] = await Promise.all([
        api<Match>('admin/matches/' + id), api<Player[]>('admin/players'), api<number[]>('admin/seasons'),
      ]);
      const missing = match.selected.filter((player) => !roster.some((entry) => entry.id === player));
      if (missing.length) throw new Error('Cadastro pendente para #' + missing.join(', #') + '. Reabra a partida salva novamente.');
      setPlayers(roster);
      setSeasons(years);
      open(match);
    } catch (failure) { setError(message(failure)); }
    finally { setPending(false); }
  }
  function toggle(player: number, selected: boolean) {
    const result = form.result;
    if (!selected && result && (result.participants.some((p) => p.player === player) ||
        result.counts?.some((row) => row.player === player) || result.keepers.some((entry) => entry.player === player) ||
        result.goals.some((goal) => [goal.author, goal.assist, goal.concededBy].includes(player)))) {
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
  async function beginResult(reload = false) {
    if (!id) { setForm({ ...form, result: initialResult(form.planned) }); return; }
    if (reload && form.result?.counts && !window.confirm('Substituir o placar e os contadores deste formulário pelos valores ao vivo?')) return;
    setPending(true); setError('');
    try {
      const match = await api<Match>('admin/matches/' + id);
      if (match.revision !== form.revision) {
        setError('A partida foi alterada em outra tela. Reabra a partida salva antes de tentar novamente.');
        return;
      }
      const counts = match.liveCounts ?? [];
      const result = form.result ?? initialResult(form.planned);
      if (match.date !== form.date && counts.length) {
        setError('O contador ao vivo pertence à data salva. Salve a remarcação ou volte à data original antes de importar o placar.');
        return;
      }
      if (counts.some((row) => !result.composition[row.side].players.includes(row.player))) {
        setError('Há jogadores do contador ao vivo fora da composição do resultado. Ajuste a composição antes de importar o placar.');
        return;
      }
      setForm((current) => current === form ? { ...current, result: importLiveResult(result, match) } : current);
    } catch (failure) { setError(message(failure)); }
    finally { setPending(false); }
  }
  // Uma criação recuperada que já teve edições só pode ser gravada após reabrir
  // o conteúdo correspondente à revisão salva.
  const needsReopen = id !== undefined && form.revision === undefined;
  const blocked = pending || needsReopen;
  async function reviewOpenings(activeIds: number[] | null) {
    if (blocked || !id) return;
    const action = activeIds === null ? 'Confirmar as amostras salvas' :
      'Usar os IDs ' + activeIds.join(', ') + ' em todas as estreias desta partida e recalcular os ratings';
    if (!window.confirm(action + ' na partida #' + id + '? As edições não salvas serão descartadas.')) return;
    setPending(true); setError(''); setSuccess('');
    try {
      const updated = await api<Match>('admin/matches/' + id + '/review-openings', 'POST', { revision: form.revision, activeIds });
      open(updated);
      setSuccess('Amostras de estreia conferidas.');
      await refresh();
    } catch (failure) { setError(message(failure)); }
    finally { setPending(false); }
  }
  async function reduceDraftCount(match: Match, side: Side, player: number, field: CountField) {
    if (blocked || !window.confirm('Diminuir este contador na partida salva? A correção será gravada imediatamente.')) return;
    setPending(true); setError(''); setSuccess('');
    try {
      const updated = await api<Match>('admin/matches/' + match.id + '/reduce-count', 'POST', {
        revision: form.revision, liveRevision: match.liveRevision, actionId: crypto.randomUUID(), side, player, field, delta: -1,
      });
      remember(updated);
      setSuccess('Contador corrigido.' + (form.result ? ' Recarregue o placar no resultado antes de finalizar.' : ''));
    } catch (failure) { setError(message(failure) + ' Confira a partida salva antes de repetir.'); }
    finally { setPending(false); }
  }
  async function save(status: MatchStatus) {
    if (blocked) return;
    setError(''); setSuccess(''); setPending(true);
    try {
      const input = { ...form, status };
      if (rescheduling) input.expectedLiveRevision = saved?.liveRevision;
      const clearing = rescheduling && form.resetResult && (status === 'confirmed' || status === 'draft');
      if (id && (status === 'cancelled' || clearing)) {
        const latest = await api<Match>('admin/matches/' + id);
        if (latest.revision !== form.revision) throw new Error('A partida foi alterada. Reabra a partida salva antes de tentar novamente.');
        const counts = latest.liveCounts ?? [];
        input.expectedLiveRevision = latest.liveRevision;
        const score = countScore(counts, 'A') + ' × ' + countScore(counts, 'B');
        if (clearing) {
          if (counts.length && !window.confirm('Remarcar a partida #' + id + '? O placar ao vivo está em ' + score + '. Os lançamentos e o resultado em preparação serão apagados.')) return;
          input.resetCounts = counts;
        } else {
          if (latest.date !== form.date) throw new Error('Salve a nova data ou volte à data salva antes de cancelar a partida.');
          const warning = counts.length
            ? 'O placar ao vivo está em ' + score + '. Os lançamentos serão apagados.'
            : latest.status === 'finalized' ? 'O resultado sairá das estatísticas e os ratings serão recalculados.' : '';
          const date = latest.date.split('-').reverse().join('/');
          if (!window.confirm('Cancelar a partida #' + id + ' de ' + date + '? ' + warning + ' As alterações não salvas serão descartadas.')) return;
          input.cancelCounts = counts;
        }
      }
      delete input.plannedEditVersion;
      delete input.drawHistory;
      const match = id && status === 'cancelled'
        ? await api<Match>('admin/matches/' + id + '/cancel', 'POST', {
          revision: form.revision, cancellation: form.cancellation, cancelCounts: input.cancelCounts, expectedLiveRevision: input.expectedLiveRevision,
        })
        : await api<Match>('admin/matches' + (id ? '/' + id : ''), id ? 'PUT' : 'POST', input);
      open(match, form.drawHistory);
      setSuccess('Partida salva. ' + statusLabel[match.status] + '.');
      window.dispatchEvent(new Event('live-updated'));
      await refresh().catch(failure => setError('Falha ao atualizar o histórico. ' + message(failure)));
    } catch (failure) {
      setError(message(failure));
      if (failure instanceof CreationConflict) {
        const existing = await api<Match>('admin/matches/' + failure.matchId).catch(() => null);
        if (existing && existing.requestKey === form.requestKey) {
          remember(existing);
          if (existing.revision !== 0) {
            setError('A partida #' + existing.id + ' foi alterada após a criação. Suas edições continuam no formulário. Reabra a partida salva antes de gravar.');
            return;
          }
          setForm((current) => ({ ...current, revision: existing.revision, status: existing.status }));
          setError(failure.message + ' Suas edições continuam no formulário. Compare com o histórico antes de salvar.');
        }
      }
    } finally { setPending(false); }
  }
  const final = form.status === 'finalized';
  const dateChanged = !!saved && saved.date !== form.date;
  const rescheduling = dateChanged && !final;
  const history = rescheduling ? null : saved?.historicalLineups;
  const keeperHistory = saved?.result && (final || saved.historicalLineups)
    ? { keepers: saved.result.keepers, goals: saved.historicalLineups?.protectedGoals ?? saved.result.goals }
    : null;
  const withoutTeam = form.selected.filter((player) => !sides.some((side) => form.planned[side].players.includes(player))).length;
  const unassigned = form.result && unassignedResultEntries(form.result);
  const pendingEntries = !!unassigned && (unassigned.counts.length > 0 || unassigned.keepers.length > 0 ||
    sides.some((side) => actual?.[side].mode !== 'rotation' && actual?.[side].keeper === null));
  const visible = matches.filter((match) => !year || String(match.season) === year).slice().reverse();
  return <>
    <h1 className="page-title">{lineup ? 'Escalação' : 'Partidas'}</h1>
    <p className="page-description">{lineup ? 'Lista semanal do WhatsApp, montagem manual e força dos times.' : 'Registro, histórico e correções dos resultados.'}</p>
    <div className="match-layout">
      <Card className="management-card match-history">
        <h2>Histórico de partidas</h2><Button disabled={pending} onClick={reset}>Nova partida</Button>
        <label>Temporada<select value={year} onChange={(e) => setYear(e.target.value)}><option value="">Todas</option>{seasons.map((season) => <option key={season}>{season}</option>)}</select></label>
        <div className="record-list">{visible.map((match) => {
          const result = match.result;
          if (result && (!Array.isArray(result.composition?.A?.players) || !Array.isArray(result.composition?.B?.players) ||
              !result.score || !Array.isArray(result.participants) || !Array.isArray(result.keepers) ||
              !Array.isArray(result.goals) || (result.counts !== undefined && !Array.isArray(result.counts)))) {
            return <button key={match.id} type="button" className="history-item" disabled>
              <strong>Partida #{match.id}</strong> Resultado inválido. Confira a cópia de segurança.
            </button>;
          }
          const format = result?.composition.format ?? match.planned.format;
          return <button type="button" disabled={pending} className={'history-item' + (match.id === id ? ' selected' : '')} key={match.id} onClick={() => open(match)}>
            <strong>{match.date.split('-').reverse().join('/')} · #{match.id}</strong><span>{statusLabel[match.status]} · {format} × {format}</span>
            {match.status === 'finalized' && result && <span>Placar {formatMatchScore(result)}</span>}
            {match.status === 'cancelled' && <span>{(cancellationReason(match.cancellation) ?? 'Motivo inválido') || 'Sem motivo informado'}</span>}
            {match.historyReview && <span>Conferir histórico</span>}
            {match.openingReview && <span>Conferir amostras de estreia</span>}
          </button>;
        })}</div>
        {!visible.length && <p className="muted">Nenhuma partida registrada nesta temporada.</p>}
      </Card>
      <Card className="management-card match-editor" aria-busy={pending}>
        {pending && <p role="status">Aguarde enquanto a partida é atualizada…</p>}
        <fieldset className="contents" disabled={pending} inert={pending}>
        <h2>{id ? 'Partida #' + id + ' · ' + statusLabel[saved?.status ?? form.status] : 'Nova partida'}</h2>
        {saved?.historyReview && <p className="form-error">Não foi possível confirmar a origem deste resultado antigo.
          Confira a partida em uma cópia anterior do banco antes de salvar. A escalação usa o cadastro atual.</p>}
        {needsReopen && <p className="form-error">Há alterações de outra tela. Reabra a partida salva para continuar.</p>}
        {id !== undefined && <Button variant="outline" disabled={pending} onClick={() => void reopen()}>Reabrir partida salva</Button>}
        {saved?.openingReview && <OpeningReview key={editSession} match={saved} disabled={blocked || dateChanged}
          onReview={(ids) => void reviewOpenings(ids)} />}
        <label>Data local<input type="date" min="2027-01-01" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value, resetResult: undefined })} /></label>
        <p className="muted">Temporada {form.date.slice(0, 4) || '—'}. Altere a data para remarcar o mesmo registro.</p>
        {rescheduling && <label className="check-label"><input type="checkbox" checked={form.resetResult ?? false}
          onChange={(e) => setForm({ ...form, resetResult: e.target.checked })} />
          Limpar o placar ao vivo e o resultado em preparação ao remarcar, se houver
        </label>}
        <h3>Participantes confirmados pelo WhatsApp</h3>
        <p className="muted">Salve a preparação antes de cadastrar convidados em Jogadores e retorne para incluí-los na lista.</p>
        <label>Buscar na lista<input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nome ou apelido" /></label>
        <label className="check-label"><input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />Incluir inativos na consulta para lançamento retroativo</label><div className="roster">{players.filter((p) => (p.active || showInactive || form.selected.includes(p.id) || form.status === 'finalized') &&
          playerName(p).toLowerCase().includes(query.toLowerCase())).map((player) =>
          <label className="check-label roster-item" key={player.id}><input type="checkbox" checked={form.selected.includes(player.id)} onChange={(e) => toggle(player.id, e.target.checked)} />
            {playerName(player)}{!player.active && ' (inativo)'}</label>)}</div>
        <p>{form.selected.length} selecionados</p>
        <h3>Escalação planejada</h3>
        {!rescheduling && saved?.liveCounts?.filter((row) => !form.planned[row.side].players.includes(row.player)).map((row) =>
          <p key={row.side + ':' + row.player} className="form-error">
            Recoloque {playerName(players.find((p) => p.id === row.player), row.player)} no {defaultTeamNames[row.side]} para preservar os lançamentos ao vivo.
            {saved.status === 'draft' && ' Você também pode diminuir os lançamentos abaixo.'}
          </p>)}
        {!rescheduling && saved?.status === 'draft' && !!saved.liveCounts?.length &&
          <details className="info-panel"><summary>Corrigir placar em preparação</summary>
            <p>Os times abaixo são os da partida salva. Diminua primeiro as assistências, se necessário. A correção é imediata e mantém o placar fora do site público.</p>
            <GoalCounter reduceOnly composition={saved.planned} counts={saved.liveCounts} players={players} pending={blocked}
              onAdjust={(side, player, field) => void reduceDraftCount(saved, side, player, field)} />
          </details>}
        <CompositionEditor key={editSession + ':' + form.requestKey + ':' + form.plannedEditVersion} prefix="planejado" composition={form.planned} players={editingRoster(players, final ? saved?.planned : history?.planned)}
          selected={form.selected} onChange={(planned) => setForm({ ...form, planned })} />
        <StrengthPanel preview={preview} withoutTeam={withoutTeam} /><RatingInfo model={preview?.model ?? null} />
        {!final && <DrawPanel key={form.requestKey ?? id} form={form} id={id} players={players} preview={preview}
          onSuggestion={(planned, requested, drawHistory) => setForm((current) => current === requested
            ? { ...current, planned, drawHistory, plannedEditVersion: (current.plannedEditVersion ?? 0) + 1 } : current)} />}
        {saved?.published && <details className="info-panel"><summary>Escalação originalmente divulgada</summary>
          <p>{saved.published.date} · Modelo {saved.published.version} · {saved.published.composition.format} × {saved.published.composition.format}</p>
          {sides.map((side) => <div key={side}><strong>{defaultTeamNames[side]} · {formatRating(saved.published?.strength[side].total, '—')}</strong><p>{saved.published?.composition[side].players.map((id) => playerName(players.find((p) => p.id === id), id)).join(', ')}</p></div>)}
        </details>}
        {saved?.lastPublished && JSON.stringify(saved.lastPublished) !== JSON.stringify(saved.published) && <details className="info-panel"><summary>Última escalação divulgada</summary>
          <p>{saved.lastPublished.date} · {saved.lastPublished.composition.format} × {saved.lastPublished.composition.format}</p>
          {sides.map((side) => <p key={side}>{defaultTeamNames[side]} · {formatRating(saved.lastPublished?.strength[side].total, '—')} · {saved.lastPublished?.composition[side].players.map((id) => playerName(players.find((p) => p.id === id), id)).join(', ')}</p>)}
        </details>}
        {!final && <div className="row">
          <Button disabled={blocked} variant="outline" onClick={() => void save('draft')}>Salvar preparação</Button>
          <Button disabled={blocked || withoutTeam > 0} onClick={() => void save('confirmed')}>Confirmar escalação</Button>
        </div>}
        <hr />
        <h3>Registro de resultado</h3>
        {rescheduling && <p className="muted">Salve a nova data antes de finalizar a partida.</p>}
        {form.result ? <>
          {saved && !final && !rescheduling && <Button variant="outline" disabled={blocked}
            onClick={() => void beginResult(true)}>{form.result.counts ? 'Recarregar placar ao vivo' : 'Conferir placar ao vivo'}</Button>}
          <ResultEditor key={editSession} historicalResult={keeperHistory}
            result={form.result} selected={form.selected} players={editingRoster(players, final ? saved?.result?.composition : saved?.historicalLineups?.effective)}
            onChange={(result) => setForm({ ...form, result })} />
          <h3>Forças efetivas</h3><StrengthPanel preview={effectivePreview} teamNames={teamNamesFor(form.result)} />
          {final && <p className="muted">A correção é aplicada somente após finalização válida. O histórico posterior será recalculado.</p>}
          <Button disabled={blocked || rescheduling || pendingEntries || (!!form.result.counts && !countsFit(form.result.counts, form.result.score, true))}
            onClick={() => void save('finalized')}>{final ? 'Concluir correção' : 'Finalizar partida'}</Button>
        </> : <Button variant="outline" onClick={() => void beginResult()} disabled={blocked}>Registrar resultado (inclusive retroativo)</Button>}
        {saved?.ratings.length ? <details className="info-panel"><summary>Ratings históricos</summary>
          {saved.ratings.map((rating) => <p key={rating.player}>{playerName(players.find((p) => p.id === rating.player), rating.player)} · {formatRating(rating.before)} → {formatRating(rating.after)} ({rating.appearances} partidas)</p>)}
          <p>Recalculado em {saved.recalculatedAt} · versão {saved.model?.version}</p></details> : null}
        <hr /><h3>Cancelamento / semana sem futebol</h3>
        <label>Motivo (opcional)<input value={form.cancellation} onChange={(e) => setForm({ ...form, cancellation: e.target.value })} /></label>
        {dateChanged && <p className="muted">Salve a nova data ou volte à data salva antes de cancelar a partida.</p>}
        <Button disabled={blocked || dateChanged} variant="outline" onClick={() => void save('cancelled')}>Cancelar partida</Button>
        </fieldset>
        {error && <p role="alert" className="form-error">{error}</p>}{success && <p role="status" className="form-success">{success}</p>}
      </Card>
    </div>
  </>;
}

export function SeasonsPage() {
  const [seasons, setSeasons] = useState<number[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    void api<number[]>('admin/seasons').then(setSeasons).catch((failure: unknown) => setError(message(failure)));
  }, []);
  return <><h1 className="page-title">Configurações</h1><CalibrationPanel /><Card className="management-card"><h2>Temporadas anuais</h2>
    <p>As temporadas são criadas automaticamente pela data local de cada partida. O rating continua entre temporadas.</p>
    {seasons.map((year) => <p key={year}>{year} · 01/01 a 31/12</p>)}
    {error && <p role="alert">{error}</p>}
  </Card></>;
}
