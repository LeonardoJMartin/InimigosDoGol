export interface HealthResponse {
  status: 'ok' | 'unavailable';
}

export interface BackupStatus {
  lastExternalBackupAt: string | null;
  overdue: boolean;
  intervalDays: number;
}

export type Side = 'A' | 'B';
export type TeamNames = Record<Side, string>;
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
  revision: number;
  rating: number;
  appearances: number;
  keeperRating: number | null;
  keeperByMode?: Record<KeeperMode, number>;
  provisional: boolean;
}
export interface Team {
  players: number[];
  mode: KeeperMode;
  keeper: number | null;
  positions?: Record<number, Position>;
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
export interface PlayerCount {
  side: Side;
  player: number;
  goals: number;
  assists: number;
  ownGoals: number;
}
export type CountField = 'goals' | 'assists' | 'ownGoals';
export interface LiveChange {
  actionId: string;
  revision: number;
  liveRevision: number;
  side: Side;
  player: number;
  field: CountField;
  delta: 1 | -1;
}
export interface LiveMatch {
  id: number;
  revision: number;
  liveRevision: number;
  date: string;
  composition: Composition;
  counts: PlayerCount[];
  players: Pick<Player, 'id' | 'name' | 'nickname'>[];
}
export interface Result {
  teamNames?: TeamNames;
  composition: Composition;
  participants: Participation[];
  score: Record<Side, number>;
  goals: Goal[];
  counts?: PlayerCount[];
  liveSource?: { date: string; counts: PlayerCount[]; liveRevision?: number };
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
  resetResult?: boolean;
  resetCounts?: PlayerCount[];
  cancelCounts?: PlayerCount[];
  expectedLiveRevision?: number;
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
  openingActiveIds?: number[];
  keeperMinutes?: number;
  keeperExpectedGoals?: number;
  keeperByMode?: Record<KeeperMode, number>;
}
export interface PublishedLineup { composition: Composition; strength: MatchStrength; version: string; date: string; ratings: Player[]; parameters: RatingModel }
export interface HistoricalLineups {
  planned: Composition;
  effective: Composition;
  protectedGoals?: Pick<Goal, 'side' | 'concededBy'>[];
}
export interface Match extends MatchInput {
  historicalLineups?: HistoricalLineups | null;
  historyReview?: boolean;
  openingReview?: boolean;
  id: number;
  revision: number;
  season: number;
  liveCounts?: PlayerCount[];
  liveRevision: number;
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
  initialAfterCollection?: 'active-consolidated-role-average';
  lineBaseline?: number;
  keeperCalibration?: {
    initialGoals: number; priorMatches: number; opponentAdjustment: number;
    priorMinutes: number; maxMinutes: number;
  };
  drawTolerance?: number;
}
export interface Preview {
  strength: MatchStrength;
  sizeWarning: string | null;
  model: RatingModel;
  validMatches: number;
  drawAvailable: boolean;
}

export interface DrawRequest {
  date: string;
  id?: number;
  selected: number[];
  composition: Composition;
  locks: { player: number; side: Side }[];
  automaticKeepers: boolean;
  previous?: Composition;
  seen?: number[];
}
export interface DrawSuggestion { composition: Composition; strength: MatchStrength; key: number; previousKey?: number }
export type CalibrationGrade = 'insufficient' | 'pass' | 'watch' | 'fail';
export type CalibrationKey = 'favorites' | 'balanced' | 'blowouts' | 'stability' | 'improvement' | 'simulation';
export interface CalibrationMetric {
  value: number | null;
  count: number;
  minimum: number;
  grade: CalibrationGrade;
  target: number;
  limit: number;
  lowerIsBetter: boolean;
}
export interface CalibrationEntry {
  id: number;
  date: string;
  format: Format;
  difference: number;
  predictedA: number;
  actualA: number;
  margin: number;
  score: Record<Side, number>;
  favoritism: 'balanced' | 'slight' | 'moderate' | 'strong';
  simulation: { difference: number; minimum: number } | { error: string } | { skipped: string };
}
export interface CalibrationStatus {
  validMatches: number;
  requiredMatches: number;
  modelVersion: string;
  approved: boolean;
  drawAvailable: boolean;
  sample: CalibrationEntry[];
  metrics: Record<CalibrationKey, CalibrationMetric>;
  recommendation: 'collect' | 'review' | 'recalibrate' | 'ready';
  nextReview: number;
  modelError: number | null;
  neutralError: number | null;
  keeperScenarios: { weight: number; error: number | null }[];
  keeperWeight: number;
  drawTolerance: number;
  provisionalGames: number;
}

export type PublicPlayer = Pick<Player, 'id' | 'name' | 'nickname' | 'photo' | 'positions' | 'active' | 'rating' | 'provisional'>;
export interface PublicStatistics {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  goals: number;
  assists: number;
  rating: number | null;
  provisional: boolean;
  scored: number;
  conceded: number;
  margin: number;
  goalAverage: number | null;
  assistAverage: number | null;
  contributions: number;
  contributionAverage: number | null;
  pointsRate: number | null;
  recent: Outcome[];
  bestWinStreak: number;
  ratingChange: number | null;
}
export type Outcome = 'win' | 'draw' | 'loss';
export interface KeeperStatistics {
  games: number;
  fullGames: number;
  partialGames: number;
  conceded: number;
  completeConceded: number;
  fullAverage: number | null;
  average60: number | null;
  measuredMinutes: number;
  pointsRate: number | null;
  cleanSheets: number;
  history: { matchId: number; date: string; side: Side; full: boolean; minutes: number | null; conceded: number | null; average60: number | null }[];
}
export interface PairStatistics {
  players: [number, number];
  together: { games: number; wins: number; draws: number; losses: number; pointsRate: number | null; matchIds: number[] };
  against: { games: number; firstWins: number; draws: number; secondWins: number; matchIds: number[] };
}
export interface TrophyRanking {
  id: string;
  name: string;
  criterion: string;
  eligibility: string;
  unit: string;
  entries: { players: number[]; value: number; place: number; sample: number }[];
}
export interface PublicLineup {
  date: string;
  preferences: Record<number, Position[]>;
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
  played: Pick<Result, 'composition' | 'score' | 'participants' | 'goals' | 'counts' | 'teamNames'> | null;
  effectiveStrength: MatchStrength | null;
  model: RatingModel | null;
  recalculatedAt: string | null;
}
export interface PublicPlayerSummary extends PublicPlayer {
  statistics: PublicStatistics;
  goalkeeper: KeeperStatistics;
  history: { matchId: number; date: string; before: number; after: number }[];
}
export interface PublicSeason {
  seasons: number[];
  currentSeason: number;
  season: number | 'all';
  model: RatingModel;
  validMatches: number;
  drawAvailable: boolean;
  players: PublicPlayerSummary[];
  matches: PublicMatch[];
  pairs: PairStatistics[];
  trophiesPublic: boolean;
  trophies?: TrophyRanking[];
}
export interface HomeSummary {
  validMatches: number;
  drawAvailable: boolean;
  requiredMatches: number;
  next: Pick<PublicMatch, 'date' | 'status'> | null;
  latest: { id: number; date: string; played: Pick<Result, 'score' | 'teamNames'> } | null;
}
