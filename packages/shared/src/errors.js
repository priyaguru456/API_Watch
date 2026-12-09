export class ApiError extends Error {
  /**
   * @param {number} statusCode
   * @param {string} message
   * @param {unknown} [details]
   * @param {boolean} [isOperational]
   */
  constructor(statusCode, message, details = null, isOperational = true) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.details = details;
    this.isOperational = isOperational;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class BadRequestError extends ApiError {
  constructor(message = 'Bad Request', details = null) {
    super(400, message, details);
  }
}

export class UnauthorizedError extends ApiError {
  constructor(message = 'Unauthorized', details = null) {
    super(401, message, details);
  }
}

export class ForbiddenError extends ApiError {
  constructor(message = 'Forbidden', details = null) {
    super(403, message, details);
  }
}

export class NotFoundError extends ApiError {
  constructor(message = 'Resource Not Found', details = null) {
    super(404, message, details);
  }
}

export class ConflictError extends ApiError {
  constructor(message = 'Conflict', details = null) {
    super(409, message, details);
  }
}

export class ValidationError extends ApiError {
  constructor(message = 'Validation Error', details = null) {
    super(400, message, details);
  }
}

export class InternalServerError extends ApiError {
  constructor(message = 'Internal Server Error', details = null) {
    super(500, message, details, false);
  }
}

export class PlanLimitError extends ApiError {
  constructor(message = 'Plan limit exceeded', details = null, code = 'PLAN_LIMIT_EXCEEDED') {
    super(403, message, details);
    this.code = code;
  }
}

export class QuotaExceededError extends ApiError {
  constructor(message = 'Organization quota exceeded', details = null) {
    super(429, message, details);
    this.code = 'QUOTA_EXCEEDED';
  }
}

export class OrgSuspendedError extends ApiError {
  constructor(message = 'Organization is suspended', details = null) {
    super(403, message, details);
    this.code = 'ORG_SUSPENDED';
  }
}

export class FeatureDisabledError extends ApiError {
  constructor(message = 'Feature is not enabled for this organization', details = null) {
    super(403, message, details);
    this.code = 'FEATURE_NOT_AVAILABLE';
  }
}

export class ServiceUnavailableError extends ApiError {
  constructor(message = 'Service Unavailable', details = null) {
    super(503, message, details, true);
  }
}

export class DomainNotVerifiedError extends ApiError {
  constructor(
    message = 'Service domain ownership has not been verified for this organization',
    details = null
  ) {
    super(403, message, details);
    this.code = 'DOMAIN_NOT_VERIFIED';
  }
}

export class ProbeAuthError extends ApiError {
  constructor(message = 'Invalid, expired, or missing probe authentication token', details = null) {
    super(401, message, details);
    this.code = 'PROBE_AUTH_FAILED';
  }
}

export class QuorumNotMetError extends ApiError {
  constructor(
    message = 'Quorum threshold not met across configured probe regions',
    details = null
  ) {
    super(422, message, details);
    this.code = 'QUORUM_NOT_MET';
  }
}

export class RateLimitError extends ApiError {
  constructor(message = 'Rate limit exceeded. Please slow down.', details = null) {
    super(429, message, details);
    this.code = 'RATE_LIMIT_EXCEEDED';
  }
}

export class WorkflowExecutionError extends ApiError {
  constructor(message = 'Workflow execution failed', details = null) {
    super(422, message, details);
    this.code = 'WORKFLOW_EXECUTION_FAILED';
  }
}
