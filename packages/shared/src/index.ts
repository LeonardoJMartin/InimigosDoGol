export interface HealthResponse {
  status: 'ok' | 'unavailable';
}

export interface BackupStatus {
  lastExternalBackupAt: string | null;
  overdue: boolean;
  intervalDays: number;
}

export type Side = 'A' | 'B';
export type Format = 4 | 5;
export type KeeperMode = 'hired' | 'fixed' | 'rotation';
export type Position = 'goleiro' | 'fixo' | 'ala' | 'pivô';
export type MatchStatus = 'draft' | 'confirmed' | 'finalized' | 'cancelled';

export interface PlayerInput {
  name: string;
  nickname: string;
  photo: string;
  positions: Position[];
  hired: boolean;
  active: boolean;
}
export interface Player extends PlayerInput {
  id: number;
  rating: number;
  appearances: number;
  keeperRating: number | null;
  provisional: boolean;
}
export interface Team {
  players: number[];
  mode: KeeperMode;
  keeper: number | null;
}
export interface Composition {
  format: Format;
  A: Team;
  B: Team;
}
export interface Participation {
  player: number;
  sides: Side[];
  reference: Side;
  role: 'line' | 'keeper';
}
export interface Goal {
  side: Side;
  author: number;
  assist: number | null;
  own: boolean;
  concededBy: number | null;
}
export interface KeeperAppearance {
  player: number;
  side: Side;
  full: boolean;
  minutes: number | null;
}
export interface Result {
  composition: Composition;
  participants: Participation[];
  score: Record<Side, number>;
  goals: Goal[];
  keepers: KeeperAppearance[];
}
export interface MatchInput {
  requestKey?: string;
  date: string;
  status: MatchStatus;
  selected: number[];
  planned: Composition;
  result: Result | null;
  cancellation: string;
}
export interface Strength {
  line: number | null;
  keeper: number | null;
  total: number | null;
  complete: boolean;
}
export interface MatchStrength {
  A: Strength;
  B: Strength;
  difference: number | null;
}
export interface RatingSnapshot {
  player: number;
  before: number;
  after: number;
  keeperBefore: number | null;
  keeperAfter: number | null;
  performance: number;
  appearances: number;
  version: string;
}
export interface PublishedLineup { composition: Composition; strength: MatchStrength; version: string; date: string; ratings: Player[]; parameters: RatingModel }
export interface Match extends MatchInput {
  id: number;
  season: number;
  published: PublishedLineup | null;
  lastPublished: PublishedLineup | null;
  effectiveStrength: MatchStrength | null;
  ratings: RatingSnapshot[];
  recalculatedAt: string | null;
  model: RatingModel | null;
}
export interface RatingModel {
  version: string;
  initial: number;
  provisionalGames: number;
  recentGames: number;
  calibrationGames: number;
  weights: { result: number; margin: number; individual: number; lineGoal: number; lineAssist: number; goalkeeper: number; line: number };
  keeperReferences: Record<KeeperMode, number>;
  marginScale: number;
  goalsTarget: number;
  assistsTarget: number;
  concededScale: number;
  learningRate: number;
  provisionalRate: number;
  recentWeight: number;
  expectationScale: number;
  explanation: string;
}
export interface Preview {
  strength: MatchStrength;
  model: RatingModel;
  validMatches: number;

}

export type PublicPlayer = Pick<Player, 'id' | 'name' | 'nickname' | 'photo' | 'positions' | 'active' | 'rating' | 'provisional'>;
export interface PublicStatistics {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  goals: number;
  assists: number;
  rating: number;
  provisional: boolean;
}
export interface PublicLineup {
  date: string;
  composition: Composition;
  strength: MatchStrength;
  model: RatingModel;
}
export interface PublicMatch {
  id: number;
  date: string;
  status: 'confirmed' | 'finalized' | 'cancelled' | 'rescheduled' | 'pending';
  originalDate: string | null;
  originalLineup: PublicLineup | null;
  lineup: PublicLineup | null;
  played: Pick<Result, 'composition' | 'score' | 'participants' | 'goals'> | null;
  effectiveStrength: MatchStrength | null;
  model: RatingModel | null;
  recalculatedAt: string | null;
}
export interface PublicPlayerSummary extends PublicPlayer {
  statistics: PublicStatistics;
  history: { matchId: number; date: string; before: number; after: number }[];
}
export interface PublicSeason {
  seasons: number[];
  currentSeason: number;
  season: number | 'all';
  model: RatingModel;
  validMatches: number;
  players: PublicPlayerSummary[];
  matches: PublicMatch[];
}
