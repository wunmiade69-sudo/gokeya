// Fail-closed request seatbelt shared by the browser Fetch gate and Node http().
// PURE: no fetch, no clock, no filesystem, no response fabrication. A decision
// only says whether a request may reach the real backend; a harness REFUSAL is
// never backend authorization evidence. Explicit negative probes are forwarded
// so the real server can refuse them, and are labelled as such.
//
// Categories: local asset/route, Auth password/refresh/user/logout, reviewer
// factor preparation + UI MFA, REST/RPC, table reads, KYC Storage, signed link,
// cleanup Storage. Permitted operation families are finite; no blanket GET.

export const LIMITS = Object.freeze({
  jsonBodyBytes: 16 * 1024,
  journeyRequests: 5000,
  cleanupRequests: 100,
  requestDeadlineMs: 25000,
  journeyWallClockMs: 60 * 60 * 1000,
  cleanupWallClockMs: 15 * 60 * 1000,
  gpsSamples: 100,
  signedLinkSeconds: 60,
  fixtureObjects: 3,
  pngBytes: 70,
});

export const BACKGROUND_ROLES = Object.freeze(['customer', 'merchant', 'courier', 'stranger', 'admin', 'anon', 'signed-link', 'cleanup']);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// Strict JSON reader: rejects duplicate/prototype keys, trailing data, control
// characters and oversized UTF-8 bodies. Doubles as the byte/ambiguity guard.
function strictJsonParse(text, maxBytes) {
  if (typeof text !== 'string') throw new Error('body must be text');
  if (Buffer.byteLength(text, 'utf8') > maxBytes) throw new Error('body exceeds cap');
  let i = 0;
  const n = text.length;
  const ws = () => { while (i < n && (text[i] === ' ' || text[i] === '\t' || text[i] === '\n' || text[i] === '\r')) i++; };
  function str() {
    if (text[i] !== '"') throw new Error('expected string');
    i++;
    let out = '';
    while (i < n) {
      const c = text[i++];
      if (c === '"') return out;
      if (c === '\\') {
        const e = text[i++];
        if (e === 'u') {
          const hex = text.slice(i, i + 4);
          if (!/^[0-9a-fA-F]{4}$/.test(hex)) throw new Error('bad unicode escape');
          out += String.fromCharCode(parseInt(hex, 16)); i += 4;
        } else if ('"\\/bfnrt'.includes(e)) out += JSON.parse('"' + '\\' + e + '"');
        else throw new Error('bad escape');
      } else if (c.charCodeAt(0) < 0x20) throw new Error('control character');
      else out += c;
    }
    throw new Error('unterminated string');
  }
  function value() {
    ws();
    if (text[i] === '{') {
      i++; const obj = Object.create(null); const keys = new Set();
      ws();
      if (text[i] === '}') { i++; return obj; }
      for (;;) {
        ws(); const key = str();
        if (FORBIDDEN_KEYS.has(key) || keys.has(key)) throw new Error('forbidden or duplicate key: ' + key);
        keys.add(key); ws();
        if (text[i] !== ':') throw new Error('expected colon');
        i++; obj[key] = value(); ws();
        if (text[i] === ',') { i++; continue; }
        if (text[i] === '}') { i++; return obj; }
        throw new Error('expected comma or brace');
      }
    }
    if (text[i] === '[') {
      i++; const arr = [];
      ws();
      if (text[i] === ']') { i++; return arr; }
      for (;;) {
        arr.push(value()); ws();
        if (text[i] === ',') { i++; continue; }
        if (text[i] === ']') { i++; return arr; }
        throw new Error('expected comma or bracket');
      }
    }
    if (text[i] === '"') return str();
    const rest = text.slice(i);
    const num = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(rest);
    if (num) { i += num[0].length; return Number(num[0]); }
    if (rest.startsWith('true')) { i += 4; return true; }
    if (rest.startsWith('false')) { i += 5; return false; }
    if (rest.startsWith('null')) { i += 4; return null; }
    throw new Error('invalid JSON value');
  }
  const result = value(); ws();
  if (i !== n) throw new Error('trailing JSON content');
  return result;
}

function hasOnly(object, allowed) {
  if (!object || typeof object !== 'object' || Array.isArray(object)) return false;
  return Object.keys(object).every((key) => allowed.includes(key));
}

export function createJourneyPolicy(context) {
  const required = ['site', 'merchant', 'backend', 'ids', 'actors', 'reference'];
  for (const key of required) if (!context[key]) throw new Error('policy context missing: ' + key);
  const { site, merchant, backend, ids, actors, reference } = context;
  const local = new Set([site, merchant]);
  const actorList = Object.values(actors);
  const actorIds = new Set(actorList.map((a) => a.id));
  const knownRoles = new Set(['customer', 'merchant', 'courier', 'stranger', 'admin']);
  const orderIds = new Set([ids.order, ids.cancel_order, ids.race_order].filter(Boolean));
  const suborderIds = new Set([ids.suborder, ids.cancel_suborder, ids.race_suborder].filter(Boolean));
  const assignmentIds = new Set();
  const factorIds = new Set(context.reviewerFactorIds || []);
  const reviewerId = context.reviewerId || actors.admin?.id;
  const counters = { journey: 0, cleanup: 0, gps: 0, signedLink: 0 };
  const pngName = (name) => typeof name === 'string' && /^[0-9a-f-]{36}\.png$/.test(name);
  const pngFor = (courierId, name) => typeof name === 'string' && name.startsWith(courierId + '/')
    && pngName(name.slice(courierId.length + 1));

  // Exact reviewed GET/HEAD local paths. No arbitrary path-prefix permission.
  const localRoutes = new Set(['/', '/index.html', '/courier', '/account', '/orders', '/delivery-track', '/admin/couriers', '/login', '/admin/login', '/merchant/login', '/favicon.ico']);
  const localAsset = (pathname) => /^\/[A-Za-z0-9._/-]+\.(?:js|mjs|css|svg|png|webp|ico|woff2?|json|webmanifest)$/.test(pathname)
    && pathname.split('/').filter(Boolean).length <= 4 && !pathname.includes('..');

  const reads = new Set(['is_staff', 'courier_get_workspace', 'get_delivery_tracking', 'merchant_find_couriers',
    'get_order_payment_status', 'get_customer_wishlist', 'get_available_payment_methods', 'get_financial_rules',
    'search_public_catalog', 'get_public_catalog']);
  const rpcWrites = {
    courier: new Set(['courier_save_profile', 'courier_attach_document', 'courier_submit_kyc', 'courier_set_availability',
      'courier_update_milestone', 'courier_set_tracking', 'courier_record_location']),
    merchant: new Set(['merchant_assign_courier', 'merchant_update_order_status', 'merchant_confirm_delivery_otp', 'merchant_regenerate_delivery_otp']),
    customer: new Set(['customer_get_delivery_otp']),
    admin: new Set(['admin_review_courier', 'admin_assign_delivery', 'admin_override_delivery']),
  };
  const forbiddenRpc = new Set(['delivery_end']);
  // Exact field sets per RPC; a request with any unknown field is refused.
  const rpcFields = {
    is_staff: ['required_role'],
    courier_get_workspace: [],
    get_delivery_tracking: ['p_order_id'],
    merchant_find_couriers: ['p_merchant_id', 'p_query', 'p_nearby_only'],
    get_order_payment_status: ['p_order_id'],
    get_customer_wishlist: [],
    get_available_payment_methods: [],
    get_financial_rules: [],
    search_public_catalog: ['p_limit', 'p_query'],
    get_public_catalog: ['p_limit', 'p_cursor'],
    courier_save_profile: ['p_display_name', 'p_phone_number', 'p_vehicle_type', 'p_service_area', 'p_residential_address'],
    courier_attach_document: ['p_file_path', 'p_identity_type'],
    courier_submit_kyc: [],
    courier_set_availability: ['p_available', 'p_share_area'],
    courier_update_milestone: ['p_assignment_id', 'p_milestone'],
    courier_set_tracking: ['p_assignment_id', 'p_consent'],
    courier_record_location: ['p_assignment_id', 'p_latitude', 'p_longitude', 'p_accuracy', 'p_captured_at'],
    merchant_assign_courier: ['p_order_id', 'p_agent_user_id', 'p_order_merchant_id'],
    merchant_update_order_status: ['p_order_id', 'p_next_status', 'p_reason'],
    merchant_confirm_delivery_otp: ['p_order_id', 'p_otp'],
    merchant_regenerate_delivery_otp: ['p_order_id'],
    customer_get_delivery_otp: ['p_order_id'],
    admin_review_courier: ['p_user_id', 'p_status', 'p_reason'],
    admin_assign_delivery: ['p_order_id', 'p_agent_user_id'],
    admin_override_delivery: ['p_order_id', 'p_reason'],
    delivery_end: ['p_assignment_id'],
  };
  const milestones = new Set(['accepted', 'package_collected', 'on_the_way', 'arriving']);
  const nextStatuses = new Set(['accepted', 'preparing', 'ready_for_delivery', 'out_for_delivery', 'dispatched', 'cancelled']);
  const identityTypes = new Set(['government_id', 'selfie', 'drivers_licence']);
  const tableReads = {
    orders: { columns: ['order_id', 'status', 'total_kobo', 'customer_user_id', 'merchant_id'], eq: ['order_id'] },
    order_merchants: { columns: ['order_merchant_id', 'status', 'commission_kobo', 'merchant_net_kobo', 'delivered_at', 'payout_eligible_at'], eq: ['order_id'] },
    courier_kyc_documents: { columns: ['file_path', 'identity_type', 'courier_user_id'], eq: ['courier_user_id'] },
    courier_profiles: { columns: ['user_id', 'display_name', 'verification_status', 'is_available'], eq: ['user_id'] },
    staff_roles: { columns: ['role', 'created_at'], eq: ['user_id'] },
    user_profiles: { columns: ['user_id', 'username', 'full_name'], eq: ['user_id'] },
  };

  const deny = (reason) => ({ allow: false, reason, forwarded: false });
  const forward = (category, extra = {}) => ({ allow: true, reason: 'reviewed', category, forwarded: true, ...extra });

  function singleQuery(url, allowed) {
    const keys = [...url.searchParams.keys()];
    if (new Set(keys).size !== keys.length) return false;
    return keys.every((k) => allowed.includes(k));
  }

  function badPath(pathname) {
<<<<<<< HEAD
    return /(?:\.\.|\.\.|%2e|%2f|%5c|%00|%252f|\\|\/\/)/i.test(decodeURIComponent(pathname)) || pathname.includes('\\');
=======
    return /(?:\.\.|%2e|%2f|%5c|%00|%252f|\\|\/\/)/i.test(decodeURIComponent(pathname)) || pathname.includes('\\`);
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
  }

  function checkBody(descriptor, allowedFields, raw = false) {
    if (!raw) {
      if (descriptor.bodyText === undefined) return { error: 'missing body' };
      let parsed;
      try { parsed = strictJsonParse(descriptor.bodyText, LIMITS.jsonBodyBytes); }
      catch (error) { return { error: 'body: ' + error.message }; }
      if (!hasOnly(parsed, allowedFields)) return { error: 'unknown or ambiguous body field' };
      return { value: parsed };
    }
    if (typeof descriptor.bodyText === 'string' && Buffer.byteLength(descriptor.bodyText, 'utf8') > LIMITS.jsonBodyBytes) return { error: 'body exceeds cap' };
    return { value: descriptor.bodyText };
  }

  function checkFields(body, fields) {
    for (const [key, value] of Object.entries(body)) {
      if (key === 'p_order_id' || key === 'p_order_merchant_id') {
        if (!(orderIds.has(value) || (key === 'p_order_merchant_id' && suborderIds.has(value)))) return `${key} is not a fixture order`;
      } else if (key === 'p_assignment_id') {
        if (!assignmentIds.has(value)) return 'unregistered assignment';
      } else if (key === 'p_user_id' || key === 'p_agent_user_id') {
        if (value !== ids.courier && !(key === 'p_user_id' && value === reviewerId)) return `${key} is not a fixture actor`;
      } else if (key === 'p_merchant_id') {
        if (value !== ids.store) return 'merchant is not the fixture store';
      } else if (key === 'p_file_path') {
        if (!pngFor(ids.courier, value)) return 'path is not a fixture PNG';
      } else if (key === 'p_otp' || key === 'code') {
        if (!/^\d{6}$/.test(String(value))) return 'code is not six digits';
      } else if (key === 'p_milestone') {
        if (!milestones.has(value)) return 'milestone not permitted through UI';
      } else if (key === 'p_next_status') {
        if (!nextStatuses.has(value)) return 'status not permitted through UI';
      } else if (key === 'p_identity_type' || key === 'identity_type') {
        if (!identityTypes.has(value)) return 'identity type not reviewed';
      } else if (key === 'p_latitude' || key === 'p_longitude') {
        if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > 180) return 'bad coordinate';
      } else if (key === 'p_accuracy') {
        if (typeof value !== 'number' || value < 0 || value > 5000) return 'bad accuracy';
      } else if (key === 'p_captured_at') {
        if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT/.test(value)) return 'bad timestamp';
      } else if (key === 'p_available' || key === 'p_share_area' || key === 'p_nearby_only' || key === 'p_consent') {
        if (typeof value !== 'boolean') return 'flag must be boolean';
      } else if (key === 'challenge_type') {
        if (value !== 'totp') return 'only TOTP challenges are reviewed';
      } else if (key === 'factor_type') {
        if (value !== 'totp') return 'only TOTP factors are reviewed';
      } else if (key === 'grant_type') {
        if (!['password', 'refresh_token'].includes(value)) return 'grant type not reviewed';
      }
    }
    return null;
  }

  function classify(descriptor) {
    const { method, role, source = 'browser' } = descriptor;
    const budget = source === 'cleanup' ? 'cleanup' : 'journey';
    if (budget === 'cleanup' && counters.cleanup >= LIMITS.cleanupRequests) return deny('cleanup request cap exceeded');
    if (budget === 'journey' && counters.journey >= LIMITS.journeyRequests) return deny('journey request cap exceeded');
    if (!['GET', 'HEAD', 'POST', 'DELETE'].includes(method)) return deny('method not allowed');
    if (descriptor.redirect && descriptor.redirect !== 'manual' && descriptor.redirect !== 'error') return deny('redirects not allowed');
    if (role && !knownRoles.has(role) && !['anon', 'signed-link', 'cleanup'].includes(role)) return deny('unknown actor');
    // Inspect the raw path before URL normalisation can erase ../ segments.
<<<<<<< HEAD
    const rawPath = String(descriptor.url).replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').split(/[?#]/)[0];
=======
    const rawPath = String(descriptor.url).replace(/^[a-z][a-z0-9+.-]*:///i, '').split(/[?#]/)[0];
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
    if (/(?:\.\.|%2e|%2f|%5c|%00|%252f|\\|\/\/)/i.test(rawPath)) return deny('path traversal not allowed');
    let url;
    try { url = new URL(String(descriptor.url)); } catch { return deny('unparseable URL'); }
    if (url.hash) return deny('URL fragments not allowed');
    if (url.username || url.password) return deny('URL userinfo not allowed');
    if (badPath(url.pathname)) return deny('path traversal not allowed');
    const path = url.pathname;

    // Local assets/routes: never a blanket GET.
    if (local.has(url.origin)) {
      if (!['GET', 'HEAD'].includes(method)) return deny('local writes not allowed');
      if (!localRoutes.has(path) && !localAsset(path)) return deny('local path not reviewed (no blanket GET)');
      if (path === '/delivery-track') {
        if (!singleQuery(url, ['ref'])) return deny('delivery-track query keys not reviewed');
        if (url.searchParams.has('ref') && url.searchParams.get('ref') !== reference) return deny('delivery-track reference mismatch');
      } else if ([...url.searchParams.keys()].length) return deny('query not reviewed for this local route');
      counters[budget]++;
      return forward('local');
    }
    if (url.origin !== backend) return deny('external origin not allowed');
    if (url.protocol !== 'https:') return deny('backend must be https');

    // Auth password / refresh / user / logout.
    if (path === '/auth/v1/token') {
      if (method !== 'POST') return deny('token endpoint requires POST');
      if (!singleQuery(url, ['grant_type'])) return deny('token query not reviewed');
      const grant = url.searchParams.get('grant_type');
      if (!['password', 'refresh_token'].includes(grant)) return deny('grant type not reviewed');
      const fields = grant === 'password' ? ['email', 'password'] : ['refresh_token'];
      const parsed = checkBody(descriptor, fields);
      if (parsed.error) return deny(parsed.error);
      if (!actorList.some((a) => a.id === (actors[role] || {}).id)) return deny('actor is not a fixture identity');
      if (grant === 'password') {
        const actor = actors[role];
        const matches = actor && parsed.value.email === actor.email && parsed.value.password === actor.password;
        if (!matches && !descriptor.negativeProbe) return deny('password does not match the fixture actor');
        counters[budget]++;
        return forward(descriptor.negativeProbe ? 'negative-auth' : 'auth-password', { expectedRefusal: Boolean(descriptor.negativeProbe) });
      }
      counters[budget]++;
      return forward('auth-refresh');
    }
    if (path === '/auth/v1/user') {
      if (method !== 'GET') return deny('user endpoint requires GET');
      if ([...url.searchParams.keys()].length) return deny('user query not reviewed');
      if (!actorList.some((a) => a.id === (actors[role] || {}).id)) return deny('unknown fixture session');
      counters[budget]++;
      return forward('auth-user');
    }
    if (path === '/auth/v1/logout') {
      if (method !== 'POST') return deny('logout requires POST');
      counters[budget]++;
      return forward('auth-logout');
    }

    // Reviewer-only factor preparation and UI MFA (real Auth operations).
    if (path === '/auth/v1/factors' && method === 'POST') {
      if (role !== 'admin') return deny('MFA factor enrollment is reviewer-only');
      const parsed = checkBody(descriptor, ['factor_type', 'friendly_name']);
      if (parsed.error) return deny(parsed.error);
      if (parsed.value.factor_type !== 'totp') return deny('only TOTP factors are reviewed');
      counters[budget]++;
      return forward('mfa-enroll');
    }
    if (path.startsWith('/auth/v1/factors')) {
      if (role !== 'admin') return deny('MFA factors are reviewer-only');
      const segments = path.split('/').filter(Boolean); // auth v1 factors [id] [challenge|verify]
      const factorId = segments[3];
      if (!factorId || !factorIds.has(factorId)) return deny('factor id is not the reviewed reviewer factor');
      const action = segments[4];
      if ((!action || action === 'challenge') && method === 'POST') {
        const parsed = checkBody(descriptor, ['challenge_type']);
        if (parsed.error) return deny(parsed.error);
        if (parsed.value.challenge_type !== 'totp') return deny('only TOTP challenges are reviewed');
        counters[budget]++;
        return forward('mfa-challenge');
      }
      if (action === 'verify' && method === 'POST') {
        const parsed = checkBody(descriptor, ['challenge_id', 'code']);
        if (parsed.error) return deny(parsed.error);
        if (!/^[0-9a-f-]{36}$/.test(parsed.value.challenge_id)) return deny('challenge id malformed');
        if (!/^\d{6}$/.test(String(parsed.value.code))) return deny('TOTP code malformed');
        counters[budget]++;
        return forward('mfa-verify');
      }
      if (!action && method === 'DELETE') { counters[budget]++; return forward('mfa-unenroll'); }
      return deny('factor operation not reviewed');
    }

    // RPC calls.
    if (path.startsWith('/rest/v1/rpc/')) {
      if (method !== 'POST') return deny('RPC requires POST');
      if ([...url.searchParams.keys()].length) return deny('RPC query not reviewed');
      const name = path.split('/').at(-1);
      const fields = rpcFields[name];
      if (!fields) return deny('RPC not in the reviewed manifest');
      const parsed = checkBody(descriptor, fields);
      if (parsed.error) return deny(parsed.error);
      const fieldError = checkFields(parsed.value, fields);
      if (fieldError) return deny(fieldError);
      const allowed = reads.has(name) || rpcWrites[role]?.has(name);
      const isForbidden = forbiddenRpc.has(name);
      if (!descriptor.negativeProbe && (!allowed || isForbidden)) return deny('RPC not permitted for this actor');
      if (name === 'courier_record_location') {
        if (counters.gps >= LIMITS.gpsSamples) return deny('GPS sample cap exceeded');
        counters.gps++;
      }
      counters[budget]++;
      return forward(descriptor.negativeProbe ? 'negative-rpc' : 'rpc', { rpc: name, expectedRefusal: Boolean(descriptor.negativeProbe) });
    }

    // Exact table reads with strict filters and projections.
    if (path.startsWith('/rest/v1/') && !path.includes('/rpc/')) {
      if (method !== 'GET') return deny('table writes not allowed through this route');
      const table = path.slice('/rest/v1/'.length);
      const rule = tableReads[table];
      if (!rule) return deny('table not in the reviewed manifest');
      const keys = [...url.searchParams.keys()];
      if (new Set(keys).size !== keys.length) return deny('duplicate query key');
      if (!keys.every((k) => k === 'select' || rule.eq.includes(k))) return deny('query key not reviewed');
      const select = url.searchParams.get('select');
      if (!select || select.split(',').some((c) => !rule.columns.includes(c))) return deny('select columns not reviewed');
      for (const key of rule.eq) {
        if (!url.searchParams.has(key)) continue;
        const raw = url.searchParams.get(key);
        if (!raw.startsWith('eq.')) return deny('table filter operator not eq');
        const value = raw.slice(3);
        if (key === 'courier_user_id' || key === 'user_id') {
          if (value !== ids.courier && !(key === 'user_id' && value === reviewerId)) return deny('foreign profile scope');
        } else if (key === 'order_id') {
          if (!orderIds.has(value)) return deny('foreign order scope');
        }
      }
      if (!(rule.eq.some((key) => url.searchParams.has(key)))) return deny('unfiltered table read refused');
      counters[budget]++;
      return forward('table-read', { table });
    }

    // KYC Storage upload / sign / public probe.
    if (path.startsWith('/storage/v1/object/courier-kyc/') && method === 'POST') {
      if (role !== 'courier') return deny('only the fixture courier uploads evidence');
      const name = path.slice('/storage/v1/object/courier-kyc/'.length);
      if (!pngFor(ids.courier, name)) return deny('upload path is not a fixture PNG');
      if (descriptor.headers?.['x-upsert'] !== 'false') return deny('upsert is not allowed');
      if (descriptor.headers?.['content-type'] !== 'image/png') return deny('upload content type not reviewed');
      const parsed = checkBody(descriptor, [], true);
      if (parsed.error) return deny(parsed.error);
      if (!descriptor.pngHash || descriptor.pngHash !== context.pngHash) return deny('upload bytes do not match the known PNG');
      counters[budget]++;
      return forward('kyc-upload', { path: name });
    }
    if (path.startsWith('/storage/v1/object/sign/courier-kyc/') && method === 'POST') {
      if (role !== 'admin') return deny('only the reviewer signs evidence');
      const name = path.slice('/storage/v1/object/sign/courier-kyc/'.length);
      if (!pngFor(ids.courier, name)) return deny('sign path is not a fixture PNG');
      const parsed = checkBody(descriptor, ['expiresIn']);
      if (parsed.error) return deny(parsed.error);
      if (parsed.value.expiresIn !== LIMITS.signedLinkSeconds) return deny('signed link lifetime not reviewed');
      counters[budget]++;
      return forward('kyc-sign', { path: name });
    }
    if (path.startsWith('/storage/v1/object/public/courier-kyc/')) {
      if (!descriptor.negativeProbe) return deny('public download not allowed');
      const name = path.slice('/storage/v1/object/public/courier-kyc/'.length);
      if (!pngFor(ids.courier, name)) return deny('public probe path not reviewed');
      counters[budget]++;
      return forward('negative-public', { expectedRefusal: true });
    }

    // Signed-link download: one token query key, never logged by harness.
    if (source === 'signed-link') {
      if (method !== 'GET') return deny('signed link requires GET');
      if (!path.startsWith('/storage/v1/object/sign/courier-kyc/')) return deny('signed link path not reviewed');
      const name = path.slice('/storage/v1/object/sign/courier-kyc/'.length);
      if (!pngFor(ids.courier, name)) return deny('signed link object not a fixture PNG');
      if (!singleQuery(url, ['token'])) return deny('signed link query keys not reviewed');
      if (!url.searchParams.get('token')) return deny('signed link token missing');
      counters.signedLink++;
      counters[budget]++;
      return forward(descriptor.negativeProbe ? 'negative-signed-link' : 'signed-link', { expectedRefusal: Boolean(descriptor.negativeProbe) });
    }

    // Cleanup Storage list/delete: exact fixture paths only, never bucket-wide.
    if (path === '/storage/v1/object/list/courier-kyc' && method === 'POST') {
      if (role !== 'cleanup' && source !== 'cleanup') return deny('storage listing is cleanup-only');
      const parsed = checkBody(descriptor, ['prefix', 'limit', 'offset']);
      if (parsed.error) return deny(parsed.error);
      if (parsed.value.prefix !== ids.courier + '/' || parsed.value.limit > 100 || parsed.value.offset !== 0) return deny('listing not fixture-scoped');
      counters[budget]++;
      return forward('cleanup-list');
    }
    if (path === '/storage/v1/object/courier-kyc' && method === 'DELETE') {
      if (role !== 'cleanup' && source !== 'cleanup') return deny('storage delete is cleanup-only');
      const parsed = checkBody(descriptor, ['prefixes']);
      if (parsed.error) return deny(parsed.error);
      const prefixes = parsed.value.prefixes;
      if (!Array.isArray(prefixes) || prefixes.length < 1 || prefixes.length > LIMITS.fixtureObjects) return deny('delete set not bounded');
      if (!prefixes.every((p) => pngFor(ids.courier, p))) return deny('delete path not a fixture PNG');
      counters[budget]++;
      return forward('cleanup-delete', { count: prefixes.length });
    }
    return deny('endpoint not in the reviewed manifest');
  }

  return {
    classify,
    noteAssignment(id) {
      if (!/^[0-9a-f-]{36}$/.test(String(id))) throw new Error('assignment id malformed');
      assignmentIds.add(id);
    },
    noteFactor(id) {
      if (!/^[0-9a-f-]{36}$/.test(String(id))) throw new Error('factor id malformed');
      factorIds.add(id);
    },
    snapshot: () => ({ ...counters }),
    limits: LIMITS,
  };
}
