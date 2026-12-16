import { readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { parse } from 'yaml';

// The routes use one @openapi YAML path block per operation. Read the adjacent
// .ts files in development or their emitted .js files in a production build.
function routePaths() {
  const routes = join(__dirname, 'routes');
  const paths = new Map<string, Record<string, unknown>>();
  for (const file of readdirSync(routes, { encoding: 'utf8', recursive: true }).sort()) {
    if (extname(file) !== extname(__filename)) continue;
    const source = readFileSync(join(routes, file), 'utf8');
    for (const [, block] of source.matchAll(/\/\*\*\s*\*\s*@openapi\s*\r?\n([\s\S]*?)\*\//g)) {
      const docs = parse(block.replace(/^[ \t]*\* ?/gm, '')) as Record<string, Record<string, unknown>>;
      for (const [path, operations] of Object.entries(docs)) {
        paths.set(path, { ...paths.get(path), ...operations });
      }
    }
  }
  return Object.fromEntries(paths);
}

export const swaggerSpec = {
  openapi: '3.0.3',
  info: {
    title: 'TickTock API',
    version: '1.0.0',
    description: 'TickTock 后端 API 文档',
  },
  servers: [{ url: '/api/v1' }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
    schemas: {
      ApiSuccess: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: true },
          data: {},
          meta: { type: 'object' },
        },
      },
      ApiError: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          error: {
            type: 'object',
            properties: {
              code: { type: 'string' },
              message: { type: 'string' },
            },
          },
        },
      },
    },
  },
  paths: routePaths(),
};
