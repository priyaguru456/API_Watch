import { ZodError } from 'zod';
import { ApiError } from '@apiwatch/shared';

const STATUS_TITLES = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Conflict',
  412: 'Precondition Failed',
  422: 'Unprocessable Entity',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  502: 'Bad Gateway',
  503: 'Service Unavailable',
};

const STATUS_TYPES = {
  400: 'https://apiwatch.dev/errors/bad-request',
  401: 'https://apiwatch.dev/errors/unauthorized',
  403: 'https://apiwatch.dev/errors/forbidden',
  404: 'https://apiwatch.dev/errors/not-found',
  409: 'https://apiwatch.dev/errors/conflict',
  412: 'https://apiwatch.dev/errors/precondition-failed',
  422: 'https://apiwatch.dev/errors/unprocessable-entity',
  429: 'https://apiwatch.dev/errors/rate-limit-exceeded',
  500: 'https://apiwatch.dev/errors/internal-error',
  502: 'https://apiwatch.dev/errors/bad-gateway',
  503: 'https://apiwatch.dev/errors/service-unavailable',
};

/**
 * Builds an RFC 7807 Problem Details payload.
 * @param {object} params
 * @returns {object}
 */
export function buildProblemDetails({
  status = 500,
  title,
  detail,
  type,
  instance,
  requestId,
  code,
  errors,
}) {
  return {
    type: type || STATUS_TYPES[status] || 'about:blank',
    title: title || STATUS_TITLES[status] || 'Error',
    status,
    detail: detail || STATUS_TITLES[status] || 'An error occurred',
    ...(instance ? { instance } : {}),
    ...(requestId ? { requestId } : {}),
    ...(code ? { code } : {}),
    ...(errors ? { errors } : {}),
  };
}

/**
 * Express error handler for /v1 Public REST API routes.
 * Emits application/problem+json conforming to RFC 7807.
 */
export function v1ProblemErrorHandler(err, req, res, _next) {
  let status = 500;
  let detail = 'An unexpected internal error occurred.';
  let title;
  let type;
  let errors;
  let code = err.code;

  if (err instanceof ZodError) {
    status = 400;
    title = 'Validation Error';
    detail = 'One or more request fields failed validation.';
    type = 'https://apiwatch.dev/errors/validation-error';
    errors = err.errors.map((e) => ({
      field: e.path.join('.'),
      message: e.message,
    }));
  } else if (err instanceof ApiError) {
    status = err.statusCode;
    detail = err.message;
    if (err.details) errors = err.details;
  } else if (err.name === 'SsrfError' || err.code === 'SSRF_BLOCKED') {
    status = 400;
    title = 'SSRF Protection Blocked URL';
    detail = err.message;
    type = 'https://apiwatch.dev/errors/ssrf-blocked';
  } else if (err.code && typeof err.code === 'string' && err.code.startsWith('P')) {
    if (err.code === 'P2002') {
      status = 409;
      detail = 'A resource with this identifier already exists.';
    } else if (err.code === 'P2025') {
      status = 404;
      detail = 'The requested resource was not found.';
    } else {
      status = 400;
      detail = 'Database operation failed.';
    }
  } else if (err.statusCode && typeof err.statusCode === 'number') {
    status = err.statusCode;
    detail = err.message || detail;
  }

  if (err.retryAfter) {
    res.setHeader('Retry-After', String(err.retryAfter));
  }

  const problem = buildProblemDetails({
    status,
    title,
    detail,
    type,
    instance: req.originalUrl,
    requestId: req.id,
    code,
    errors,
  });

  res.status(status).type('application/problem+json').json(problem);
}
