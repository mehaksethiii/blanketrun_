'use strict';
const mongoose = require('mongoose');
const ApiError = require('../utils/ApiError');
const codes = require('../utils/codes');
const { isTransientConflict } = require('../utils/transaction');
const logger = require('../../lib/logger');

function notFound(req, res, next) {
  next(new ApiError(404, codes.ROUTE_NOT_FOUND, `Route ${req.method} ${req.originalUrl} not found`));
}

/** Converts known error types into the common error response format. */
function toApiError(err) {
  if (err instanceof ApiError) return err;
  if (err.type === 'entity.parse.failed') return new ApiError(400, codes.INVALID_JSON, 'Malformed JSON body');
  if (err.type === 'entity.too.large') return new ApiError(413, codes.PAYLOAD_TOO_LARGE, 'Request body too large');
  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((e) => ({ path: e.path, message: e.message }));
    return new ApiError(400, codes.VALIDATION_ERROR, 'Validation failed', details);
  }
  if (err instanceof mongoose.Error.CastError) return new ApiError(400, codes.INVALID_ID, `Invalid value for ${err.path}`);
  if (err.code === 11000) {
    return new ApiError(409, codes.CONFLICT, 'A record with this value already exists', { fields: Object.keys(err.keyValue || {}) });
  }
  if (isTransientConflict(err)) {
    return new ApiError(409, codes.CONCURRENT_MODIFICATION, 'Another request changed this data at the same time. Refresh and try again.');
  }
  return null;
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const known = toApiError(err);
  if (!known) {
    // Unknown error: structured log + SNS alert, return generic message.
    logger.error({ msg: 'unhandled_error', method: req.method, url: req.originalUrl, error: err.message, stack: err.stack?.split('\n')[1]?.trim() });
    return res.status(500).json({
      success: false,
      error: { code: codes.INTERNAL_ERROR, message: 'Something went wrong. Please try again.' },
    });
  }
  // Log 5xx ApiErrors as warnings so they're visible but don't trigger alerts.
  if (known.status >= 500) {
    logger.warn({ msg: 'api_error_5xx', status: known.status, code: known.code, method: req.method, url: req.originalUrl });
  }
  const body = { success: false, error: { code: known.code, message: known.message } };
  if (known.details !== undefined) body.error.details = known.details;
  return res.status(known.status).json(body);
}

module.exports = { errorHandler, notFound };
