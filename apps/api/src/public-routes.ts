import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Match, PublicMatch, PublicPlayerSummary, PublicSeason, PublicLineup, PublishedLineup } from '@idg/shared';
import type { Management } from './domain/service.js';
import { model, opposite } from './domain/rating.js';

function publicLineup(published: PublishedLineup | null): PublicLineup | null {
  return published ? { date: published.date, composition: published.composition,
    strength: published.strength, model: published.parameters } : null;
}

function publication(match: Match): PublicMatch | null {
  const published = match.lastPublished;
  const played = match.status === 'finalized' ? match.result : null;
  if (!published && !played && match.status !== 'cancelled') return null;
  const status = match.status === 'draft'
    ? published?.date === match.date ? 'pending' : 'rescheduled'
    : match.status;
  return {
    id: match.id, date: match.date, status,
    originalDate: match.published?.date ?? null, lineup: publicLineup(published),
    originalLineup: publicLineup(match.published),
    played: played ? { composition: played.composition, score: played.score,
      participants: played.participants, goals: played.goals } : null,
    effectiveStrength: played ? match.effectiveStrength : null,
    model: played ? match.model : null,
    recalculatedAt: played ? match.recalculatedAt : null,
  };
}

function seasonData(management: Management, requested?: string): PublicSeason {
  const matches = management.matches();
  const visible = matches.filter((match) => match.status === 'finalized' || match.status === 'cancelled' || match.lastPublished);
  const currentYear = Math.max(2027, Number(new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'America/Sao_Paulo' }).format(new Date())));
  const seasons = [...new Set([2027, currentYear, ...visible.map((match) => match.season)])].sort((a, b) => b - a);
  const season = requested === 'all' ? 'all' : requested ? Number(requested) : currentYear;
  const inPeriod = (match: Match) => season === 'all' || match.season === season;
  const finalized = matches.filter((match) => match.status === 'finalized' && match.result);
  const players = management.players().map((player): PublicPlayerSummary => {
    const { id, name, nickname, photo, positions, active, rating, provisional } = player;
    return { id, name, nickname, photo, positions, active, rating, provisional,
      statistics: { games: 0, wins: 0, draws: 0, losses: 0, goals: 0, assists: 0,
        rating: model.initial, provisional: true }, history: [] };
  });
  const byId = new Map(players.map((player) => [player.id, player]));
  for (const match of finalized) {
    const result = match.result!;
    for (const snapshot of match.ratings) {
      const player = byId.get(snapshot.player)!;
      if (season === 'all' || match.season <= season) {
        player.statistics.rating = snapshot.after;
        player.statistics.provisional = snapshot.appearances < (match.model ?? model).provisionalGames;
      }
      if (inPeriod(match)) player.history.push({ matchId: match.id, date: match.date, before: snapshot.before, after: snapshot.after });
    }
    if (!inPeriod(match)) continue;
    for (const participant of result.participants) {
      const stats = byId.get(participant.player)!.statistics;
      const margin = result.score[participant.reference] - result.score[opposite(participant.reference)];
      stats.games++;
      if (margin > 0) stats.wins++;
      else if (margin < 0) stats.losses++;
      else stats.draws++;
    }
    for (const goal of result.goals) {
      if (goal.own) continue;
      byId.get(goal.author)!.statistics.goals++;
      if (goal.assist !== null) byId.get(goal.assist)!.statistics.assists++;
    }
  }
  return { seasons, currentSeason: currentYear, season, model, validMatches: finalized.length, players,
    matches: visible.filter(inPeriod).map(publication).filter((match): match is PublicMatch => match !== null) };
}

export function registerPublicRoutes(app: FastifyInstance, management: Management, origins: string[]) {
  const hosts = new Set(origins.map((origin) => new URL(origin).host));
  app.get('/api/public/season', (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    if (!hosts.has(request.headers.host ?? '') ||
        (request.headers.origin && !origins.includes(request.headers.origin))) {
      return reply.code(403).send({ message: 'Origem pública não autorizada.' });
    }
    const query = z.object({ season: z.union([z.literal('all'), z.string().regex(/^\d{4}$/).refine((year) => Number(year) >= 2027)]).optional() }).parse(request.query);
    return seasonData(management, query.season);
  });
}
