#!/usr/bin/env node
import assert from 'node:assert/strict';
import test from 'node:test';
import { permitsAuditRequest, redactDiagnostic, requestDiagnostic, STAGING_HOST, primaryControlGroups, inspectPortalReadiness, staffRouteReadiness, PORTAL_LOADING, PORTAL_ERRORS } from './portal-audit-safety.mjs';

const base = `https://${STAGING_HOST}`;
const id = 'eeeeeeee-1111-4111-8111-111111111111';
test('staging data reads allowed; business table/storage writes rejected', () => {
  for (const path of ['/rest/v1/merchants', '/auth/v1/user', '/storage/v1/object/public/images/test.png']) {
    for (const method of ['GET', 'HEAD', 'OPTIONS']) assert.equal(permitsAuditRequest(base + path, method), true);
    for (const method of ['POST', 'PATCH', 'DELETE', 'PUT']) assert.equal(permitsAuditRequest(base + path, method), false);
  }
});
test('only password/refresh token grants and logout are allowed', () => {
  for (const grant of ['password', 'refresh_token']) assert.equal(permitsAuditRequest(`${base}/auth/v1/token?grant_type=${grant}`, 'POST'), true);
  for (const grant of ['', 'client_credentials', 'anonymous']) assert.equal(permitsAuditRequest(`${base}/auth/v1/token?grant_type=${grant}`, 'POST'), false);
  assert.equal(permitsAuditRequest(`${base}/auth/v1/logout`, 'POST'), true);
});
test('existing MFA challenge/verify allowed; enrollment and profile writes refused', () => {
  for (const action of ['challenge', 'verify']) assert.equal(permitsAuditRequest(`${base}/auth/v1/factors/${id}/${action}`, 'POST'), true);
  assert.equal(permitsAuditRequest(`${base}/auth/v1/factors`, 'POST'), false);
  assert.equal(permitsAuditRequest(`${base}/auth/v1/factors/${'-'.repeat(36)}/verify`, 'POST'), false);
  assert.equal(permitsAuditRequest(`${base}/auth/v1/user`, 'PUT'), false);
});
test('read RPC allowlist stays exact; payment, delivery, location and KYC writes refused', () => {
  for (const rpc of ['is_staff', 'merchant_dashboard_metrics', 'get_merchant_financial_summary', 'get_financial_rules']) {
    assert.equal(permitsAuditRequest(`${base}/rest/v1/rpc/${rpc}`, 'POST'), true);
  }
  for (const rpc of ['admin_review_kyc', 'create_payment', 'log_location_access', 'admin_assign_delivery', 'is_staff_extra', 'is_staff/extra']) {
    assert.equal(permitsAuditRequest(`${base}/rest/v1/rpc/${rpc}`, 'POST'), false);
  }
});
const courierReadRpcs = ['merchant_find_couriers', 'get_delivery_tracking', 'courier_get_workspace'];
test('the three reviewed courier read RPCs permit staging POST and existing read methods', () => {
  for (const rpc of courierReadRpcs) for (const method of ['POST', 'GET', 'HEAD', 'OPTIONS']) {
    assert.equal(permitsAuditRequest(`${base}/rest/v1/rpc/${rpc}`, method), true, `${rpc} ${method}`);
  }
});
test('courier read POST exceptions require exact RPC names and endpoint paths', () => {
  for (const rpc of courierReadRpcs) {
    for (const name of [`${rpc}_extra`, `${rpc}/extra`, `${rpc}/`, rpc.toUpperCase(), `%${rpc.charCodeAt(0).toString(16)}${rpc.slice(1)}`]) {
      assert.equal(permitsAuditRequest(`${base}/rest/v1/rpc/${name}`, 'POST'), false, name);
    }
    for (const prefix of ['/rpc/', '/rest/v1/', '/rest/v1/rpc-extra/']) {
      assert.equal(permitsAuditRequest(`${base}${prefix}${rpc}`, 'POST'), false, prefix);
    }
  }
  for (const name of ['courier_*', 'courier_unknown_read']) {
    assert.equal(permitsAuditRequest(`${base}/rest/v1/rpc/${name}`, 'POST'), false, name);
  }
});
test('courier read POST exceptions stay on the exact credential-free HTTPS staging origin', () => {
  for (const origin of ['https://adgfjjrcsutmezzlovad.supabase.co', 'https://provider.test', 'http://localhost:8788', `http://${STAGING_HOST}`, `${base}:444`, `https://user:password@${STAGING_HOST}`, `${base}.provider.test`]) {
    for (const rpc of courierReadRpcs) {
      assert.equal(permitsAuditRequest(`${origin}/rest/v1/rpc/${rpc}`, 'POST'), false, `${origin} ${rpc}`);
    }
  }
});
test('courier read allowlisting adds no other write-method exception', () => {
  // GET/HEAD/OPTIONS retain the pre-existing read-transport policy, not a new RPC permission.
  for (const rpc of courierReadRpcs) for (const method of ['PUT', 'PATCH', 'DELETE', 'CONNECT', 'TRACE', 'post']) {
    assert.equal(permitsAuditRequest(`${base}/rest/v1/rpc/${rpc}`, method), false, `${rpc} ${method}`);
  }
});
test('courier review, assignment, tracking and location mutation POSTs remain denied', () => {
  for (const rpc of ['courier_save_profile', 'courier_attach_document', 'courier_submit_kyc', 'admin_review_courier',
    'courier_set_availability', 'merchant_assign_courier', 'admin_assign_delivery', 'courier_update_milestone',
    'delivery_accept', 'delivery_start', 'delivery_end', 'courier_set_tracking', 'courier_record_location', 'courier_cleanup_locations']) {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      assert.equal(permitsAuditRequest(`${base}/rest/v1/rpc/${rpc}`, method), false, `${rpc} ${method}`);
    }
  }
});
test('general audit denies storage signing POSTs including batch and upload signing', () => {
  for (const path of ['/storage/v1/object/sign', '/storage/v1/object/sign/courier-kyc', '/storage/v1/object/sign/courier-kyc/example.pdf', '/storage/v1/object/upload/sign/courier-kyc/example.pdf']) {
    assert.equal(permitsAuditRequest(base + path, 'POST'), false, path);
    assert.equal(permitsAuditRequest(base + path + '?expiresIn=60', 'POST'), false, `${path} with query`);
  }
});
test('other projects, providers, localhost and nonstandard staging ports cannot receive Auth writes', () => {
  for (const host of ['https://adgfjjrcsutmezzlovad.supabase.co', 'https://provider.test', 'http://localhost:8788', `http://${STAGING_HOST}`, `${base}:444`, `https://user:password@${STAGING_HOST}`]) {
    assert.equal(permitsAuditRequest(`${host}/auth/v1/token?grant_type=password`, 'POST'), false);
  }
});
test('malformed and non-HTTP URLs are denied rather than throwing from the interceptor', () => {
  for (const url of ['not a URL', '/relative', 'file:///etc/passwd', 'data:text/plain,example', 'javascript:void(0)']) {
    assert.equal(permitsAuditRequest(url), false);
    assert.equal(permitsAuditRequest(url, 'POST'), false);
  }
});
test('query diagnostics retain selections but redact identity filters', () => {
  const diagnostic = requestDiagnostic(`${base}/rest/v1/merchants?select=merchant_id,lat:latitude&order=created_at.desc&owner_user_id=eq.${id}&email=eq.test%40example.com`);
  assert.equal(diagnostic.query.select, 'merchant_id,lat:latitude');
  assert.equal(diagnostic.query.order, 'created_at.desc');
  assert.equal(diagnostic.query.owner_user_id, '[filter]');
  assert.equal(diagnostic.query.email, '[filter]');
  assert.doesNotMatch(JSON.stringify(diagnostic), /eeeeeeee|test@example/);
});
test('error diagnostics redact tokens, identities and quoted values', () => {
  const redacted = redactDiagnostic(`column orders.delivery_latitude as delivery_lat does not exist; ${id} test@example.com +2348000000000 'private customer value' eyJhbGc.eyJjbGFpbQ.signature`);
  assert.match(redacted, /orders\.delivery_latitude as delivery_lat/);
  assert.doesNotMatch(redacted, /eeeeeeee|test@example|234800|private customer|eyJhbGc/);
});
test('every merchant route has required visible-navigation controls at each breakpoint', () => {
  for (const width of [1366, 390, 320]) for (const route of ['/dashboard','/store','/products','/orders','/finance','/coupons','/referrals','/analytics','/settings']) {
    const groups=primaryControlGroups('merchant',route,width);
    assert.equal(groups[0].selector,width<769?'#menu-toggle':'#desktop-nav a[data-path]');
    assert.ok(groups.every(group=>group.selector && group.minimum>0));
  }
});
test('missing desktop page-header buttons are replaced with actual required page controls', () => {
  for (const [route,selector] of [['/store','#store-form button[type="submit"]'],['/orders','#order-search'],['/settings','#settings-delivery-form button[type="submit"]']]) {
    assert.ok(primaryControlGroups('merchant',route,1366).some(group=>group.selector===selector));
  }
  assert.equal(primaryControlGroups('merchant','/dashboard',1366)[1].minimum,2);
  assert.equal(primaryControlGroups('merchant','/finance',1366).length,1);
});
test('all staff sections require navigation; modules require their own controls', () => {
  for (const width of [1366,390,320]) for (const section of ['overview','sales','customers','merchants','refunds','support','audit','location','risk','delivery','promotions','referrals','roles']) {
    const groups=primaryControlGroups('admin',section,width);
    assert.equal(groups[0].selector,width<901?'[data-adm-toggle-nav]':'.adm-nav [data-adm-nav]');
    assert.ok(groups.every(group=>group.minimum>0));
    if (['location','risk','delivery','promotions','referrals'].includes(section)) assert.ok(groups.some(group=>group.selector.includes('refresh')));
  }
  assert.throws(()=>primaryControlGroups('admin','unknown',1366));
  assert.throws(()=>primaryControlGroups('merchant','/unknown',1366));
  assert.throws(()=>primaryControlGroups('unknown','overview',1366));
});

const spec = {root:'.ref-app',content:'#ref-content',active:'.ref-nav-item[data-id="campaigns"].is-active',loading:PORTAL_LOADING,errors:PORTAL_ERRORS,portalMode:true,minimumLength:11};
function documentDouble({ root=true,content=true,active=true,loading=false,error=false,portal=true,text='Campaign records have loaded',rootText=text }={}) {
  const contentNode={innerText:text};
  const rootNode={innerText:rootText,querySelector:selector=>selector===spec.content && content?contentNode:null};
  return {body:{classList:{contains:()=>portal}},readyState:'complete',
    querySelector:selector=>selector===spec.root?(root?rootNode:null):selector===spec.active?(active?{}:null):null,
    querySelectorAll:selector=>selector===spec.loading && loading?[{}]:selector===spec.errors && error?[{}]:[]};
}
test('readiness requires the intended active section and loaded content, not just a module root', () => {
  assert.equal(inspectPortalReadiness(spec,documentDouble(),'/admin').ready,true);
  for (const state of [{root:false},{content:false},{active:false},{loading:true},{error:true},{portal:false},{text:''},{text:'Loading'},{rootText:'Could not load this section'}]) {
    assert.equal(inspectPortalReadiness(spec,documentDouble(state),'/admin').ready,false,JSON.stringify(state));
  }
});
test('readiness diagnostics retain structural reasons, never page text', () => {
  const diagnostic=inspectPortalReadiness(spec,documentDouble({text:'private customer value',active:false}),'/admin');
  assert.equal(diagnostic.active,false);
  assert.equal(diagnostic.contentLength,22);
  assert.doesNotMatch(JSON.stringify(diagnostic),/private customer value/);
});
test('scope content uses the actual root; an empty rendered shell remains unready', () => {
  const scope={...spec,content:':scope'};
  assert.equal(inspectPortalReadiness(scope,documentDouble(),'/admin').ready,true);
  assert.equal(inspectPortalReadiness(scope,documentDouble({rootText:''}),'/admin').ready,false);
});
test('staff address/history contracts distinguish workspace types and reject stale routes/chrome', () => {
  for (const route of ['/admin','/admin/dashboard','/admin/products/review','/admin/reviews']) {
    const contract=staffRouteReadiness(route);
    assert.equal(contract.path,route);
    assert.equal(contract.portalMode,true);
    assert.ok(contract.loading.includes('.pr-loading'));
    assert.ok(contract.loading.includes('.prv-loading'));
    assert.ok(contract.content!=='.adm-wrap,.pr-app,.prv-app');
  }
  assert.throws(()=>staffRouteReadiness('/discover'));
  assert.equal(inspectPortalReadiness({...spec,path:'/admin/reviews'},documentDouble(),'/admin/products/review').ready,false);
});
