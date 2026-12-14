// =============================================================================
// Utilitaires - Gestion des erreurs
// =============================================================================

import { STATUS_CODES } from 'node:http';
import { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';

// =============================================================================
// CUSTOM ERROR CLASS
// =============================================================================

export class ApiError extends Error {
  public statusCode: number;
  public code: string;
  public details?: unknown;

  constructor(statusCode: number, message: string, code?: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.code = code || this.getDefaultCode(statusCode);
    this.details = details;
    this.name = 'ApiError';

    // Capture stack trace
    Error.captureStackTrace(this, this.constructor);
  }

  private getDefaultCode(statusCode: number): string {
    const codes: Record<number, string> = {
      400: 'BAD_REQUEST',
      401: 'UNAUTHORIZED',
      403: 'FORBIDDEN',
      404: 'NOT_FOUND',
      409: 'CONFLICT',
      422: 'UNPROCESSABLE_ENTITY',
      429: 'TOO_MANY_REQUESTS',
      500: 'INTERNAL_ERROR',
    };
    return codes[statusCode] || 'ERROR';
  }
}

// =============================================================================
// ERROR RESPONSES
// =============================================================================

export function notFound(message = 'Ressource non trouvée'): ApiError {
  return new ApiError(404, message, 'NOT_FOUND');
}

export function badRequest(message: string, details?: unknown): ApiError {
  return new ApiError(400, message, 'BAD_REQUEST', details);
}

export function unauthorized(message = 'Non authentifié'): ApiError {
  return new ApiError(401, message, 'UNAUTHORIZED');
}

export function forbidden(message = 'Accès interdit'): ApiError {
  return new ApiError(403, message, 'FORBIDDEN');
}

export function conflict(message: string): ApiError {
  return new ApiError(409, message, 'CONFLICT');
}

export function tooManyRequests(message = 'Trop de requêtes'): ApiError {
  return new ApiError(429, message, 'TOO_MANY_REQUESTS');
}

export function internalError(message = 'Erreur interne du serveur'): ApiError {
  return new ApiError(500, message, 'INTERNAL_ERROR');
}

// =============================================================================
// ERROR HANDLER
// =============================================================================

// Champs internes de Fastify qui ne doivent pas sortir dans la réponse.
const FASTIFY_INTERNAL_FIELDS = new Set(['validation', 'validationContext']);

interface ErrorResponse {
  status: number;
  body: Record<string, unknown>;
}

// Format commun à toutes les erreurs : statusCode, code, error (libellé HTTP),
// message, et details quand il existe. C'est celui du gestionnaire par défaut de Fastify,
// que les réutilisateurs connaissent déjà.
function buildErrorResponse(
  error: FastifyError | ApiError | ZodError | Error
): ErrorResponse {
  // Zod validation errors (validation faite dans le contrôleur)
  if (error instanceof ZodError) {
    return {
      status: 400,
      body: {
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        error: STATUS_CODES[400],
        message: 'Les données fournies sont invalides',
        details: error.errors.map((e) => ({
          path: e.path.join('.'),
          message: e.message,
        })),
      },
    };
  }

  // Custom API errors
  if (error instanceof ApiError) {
    const body: Record<string, unknown> = {
      statusCode: error.statusCode,
      code: error.code,
      error: STATUS_CODES[error.statusCode] || error.name,
      message: error.message,
    };
    if (error.details) {
      body.details = error.details;
    }
    return { status: error.statusCode, body };
  }

  // Erreurs Fastify (validation du schéma, rate-limit, etc.) : leurs champs en plus
  // (par exemple retryAfter du rate-limit) passent tels quels.
  if ('statusCode' in error && error.statusCode) {
    const extras = Object.fromEntries(
      Object.entries(error).filter(
        ([key]) =>
          !['statusCode', 'code', 'error', 'message', 'name', 'stack'].includes(key) &&
          !FASTIFY_INTERNAL_FIELDS.has(key)
      )
    );
    return {
      status: error.statusCode,
      body: {
        ...extras,
        statusCode: error.statusCode,
        code: error.code || 'ERROR',
        error: STATUS_CODES[error.statusCode] || error.name || 'Error',
        message: error.message,
      },
    };
  }

  // Prisma errors
  if (error.name === 'PrismaClientKnownRequestError') {
    const prismaError = error as { code?: string };

    if (prismaError.code === 'P2002') {
      return {
        status: 409,
        body: {
          statusCode: 409,
          code: 'DUPLICATE_ENTRY',
          error: STATUS_CODES[409],
          message: 'Une entrée avec ces données existe déjà',
        },
      };
    }

    if (prismaError.code === 'P2025') {
      return {
        status: 404,
        body: {
          statusCode: 404,
          code: 'NOT_FOUND',
          error: STATUS_CODES[404],
          message: 'Ressource non trouvée',
        },
      };
    }
  }

  // Unknown errors
  const isProduction = process.env.NODE_ENV === 'production';

  return {
    status: 500,
    body: {
      statusCode: 500,
      code: 'INTERNAL_ERROR',
      error: STATUS_CODES[500],
      message: isProduction ? 'Une erreur est survenue' : error.message,
      ...(!isProduction && { stack: error.stack }),
    },
  };
}

export function errorHandler(
  error: FastifyError | ApiError | ZodError | Error,
  request: FastifyRequest,
  reply: FastifyReply
) {
  const { status, body } = buildErrorResponse(error);

  // 4xx : erreur du client (requête invalide, 404 de robot...) en info ; 5xx en error.
  if (status >= 500) {
    request.log.error({ err: error }, 'Error occurred');
  } else {
    request.log.info({ err: error, statusCode: status }, 'Client error');
  }

  return reply.status(status).send(body);
}

// =============================================================================
// TYPE GUARDS
// =============================================================================

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}
