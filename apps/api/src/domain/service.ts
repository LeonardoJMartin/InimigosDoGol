import { asc, eq } from 'drizzle-orm';
import type { CalibrationStatus, Composition, DrawRequest, Match, MatchInput, LiveMatch, CountField, PlayerCount, Side, Player, PlayerInput, RatingSnapshot } from '@idg/shared';
import type { openDatabase } from '../db/client.js';
import { matches, matchPlayers, players, ratingHistory, seasons, settings } from '../db/schema.js';
import { evaluate, expectedGoals, model, strength } from './rating.js';
import { DomainError, MatchConflict, countedScore, hiredIds, validateCounts, validateComposition, validateHiredKeepers, validateMatch } from './validation.js';
import { suggestDraw } from './draw.js';

type Database = ReturnType<typeof openDatabase>['db'];
type PlayerRow = typeof players.$inferSelect;
type MatchRow = typeof matches.$inferSelect;
type Role = 'line' | 'keeper';

function playerView(row: PlayerRow): Player {
  return { ...row, provisional: row.appearances < model.provisionalGames };
}
function initialPlayers(rows: PlayerRow[]) {
  return new Map(rows.map((row) => [row.id, playerView({ ...row, rating: model.initial, appearances: 0, keeperRating: null })]));
}

function openingRatings(state: Map<number, Player>, roles: Map<number, Record<Role, number>>, count: number, activeIds?: number[]) {
  const average = (role: Role) => {
    const eligible = [...state.values()].filter((player) => (activeIds ? activeIds.includes(player.id) : player.active) &&
      (roles.get(player.id)?.[role] ?? 0) >= model.provisionalGames);
    return count >= model.calibrationGames && eligible.length
      ? eligible.reduce((sum, player) => sum + player.rating, 0) / eligible.length : model.initial;
  };
  return { line: average('line'), keeper: average('keeper') };
}

function withOpeningRatings(state: Map<number, Player>, opening: Record<Role, number>, role: (id: number) => Role) {
  return new Map([...state].map(([id, player]) => [id, player.appearances === 0
    ? { ...player, rating: opening[role(id)] } : player]));
}

function sameCounts(expected: PlayerCount[], current: PlayerCount[]) {
  return expected.length === current.length && current.every((count) => {
    const row = expected.find((entry) => entry.side === count.side && entry.player === count.player);
    return row?.goals === count.goals && row.assists === count.assists && row.ownGoals === count.ownGoals;
  });
}

export class Management {
  constructor(private db: Database, private approvedCalibrationVersion?: string,
    private today = () => new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date())) {}

  prepareHistory() {
    return this.db.transaction(() => {
      const today = this.today();
      const finalized = this.ordered().filter((match) => match.status === 'finalized');
      const premature = finalized.filter((match) => match.date > today);
      for (const match of premature) this.db.update(matches).set({ status: 'draft', revision: match.revision + 1 }).where(eq(matches.id, match.id)).run();
      if (premature.length || finalized.some((match) => match.model?.version !== model.version)) this.replay(undefined, true);
      return premature.length;
    });
  }

  calibration(): CalibrationStatus {
    const date = this.today();
    const finalized = this.ordered().filter((match) => match.status === 'finalized' && match.result && match.date <= date);
    const approved = this.approvedCalibrationVersion === model.version;
    const sample = finalized.map((match) => {
      const margin = match.result!.score.A - match.result!.score.B;
      const signed = (match.effectiveStrength?.A.total ?? 50) - (match.effectiveStrength?.B.total ?? 50);
      return { id: match.id, date: match.date, format: match.result!.composition.format,
        difference: signed, predictedA: Math.max(0, Math.min(100, 50 + signed * 50 / (match.model ?? model).expectationScale)),
        actualA: margin > 0 ? 100 : margin < 0 ? 0 : 50, margin };
    });
    return { validMatches: finalized.length, requiredMatches: model.calibrationGames, modelVersion: model.version,
      approved, drawAvailable: approved && finalized.length >= model.calibrationGames, sample };
  }

  draw(input: DrawRequest) {
    if (!this.calibration().drawAvailable) throw new DomainError('Sorteio inteligente indisponível até dez partidas válidas e aprovação da calibração.');
    const { state, count, opening, recentResults } = this.replay({ date: input.date, id: input.id ?? Number.MAX_SAFE_INTEGER });
    if (count < model.calibrationGames) throw new DomainError('São necessárias dez partidas válidas anteriores à data da escalação.');
    return suggestDraw(input, withOpeningRatings(state, opening, () => 'line'), recentResults);
  }

  trophiesPublic() { return this.db.select().from(settings).where(eq(settings.id, 1)).get()!.trophiesPublic; }

  setTrophiesPublic(trophiesPublic: boolean) {
    this.db.update(settings).set({ trophiesPublic }).where(eq(settings.id, 1)).run();
    return { trophiesPublic: this.trophiesPublic() };
  }

  players() { return this.db.select().from(players).orderBy(asc(players.name), asc(players.id)).all().map(playerView); }

  savePlayer(input: PlayerInput, id?: number) {
    if (id !== undefined) {
      const row = this.db.update(players).set(input).where(eq(players.id, id)).returning().get();
      if (!row) throw new DomainError('Jogador não encontrado.');
      return playerView(row);
    }
    const { opening } = this.replay();
    const rating = opening[input.hired || input.positions.includes('goleiro') ? 'keeper' : 'line'];
    return playerView(this.db.insert(players).values({ ...input, rating }).returning().get());
  }

  seasons() {
    return [2027, ...this.db.select().from(seasons).orderBy(asc(seasons.year)).all().map((row) => row.year)]
      .filter((year, index, all) => all.indexOf(year) === index);
  }

  private ordered() { return this.db.select().from(matches).orderBy(asc(matches.date), asc(matches.id)).all(); }

  private detail(row: MatchRow): Match {
    return { ...row, requestKey: row.requestKey ?? undefined, ratings: this.db.select().from(ratingHistory).where(eq(ratingHistory.matchId, row.id)).all().map((r) => r.snapshot) };
  }
  matches() { return this.ordered().map((row) => this.detail(row)); }
  match(id: number) {
    const row = this.db.select().from(matches).where(eq(matches.id, id)).get();
    if (!row) throw new DomainError('Partida não encontrada.');
    return this.detail(row);
  }

  liveMatches(): LiveMatch[] {
    const roster = this.players();
    return this.ordered().filter((row) => row.status === 'confirmed').map((row) => ({
      id: row.id, revision: row.revision, date: row.date, composition: row.planned, counts: row.liveCounts,
      players: roster.filter((p) => row.planned.A.players.includes(p.id) || row.planned.B.players.includes(p.id))
        .map(({ id, name, nickname }) => ({ id, name, nickname })),
    }));
  }
  changeLiveCount(id: number, change: { revision: number; side: Side; player: number; field: CountField; delta: 1 | -1 }) {
    return this.db.transaction(() => {
      const match = this.match(id);
      if (match.revision !== change.revision) throw new MatchConflict('A partida foi alterada. Confira o placar atualizado antes de lançar novamente.');
      if (match.status !== 'confirmed') throw new DomainError('O contador está disponível apenas para escalações confirmadas.');
      const counts = structuredClone(match.liveCounts ?? []);
      let row = counts.find((row) => row.side === change.side && row.player === change.player);
      if (!row) {
        row = { side: change.side, player: change.player, goals: 0, assists: 0, ownGoals: 0 };
        counts.push(row);
      }
      row[change.field] += change.delta;
      validateCounts(counts, match.planned, { A: countedScore(counts, 'A'), B: countedScore(counts, 'B') });
      this.db.update(matches).set({ liveCounts: counts.filter((row) => row.goals || row.assists || row.ownGoals) }).where(eq(matches.id, id)).run();
      return this.liveMatches().find((match) => match.id === id)!;
    });
  }

  private replay(before?: { date: string; id: number }, persist = false) {
    const playerRows = this.db.select().from(players).all();
    const original = new Map(playerRows.map((row) => [row.id, row]));
    const state = initialPlayers(playerRows);
    const recent = new Map<number, number[]>();
    const recentResults: NonNullable<Match['result']>[] = [];
    const minutes = new Map<number, number>();
    const formats = { 4: { goals: 0, games: 0 }, 5: { goals: 0, games: 0 } };
    const roles = new Map<number, Record<Role, number>>();
    const savedOpenings = new Map(this.db.select().from(ratingHistory).all()
      .filter((row) => row.snapshot.openingActiveIds)
      .map((row) => [row.matchId + ':' + row.playerId, row.snapshot.openingActiveIds!]));
    let count = 0;
    if (persist) {
      this.db.delete(ratingHistory).run();
      this.db.update(matches).set({ effectiveStrength: null, model: null, recalculatedAt: null }).run();
    }
    const ordered = this.ordered();
    const historical = before && ordered.find((row) => row.id === before.id && row.status === 'finalized');
    for (const match of ordered) {
      if (before && (match.date > before.date || (match.date === before.date && match.id >= before.id))) break;
      // Ao mover uma partida para frente, sua versão antiga pode estar antes da nova data.
      if (match.id === before?.id || match.status !== 'finalized' || !match.result) continue;
      const result = match.result;
      const preMatch = new Map(state);
      const activeIds = [...state.values()].filter((player) => player.active).map((player) => player.id);
      const openings = new Map<number, number[]>();
      for (const participant of result.participants) {
        const player = state.get(participant.player)!;
        if (player.appearances !== 0) continue;
        const cohort = savedOpenings.get(match.id + ':' + player.id) ?? activeIds;
        const opening = openingRatings(state, roles, count, cohort);
        preMatch.set(player.id, { ...player, rating: opening[participant.role] });
        if (count >= model.calibrationGames || savedOpenings.has(match.id + ':' + player.id)) openings.set(player.id, cohort);
      }
      const teams = strength(result.composition, preMatch);
      const sample = formats[result.composition.format];
      const average = expectedGoals(sample.goals, sample.games);
      const snapshots: RatingSnapshot[] = result.participants.map((participant) => {
        const player = preMatch.get(participant.player)!;
        const snapshot = evaluate(result, participant, teams, player, recent.get(player.id) ?? [], average, minutes.get(player.id));
        return { ...snapshot, ...(openings.has(player.id) ? { openingActiveIds: openings.get(player.id) } : {}) };
      });
      sample.goals += result.score.A + result.score.B;
      sample.games++;
      recentResults.push(result);
      if (recentResults.length > model.recentGames) recentResults.shift();
      for (const participant of result.participants) {
        const history = roles.get(participant.player) ?? { line: 0, keeper: 0 };
        history[participant.role]++;
        roles.set(participant.player, history);
      }
      for (const snapshot of snapshots) {
        const player = state.get(snapshot.player)!;
        if (snapshot.keeperMinutes) minutes.set(player.id, (minutes.get(player.id) ?? 0) + snapshot.keeperMinutes);
        const history = [...(recent.get(player.id) ?? []), snapshot.performance].slice(-model.recentGames);
        recent.set(player.id, history);
        state.set(player.id, { ...player, rating: snapshot.after, appearances: snapshot.appearances,
          provisional: snapshot.appearances < model.provisionalGames, keeperRating: snapshot.keeperAfter,
          keeperByMode: snapshot.keeperByMode });
        if (persist) this.db.insert(ratingHistory).values({ matchId: match.id, playerId: player.id, snapshot }).run();
      }
      if (persist) this.db.update(matches).set({ effectiveStrength: teams, model, recalculatedAt: new Date().toISOString() }).where(eq(matches.id, match.id)).run();
      count++;
    }
    const opening = openingRatings(state, roles, count);
    if (persist) for (const player of withOpeningRatings(state, opening, (id) => {
      const player = state.get(id)!;
      return player.hired || player.positions.includes('goleiro') ? 'keeper' : 'line';
    }).values()) {
      const stored = original.get(player.id)!;
      const rating = player.appearances === 0 && stored.appearances === 0 ? stored.rating : player.rating;
      this.db.update(players).set({ rating, appearances: player.appearances, keeperRating: player.keeperRating })
        .where(eq(players.id, player.id)).run();
    }
    return { state, count, opening, recentResults, roles, savedOpenings, historical };
  }

  preview(date: string, composition: Composition, id?: number, effective = false, keeperRoles?: number[]) {
    const { state, count, opening, roles, savedOpenings, historical } = this.replay({ date, id: id ?? Number.MAX_SAFE_INTEGER });
    validateComposition(composition, [...state.keys()], false, effective);
    const previous = effective ? historical?.result?.composition : historical?.planned;
    validateHiredKeepers(composition, hiredIds(state, previous), effective ? keeperRoles : undefined);
    const role = (player: number): Role => {
      if (effective && keeperRoles) return keeperRoles.includes(player) ? 'keeper' : 'line';
      return composition.A.keeper === player || composition.B.keeper === player ? 'keeper' : 'line';
    };
    const seeded = withOpeningRatings(state, opening, role);
    if (effective && id !== undefined) for (const player of seeded.values()) {
      const cohort = savedOpenings.get(id + ':' + player.id);
      if (cohort && !player.appearances) player.rating = openingRatings(state, roles, count, cohort)[role(player.id)];
    }
    const measured = strength(composition, seeded);
    if (!effective) {
      const balanced = Math.abs(composition.A.players.length - composition.B.players.length) <= 1;
      for (const side of ['A', 'B'] as const) measured[side].complete &&= balanced && composition[side].players.length <= composition.format + 2;
    }
    const calibration = this.calibration();
    const validMatches = Math.min(count, calibration.validMatches);
    return { strength: measured, model, validMatches,
      drawAvailable: validMatches >= model.calibrationGames && calibration.drawAvailable, players: [...seeded.values()] };
  }

  saveMatch(input: MatchInput, id?: number, expectedRevision?: number) {
    return this.db.transaction(() => {
      if (id === undefined && input.requestKey) {
        const existing = this.db.select().from(matches).where(eq(matches.requestKey, input.requestKey)).get();
        if (existing) return this.detail(existing);
      }
      const previous = id === undefined ? undefined : this.match(id);
      if (expectedRevision !== undefined && previous?.revision !== expectedRevision) {
        throw new MatchConflict('A partida foi alterada em outra tela. Reabra a partida salva antes de tentar novamente.');
      }
      if (previous?.status === 'finalized' && !['finalized', 'cancelled'].includes(input.status)) {
        throw new DomainError('Conclua a correção ou cancele a partida finalizada.');
      }
      const dateChanged = previous !== undefined && previous.date !== input.date;
      if (dateChanged && input.status === 'cancelled') {
        throw new MatchConflict('Cancele a partida na data salva ou salve a nova data antes de cancelá-la.');
      }
      const rescheduled = dateChanged && (input.status === 'draft' || input.status === 'confirmed');
      const currentCounts = previous?.liveCounts ?? [];
      const { resetResult, ...matchInput } = input;
      if (rescheduled && (currentCounts.length || previous.result || input.result)) {
        if (!resetResult) throw new MatchConflict('Confirme a limpeza do placar ao vivo e do resultado em preparação para remarcar.');
        matchInput.result = null;
      }
      if (input.status === 'finalized') {
        if (input.date > this.today()) throw new DomainError('Só é possível finalizar uma partida na data do jogo ou depois.');
        if (dateChanged && previous?.status !== 'finalized') {
          throw new MatchConflict('Salve a nova data antes de finalizar a partida.');
        }
        const source = input.result?.liveSource;
        if (source && previous?.status === 'finalized') {
          throw new MatchConflict('O resultado já foi finalizado. Reabra a partida salva antes de corrigi-lo.');
        }
        if (previous?.status !== 'finalized' && !sameCounts(source?.counts ?? [], currentCounts)) {
          throw new MatchConflict('O placar ao vivo mudou. Recarregue o placar no formulário e revise o resultado antes de finalizar.');
        }
        if (source && source.date !== previous?.date) {
          throw new MatchConflict('O placar ao vivo pertence a outra data. Reabra a partida ou salve a remarcação antes de finalizar.');
        }
        if (matchInput.result?.liveSource) {
          matchInput.result = { ...matchInput.result };
          delete matchInput.result.liveSource;
        }
      }
      if (!rescheduled && input.status !== 'cancelled' && previous?.result?.goals.length &&
          (!matchInput.result || matchInput.result.counts !== undefined)) {
        throw new MatchConflict('Edite os eventos deste resultado para preservar o histórico detalhado.');
      }
      const normalized = validateMatch(matchInput, new Map(this.players().map((player) => [player.id, player])), previous);
      const season = Number(normalized.date.slice(0, 4));
      this.db.insert(seasons).values({ year: season }).onConflictDoNothing().run();
      const liveCounts = !rescheduled && ['confirmed', 'draft'].includes(normalized.status) ? currentCounts : [];
      if (normalized.status === 'confirmed' && liveCounts.length) validateCounts(liveCounts, normalized.planned, { A: countedScore(liveCounts, 'A'), B: countedScore(liveCounts, 'B') });
      const revision = previous ? previous.revision + 1 : 0;
      const values = { ...normalized, revision, liveCounts, requestKey: previous?.requestKey ?? normalized.requestKey, season };
      const saved = id === undefined ? this.db.insert(matches).values(values).returning().get() :
        this.db.update(matches).set(values).where(eq(matches.id, id)).returning().get()!;
      this.db.delete(matchPlayers).where(eq(matchPlayers.matchId, saved.id)).run();
      if (normalized.selected.length) this.db.insert(matchPlayers).values(normalized.selected.map((playerId) => ({ matchId: saved.id, playerId }))).run();
      if (normalized.status === 'confirmed' && (!saved.lastPublished || saved.lastPublished.date !== saved.date || JSON.stringify(saved.lastPublished.composition) !== JSON.stringify(normalized.planned))) {
        const preview = this.preview(saved.date, normalized.planned, saved.id);
        const publication = { composition: normalized.planned, strength: preview.strength, version: model.version, date: saved.date,
          ratings: preview.players.filter((p) => normalized.selected.includes(p.id)).map((p) => ({ ...p, photo: '' })), parameters: model };
        this.db.update(matches).set({ published: saved.published ?? publication, lastPublished: publication }).where(eq(matches.id, saved.id)).run();
      }
      if (normalized.status === 'finalized' || previous?.status === 'finalized') this.replay(undefined, true);
      return this.match(saved.id);
    });
  }
}
