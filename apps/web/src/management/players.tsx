import { formatRating } from '../lib/format-rating';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Match, Player, PlayerInput, Position, RatingModel } from '@idg/shared';
import { api, message } from './api';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';

const empty: PlayerInput = { name: '', nickname: '', photo: '', positions: [], hired: false, active: true };
const positions: Position[] = ['goleiro', 'fixo', 'ala', 'pivô'];
export function playerName(player: Player | undefined, id?: number) {
  return player ? player.name + (player.nickname ? ' (' + player.nickname + ')' : '') + ' · #' + player.id : '#' + id;
}

export function RatingInfo({ model }: { model: RatingModel | null }) {
  const percent = (value: number) => (value * 100).toLocaleString('pt-BR', { maximumFractionDigits: 4 }) + '%';
  return <details className="info-panel"><summary>Como o rating é calculado?</summary>
    {model && <><p>Modelo {model.version}. Rating inicial {formatRating(model.initial)}, provisório até concluir {model.provisionalGames} partidas. Os componentes são limitados a 0–100.</p>
      {model.initialAfterCollection && <p>Após {model.calibrationGames} partidas válidas, novos jogadores começam pela média dos ratings dos jogadores ativos com pelo menos {model.provisionalGames} partidas na função de linha ou gol, usando {formatRating(model.initial)} se ainda não houver referência.</p>}
      <p><strong>Resultado ({percent(model.weights.result)}).</strong> Vitória vale 100, empate 50 e derrota 0. A expectativa é 50 + (força do próprio time − força adversária) × 50 ÷ {model.expectationScale}. Resultado ajustado = 50 + (resultado − expectativa) ÷ 2.</p>
      <p><strong>Saldo ({percent(model.weights.margin)}).</strong> Componente = 50 + 50 × saldo do time ÷ {model.marginScale}, limitado a 0–100.</p>
      <p><strong>Desempenho individual ({percent(model.weights.individual)}).</strong> Gols ({percent(model.weights.lineGoal)}) e assistências ({percent(model.weights.lineAssist)}) partem de {model.lineBaseline ?? 0} pontos cada e sobem linearmente até 100 com {model.goalsTarget} gols e {model.assistsTarget} assistências, respectivamente.</p>
      {model.keeperCalibration && <><p><strong>No gol.</strong> A média de gols por time nos jogos anteriores do mesmo formato parte de {model.keeperCalibration.initialGoals} gols por equipe com peso de {model.keeperCalibration.priorMatches} jogos.
        Cada ponto da linha adversária acima ou abaixo de {formatRating(model.initial)} aumenta ou diminui essa expectativa em {percent(model.keeperCalibration.opponentAdjustment)}.</p>
        <p>A nota do goleiro fixo ou de aluguel é 50 + {50 / model.concededScale} × (gols esperados − sofridos), limitada a 0–100.
          Quem joga em revezamento recebe a avaliação de linha.</p>
        <p>A força específica do goleiro se aproxima da nota a cada partida. O peso é 1 dividido pelo número de jogos no gol,
          incluindo a partida atual, mais {model.keeperCalibration.priorMinutes / 60} jogos de referência. O divisor é limitado a {model.keeperCalibration.maxMinutes / 60} jogos.
          As estimativas de goleiro fixo do grupo e de aluguel são atualizadas separadamente.</p></>}
      <p><strong>Atualização.</strong> Desempenho = soma dos componentes ponderados. Rating novo = rating anterior + taxa × (({percent(1 - model.recentWeight)} × desempenho atual + {percent(model.recentWeight)} × média dos últimos {model.recentGames} desempenhos, incluindo o atual) − rating anterior). Taxa de {percent(model.provisionalRate)} nas {model.provisionalGames} primeiras partidas e {percent(model.learningRate)} depois.</p>
    </>}
  </details>;
}

export function PlayersPage() {
  const [players, setPlayers] = useState<Player[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [model, setModel] = useState<RatingModel | null>(null);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Pick<Player, 'id' | 'revision' | 'photo'>>();
  const reader = useRef<FileReader | null>(null);
  const [readingPhoto, setReadingPhoto] = useState(false);
  function abortRead() {
    const previous = reader.current;
    reader.current = null;
    previous?.abort();
  }
  useEffect(() => abortRead, []);
  function cancelRead() {
    abortRead();
    setReadingPhoto(false);
  }
  function readPhoto(file: File) {
    cancelRead();
    if (file.size > 350000) { setError('Selecione uma foto de até 350 KB.'); return; }
    setReadingPhoto(true); setError('');
    const current = new FileReader();
    reader.current = current;
    current.onloadend = () => {
      if (current !== reader.current) return;
      reader.current = null;
      setReadingPhoto(false);
      if (typeof current.result !== 'string') { setError('Não foi possível ler a foto.'); return; }
      const photo = current.result;
      setForm((old) => ({ ...old, photo }));
    };
    current.readAsDataURL(file);
  }
  const [form, setForm] = useState<PlayerInput>(empty);
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const listRevision = useRef(0);
  async function refresh() {
    const request = ++listRevision.current;
    try {
      const [players, matches, model] = await Promise.all([
        api<Player[]>('admin/players'), api<Match[]>('admin/matches'), api<RatingModel>('admin/model'),
      ]);
      if (request !== listRevision.current) return;
      setPlayers(players); setMatches(matches); setModel(model);
    } catch (failure) {
      if (request === listRevision.current) throw failure;
    }
  }
  useEffect(() => { void refresh().catch((error: unknown) => setError(message(error))); }, []);
  function edit(player: Player) {
    setError('');
    cancelRead();
    setEditing({ id: player.id, revision: player.revision, photo: player.photo });
    setForm({ name: player.name, nickname: player.nickname, photo: player.photo, positions: player.positions, hired: player.hired, active: player.active });
  }
  function reset() { cancelRead(); setEditing(undefined); setForm(empty); setRequestKey(crypto.randomUUID()); setError(''); }
  async function reopen() {
    if (!editing || !window.confirm('Reabrir o cadastro salvo e descartar as alterações deste formulário?')) return;
    listRevision.current++;
    setPending(true);
    try {
      const roster = await api<Player[]>('admin/players');
      setPlayers(roster);
      const saved = roster.find((player) => player.id === editing.id);
      if (!saved) throw new Error('Jogador não encontrado.');
      edit(saved);
    } catch (error) { setError(message(error)); } finally { setPending(false); }
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (pending || readingPhoto) return;
    setError(''); setPending(true);
    try {
      if (editing) await api('admin/players/' + editing.id, 'PUT', { ...form, revision: editing.revision,
        photo: form.photo === editing.photo ? undefined : form.photo });
      else await api('admin/players', 'POST', { ...form, requestKey });
      reset();
      await refresh().catch(() => setError('Jogador salvo. Recarregue a página para atualizar a lista.'));
    } catch (error) {
      setError(message(error));
      if (!editing) await refresh().catch(() => undefined);
    } finally { setPending(false); }
  }
  const visible = players.filter((player) => (player.name + ' ' + player.nickname + ' #' + player.id).toLowerCase().includes(query.toLowerCase()));
  return <>
    <h1 className="page-title">Jogadores</h1><p className="page-description">Cadastro, rating e histórico de participações.</p>
    <RatingInfo model={model} />
    <div className="management-grid">
      <Card className="management-card">
        <h2>{editing ? 'Editar jogador #' + editing.id : 'Novo jogador'}</h2>
        <form className="form-stack" inert={pending} onSubmit={(event) => void save(event)}>
          <label>Nome<input required maxLength={150} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label>Apelido<input value={form.nickname} onChange={(e) => setForm({ ...form, nickname: e.target.value })} /></label>
          <label>Foto (opcional)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) readPhoto(file);
          }} /></label>
          {readingPhoto && <p role="status">Lendo foto…</p>}
          {form.photo && <div className="row"><img className="avatar" src={form.photo} alt="Foto do jogador" /><Button type="button" variant="outline" onClick={() => { cancelRead(); setForm({ ...form, photo: '' }); }}>Remover foto</Button></div>}
          <fieldset><legend>Posições preferenciais (até duas)</legend><div className="row">{positions.map((position) =>
            <label className="check-label" key={position}><input type="checkbox" checked={form.positions.includes(position)}
              disabled={!form.positions.includes(position) && form.positions.length >= 2}
              onChange={(e) => setForm({ ...form, positions: e.target.checked ? [...form.positions, position] : form.positions.filter((p) => p !== position) })} />{position}</label>)}</div></fieldset>
          <label className="check-label"><input type="checkbox" checked={form.hired} onChange={(e) => setForm({ ...form, hired: e.target.checked })} />Goleiro de aluguel</label>
          <label className="check-label"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />Ativo</label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="row"><Button disabled={pending || readingPhoto} type="submit">Salvar jogador</Button>
            {editing && <Button type="button" variant="outline" onClick={() => void reopen()}>Reabrir cadastro salvo</Button>}
            {(editing || error) && <Button type="button" variant="outline" onClick={reset}>Novo cadastro</Button>}
          </div>
        </form>
      </Card>
      <Card className="management-card"><h2>Cadastro de jogadores ({players.length})</h2>
        <label>Buscar jogador<input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nome, apelido ou ID" /></label>
        {!visible.length && <p className="muted">Nenhum jogador encontrado.</p>}
        <div className="record-list">{visible.map((player) => <article className="record" key={player.id}>
          <div className="row">{player.photo && <img className="avatar" loading="lazy" src={player.photo} alt="" />}<strong>{playerName(player)}</strong></div>
          <p>{player.active ? 'Ativo' : 'Inativo'} · Rating {formatRating(player.rating)} {player.provisional ? '(provisório)' : ''} · {player.appearances} partidas</p>
          {player.active && !player.appearances && <p className="muted">Estimativa antes da estreia. Pode mudar conforme a função e a data da partida.</p>}
          <p>{player.positions.join(', ')} {player.hired && '· Goleiro de aluguel'}</p>
          <div className="row"><Button disabled={pending} variant="outline" onClick={() => edit(player)}>Editar</Button></div>
          <details><summary>Histórico</summary>{matches.filter((m) => m.status === 'finalized' && m.ratings.some((r) => r.player === player.id)).map((m) => {
            const rating = m.ratings.find((r) => r.player === player.id)!;
            return <p key={m.id}>{m.date} · {m.result?.score.A} × {m.result?.score.B} · {formatRating(rating.before)} → {formatRating(rating.after)}</p>;
          })}</details>
        </article>)}</div>
      </Card>
    </div>
  </>;
}
