import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import jwt from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import type pg from 'pg';
import type { Config } from './config.js';
import { authRoutes } from './routes/auth.js';
import { saveRoutes } from './routes/saves.js';
import { leaderboardRoutes } from './routes/leaderboard.js';
import { healthRoutes } from './routes/health.js';

declare module '@fastify/jwt' {
  interface FastifyJWT {
    /** What goes inside an access token: the player's id (as a string, the JWT convention) and name. */
    payload: { sub: string; name: string };
    user: { sub: string; name: string };
  }
}

declare module 'fastify' {
  interface FastifyInstance {
    config: Config;
    db: pg.Pool;
    /** Route hook: rejects the request with 401 unless it carries a valid access token. */
    authenticate: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

/** Build the whole API. Tests call this with a test database; src/server.ts calls it and starts listening. */
export async function buildApp(config: Config, pool: pg.Pool) {
  const app = Fastify({
    logger: { level: config.logLevel },
    trustProxy: config.trustProxy,
    // Request bodies are small apart from saves, which raise this on their own route.
    bodyLimit: 64 * 1024,
    // Fastify's default quietly drops fields a schema doesn't list; rejecting them makes client mistakes show up straight away.
    ajv: { customOptions: { removeAdditional: false } },
  }).withTypeProvider<TypeBoxTypeProvider>();

  app.decorate('config', config);
  app.decorate('db', pool);

  await app.register(helmet, {
    // The docs page needs its own scripts and styles; everything else is JSON.
    contentSecurityPolicy: { directives: { 'script-src': ["'self'"], 'style-src': ["'self'", 'https:', "'unsafe-inline'"], 'img-src': ["'self'", 'data:', 'validator.swagger.io'] } },
  });
  await app.register(cors, { origin: config.corsOrigins, methods: ['GET', 'PUT', 'POST', 'DELETE'] });
  // Every IP gets 300 requests a minute; the sign-in routes set a much lower limit of their own.
  await app.register(rateLimit, { max: 300, timeWindow: '1 minute' });
  await app.register(jwt, { secret: config.jwtSecret, sign: { expiresIn: config.accessTokenTtl } });

  app.decorate('authenticate', async (req: FastifyRequest, reply: FastifyReply) => {
    try {
      await req.jwtVerify();
    } catch {
      await reply.code(401).send({ statusCode: 401, error: 'Unauthorized', message: 'Sign in first: send a valid access token' });
    }
  });

  await app.register(swagger, {
    openapi: {
      info: { title: 'Deadwater Basin API', version: '0.1.0', description: 'Player accounts, cloud saves and a leaderboard for Deadwater Basin.' },
      components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
      tags: [
        { name: 'auth', description: 'Accounts and sign-in' },
        { name: 'saves', description: 'Cloud save slots (1 to 3)' },
        { name: 'leaderboard', description: 'Finished runs and the best of them' },
        { name: 'health' },
      ],
    },
  });
  await app.register(swaggerUi, { routePrefix: '/docs' });

  await app.register(healthRoutes);
  await app.register(authRoutes, { prefix: '/auth' });
  await app.register(saveRoutes, { prefix: '/saves' });
  await app.register(leaderboardRoutes);

  return app;
}

export type App = Awaited<ReturnType<typeof buildApp>>;
