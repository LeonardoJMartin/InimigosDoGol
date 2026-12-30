import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { and, asc, desc, count, eq, getTableColumns, gte, inArray, isNotNull, lte, sql } from 'drizzle-orm';
import type { CalibrationStatus, Composition, DrawRequest, HomeSummary, Match, MatchInput, LiveMatch, LiveChange, PlayerCount, Player, PlayerInput, RatingSnapshot } from '@idg/shared';
import type { openDatabase } from '../db/client.js';
import { matches, matchPlayers, players, playerCreations, ratingHistory, seasons, settings, openingCohorts, liveActions, newcomerEstimates } from '../db/schema.js';
import { evaluate, expectedGoals, model, strength } from './rating.js';
import { DomainError, MatchConflict, PlayerConflict, countedScore, effectiveSizeWarning, hiredIds, historicalLineups, validateCounts, validateComposition, validateFixedKeepers, validateHiredKeepers, validateMatch } from './validation.js';
import { suggestDraw } from './draw.js';
import { calibrationReport } from './calibration.js';

type Database = ReturnType<typeof openDatabase>['db'];
type PlayerRow = typeof players.$inferSelect;
type MatchRow = typeof matches.$inferSelect;
type Role = 'line' | 'keeper';
type PhotoScope = 'public' | 'admin' | 'none' | 'original';

function playerView(row: PlayerRow): Player {
  return { ...row, provisional: row.appearances < model.provisionalGames };
}
function rosterColumns(scope: PhotoScope) {
  const columns = getTableColumns(players);
  if (scope === 'original') return columns;
  if (scope === 'none') return { ...columns, photo: sql<string>`''` };
  const url = scope === 'admin'
    ? sql`'/api/admin/players/' || ${players.id} || '/photo?v=' || ${players.revision}`
    : sql`'/api/public/players/' || ${players.id} || '/photo'`;
  return { ...columns, photo: sql<string>`case when ${players.photo} like 'data:%' then ${url} else ${players.photo} end` };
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

  currentSeason() { return Math.max(2027, Number(this.today().slice(0, 4))); }

  // Grava durante a operação que alterou o rating, sem depender de uma tarefa em 31/12.
  private recordEstimates() {
    this.db.run(sql`INSERT INTO newcomer_estimates (year, player_id, rating)
      SELECT ${this.currentSeason()}, id, rating FROM players WHERE appearances = 0
      ON CONFLICT(year, player_id) DO UPDATE SET rating = excluded.rating
      WHERE newcomer_estimates.rating <> excluded.rating`);
  }

  estimatesThrough(year: number) {
    const rows = this.db.select().from(newcomerEstimates).where(lte(newcomerEstimates.year, year))
      .orderBy(asc(newcomerEstimates.year)).all();
    return new Map(rows.map(row => [row.playerId, row.rating]));
  }

  prepareHistory() {
    return this.db.transaction(() => {
      const today = this.today();
      const finalized = this.ordered().filter((match) => match.status === 'finalized');
      const premature = finalized.filter((match) => match.date > today);
      for (const match of premature) this.db.update(matches).set({
        status: 'draft', revision: match.revision + 1, historicalLineups: historicalLineups(match, match.date),
      }).where(eq(matches.id, match.id)).run();
      if (premature.length || finalized.some((match) => match.model?.version !== model.version)) this.replay(undefined, true);
      else this.refreshNewcomers();
      return premature.length;
    });
  }

  private eligible(date: string) {
    return and(eq(matches.status, 'finalized'), isNotNull(matches.result), lte(matches.date, date));
  }

  drawStatus(validMatches = this.db.select({ n: count() }).from(matches).where(this.eligible(this.today())).get()!.n) {
    const approved = this.approvedCalibrationVersion === model.version;
    return { validMatches, requiredMatches: model.calibrationGames, modelVersion: model.version,
      approved, drawAvailable: approved && validMatches >= model.calibrationGames };
  }

  private report?: { key: string; value: Promise<CalibrationStatus> };

  calibration(): Promise<CalibrationStatus> {
    const date = this.today();
    const revisions = this.db.select({ id: matches.id, revision: matches.revision }).from(matches)
      .where(this.eligible(date)).orderBy(asc(matches.date), asc(matches.id)).all();
    const key = JSON.stringify(revisions);
    if (this.report?.key === key) return this.report.value;
    const finalized = this.matches().flatMap((match) =>
      match.status === 'finalized' && match.date <= date && match.result ? [{ ...match, result: match.result }] : []);
    const value = calibrationReport(finalized, this.players('none'))
      .then((report) => ({ ...this.drawStatus(finalized.length), ...report }))
      .catch((error) => {
        if (this.report?.value === value) this.report = undefined;
        throw error;
      });
    this.report = { key, value };
    return value;
  }

  home(): HomeSummary {
    const today = this.today();
    const next = this.db.select({ date: matches.date, status: matches.status,
      publishedDate: sql<string>`json_extract(${matches.lastPublished}, '$.date')` }).from(matches)
      .where(and(gte(matches.date, today), inArray(matches.status, ['confirmed', 'draft']), isNotNull(matches.lastPublished)))
      .orderBy(asc(matches.date), asc(matches.id)).limit(1).get();
    const last = this.db.select({ id: matches.id, date: matches.date, result: matches.result }).from(matches)
      .where(this.eligible(today)).orderBy(desc(matches.date), desc(matches.id)).limit(1).get();
    const { validMatches, requiredMatches, drawAvailable } = this.drawStatus();
    return { validMatches, requiredMatches, drawAvailable,
      next: next ? { date: next.date, status: next.status === 'confirmed' ? 'confirmed' :
        next.publishedDate === next.date ? 'pending' : 'rescheduled' } : null,
      latest: last?.result ? { id: last.id, date: last.date, played: { score: last.result.score, teamNames: last.result.teamNames } } : null };
  }

  draw(input: DrawRequest) {
    if (!this.drawStatus().drawAvailable) throw new DomainError('Sorteio inteligente indisponível até dez partidas válidas e aprovação da calibração.');
    const { state, count, opening, recentResults } = this.replay({ date: input.date, id: input.id ?? Number.MAX_SAFE_INTEGER });
    if (count < model.calibrationGames) throw new DomainError('São necessárias dez partidas válidas anteriores à data da escalação.');
    return suggestDraw(input, withOpeningRatings(state, opening, () => 'line'), recentResults);
  }

  trophiesPublic() { return this.db.select().from(settings).where(eq(settings.id, 1)).get()!.trophiesPublic; }

  setTrophiesPublic(trophiesPublic: boolean) {
    this.db.update(settings).set({ trophiesPublic }).where(eq(settings.id, 1)).run();
    return { trophiesPublic: this.trophiesPublic() };
  }

  players(scope: PhotoScope = 'original') {
    return this.db.select(rosterColumns(scope)).from(players).orderBy(asc(players.name), asc(players.id)).all().map(playerView);
  }

  photo(id: number) {
    return this.db.select({ photo: players.photo }).from(players).where(eq(players.id, id)).get()?.photo;
  }

  updatePlayer(input: Omit<PlayerInput, 'photo'> & { photo?: string }, id: number, revision: number) {
    return this.db.transaction(() => {
      const updated = this.db.update(players).set({ ...input, revision: revision + 1 })
        .where(and(eq(players.id, id), eq(players.revision, revision))).run();
      const row = this.db.select(rosterColumns('admin')).from(players).where(eq(players.id, id)).get();
      if (!row) throw new DomainError('Jogador não encontrado.');
      if (!updated.changes) throw new PlayerConflict('O jogador foi alterado em outra tela. Reabra o cadastro salvo antes de tentar novamente.');
      const estimates = this.refreshNewcomers();
      return playerView({ ...row, rating: estimates.get(id) ?? row.rating });
    });
  }

  private refreshNewcomers() {
    const estimates = new Map<number, number>();
    const newcomers = this.db.select({ id: players.id, positions: players.positions, hired: players.hired, rating: players.rating })
      .from(players).where(and(eq(players.active, true), eq(players.appearances, 0))).all();
    if (newcomers.length) {
      const { opening } = this.replay();
      for (const player of newcomers) {
        const rating = opening[player.hired || player.positions.includes('goleiro') ? 'keeper' : 'line'];
        if (player.rating === rating) continue;
        estimates.set(player.id, rating);
        this.db.update(players).set({ rating }).where(eq(players.id, player.id)).run();
      }
    }
    this.recordEstimates();
    return estimates;
  }

  savePlayer(input: PlayerInput, requestKey?: string) {
    return this.db.transaction(() => {
      const creationHash = requestKey && createHash('sha256').update(JSON.stringify(input)).digest('hex');
      if (requestKey) {
        const previous = this.db.select().from(playerCreations).where(eq(playerCreations.requestKey, requestKey)).get();
        if (previous) {
          if (previous.creationHash !== creationHash) {
            throw new PlayerConflict('O jogador #' + previous.playerId + ' já foi criado com outros dados. Confira o cadastro salvo antes de editar.');
          }
          return playerView(this.db.select().from(players).where(eq(players.id, previous.playerId)).get()!);
        }
      }
      const { opening } = this.replay();
      const rating = opening[input.hired || input.positions.includes('goleiro') ? 'keeper' : 'line'];
      const player = this.db.insert(players).values({ ...input, rating }).returning().get();
      this.db.insert(newcomerEstimates).values({ year: this.currentSeason(), playerId: player.id, rating }).run();
      if (requestKey && creationHash) this.db.insert(playerCreations).values({ requestKey, playerId: player.id, creationHash }).run();
      return playerView(player);
    }, { behavior: 'immediate' });
  }

  seasons() {
    return [2027, ...this.db.select().from(seasons).orderBy(asc(seasons.year)).all().map((row) => row.year)]
      .filter((year, index, all) => all.indexOf(year) === index);
  }

  private ordered() { return this.db.select().from(matches).orderBy(asc(matches.date), asc(matches.id)).all(); }

  private detail(row: MatchRow, ratings?: RatingSnapshot[]): Match {
    type Internal = 'creationHash' | 'openingRoster';
    const record: Omit<MatchRow, Internal> & Partial<Pick<MatchRow, Internal>> = { ...row };
    delete record.creationHash;
    delete record.openingRoster;
    return { ...record, requestKey: row.requestKey ?? undefined, ratings: ratings ??
      this.db.select().from(ratingHistory).where(eq(ratingHistory.matchId, row.id)).all().map((r) => r.snapshot) };
  }
  matches() {
    const history = new Map<number, RatingSnapshot[]>();
    for (const row of this.db.select().from(ratingHistory).orderBy(asc(ratingHistory.matchId), asc(ratingHistory.playerId)).all()) {
      const ratings = history.get(row.matchId) ?? [];
      ratings.push(row.snapshot);
      history.set(row.matchId, ratings);
    }
    return this.ordered().map((row) => this.detail(row, history.get(row.id) ?? []));
  }
  match(id: number) {
    const row = this.db.select().from(matches).where(eq(matches.id, id)).get();
    if (!row) throw new DomainError('Partida não encontrada.');
    return this.detail(row);
  }

  liveMatches(): LiveMatch[] {
    const confirmed = this.db.select({ id: matches.id, revision: matches.revision, liveRevision: matches.liveRevision, date: matches.date,
      composition: matches.planned, counts: matches.liveCounts }).from(matches)
      .where(eq(matches.status, 'confirmed')).orderBy(asc(matches.date), asc(matches.id)).all();
    if (!confirmed.length) return [];
    const ids = new Set(confirmed.flatMap(({ composition }) => [...composition.A.players, ...composition.B.players]));
    const roster = this.db.select({ id: players.id, name: players.name, nickname: players.nickname })
      .from(players).where(inArray(players.id, [...ids])).all();
    return confirmed.map((match) => ({ ...match, players: roster.filter(({ id }) =>
      match.composition.A.players.includes(id) || match.composition.B.players.includes(id)) }));
  }
  changeLiveCount(id: number, change: LiveChange) {
    this.applyCount(id, change, 'confirmed');
    return this.liveMatches().find((entry) => entry.id === id)!;
  }

  reduceDraftCount(id: number, change: LiveChange) {
    if (change.delta !== -1) throw new DomainError('Em preparação só é possível diminuir lançamentos existentes.');
    this.applyCount(id, change, 'draft');
    return this.match(id);
  }

  private applyCount(id: number, change: LiveChange, status: 'draft' | 'confirmed') {
    return this.db.transaction(() => {
      const match = this.match(id);
      if (match.revision !== change.revision) throw new MatchConflict('A partida foi alterada. Confira o placar atualizado antes de lançar novamente.');
      if (match.status !== status) throw new DomainError(status === 'draft'
        ? 'Esta correção exige uma partida em preparação.' : 'O contador está disponível apenas para escalações confirmadas.');
      const payload = JSON.stringify([change.revision, change.liveRevision, change.side, change.player, change.field, change.delta]);
      const previous = this.db.select().from(liveActions)
        .where(and(eq(liveActions.matchId, id), eq(liveActions.actionId, change.actionId))).get();
      if (previous) {
        if (previous.payload !== payload) throw new MatchConflict('Este lançamento já foi usado com outros dados.');
        return;
      }
      if (change.liveRevision !== match.liveRevision) throw new MatchConflict('O placar foi alterado. Confira os totais antes de lançar novamente.');
      const counts = structuredClone(match.liveCounts ?? []);
      let row = counts.find((row) => row.side === change.side && row.player === change.player);
      if (!row) {
        row = { side: change.side, player: change.player, goals: 0, assists: 0, ownGoals: 0 };
        counts.push(row);
      }
      row[change.field] += change.delta;
      validateCounts(counts, match.planned, { A: countedScore(counts, 'A'), B: countedScore(counts, 'B') });
      this.db.insert(liveActions).values({ matchId: id, actionId: change.actionId, payload }).run();
      this.db.update(matches).set({ liveRevision: match.liveRevision + 1,
        liveCounts: counts.filter((row) => row.goals || row.assists || row.ownGoals) }).where(eq(matches.id, id)).run();
    });
  }

  private replay(before?: { date: string; id: number }, persist = false) {
    const playerRows = this.db.select(rosterColumns('none')).from(players).all();
    const currentActiveIds = playerRows.filter(row => row.active).map(row => row.id);
    const original = new Map(playerRows.map((row) => [row.id, row]));
    const state = initialPlayers(playerRows);
    const recent = new Map<number, number[]>();
    const recentResults: NonNullable<Match['result']>[] = [];
    const keeperGames = new Map<number, number>();
    const formats = { 4: { goals: 0, games: 0 }, 5: { goals: 0, games: 0 } };
    const roles = new Map<number, Record<Role, number>>();
    const savedOpenings = new Map(this.db.select().from(openingCohorts).all()
      .map((row) => [row.matchId + ':' + row.playerId, row]));
    // A prévia e a finalização só reutilizam a amostra vinculada ao jogo salvo.
    function savedOpening(match: MatchRow, playerId: number) {
      const row = savedOpenings.get(match.id + ':' + playerId);
      return row?.sourceDate === match.date ? row.activeIds : match.openingRoster;
    }
    const pendingSamples = new Map<number, Map<number, number[]>>();
    let count = 0;
    if (persist) {
      this.report = undefined;
      // Uma alteração em outro jogo pode mudar as estreias de uma conferência já aberta.
      const pending = this.db.select({ matchId: ratingHistory.matchId, snapshot: ratingHistory.snapshot })
        .from(ratingHistory).innerJoin(matches, eq(matches.id, ratingHistory.matchId))
        .where(eq(matches.openingReview, true)).all();
      for (const { matchId, snapshot } of pending) {
        const samples = pendingSamples.get(matchId) ?? new Map<number, number[]>();
        if (snapshot.openingActiveIds) samples.set(snapshot.player, snapshot.openingActiveIds);
        pendingSamples.set(matchId, samples);
      }
      this.db.delete(ratingHistory).run();
      this.db.update(matches).set({ effectiveStrength: null, model: null, recalculatedAt: null }).run();
    }
    const ordered = this.ordered();
    const historical = before && ordered.find((row) => row.id === before.id);
    for (const match of ordered) {
      if (before && (match.date > before.date || (match.date === before.date && match.id >= before.id))) break;
      // Ao mover uma partida para frente, sua versão antiga pode estar antes da nova data.
      if (match.id === before?.id || match.status !== 'finalized' || !match.result) continue;
      const result = match.result;
      const preMatch = new Map(state);
      const openings = new Map<number, number[]>();
      let needsReview = false;
      for (const participant of result.participants) {
        const player = state.get(participant.player)!;
        if (player.appearances !== 0) continue;
        const saved = savedOpening(match, player.id);
        // Só jogos legados podem não ter referência. Abaixo de dez jogos a nota é fixa.
        const cohort = saved ?? currentActiveIds;
        if (!saved && count >= model.calibrationGames) needsReview = true;
        const existing = savedOpenings.get(match.id + ':' + player.id);
        if (persist && existing?.sourceDate !== match.date && (saved || count >= model.calibrationGames)) {
          const sample = { activeIds: cohort, sourceDate: match.date };
          this.db.insert(openingCohorts).values({ matchId: match.id, playerId: player.id, ...sample })
            .onConflictDoUpdate({ target: [openingCohorts.matchId, openingCohorts.playerId], set: sample }).run();
        }
        const opening = openingRatings(state, roles, count, cohort);
        preMatch.set(player.id, { ...player, rating: opening[participant.role] });
        if (count >= model.calibrationGames) openings.set(player.id, cohort);
      }
      const teams = strength(result.composition, preMatch);
      const sample = formats[result.composition.format];
      const average = expectedGoals(sample.goals, sample.games);
      const snapshots: RatingSnapshot[] = result.participants.map((participant) => {
        const player = preMatch.get(participant.player)!;
        const snapshot = evaluate(result, participant, teams, player, recent.get(player.id) ?? [], average, keeperGames.get(player.id));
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
        if (snapshot.keeperMinutes) {
          // Apenas medições antigas podem representar uma fração de jogo.
          keeperGames.set(player.id, (keeperGames.get(player.id) ?? 0) + snapshot.keeperMinutes / 60);
        }
        const history = [...(recent.get(player.id) ?? []), snapshot.performance].slice(-model.recentGames);
        recent.set(player.id, history);
        state.set(player.id, { ...player, rating: snapshot.after, appearances: snapshot.appearances,
          provisional: snapshot.appearances < model.provisionalGames, keeperRating: snapshot.keeperAfter,
          keeperByMode: snapshot.keeperByMode });
        if (persist) this.db.insert(ratingHistory).values({ matchId: match.id, playerId: player.id, snapshot }).run();
      }
      const prior = pendingSamples.get(match.id);
      if (persist) this.db.update(matches).set({ effectiveStrength: teams, model, recalculatedAt: new Date().toISOString(),
        ...(prior && !isDeepStrictEqual(prior, openings) && { revision: match.revision + 1 }),
        ...(needsReview && { openingReview: true, openingRoster: currentActiveIds }) }).where(eq(matches.id, match.id)).run();
      count++;
    }
    const opening = openingRatings(state, roles, count);
    if (persist) for (const player of withOpeningRatings(state, opening, (id) => {
      const player = state.get(id)!;
      return player.hired || player.positions.includes('goleiro') ? 'keeper' : 'line';
    }).values()) {
      const stored = original.get(player.id)!;
      const rating = !player.active && player.appearances === 0 && stored.appearances === 0 ? stored.rating : player.rating;
      this.db.update(players).set({ rating, appearances: player.appearances, keeperRating: player.keeperRating })
        .where(eq(players.id, player.id)).run();
    }
    if (persist) this.recordEstimates();
    return { state, count, opening, recentResults, roles, savedOpening, historical };
  }

  preview(date: string, composition: Composition, id?: number, effective = false) {
    const { state, count, opening, roles, savedOpening, historical } = this.replay({ date, id: id ?? Number.MAX_SAFE_INTEGER });
    validateComposition(composition, [...state.keys()], false, effective);
    const history = historical && historicalLineups(historical, date);
    const previous = effective ? history?.effective : history?.planned;
    validateHiredKeepers(composition, hiredIds(state, previous));
    if (effective) validateFixedKeepers(composition, history ? historical?.result : undefined);
    const role = (player: number): Role => {
      if (effective && history && historical?.result?.keepers.some((entry) => entry.player === player && !entry.full)) {
        return historical.result.participants.find((entry) => entry.player === player)?.role ?? 'line';
      }
      return composition.A.keeper === player || composition.B.keeper === player ? 'keeper' : 'line';
    };
    const seeded = withOpeningRatings(state, opening, role);
    if (effective && historical && history) for (const player of seeded.values()) {
      const cohort = savedOpening(historical, player.id);
      if (cohort && !player.appearances) player.rating = openingRatings(state, roles, count, cohort)[role(player.id)];
    }
    const measured = strength(composition, seeded);
    const sizeWarning = effective ? effectiveSizeWarning(composition) : null;
    if (sizeWarning) measured.A.complete = measured.B.complete = false;
    if (!effective) {
      const balanced = Math.abs(composition.A.players.length - composition.B.players.length) <= 1;
      for (const side of ['A', 'B'] as const) measured[side].complete &&= balanced && composition[side].players.length <= composition.format + 2;
    }
    const calibration = this.drawStatus();
    const validMatches = Math.min(count, calibration.validMatches);
    return { strength: measured, model, validMatches, sizeWarning,
      drawAvailable: validMatches >= model.calibrationGames && calibration.drawAvailable, players: [...seeded.values()] };
  }

  reviewOpenings(id: number, revision: number, activeIds: number[] | null) {
    return this.db.transaction(() => {
      const match = this.match(id);
      if (match.revision !== revision || !match.openingReview || match.status !== 'finalized') {
        throw new MatchConflict('A conferência não está disponível nesta versão. Reabra a partida salva.');
      }
      // null confirma as amostras originais. A lista corrigida vem da cópia histórica.
      if (activeIds !== null) {
        const registered = new Set(this.db.select({ id: players.id }).from(players).all().map(p => p.id));
        if (new Set(activeIds).size !== activeIds.length || activeIds.some(player => !registered.has(player))) {
          throw new DomainError('Informe IDs de jogadores cadastrados, sem repetições.');
        }
        const updated = this.db.update(openingCohorts).set({ activeIds, sourceDate: match.date })
          .where(eq(openingCohorts.matchId, id)).run();
        if (!updated.changes) throw new DomainError('Nenhuma amostra de estreia encontrada.');
        this.db.update(matches).set({ openingRoster: activeIds }).where(eq(matches.id, id)).run();
        this.replay(undefined, true);
      }
      this.db.update(matches).set({ openingReview: false, revision: revision + 1 }).where(eq(matches.id, id)).run();
      return this.match(id);
    });
  }

  cancelMatch(id: number, revision: number, cancellation: string, counts: PlayerCount[], expectedLiveRevision = 0) {
    return this.db.transaction(() => {
      const previous = this.match(id);
      if (previous.revision !== revision) throw new MatchConflict('A partida foi alterada em outra tela. Reabra a partida salva antes de tentar novamente.');
      if (expectedLiveRevision !== previous.liveRevision || !sameCounts(counts, previous.liveCounts ?? [])) {
        throw new MatchConflict('O placar ao vivo mudou. Confira os totais e confirme novamente o cancelamento.');
      }
      // A edição em andamento não faz parte do cancelamento.
      const result = previous.result;
      if (result) delete result.liveSource;
      this.db.update(matches).set({ status: 'cancelled', revision: revision + 1, cancellation, result, liveCounts: [],
        liveRevision: 0, historicalLineups: historicalLineups(previous, previous.date) })
        .where(eq(matches.id, id)).run();
      if (previous.status === 'finalized') this.replay(undefined, true);
      return this.match(id);
    });
  }

  saveMatch(input: MatchInput, id?: number, expectedRevision?: number) {
    return this.db.transaction(() => {
      // A chave identifica a criação original, mesmo após edições posteriores.
      const creationHash = id === undefined && input.requestKey
        ? createHash('sha256').update(JSON.stringify(input)).digest('hex') : undefined;
      if (creationHash && input.requestKey) {
        const existing = this.db.select().from(matches).where(eq(matches.requestKey, input.requestKey)).get();
        if (existing && existing.creationHash !== creationHash) {
          throw new MatchConflict('A partida #' + existing.id + ' já foi criada com outros dados. Confira a versão salva antes de aplicar as alterações.', existing.id);
        }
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
      const { resetResult, resetCounts, cancelCounts, expectedLiveRevision = 0, ...matchInput } = input;
      if (input.status === 'cancelled') {
        if (previous) return this.cancelMatch(previous.id, previous.revision, input.cancellation, cancelCounts ?? [], expectedLiveRevision);
        if (matchInput.result?.liveSource) {
          matchInput.result = { ...matchInput.result };
          delete matchInput.result.liveSource;
        }
      }
      if (rescheduled) {
        if (!resetResult && (currentCounts.length || previous.result || input.result)) {
          throw new MatchConflict('Confirme a limpeza do placar ao vivo e do resultado em preparação para remarcar.');
        }
        if (expectedLiveRevision !== previous.liveRevision || !sameCounts(resetCounts ?? [], currentCounts)) {
          throw new MatchConflict('O placar ao vivo mudou. Confira os totais e confirme novamente a remarcação.');
        }
        matchInput.result = null;
        this.db.delete(openingCohorts).where(eq(openingCohorts.matchId, previous.id)).run();
      }
      if (input.status === 'finalized') {
        if (input.date > this.today()) throw new DomainError('Só é possível finalizar uma partida na data do jogo ou depois.');
        if (dateChanged && previous?.status !== 'finalized') {
          throw new MatchConflict('Salve a nova data antes de finalizar a partida.');
        }
        if (dateChanged) {
          this.db.update(openingCohorts).set({ sourceDate: input.date })
            .where(and(eq(openingCohorts.matchId, previous.id), eq(openingCohorts.sourceDate, previous.date))).run();
        }
        const source = input.result?.liveSource;
        if (source && previous?.status === 'finalized') {
          throw new MatchConflict('O resultado já foi finalizado. Reabra a partida salva antes de corrigi-lo.');
        }
        if (previous?.status !== 'finalized' && ((source?.liveRevision ?? 0) !== (previous?.liveRevision ?? 0) ||
            !sameCounts(source?.counts ?? [], currentCounts))) {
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
      const roster = this.players('none');
      const normalized = validateMatch(matchInput, new Map(roster.map((player) => [player.id, player])), previous);
      const firstFinalization = normalized.status === 'finalized' && previous?.status !== 'finalized' && !previous?.historicalLineups;
      const season = Number(normalized.date.slice(0, 4));
      this.db.insert(seasons).values({ year: season }).onConflictDoNothing().run();
      // A revisão da partida muda ao encerrar o placar, invalidando as ações da sessão anterior.
      const keepLive = !rescheduled && ['confirmed', 'draft'].includes(normalized.status);
      const liveCounts = keepLive ? currentCounts : [];
      if (liveCounts.length) {
        const missing = liveCounts.find((row) => !normalized.planned[row.side].players.includes(row.player));
        if (missing) throw new MatchConflict('O jogador #' + missing.player + ' tem lançamentos no placar ao vivo. Recoloque-o no time original ou corrija o placar antes de salvar.');
        validateCounts(liveCounts, normalized.planned, { A: countedScore(liveCounts, 'A'), B: countedScore(liveCounts, 'B') });
      }
      const revision = previous ? previous.revision + 1 : 0;
      const values = { ...normalized, revision, liveCounts, liveRevision: keepLive ? previous?.liveRevision ?? 0 : 0,
        historicalLineups: keepLive && previous ? historicalLineups(previous, normalized.date) ?? null : null,
        historyReview: keepLive && !!previous?.historyReview,
        openingReview: !rescheduled && !!previous?.openingReview,
        openingRoster: rescheduled ? null : firstFinalization ? roster.filter(p => p.active).map(p => p.id).sort((a, b) => a - b) : undefined,
        requestKey: previous ? previous.requestKey : normalized.requestKey, season };
      const saved = id === undefined ? this.db.insert(matches).values({ ...values, creationHash }).returning().get() :
        this.db.update(matches).set(values).where(eq(matches.id, id)).returning().get()!;
      this.db.delete(matchPlayers).where(eq(matchPlayers.matchId, saved.id)).run();
      if (normalized.selected.length) this.db.insert(matchPlayers).values(normalized.selected.map((playerId) => ({ matchId: saved.id, playerId }))).run();
      if (normalized.status === 'confirmed') {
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
