import type { LoggerService, LogLevel } from '@nestjs/common';
import { currentContext } from './context.js';

const SEVERITY: Record<LogLevel, string> = {
  verbose: 'DEBUG',
  debug: 'DEBUG',
  log: 'INFO',
  warn: 'WARNING',
  error: 'ERROR',
  fatal: 'CRITICAL',
};

/**
 * Logger JSON một dòng cho Cloud Logging (trường `severity`, `logging.googleapis.com/trace`),
 * luôn kèm traceId/uid/groupId/eventId từ context. LOG_FORMAT=pretty để đọc dễ ở local.
 */
export class JsonLogger implements LoggerService {
  private readonly pretty = process.env.LOG_FORMAT === 'pretty';

  constructor(
    private readonly service: string,
    private readonly projectId: string,
  ) {}

  log(message: unknown, ...rest: unknown[]) {
    this.write('log', message, rest);
  }
  error(message: unknown, ...rest: unknown[]) {
    this.write('error', message, rest);
  }
  warn(message: unknown, ...rest: unknown[]) {
    this.write('warn', message, rest);
  }
  debug(message: unknown, ...rest: unknown[]) {
    this.write('debug', message, rest);
  }
  verbose(message: unknown, ...rest: unknown[]) {
    this.write('verbose', message, rest);
  }
  fatal(message: unknown, ...rest: unknown[]) {
    this.write('fatal', message, rest);
  }

  private write(level: LogLevel, message: unknown, rest: unknown[]) {
    // Nest truyền context (tên class) ở tham số cuối; với error, tham số trước đó là stack.
    const context = typeof rest.at(-1) === 'string' ? (rest.at(-1) as string) : undefined;
    const stack = level === 'error' && typeof rest[0] === 'string' && rest.length > 1 ? rest[0] : undefined;
    const ctx = currentContext();
    const text = message instanceof Error ? message.message : typeof message === 'string' ? message : JSON.stringify(message);

    if (this.pretty) {
      const tag = [context, ctx?.traceId?.slice(0, 8)].filter(Boolean).join(' ');
      const line = `${new Date().toISOString()} ${SEVERITY[level].padEnd(8)} [${this.service}] ${tag ? `(${tag}) ` : ''}${text}`;
      (level === 'error' || level === 'fatal' ? console.error : console.log)(stack ? `${line}\n${stack}` : line);
      return;
    }

    const entry: Record<string, unknown> = {
      severity: SEVERITY[level],
      message: text,
      service: this.service,
      context,
      ...(ctx?.uid ? { uid: ctx.uid } : {}),
      ...(ctx?.groupId ? { groupId: ctx.groupId } : {}),
      ...(ctx?.eventId ? { eventId: ctx.eventId } : {}),
      ...(ctx?.traceId
        ? { traceId: ctx.traceId, 'logging.googleapis.com/trace': `projects/${this.projectId}/traces/${ctx.traceId}` }
        : {}),
      ...(stack ? { stack } : {}),
      ...(message instanceof Error && message.stack ? { stack: message.stack } : {}),
    };
    process.stdout.write(JSON.stringify(entry) + '\n');
  }
}
