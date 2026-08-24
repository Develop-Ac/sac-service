// metrics.interceptor.ts
import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { InjectMetric } from '@willsoto/nestjs-prometheus';
import { Histogram } from 'prom-client';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { Observable, tap } from 'rxjs';

/**
 * Caminho da rota registrada (ex.: /midias/kanban/:kanbanId).
 *
 * No Express isso vinha de `req.route.path`; no Fastify a informação
 * equivalente está em `routeOptions.url`. O fallback para `req.url` é o
 * último recurso e traz a URL concreta, então só deve acontecer em
 * requisições sem rota casada (404).
 */
function rotaDe(req: FastifyRequest): string {
  return req.routeOptions?.url ?? req.url;
}

@Injectable()
export class MetricsInterceptor implements NestInterceptor {
  constructor(
    @InjectMetric('http_request_duration_seconds')
    private histogram: Histogram<string>,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const req = context.switchToHttp().getRequest<FastifyRequest>();
    const end = this.histogram.startTimer();

    return next.handle().pipe(
      tap({
        next: () => {
          const res = context.switchToHttp().getResponse<FastifyReply>();
          end({
            method: req.method,
            route: rotaDe(req),
            status_code: res.statusCode,
          });
        },
        error: () => {
          end({ method: req.method, route: rotaDe(req), status_code: 500 });
        },
      }),
    );
  }
}