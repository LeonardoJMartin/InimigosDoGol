import { asc, eq } from 'drizzle-orm';
import type { Composition, Match, MatchInput, Player, PlayerInput, RatingSnapshot } from '@idg/shared';
import type { openDatabase } from '../db/client.js';
import { matches, matchPlayers, players, ratingHistory, seasons, settings } from '../db/schema.js';
import { evaluate, model, strength } from './rating.js';
import { DomainError, validateComposition, validateMatch } from './validation.js';

type Database = ReturnType<typeof openDatabase>['db'];
type PlayerRow = typeof players.$inferSelect;
type MatchRow = typeof matches.$inferSelect;

function playerView(row: PlayerRow): Player {
  return { ...row, provisional: row.appearances < model.provisionalGames };
}
function initialPlayers(rows: PlayerRow[]) {
  return new Map(rows.map((row) => [row.id, playerView({ ...row, rating: model.initial, appearances: 0, keeperRating: null })]));
}

export class Management {
  constructor(private db: Database) {}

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
    return playerView(this.db.insert(players).values(input).returning().get());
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

  private replay(before?: { date: string; id: number }, persist = false) {
    const state = initialPlayers(this.db.select().from(players).all());
    const recent = new Map<number, number[]>();
    let count = 0;
    if (persist) {
      this.db.delete(ratingHistory).run();
      this.db.update(matches).set({ effectiveStrength: null, model: null, recalculatedAt: null }).run();
    }
    for (const match of this.ordered()) {
      if (before && (match.date > before.date || (match.date === before.date && match.id >= before.id))) break;
      if (match.status !== 'finalized' || !match.result) continue;
      const result = match.result;
      const teams = strength(result.composition, state);
      const snapshots: RatingSnapshot[] = result.participants.map((participant) => {
        const player = state.get(participant.player)!;
        return evaluate(result, participant, teams, player, recent.get(player.id) ?? []);
      });
      for (const snapshot of snapshots) {
        const player = state.get(snapshot.player)!;
        const history = [...(recent.get(player.id) ?? []), snapshot.performance].slice(-model.recentGames);
        recent.set(player.id, history);
        state.set(player.id, { ...player, rating: snapshot.after, appearances: snapshot.appearances,
          provisional: snapshot.appearances < model.provisionalGames, keeperRating: snapshot.keeperAfter });
        if (persist) this.db.insert(ratingHistory).values({ matchId: match.id, playerId: player.id, snapshot }).run();
      }
      if (persist) this.db.update(matches).set({ effectiveStrength: teams, model, recalculatedAt: new Date().toISOString() }).where(eq(matches.id, match.id)).run();
      count++;
    }
    if (persist) for (const player of state.values()) {
      this.db.update(players).set({ rating: player.rating, appearances: player.appearances, keeperRating: player.keeperRating })
        .where(eq(players.id, player.id)).run();
    }
    return { state, count };
  }

  preview(date: string, composition: Composition, id?: number) {
    const { state, count } = this.replay({ date, id: id ?? Number.MAX_SAFE_INTEGER });
    validateComposition(composition, [...state.keys()], false, true);
    return { strength: strength(composition, state), model, validMatches: count, players: [...state.values()] };
  }

  saveMatch(input: MatchInput, id?: number) {
    return this.db.transaction(() => {
      if (id === undefined && input.requestKey) {
        const existing = this.db.select().from(matches).where(eq(matches.requestKey, input.requestKey)).get();
        if (existing) return this.detail(existing);
      }
      const previous = id === undefined ? undefined : this.match(id);
      if (previous?.status === 'finalized' && !['finalized', 'cancelled'].includes(input.status)) {
        throw new DomainError('Conclua a correção ou cancele a partida finalizada.');
      }
      const normalized = validateMatch(input, new Map(this.players().map((player) => [player.id, player])), previous);
      const season = Number(normalized.date.slice(0, 4));
      this.db.insert(seasons).values({ year: season }).onConflictDoNothing().run();
      const values = { ...normalized, requestKey: previous?.requestKey ?? normalized.requestKey, season };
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
