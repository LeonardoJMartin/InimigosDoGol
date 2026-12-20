import { useEffect, useState, type FormEvent } from 'react';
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
  return <details className="info-panel"><summary>Como o rating é calculado?</summary>
    {model && <><p>Modelo {model.version} · fase de calibração. Rating inicial {model.initial} e indicação provisória até a quinta participação.</p><p>{model.explanation}</p></>}
  </details>;
}

export function PlayersPage() {
  const [players, setPlayers] = useState<Player[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [model, setModel] = useState<RatingModel | null>(null);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<number | undefined>();
  const [form, setForm] = useState<PlayerInput>(empty);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  function refresh() {
    return Promise.all([api<Player[]>('admin/players'), api<Match[]>('admin/matches'), api<RatingModel>('admin/model')])
      .then(([players, matches, model]) => { setPlayers(players); setMatches(matches); setModel(model); });
  }
  useEffect(() => { void refresh().catch((error: unknown) => setError(message(error))); }, []);
  function edit(player: Player) {
    setEditing(player.id);
    setForm({ name: player.name, nickname: player.nickname, photo: player.photo, positions: player.positions, hired: player.hired, active: player.active });
  }
  function reset() { setEditing(undefined); setForm(empty); }
  async function save(event: FormEvent) {
    event.preventDefault(); setError(''); setPending(true);
    try {
      await api('admin/players' + (editing ? '/' + editing : ''), editing ? 'PUT' : 'POST', form);
      reset(); await refresh();
    } catch (error) { setError(message(error)); } finally { setPending(false); }
  }
  const visible = players.filter((player) => (player.name + ' ' + player.nickname + ' #' + player.id).toLowerCase().includes(query.toLowerCase()));
  return <>
    <h1 className="page-title">Jogadores</h1><p className="page-description">Cadastro, rating e histórico de participações.</p>
    <RatingInfo model={model} />
    <div className="management-grid">
      <Card className="management-card">
        <h2>{editing ? 'Editar jogador #' + editing : 'Novo jogador'}</h2>
        <form className="form-stack" onSubmit={(event) => void save(event)}>
          <label>Nome<input required maxLength={150} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label>Apelido<input value={form.nickname} onChange={(e) => setForm({ ...form, nickname: e.target.value })} /></label>
          <label>Foto (opcional)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              if (file.size > 350000) { setError('Selecione uma foto de até 350 KB.'); return; }
              const reader = new FileReader(); reader.onload = () => setForm((old) => ({ ...old, photo: String(reader.result) })); reader.readAsDataURL(file);
            }
          }} /></label>
          {form.photo && <div className="row"><img className="avatar" src={form.photo} alt="Foto do jogador" /><Button type="button" variant="outline" onClick={() => setForm({ ...form, photo: '' })}>Remover foto</Button></div>}
          <fieldset><legend>Posições preferenciais (até duas)</legend><div className="row">{positions.map((position) =>
            <label className="check-label" key={position}><input type="checkbox" checked={form.positions.includes(position)}
              disabled={!form.positions.includes(position) && form.positions.length >= 2}
              onChange={(e) => setForm({ ...form, positions: e.target.checked ? [...form.positions, position] : form.positions.filter((p) => p !== position) })} />{position}</label>)}</div></fieldset>
          <label className="check-label"><input type="checkbox" checked={form.hired} onChange={(e) => setForm({ ...form, hired: e.target.checked })} />Goleiro de aluguel</label>
          <label className="check-label"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />Ativo</label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="row"><Button disabled={pending} type="submit">Salvar jogador</Button>{editing && <Button type="button" variant="outline" onClick={reset}>Novo cadastro</Button>}</div>
        </form>
      </Card>
      <Card className="management-card"><h2>Cadastro de atletas ({players.length})</h2>
        <label>Buscar jogador<input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nome, apelido ou ID" /></label>
        {!visible.length && <p className="muted">Nenhum jogador encontrado.</p>}
        <div className="record-list">{visible.map((player) => <article className="record" key={player.id}>
          <div className="row">{player.photo && <img className="avatar" src={player.photo} alt="" />}<strong>{playerName(player)}</strong></div>
          <p>{player.active ? 'Ativo' : 'Inativo'} · Rating {player.rating.toFixed(1)} {player.provisional ? '(provisório)' : ''} · {player.appearances} partidas</p>
          <p>{player.positions.join(', ')} {player.hired && '· Goleiro de aluguel'}</p>
          <div className="row"><Button variant="outline" onClick={() => edit(player)}>Editar</Button></div>
          <details><summary>Histórico</summary>{matches.filter((m) => m.status === 'finalized' && m.ratings.some((r) => r.player === player.id)).map((m) => {
            const rating = m.ratings.find((r) => r.player === player.id)!;
            return <p key={m.id}>{m.date} · {m.result?.score.A} × {m.result?.score.B} · {rating.before.toFixed(1)} → {rating.after.toFixed(1)}</p>;
          })}</details>
        </article>)}</div>
      </Card>
    </div>
  </>;
}
