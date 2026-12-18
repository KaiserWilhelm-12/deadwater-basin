import type { FastifyPluginAsyncTypebox } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';

/** Render calls this to decide whether a new deploy is healthy, so it also checks the database answers. */
export const healthRoutes: FastifyPluginAsyncTypebox = async (app) => {
  const Health = Type.Object({ status: Type.Union([Type.Literal('ok'), Type.Literal('degraded')]), database: Type.Union([Type.Literal('ok'), Type.Literal('down')]) });
  app.get('/health', {
    config: { rateLimit: false },
    schema: { tags: ['health'], summary: 'Is the API up and can it reach the database?', response: { 200: Health, 503: Health } },
  }, async (_req, reply) => {
    try {
      await app.db.query('SELECT 1');
      return { status: 'ok' as const, database: 'ok' as const };
    } catch {
      return reply.code(503).send({ status: 'degraded', database: 'down' });
    }
  });
};
