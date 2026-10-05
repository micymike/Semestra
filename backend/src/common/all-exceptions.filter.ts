import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { sanitizePublic } from './safe-error';

const GENERIC_5XX = 'Something went wrong on our side. Please try again.';
const GENERIC_4XX = 'Please check your request and try again.';

/**
 * Global HTTP exception filter — the single boundary every response passes
 * through before reaching a student.
 *
 * - <500 (HttpException): response shape is preserved (controllers rely on
 *   { success, message, error } bodies) but every text field is sanitized —
 *   raw internals (stacks, SQL, Azure/nginx bodies) are replaced with a
 *   friendly generic.
 * - >=500 / unknown errors: body is always the generic message + an
 *   `errorId`; the full error and stack go to the server log under that id,
 *   so support can correlate a student's screenshot to the real failure.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('HTTP');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    const request = ctx.getRequest();
    const errorId = randomUUID().slice(0, 8);

    let status = 500;
    let body: Record<string, unknown> = {
      statusCode: 500,
      message: GENERIC_5XX,
      errorId,
    };

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const raw = exception.getResponse();

      if (status >= 500) {
        // Never expose 5xx details, even ones a controller put in the message.
        body = { statusCode: status, message: GENERIC_5XX, errorId };
        this.logger.error(
          `${request.method} ${request.url} -> ${status} [${errorId}]`,
          exception instanceof Error ? exception.stack : String(raw),
        );
      } else {
        // Preserve the object shape clients depend on, sanitizing text fields.
        if (typeof raw === 'string' || typeof raw === 'number') {
          body = {
            statusCode: status,
            message: sanitizePublic(String(raw)) ?? GENERIC_4XX,
          };
        } else if (raw && typeof raw === 'object') {
          const obj = raw as Record<string, unknown>;
          const out: Record<string, unknown> = { ...obj, statusCode: status };
          for (const key of ['message', 'error', 'detail', 'error_message'] as const) {
            const value = obj[key];
            if (value === undefined) continue;
            if (Array.isArray(value)) {
              const cleaned = value
                .map((item) => sanitizePublic(item))
                .filter((item): item is string => Boolean(item));
              out[key] = cleaned.length ? cleaned : GENERIC_4XX;
            } else {
              out[key] = sanitizePublic(value) ?? GENERIC_4XX;
            }
          }
          if (out.message === undefined) out.message = GENERIC_4XX;
          body = out;
        }
        this.logger.debug(
          `${request.method} ${request.url} -> ${status} [${errorId}] ${String(
            (body as any).message ?? '',
          )}`,
        );
      }
    } else {
      // Unknown error: log everything, tell the client nothing.
      this.logger.error(
        `${request.method} ${request.url} -> 500 [${errorId}]`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    response.status(status).json(body);
  }
}
