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
  'POST /admin/seed-administrative-synthetic',
]);
const reviewedMethods = new Set(['whoAmI', 'courses.list', 'courses.org', 'soldiers.list', 'soldiers.card', 'soldiers.create', 'soldiers.update']);
export function administrativeEndpointAllowed(method, pathname) {
  return (method === 'POST' && pathname === '/api') || identityEndpoints.has(method + ' ' + pathname);
}
export function administrativeMethodAllowed(method) {
  return typeof method === 'string' && reviewedMethods.has(method);
}

const scalar = v => typeof v === 'string';
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const only = (v, allowed) => object(v) && Object.keys(v).every(k => allowed.includes(k));
const allStrings = v => Object.values(v).every(scalar);
const personFields = ['full_name', 'personal_number', 'gender', 'enlistment_date'];
export function administrativeArgumentsAllowed(method, a) {
  if (!administrativeMethodAllowed(method) || !object(a)) return false;
  if (method === 'whoAmI' || method === 'courses.list') return only(a, []);
  if (method === 'courses.org') return only(a, ['courseId']) && scalar(a.courseId);
  if (method === 'soldiers.card') return only(a, ['id']) && scalar(a.id);
  if (method === 'soldiers.list') {
    const opts = a.opts === undefined ? {} : a.opts;
    return only(a, ['courseId','opts']) && scalar(a.courseId) &&
      only(opts, ['q','departmentId','teamId','active','includeCancelled']) &&
      Object.entries(opts).every(([k,v]) => ['active','includeCancelled'].includes(k) ? typeof v === 'boolean' : scalar(v));
  }
  if (a.idem_ !== undefined && !scalar(a.idem_)) return false;
  if (method === 'soldiers.create') return only(a, ['courseId','data','idem_']) && scalar(a.courseId) &&
    only(a.data, personFields.concat(['department_id','team_id'])) && allStrings(a.data);
  if (method === 'soldiers.update') return only(a, ['id','patch','expected_updated_at','reason','idem_']) &&
    scalar(a.id) && scalar(a.expected_updated_at) && scalar(a.reason) &&
    only(a.patch,personFields) && allStrings(a.patch);
  return false;
}
