// Administrative TEST candidate: fail closed until a route and its complete
// request/response have been reviewed for the narrowed administrative scope.
// This gate only RESTRICTS existing authorization; it never grants access.
const identityEndpoints = new Set([
  'GET /auth/status', 'GET /auth/me',
  'POST /auth/bootstrap', 'POST /auth/recover', 'POST /auth/register',
  'POST /auth/enroll/start', 'POST /auth/enroll/confirm',
  'POST /auth/login', 'POST /auth/logout',
  'GET /admin/pending', 'GET /admin/users',
  'POST /admin/approve', 'POST /admin/set-scope', 'POST /admin/reset',
  'POST /admin/reject', 'POST /admin/revoke', 'POST /admin/set-active',
]);
const reviewedMethods = new Set(['whoAmI', 'courses.list', 'courses.org']);
export function administrativeEndpointAllowed(method, pathname) {
  return (method === 'POST' && pathname === '/api') || identityEndpoints.has(method + ' ' + pathname);
}
export function administrativeMethodAllowed(method) {
  return typeof method === 'string' && reviewedMethods.has(method);
}
