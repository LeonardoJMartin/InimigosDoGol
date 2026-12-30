import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { Management } from './domain/service.js';
import { DomainError, MatchConflict, PlayerConflict, countChangeSchema, drawSchema, matchRevision, matchSchema, playerSchema, previewSchema } from './domain/validation.js';
import { model } from './domain/rating.js';
import { seasonData, seasonQuery, sendPlayerPhoto } from './public-routes.js';

const routeId = z.object({ id: z.coerce.number().int().positive() });
const matchUpdate = matchSchema.extend({ revision: matchRevision });
const cancellation = matchSchema.pick({ cancellation: true, cancelCounts: true, expectedLiveRevision: true }).extend({ revision: matchRevision });
const playerUpdate = playerSchema.partial({ photo: true }).extend({ revision: z.number().int().nonnegative() });
const playerCreate = playerSchema.extend({ requestKey: z.uuid() });
const openingReview = z.object({ revision: matchRevision, activeIds: z.array(z.number().int().positive().safe()).nullable() }).strict();

export function registerAdminRoutes(app: FastifyInstance, management: Management) {
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof z.ZodError) return reply.code(400).send({ message: error.issues.map((issue) => issue.path.join('.') + ' — ' + issue.message).join('; ') });
    if (error instanceof MatchConflict) return reply.code(409).send({ message: error.message, matchId: error.matchId });
    if (error instanceof PlayerConflict) return reply.code(409).send({ message: error.message });
    if (error instanceof DomainError) return reply.code(400).send({ message: error.message });
    if (error instanceof Error && 'statusCode' in error) {
      if (error.statusCode === 400) return reply.code(400).send({ message: 'Requisição inválida. Confira o conteúdo enviado.' });
      if (error.statusCode === 413) return reply.code(413).send({ message: 'Conteúdo maior que o limite permitido.' });
      if (error.statusCode === 415) return reply.code(415).send({ message: 'Tipo de conteúdo não suportado.' });
    }
    request.log.error(error);
    return reply.code(500).send({ message: 'Não foi possível concluir a operação.' });
  });
  app.get('/api/admin/players', () => management.players('admin'));
  app.get('/api/admin/players/:id/photo', (request, reply) => sendPlayerPhoto(management, request, reply));
  app.post('/api/admin/players', (request, reply) => {
    const { requestKey, ...input } = playerCreate.parse(request.body);
    return reply.code(201).send(management.savePlayer(input, requestKey));
  });
  app.put('/api/admin/players/:id', (request) => {
    const { revision, ...input } = playerUpdate.parse(request.body);
    return management.updatePlayer(input, routeId.parse(request.params).id, revision);
  });
  app.get('/api/admin/seasons', () => management.seasons());
  app.get('/api/admin/live', () => management.liveMatches());
  app.post('/api/admin/live/:id', (request) => management.changeLiveCount(routeId.parse(request.params).id, countChangeSchema.parse(request.body)));
  app.get('/api/admin/matches', () => management.matches());
  app.get('/api/admin/matches/:id', (request) => management.match(routeId.parse(request.params).id));
  app.post('/api/admin/matches/:id/review-openings', (request) => {
    const { revision, activeIds } = openingReview.parse(request.body);
    return management.reviewOpenings(routeId.parse(request.params).id, revision, activeIds);
  });
  app.post('/api/admin/matches/:id/reduce-count', (request) =>
    management.reduceDraftCount(routeId.parse(request.params).id, countChangeSchema.parse(request.body)));
  app.post('/api/admin/matches/:id/cancel', (request) => {
    const input = cancellation.parse(request.body);
    return management.cancelMatch(routeId.parse(request.params).id, input.revision, input.cancellation, input.cancelCounts ?? [], input.expectedLiveRevision);
  });
  app.post('/api/admin/matches', (request, reply) => reply.code(201).send(management.saveMatch(matchSchema.extend({ requestKey: z.uuid() }).parse(request.body))));
  app.put('/api/admin/matches/:id', (request) => {
    const { revision, ...input } = matchUpdate.parse(request.body);
    return management.saveMatch(input, routeId.parse(request.params).id, revision);
  });
  app.post('/api/admin/preview', (request) => {
    const input = previewSchema.parse(request.body);
    const { strength, model, validMatches, drawAvailable, sizeWarning } = management.preview(input.date, input.composition, input.id, input.effective);
    return { strength, model, validMatches, drawAvailable, sizeWarning };
  });
  app.get('/api/admin/calibration', () => management.calibration());
  app.post('/api/admin/draw', (request) => management.draw(drawSchema.parse(request.body)));
  app.get('/api/admin/model', () => model);
  app.get('/api/admin/statistics', (request) => seasonData(management, seasonQuery.parse(request.query).season, true));
  app.get('/api/admin/visibility', () => ({ trophiesPublic: management.trophiesPublic() }));
  app.put('/api/admin/visibility', (request) => management.setTrophiesPublic(z.object({ trophiesPublic: z.boolean() }).strict().parse(request.body).trophiesPublic));
}
