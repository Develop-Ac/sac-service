// src/main.ts
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module';
import fastifyHelmet from '@fastify/helmet';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
// (opcional, mas recomendado quando usa cookies/autenticação)
import fastifyCookie from '@fastify/cookie';
import fastifyMultipart from '@fastify/multipart';

const BODY_LIMIT_BYTES = 25 * 1024 * 1024; // 25mb
const MAX_UPLOAD_MB = Number(process.env.S3_MAX_UPLOAD_MB || 100);

function parseOrigins(env?: string): (string | RegExp)[] {
  if (!env) return [];
  return env
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
    .map(s => {
      // Permite regex usando prefixo "regex:"
      if (s.startsWith('regex:')) {
        const pattern = s.slice(6);
        return new RegExp(pattern);
      }
      return s;
    });
}

function isAllowedOrigin(origin: string | undefined, allowed: (string | RegExp)[]) {
  if (!origin) return true; // requests server-to-server, curl, etc.
  if (allowed.length === 0) return true; // se não configurou nada, libera
  for (const rule of allowed) {
    if (rule instanceof RegExp && rule.test(origin)) return true;
    if (typeof rule === 'string' && rule === origin) return true;
  }
  return false;
}

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    // bodyLimit substitui o bodyParser.json/urlencoded({ limit: '25mb' })
    new FastifyAdapter({ bodyLimit: BODY_LIMIT_BYTES }),
    { bufferLogs: true },
  );

  // Se estiver atrás de proxy reverso (Nginx/Traefik) e usar cookies Secure, habilite:
  // new FastifyAdapter({ bodyLimit: BODY_LIMIT_BYTES, trustProxy: 1 })

  await app.register(fastifyCookie);

  await app.register(fastifyHelmet, {
    contentSecurityPolicy: false,     // necessário para swagger-ui
    crossOriginEmbedderPolicy: false, // evita bloqueio de assets
  });

  // Uploads multipart em memória: o buffer vai direto pro MinIO, sem passar por disco.
  await app.register(fastifyMultipart, {
    limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024 },
    throwFileSizeLimit: true,
  });

  const fastify = app.getHttpAdapter().getInstance();

  // Basic Auth do Swagger (/docs e /docs-json, incluindo assets).
  fastify.addHook('onRequest', async (req, reply) => {
    const url = req.url ?? '';
    if (!url.startsWith('/docs')) return;

    const authHeader = req.headers.authorization;

    const user = 'admin';
    const password = 'Ac@2025acesso';

    if (!authHeader || !authHeader.startsWith('Basic ')) {
      reply.header('WWW-Authenticate', 'Basic realm="Swagger"');
      await reply.status(401).send('Autenticação necessária');
      return reply;
    }

    const base64Credentials = authHeader.split(' ')[1];
    const credentials = Buffer.from(base64Credentials, 'base64').toString('utf8');

    const [inputUser, inputPassword] = credentials.split(':');

    if (inputUser !== user || inputPassword !== password) {
      reply.header('WWW-Authenticate', 'Basic realm="Swagger"');
      await reply.status(401).send('Usuário ou senha inválidos');
      return reply;
    }
  });

  const allowedOrigins = parseOrigins(process.env.CORS_ORIGIN);
  // Ex.: CORS_ORIGIN="http://intranet.acacessorios.local,http://localhost:3000"
  // ou   CORS_ORIGIN="regex:^https?://(localhost:\d+|.*\.acacessorios\.local)$"

  app.enableCors({
    origin: (origin, callback) => {
      const ok = isAllowedOrigin(origin, allowedOrigins);
      callback(null, ok);
    },
    credentials: true, // necessário se usar cookies/autenticação
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Requested-With',
      'Accept',
      'Origin',
      'Cache-Control',
      'Pragma',
      'x-user-id',
    ],
    exposedHeaders: ['Content-Disposition'],
    maxAge: 86400, // cache do preflight por 1 dia
  });

  // Garante Vary: Origin (útil se usar origin dinâmico/função).
  // Só define quando o @fastify/cors ainda não tiver definido, para não duplicar.
  fastify.addHook('onSend', async (_req, reply) => {
    if (!reply.getHeader('Vary')) {
      reply.header('Vary', 'Origin');
    }
  });

  // (opcional) prefixo global
  // app.setGlobalPrefix('api');

  // === Swagger only if enabled ===
  if (process.env.SWAGGER_ENABLED === 'true') {
    const config = new DocumentBuilder()
      .setTitle('Intranet AC Acessórios - Compras API')
          .setDescription(`
          API do microserviço de Compras da intranet AC Acessórios.

          ## Funcionalidades:
          - **Cotações**: Gerenciamento de solicitações e respostas de cotação
          - **Pedidos**: Criação e acompanhamento de pedidos de compra
          - **Fornecedores**: Cadastro e consulta de fornecedores
          - **Kanban**: Visualização e gerenciamento do fluxo de compras em formato Kanban

          ## Autenticação:
          A API utiliza tokens de acesso que podem ser enviados via query parameter \`token\` ou header \`Authorization: Bearer <token>\`.
      `)
      .setVersion('2.0.0')
      .setContact('AC Acessórios - TI', 'https://acacessorios.com.br', 'ti@acacessorios.com.br')
      .setLicense('Proprietário', '')
      .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Token JWT para autenticação',
      },
      'jwt',
      )
      .addApiKey(
      {
        type: 'apiKey',
        name: 'token',
        in: 'query',
        description: 'TOKEN de acesso da aplicação enviado via query parameter',
      },
      'appToken',
      )
      .addServer(process.env.PUBLIC_URL ?? 'http://localhost:8000', 'Servidor de Desenvolvimento')
      .addServer('http://sac-service.acacessorios.local', 'Servidor de Produção')
      .build();

    const document = SwaggerModule.createDocument(app, config, {
      operationIdFactory: (controllerKey: string, methodKey: string) => methodKey,
      deepScanRoutes: true,
    });

    SwaggerModule.setup('docs', app, document, {
      swaggerOptions: {
        persistAuthorization: true,
        displayRequestDuration: true,
        docExpansion: 'none',
        filter: true,
        showRequestHeaders: true,
        tryItOutEnabled: true,
      },
      customSiteTitle: 'Intranet AC Acessórios — API Documentation',
      customfavIcon: '/favicon.ico',
      customJs: [
        'https://unpkg.com/swagger-ui-themes@3.0.1/themes/3.x/theme-material.css',
      ],
      customCssUrl: [
        'https://unpkg.com/swagger-ui-themes@3.0.1/themes/3.x/theme-material.css',
      ],
    });
    // UI: /docs • JSON: /docs-json
  }

  const port = parseInt(process.env.PORT || '8000', 10);
  await app.listen(port, '0.0.0.0');
  console.log(`API listening on http://localhost:${port}`);
  if (process.env.SWAGGER_ENABLED === 'true') {
    console.log(`Swagger em http://localhost:${port}/docs`);
  }
}
bootstrap();
