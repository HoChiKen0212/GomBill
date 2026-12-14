/**
 * Sinh từ ROUTES + zod schema:
 *  - infra/gateway/openapi.yaml          OpenAPI 3.1 — hợp đồng cho FE (openapi-typescript sinh type từ file này)
 *  - infra/gateway/api-config.yaml       Swagger 2.0 cho Cloud API Gateway (x-google-backend theo service)
 *
 * Chạy: pnpm gen:openapi (ở gốc repo). Không sửa tay 2 file kết quả.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stringify } from 'yaml';
import { z } from 'zod';
import * as C from '../src/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(here, '../../../infra/gateway');

type JsonSchema = Record<string, unknown>;

// Tên component = tên export trong contracts
const names = new Map<z.ZodType, string>();
for (const [name, value] of Object.entries(C)) {
  if (value instanceof z.ZodType && !names.has(value)) names.set(value, name);
}

const components: Record<string, JsonSchema> = {};

function toSchema(schema: z.ZodType, io: 'input' | 'output'): JsonSchema {
  const js = z.toJSONSchema(schema, { io, unrepresentable: 'any' }) as JsonSchema;
  delete js.$schema;
  return js;
}

const firstUse = new Map<string, 'input' | 'output'>();

/** Đặt schema vào components; nếu một schema vừa là request vừa là response mà JSON khác nhau thì tách 2 component. */
function ref(schema: z.ZodType, io: 'input' | 'output'): JsonSchema {
  const base = names.get(schema);
  if (!base) return toSchema(schema, io);
  let name = base;
  const prev = firstUse.get(base);
  if (prev === undefined) {
    firstUse.set(base, io);
    components[base] = toSchema(schema, io);
  } else if (prev !== io) {
    const js = toSchema(schema, io);
    if (JSON.stringify(js) !== JSON.stringify(components[base])) {
      name = `${base}${io === 'input' ? 'Input' : 'Output'}`;
      components[name] ??= js;
    }
  }
  return { $ref: `#/components/schemas/${name}` };
}

const pathParams = (path: string) => [...path.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]!);

const paths: Record<string, Record<string, unknown>> = {};
components.ProblemDetails = toSchema(C.ProblemDetails, 'output');

for (const r of C.ROUTES) {
  const parameters: unknown[] = pathParams(r.path).map((name) => ({
    name,
    in: 'path',
    required: true,
    schema: { type: 'string' },
  }));

  if (r.query instanceof z.ZodObject) {
    const shape = r.query.shape as Record<string, z.ZodType>;
    for (const [name, prop] of Object.entries(shape)) {
      parameters.push({
        name,
        in: 'query',
        required: !prop.safeParse(undefined).success,
        schema: toSchema(prop, 'input'),
      });
    }
  }
  if (r.idempotencyKey) {
    parameters.push({
      name: 'Idempotency-Key',
      in: 'header',
      required: false,
      description: 'UUID sinh một lần mỗi lần người dùng bấm; dùng lại khi tự thử lại.',
      schema: { type: 'string', format: 'uuid' },
    });
  }
  if (r.ifMatch) {
    parameters.push({
      name: 'If-Match',
      in: 'header',
      required: true,
      description: 'Version hiện tại của tài nguyên, dạng "3".',
      schema: { type: 'string' },
    });
  }

  const success: Record<string, unknown> =
    r.status === 204 || !r.response
      ? { description: 'Thành công' }
      : { description: 'Thành công', content: { 'application/json': { schema: ref(r.response, 'output') } } };

  paths[r.path] ??= {};
  paths[r.path]![r.method] = {
    operationId: r.operationId,
    summary: r.summary,
    tags: [r.service],
    'x-service': `${r.service}-service`,
    parameters,
    ...(r.body ? { requestBody: { required: true, content: { 'application/json': { schema: ref(r.body, 'input') } } } } : {}),
    responses: {
      [String(r.status)]: success,
      default: {
        description: 'Lỗi (RFC 9457) — xem bảng mã lỗi trong docs/03',
        content: { 'application/problem+json': { schema: { $ref: '#/components/schemas/ProblemDetails' } } },
      },
    },
  };
}

const openapi = {
  openapi: '3.1.0',
  info: {
    title: 'GomBill API',
    version: '1.0.0',
    description:
      'SINH TỰ ĐỘNG từ backend/packages/contracts — không sửa tay. Mã lỗi: ' + Object.keys(C.ERROR_CODES).join(', '),
  },
  servers: [{ url: 'https://api.gombill.app' }, { url: 'http://localhost:3000', description: 'dev-gateway local' }],
  security: [{ firebase: [] }],
  paths,
  components: {
    securitySchemes: { firebase: { type: 'http', scheme: 'bearer', bearerFormat: 'Firebase ID token' } },
    schemas: components,
  },
};

// ----- Swagger 2.0 cho Cloud API Gateway -----
const gatewayPaths: Record<string, Record<string, unknown>> = {};
for (const r of C.ROUTES) {
  gatewayPaths[r.path] ??= {};
  gatewayPaths[r.path]![r.method] = {
    operationId: r.operationId,
    parameters: pathParams(r.path).map((name) => ({ name, in: 'path', required: true, type: 'string' })),
    'x-google-backend': {
      address: `\${${r.service}_url}`,
      path_translation: 'APPEND_PATH_TO_ADDRESS',
      jwt_audience: `\${${r.service}_url}`,
      deadline: 30,
    },
    security: [{ firebase: [] }],
    responses: { [String(r.status)]: { description: 'OK' } },
  };
}

const gateway = {
  swagger: '2.0',
  info: { title: 'gombill-gateway', version: '1.0.0', description: 'SINH TỰ ĐỘNG — biến ${...} được Terraform templatefile() thay thế.' },
  schemes: ['https'],
  produces: ['application/json'],
  securityDefinitions: {
    firebase: {
      authorizationUrl: '',
      flow: 'implicit',
      type: 'oauth2',
      'x-google-issuer': 'https://securetoken.google.com/${project_id}',
      'x-google-jwks_uri': 'https://www.googleapis.com/service_accounts/v1/metadata/x509/securetoken@system.gserviceaccount.com',
      'x-google-audiences': '${project_id}',
    },
  },
  paths: gatewayPaths,
};

mkdirSync(outDir, { recursive: true });
const header = '# SINH TỰ ĐỘNG bởi backend/packages/contracts/scripts/gen-openapi.ts — KHÔNG SỬA TAY\n';
writeFileSync(resolve(outDir, 'openapi.yaml'), header + stringify(openapi, { lineWidth: 0 }));
writeFileSync(resolve(outDir, 'api-config.yaml'), header + stringify(gateway, { lineWidth: 0 }));
console.log(`Đã sinh ${C.ROUTES.length} route → ${outDir}`);
