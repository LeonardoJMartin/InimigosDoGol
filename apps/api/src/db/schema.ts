import { sql } from 'drizzle-orm';
import { check, integer, real, sqliteTable, text, primaryKey } from 'drizzle-orm/sqlite-core';
import type { Composition, MatchStatus, MatchStrength, PublishedLineup, Position, PlayerCount, RatingModel, RatingSnapshot, Result } from '@idg/shared';

export const settings = sqliteTable('settings', {
  id: integer('id').primaryKey(),
  trophiesPublic: integer('trophies_public', { mode: 'boolean' }).notNull().default(false),
  lastExternalBackupAt: text('last_external_backup_at'),
}, (table) => [
  check('settings_singleton', sql`${table.id} = 1`),
  check('settings_trophies_public_boolean', sql`${table.trophiesPublic} IN (0, 1)`),
]);

export const user = sqliteTable('user', {
  id: text('id').primaryKey(), name: text('name').notNull(), email: text('email').notNull().unique(),
  emailVerified: integer('emailVerified', { mode: 'boolean' }).notNull(),
  image: text('image'), createdAt: integer('createdAt', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updatedAt', { mode: 'timestamp_ms' }).notNull(),
});
export const session = sqliteTable('session', {
  id: text('id').primaryKey(), token: text('token').unique().notNull(),
  expiresAt: integer('expiresAt', { mode: 'timestamp_ms' }).notNull(),
  createdAt: integer('createdAt', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updatedAt', { mode: 'timestamp_ms' }).notNull(),
  ipAddress: text('ipAddress'), userAgent: text('userAgent'),
  userId: text('userId').notNull().references(() => user.id, { onDelete: 'cascade' }),
});
export const account = sqliteTable('account', {
  id: text('id').primaryKey(), accountId: text('accountId').notNull(), providerId: text('providerId').notNull(),
  userId: text('userId').notNull().references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('accessToken'), refreshToken: text('refreshToken'), idToken: text('idToken'),
  accessTokenExpiresAt: integer('accessTokenExpiresAt', { mode: 'timestamp_ms' }),
  refreshTokenExpiresAt: integer('refreshTokenExpiresAt', { mode: 'timestamp_ms' }),
  scope: text('scope'), password: text('password'),
  createdAt: integer('createdAt', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updatedAt', { mode: 'timestamp_ms' }).notNull(),
});
export const verification = sqliteTable('verification', {
  id: text('id').primaryKey(), identifier: text('identifier').notNull(), value: text('value').notNull(),
  expiresAt: integer('expiresAt', { mode: 'timestamp_ms' }).notNull(),
  createdAt: integer('createdAt', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updatedAt', { mode: 'timestamp_ms' }).notNull(),
});
export const administrators = sqliteTable('administrators', {
  userId: text('user_id').primaryKey().references(() => user.id, { onDelete: 'cascade' }),
});
export const players = sqliteTable('players', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  revision: integer('revision').notNull().default(0),
  name: text('name').notNull(), nickname: text('nickname').notNull(), photo: text('photo').notNull(),
  positions: text('positions', { mode: 'json' }).$type<Position[]>().notNull(),
  hired: integer('hired', { mode: 'boolean' }).notNull(),
  active: integer('active', { mode: 'boolean' }).notNull(),
  rating: real('rating').notNull().default(50),
  keeperRating: real('keeper_rating'),
  appearances: integer('appearances').notNull().default(0),
});
export const playerCreations = sqliteTable('player_creations', {
  requestKey: text('request_key').primaryKey(),
  playerId: integer('player_id').notNull().references(() => players.id),
  creationHash: text('creation_hash').notNull(),
});
export const seasons = sqliteTable('seasons', { year: integer('year').primaryKey() });
export const newcomerEstimates = sqliteTable('newcomer_estimates', {
  year: integer('year').notNull(),
  playerId: integer('player_id').notNull().references(() => players.id),
  rating: real('rating').notNull(),
}, (table) => [primaryKey({ columns: [table.year, table.playerId] })]);
export const matches = sqliteTable('matches', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  revision: integer('revision').notNull().default(0),
  requestKey: text('request_key').unique(),
  creationHash: text('creation_hash'),
  date: text('date').notNull(),
  season: integer('season').notNull().references(() => seasons.year),
  status: text('status').$type<MatchStatus>().notNull(),
  selected: text('selected', { mode: 'json' }).$type<number[]>().notNull(),
  planned: text('planned', { mode: 'json' }).$type<Composition>().notNull(),
  historicalLineups: text('historical_lineups', { mode: 'json' }).$type<{ planned: Composition; effective: Composition }>(),
  historyReview: integer('history_review', { mode: 'boolean' }).notNull().default(false),
  openingReview: integer('opening_review', { mode: 'boolean' }).notNull().default(false),
  openingRoster: text('opening_roster', { mode: 'json' }).$type<number[]>(),
  result: text('result', { mode: 'json' }).$type<Result>(),
  liveCounts: text('live_counts', { mode: 'json' }).$type<PlayerCount[]>().notNull().default([]),
  liveRevision: integer('live_revision').notNull().default(0),
  cancellation: text('cancellation').notNull(),
  published: text('published', { mode: 'json' }).$type<PublishedLineup>(),
  lastPublished: text('last_published', { mode: 'json' }).$type<PublishedLineup>(),
  effectiveStrength: text('effective_strength', { mode: 'json' }).$type<MatchStrength>(),
  model: text('model', { mode: 'json' }).$type<RatingModel>(),
  recalculatedAt: text('recalculated_at'),
});
export const matchPlayers = sqliteTable('match_players', {
  matchId: integer('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
  playerId: integer('player_id').notNull().references(() => players.id),
}, (table) => [primaryKey({ columns: [table.matchId, table.playerId] })]);
export const ratingHistory = sqliteTable('rating_history', {
  matchId: integer('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
  playerId: integer('player_id').notNull().references(() => players.id),
  snapshot: text('snapshot', { mode: 'json' }).$type<RatingSnapshot>().notNull(),
}, (table) => [primaryKey({ columns: [table.matchId, table.playerId] })]);

// O recálculo pode apagar o histórico derivado, mas não a amostra da estreia.
export const openingCohorts = sqliteTable('opening_cohorts', {
  matchId: integer('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
  playerId: integer('player_id').notNull().references(() => players.id),
  activeIds: text('active_ids', { mode: 'json' }).$type<number[]>().notNull(),
  sourceDate: text('source_date'),
}, (table) => [primaryKey({ columns: [table.matchId, table.playerId] })]);

export const liveActions = sqliteTable('live_actions', {
  matchId: integer('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
  actionId: text('action_id').notNull(),
  payload: text('payload').notNull(),
}, (table) => [primaryKey({ columns: [table.matchId, table.actionId] })]);
