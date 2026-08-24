// src/common/middlewares/app-token.middleware.ts
import { Injectable, NestMiddleware } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';

const APP_TOKEN = process.env.APP_TOKEN || '';

/**
 * ATENÇÃO: esta classe não está registrada em nenhum módulo (não há
 * `configure(consumer: MiddlewareConsumer)` no projeto), portanto hoje ela
 * não executa em nenhuma requisição. A tipagem foi migrada para o Fastify
 * apenas para o projeto compilar sem `@types/express`.
 *
 * Se um dia for ativada, registre-a como Guard (`APP_GUARD`) e não como
 * middleware: sob o Fastify, middlewares do Nest recebem os objetos crus do
 * Node (`IncomingMessage`/`ServerResponse`), que não expõem `query`, `body`
 * nem `path` — justamente o que a regra abaixo usa.
 */
@Injectable()
export class AppTokenMiddleware implements NestMiddleware {
  use(req: FastifyRequest, res: FastifyReply, next: () => void) {
    if (req.method === 'OPTIONS') return res.status(204).send();

    // whitelist do Swagger
    const path = req.url?.split('?')[0] || '';
    if (
      path.startsWith('/docs') ||     // UI e assets
      path.startsWith('/docs-json') ||// JSON
      path.startsWith('/health')      // healthcheck, se tiver
    ) {
      return next();
    }

    const body = req.body as Record<string, unknown> | undefined;
    const query = req.query as Record<string, unknown> | undefined;
    const tokenFromBody = (body && (body.token as string)) || '';
    const tokenFromQuery = (query?.token as string) || '';
    const token = tokenFromBody || tokenFromQuery;

    if (!token) {
      return res.status(401).send({ error: 'TOKEN_MISSING', message: 'Token é obrigatório.' });
    }
    if (token !== APP_TOKEN) {
      return res.status(403).send({ error: 'TOKEN_INVALID', message: 'Token inválido.' });
    }

    if (body && 'token' in body) delete body.token;
    next();
  }
}
