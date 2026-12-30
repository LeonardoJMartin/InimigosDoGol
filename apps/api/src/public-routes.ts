import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Match, PublicMatch, PublicSeason, PublicLineup, PublishedLineup } from '@idg/shared';
import type { Management } from './domain/service.js';
import { model } from './domain/rating.js';
import { statistics, trophies } from './domain/statistics.js';

function publicLineup(published: PublishedLineup | null): PublicLineup | null {
  return published ? { date: published.date, composition: published.composition,
    preferences: Object.fromEntries(published.ratings.map(({ id, positions }) => [id, positions])),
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
    played: played ? { composition: played.composition, score: played.score, teamNames: played.teamNames,
      participants: played.participants, goals: played.goals, ...(played.counts ? { counts: played.counts } : {}) } : null,
    effectiveStrength: played ? match.effectiveStrength : null,
    model: played ? match.model : null,
    recalculatedAt: played ? match.recalculatedAt : null,
  };
}

export const seasonQuery = z.object({ season: z.union([z.literal('all'), z.string().regex(/^\d{4}$/).refine((year) => Number(year) >= 2027)]).optional() });

export function seasonData(management: Management, requested?: string, admin = false): PublicSeason {
  const matches = management.matches();
  const visible = matches.filter((match) => match.status === 'finalized' || match.status === 'cancelled' || match.lastPublished);
  const currentYear = management.currentSeason();
  const seasons = [...new Set([2027, currentYear, ...visible.map((match) => match.season)])].sort((a, b) => b - a);
  const season = requested === 'all' ? 'all' : requested ? Number(requested) : currentYear;
  const inPeriod = (match: Match) => season === 'all' || match.season === season;
  const finalized = matches.filter((match) => match.status === 'finalized' && match.result);
  const data = statistics(management.players('public'), finalized, season, currentYear,
    season !== 'all' && season < currentYear ? management.estimatesThrough(season) : undefined);
  const trophiesPublic = management.trophiesPublic();
  const calibration = management.drawStatus();
  return { seasons, currentSeason: currentYear, season, model, validMatches: calibration.validMatches, drawAvailable: calibration.drawAvailable, players: data.players,
    pairs: data.pairs, trophiesPublic, ...((admin || trophiesPublic) && season !== 'all' ? { trophies: trophies(data) } : {}),
    matches: visible.filter(inPeriod).map(publication).filter((match): match is PublicMatch => match !== null) };
}

export function sendPlayerPhoto(management: Management, request: FastifyRequest, reply: FastifyReply) {
  const { id } = z.object({ id: z.coerce.number().int().positive() }).parse(request.params);
  const photo = management.photo(id);
  const data = photo?.match(/^data:(image\/(?:png|jpeg|webp));base64,([\w+/=]+)$/);
  if (!data) return reply.code(404).send({ message: 'Foto indisponível.' });
  return reply.header('X-Content-Type-Options', 'nosniff').type(data[1]!).send(Buffer.from(data[2]!, 'base64'));
}

export function registerPublicRoutes(app: FastifyInstance, management: Management, origins: string[]) {
  const hosts = new Set(origins.map((origin) => new URL(origin).host));
  function authorize(request: FastifyRequest, reply: FastifyReply) {
    reply.header('Cache-Control', 'no-store');
    if (!hosts.has(request.headers.host ?? '') ||
        (request.headers.origin && !origins.includes(request.headers.origin))) {
      return reply.code(403).send({ message: 'Origem pública não autorizada.' });
    }
  }
  app.get('/api/public/players/:id/photo', (request, reply) => {
    if (authorize(request, reply)) return reply;
    return sendPlayerPhoto(management, request, reply);
  });
  app.get('/api/public/home', (request, reply) => {
    if (authorize(request, reply)) return reply;
    return management.home();
  });
  app.get('/api/public/live', (request, reply) => {
    if (authorize(request, reply)) return reply;
    return management.liveMatches();
  });
  app.get('/api/public/visibility', (request, reply) => {
    if (authorize(request, reply)) return reply;
    return { trophiesPublic: management.trophiesPublic() };
  });
  app.get('/api/public/season', (request, reply) => {
    if (authorize(request, reply)) return reply;
    return seasonData(management, seasonQuery.parse(request.query).season);
  });
  app.get('/api/public/trophies', (request, reply) => {
    if (authorize(request, reply)) return reply;
    if (!management.trophiesPublic()) return reply.code(404).send({ message: 'Página indisponível.' });
    const query = seasonQuery.parse(request.query);
    if (query.season === 'all') return reply.code(400).send({ message: 'Selecione uma temporada anual.' });
    const data = seasonData(management, query.season);
    return { season: data.season, trophies: data.trophies };
  });
}
