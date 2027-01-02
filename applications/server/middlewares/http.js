export function localAccess(req, res, next) {
  res.set('Cache-Control', 'no-store');
  const origin = req.get('origin');
  if (!['localhost', '127.0.0.1'].includes(req.hostname) ||
      (origin && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))) {
    return res.sendStatus(403);
  }
  next();
}

export function handleError(err, req, res, next) {
  if (res.headersSent) return next(err);
  const code = err.original?.code || err.code;
  const status = err.status || (code?.startsWith('23') ? 422 : 503);
  if (status >= 500) console.error('Request failed', code || err.type || err.name);
  res.status(status).json({
    ok: false,
    error: status === 503 ? 'Database unavailable.' : err.status === 409 ? err.message : 'Request rejected.',
  });
}
