import { AGENT_IDS, CLARIFICATION_MESSAGES, LIMITS, PROVIDER_INSTRUCTIONS, PUBLIC_MESSAGES, REASON_CODES } from './contracts.ts'
import type { CandidateSetV1, CatalogueCandidateV1, CostEvidenceV1, DisplayProductV1, FallbackCode, ModelCandidateV1,
  ProvenanceV1, ProviderInputV1, ProviderOutputV1, PublicCode, PublicResultV1, ReasonCode, SalesRequestV1,
  AgentId, AuditEvidenceV1, CatalogueReadRequestV1, CatalogueReadResultV1, EnvironmentId,
  NoopApprovalReceiptV1, ReplayReceiptV1, ReplayScopeV1,
  SyntheticJobReceiptV1, UsageEvidenceV1, ValidationResult } from './contracts.ts'

const encoder = new TextEncoder()
type Fields = Record<string, unknown>
type FailureCode = Extract<ValidationResult<never>, { ok: false }>['code']
const failure = (path = '$', code: FailureCode = 'INVALID_REQUEST'): ValidationResult<never> =>
  ({ ok: false, code, paths: [path] })

// Only JSON data is accepted; never invoke accessors or caller serialization.
function fields(value: unknown, keys: readonly string[]): Fields | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const prototype = Object.getPrototypeOf(value)
  if (prototype !== Object.prototype && prototype !== null) return null
  const descriptors = Object.getOwnPropertyDescriptors(value)
  if (Reflect.ownKeys(value).length !== keys.length) return null
  for (const key of keys) {
    const descriptor = descriptors[key]
    if (!descriptor || !descriptor.enumerable || !('value' in descriptor)) return null
  }
  return Object.fromEntries(keys.map(key => [key, descriptors[key].value]))
}

function boundedText(value: unknown, maximum: number, blank = false): value is string {
  if (typeof value !== 'string' || value.length > maximum || (!blank && !value.trim())) return false
  for (const character of value) {
    const code = character.charCodeAt(0)
    if (character.length === 1 && code >= 0xd800 && code <= 0xdfff) return false
  }
  return encoder.encode(value).length <= maximum
}

export function validateSalesRequest(value: unknown): ValidationResult<SalesRequestV1> {
  try {
    const record = fields(value, ['version', 'agent', 'question', 'idempotency_key'])
    if (!record) return failure('$')
    if (record.version !== 1) return failure('version', 'UNSUPPORTED_VERSION')
    if (record.agent !== 'sales') return failure('agent', 'UNSUPPORTED_AGENT')
    if (!boundedText(record.question, LIMITS.question_bytes)) return failure('question')
    if (typeof record.idempotency_key !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(record.idempotency_key)) {
      return failure('idempotency_key')
    }
    return { ok: true, value: { version: 1, agent: 'sales', question: record.question, idempotency_key: record.idempotency_key } }
  } catch {
    return failure('$')
  }
}

export function parseSalesRequestJson(value: unknown): ValidationResult<SalesRequestV1> {
  if (typeof value !== 'string') return failure('$')
  if (value.length > LIMITS.request_bytes || encoder.encode(value).length > LIMITS.request_bytes) {
    return failure('$', 'LIMIT_EXCEEDED')
  }
  try {
    return validateSalesRequest(JSON.parse(value))
  } catch {
    return failure('$')
  }
}

function items(value: unknown, maximum: number): unknown[] | null {
  if (!Array.isArray(value) || value.length > maximum) return null
  if (Object.getPrototypeOf(value) !== Array.prototype || Reflect.ownKeys(value).length !== value.length + 1) return null
  const descriptors = Object.getOwnPropertyDescriptors(value)
  const result: unknown[] = []
  for (let index = 0; index < value.length; index++) {
    const descriptor = descriptors[String(index)]
    if (!descriptor || !descriptor.enumerable || !('value' in descriptor)) return null
    result.push(descriptor.value)
  }
  return result
}

const uuid = (value: unknown): value is string => typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)
const reference = (value: unknown): value is string => typeof value === 'string' && /^c(?:0[1-9]|1[0-9]|2[0-4])$/.test(value)
const optionalText = (value: unknown, maximum: number): value is string | null => value === null || boundedText(value, maximum, true)
function timestamp(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return false
  const date = new Date(value)
  return Number.isFinite(date.getTime()) && date.toISOString() === value
}

export function validateCandidateSet(value: unknown): ValidationResult<CandidateSetV1> {
  try {
    const record = fields(value, ['version', 'candidates'])
    if (!record || record.version !== 1) return failure('candidates')
    const candidates = items(record.candidates, LIMITS.candidates)
    if (!candidates) return failure('candidates')
    const decoded: CatalogueCandidateV1[] = []
    const references = new Set<string>()
    const products = new Set<string>()
    for (const candidate of candidates) {
      const entry = fields(candidate, ['candidate_ref', 'product_id', 'merchant_id', 'name', 'description', 'category', 'source', 'captured_at'])
      if (!entry || !reference(entry.candidate_ref) || !uuid(entry.product_id) || !uuid(entry.merchant_id) ||
          !boundedText(entry.name, LIMITS.name_bytes) || !optionalText(entry.description, LIMITS.description_bytes) ||
          !optionalText(entry.category, LIMITS.name_bytes) || !timestamp(entry.captured_at) ||
          (entry.source !== 'public_catalog' && entry.source !== 'public_product') ||
          references.has(entry.candidate_ref) || products.has(entry.product_id)) return failure('candidates')
      references.add(entry.candidate_ref)
      products.add(entry.product_id)
      decoded.push({ candidate_ref: entry.candidate_ref, product_id: entry.product_id,
        merchant_id: entry.merchant_id, name: entry.name, description: entry.description,
        category: entry.category, source: entry.source, captured_at: entry.captured_at })
    }
    return { ok: true, value: { version: 1, candidates: decoded } }
  } catch {
    return failure('candidates')
  }
}

// Serialize only freshly decoded data, never untrusted getters or toJSON hooks.
const withinBytes = (value: object, maximum: number): boolean => encoder.encode(JSON.stringify(value)).length <= maximum

export function validateProviderInput(value: unknown, candidates: unknown): ValidationResult<ProviderInputV1> {
  try {
    const authorized = validateCandidateSet(candidates)
    const record = fields(value, ['version', 'instructions', 'question', 'candidates'])
    if (!authorized.ok || !record || record.version !== 1 || record.instructions !== PROVIDER_INSTRUCTIONS ||
        !boundedText(record.question, LIMITS.question_bytes)) return failure('$')
    const modelCandidates = items(record.candidates, LIMITS.candidates)
    if (!modelCandidates) return failure('candidates')
    const lookup = new Map(authorized.value.candidates.map(entry => [entry.candidate_ref, entry]))
    const seen = new Set<string>()
    const decoded: ModelCandidateV1[] = []
    for (const candidate of modelCandidates) {
      const entry = fields(candidate, ['candidate_ref', 'name', 'description', 'category'])
      if (!entry || !reference(entry.candidate_ref) || seen.has(entry.candidate_ref)) return failure('candidates')
      const evidence = lookup.get(entry.candidate_ref)
      if (!evidence || entry.name !== evidence.name || entry.description !== evidence.description ||
          entry.category !== evidence.category) return failure('candidates')
      seen.add(entry.candidate_ref)
      decoded.push({ candidate_ref: entry.candidate_ref, name: evidence.name,
        description: evidence.description, category: evidence.category })
    }
    const result: ProviderInputV1 = { version: 1, instructions: PROVIDER_INSTRUCTIONS,
      question: record.question, candidates: decoded }
    return withinBytes(result, LIMITS.provider_input_bytes) ? { ok: true, value: result } : failure('$', 'LIMIT_EXCEEDED')
  } catch {
    return failure('$')
  }
}

export function validateProviderOutput(value: unknown, candidates: unknown): ValidationResult<ProviderOutputV1> {
  try {
    const authorized = validateCandidateSet(candidates)
    if (!authorized.ok || !value || typeof value !== 'object') return failure('$')
    const kind = Object.getOwnPropertyDescriptor(value, 'kind')?.value
    let result: ProviderOutputV1
    if (kind === 'no_match') {
      const record = fields(value, ['version', 'kind'])
      if (!record || record.version !== 1) return failure('$')
      result = { version: 1, kind: 'no_match' }
    } else if (kind === 'clarification') {
      const record = fields(value, ['version', 'kind', 'clarification_key'])
      if (!record || record.version !== 1) return failure('clarification_key')
      const key = record.clarification_key
      if (key !== 'category' && key !== 'budget' && key !== 'attribute') return failure('clarification_key')
      result = { version: 1, kind: 'clarification', clarification_key: key }
    } else if (kind === 'recommendations') {
      const record = fields(value, ['version', 'kind', 'choices'])
      if (!record || record.version !== 1) return failure('$')
      const choices = items(record.choices, LIMITS.recommendations)
      if (!choices?.length) return failure('choices')
      const available = new Set(authorized.value.candidates.map(entry => entry.candidate_ref))
      const seen = new Set<string>()
      const decoded: { candidate_ref: string; reason_codes: ReasonCode[] }[] = []
      for (const choice of choices) {
        const entry = fields(choice, ['candidate_ref', 'reason_codes'])
        if (!entry || !reference(entry.candidate_ref) || !available.has(entry.candidate_ref) || seen.has(entry.candidate_ref)) {
          return failure('choices')
        }
        const reasons = items(entry.reason_codes, REASON_CODES.length)
        const decodedReasons: ReasonCode[] = []
        if (!reasons?.length) return failure('choices.reason_codes')
        for (const reason of reasons) {
          if (reason !== 'query_match' && reason !== 'category_match' && reason !== 'budget_match' && reason !== 'attribute_match') {
            return failure('choices.reason_codes')
          }
          if (decodedReasons.includes(reason)) return failure('choices.reason_codes')
          decodedReasons.push(reason)
        }
        seen.add(entry.candidate_ref)
        decoded.push({ candidate_ref: entry.candidate_ref, reason_codes: decodedReasons })
      }
      result = { version: 1, kind: 'recommendations', choices: decoded }
    } else return failure('kind')
    return withinBytes(result, LIMITS.provider_output_bytes) ? { ok: true, value: result } : failure('$', 'LIMIT_EXCEEDED')
  } catch {
    return failure('$')
  }
}

export function parseProviderOutputJson(value: unknown, candidates: unknown): ValidationResult<ProviderOutputV1> {
  if (typeof value !== 'string') return failure('$')
  if (value.length > LIMITS.provider_output_bytes || encoder.encode(value).length > LIMITS.provider_output_bytes) {
    return failure('$', 'LIMIT_EXCEEDED')
  }
  try {
    return validateProviderOutput(JSON.parse(value), candidates)
  } catch {
    return failure('$')
  }
}

const safeCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const publicCode = (value: unknown): value is PublicCode => typeof value === 'string' && Object.hasOwn(PUBLIC_MESSAGES, value)
const fallbackCode = (value: unknown): value is FallbackCode => value === 'DISABLED' || value === 'POLICY_UNAVAILABLE' ||
  value === 'LIMIT_EXCEEDED' || value === 'BUDGET_UNAVAILABLE' || value === 'DEADLINE_EXCEEDED' ||
  value === 'CANCELLED' || value === 'INVALID_PROVIDER_OUTPUT' || value === 'NO_MATCH'

function reasonCodes(value: unknown): ReasonCode[] | null {
  const reasons = items(value, REASON_CODES.length)
  if (!reasons) return null
  const decoded: ReasonCode[] = []
  for (const reason of reasons) {
    if (reason !== 'query_match' && reason !== 'category_match' && reason !== 'budget_match' && reason !== 'attribute_match') return null
    if (decoded.includes(reason)) return null
    decoded.push(reason)
  }
  return decoded
}

function displayProduct(value: unknown): DisplayProductV1 | null {
  const entry = fields(value, ['product_id', 'merchant_id', 'name', 'store_name', 'currency',
    'price_kobo', 'sale_price_kobo', 'verified_reason_codes', 'evidence'])
  if (!entry || !uuid(entry.product_id) || !uuid(entry.merchant_id) || entry.currency !== 'NGN' ||
      !boundedText(entry.name, LIMITS.name_bytes) || !boundedText(entry.store_name, LIMITS.name_bytes) ||
      !safeCount(entry.price_kobo) || (entry.sale_price_kobo !== null &&
        (!safeCount(entry.sale_price_kobo) || entry.sale_price_kobo > entry.price_kobo))) return null
  const reasons = reasonCodes(entry.verified_reason_codes)
  const evidence = fields(entry.evidence, ['source', 'captured_at', 'verified_at', 'availability'])
  if (!reasons || !evidence || (evidence.source !== 'public_catalog' && evidence.source !== 'public_product') ||
      !timestamp(evidence.captured_at) || !timestamp(evidence.verified_at) ||
      evidence.verified_at < evidence.captured_at || evidence.availability !== 'verified_available') return null
  return { product_id: entry.product_id, merchant_id: entry.merchant_id, name: entry.name,
    store_name: entry.store_name, currency: 'NGN', price_kobo: entry.price_kobo,
    sale_price_kobo: entry.sale_price_kobo, verified_reason_codes: reasons,
    evidence: { source: evidence.source, captured_at: evidence.captured_at,
      verified_at: evidence.verified_at, availability: 'verified_available' } }
}

export function validatePublicResult(value: unknown): ValidationResult<PublicResultV1> {
  try {
    if (!value || typeof value !== 'object') return failure('$')
    const kind = Object.getOwnPropertyDescriptor(value, 'kind')?.value
    const common = ['version', 'request_id', 'kind', 'source', 'synthetic']
    let extra: string[]
    if (kind === 'recommendations') extra = ['products']
    else if (kind === 'clarification') extra = ['clarification_key', 'message_key']
    else if (kind === 'fallback') extra = ['code', 'message_key', 'products']
    else if (kind === 'error') extra = ['code', 'message_key']
    else return failure('kind')
    const record = fields(value, [...common, ...extra])
    if (!record || record.version !== 1 || record.kind !== kind || !uuid(record.request_id) ||
        typeof record.synthetic !== 'boolean' || (record.source === 'mock' && !record.synthetic)) return failure('$')
    const base = { version: 1 as const, request_id: record.request_id, synthetic: record.synthetic }
    let decoded: PublicResultV1
    if (kind === 'error') {
      if (record.source !== 'none' || !publicCode(record.code) || record.message_key !== PUBLIC_MESSAGES[record.code]) return failure('$')
      decoded = { ...base, kind, source: 'none', code: record.code, message_key: PUBLIC_MESSAGES[record.code] }
    } else if (kind === 'clarification') {
      const key = record.clarification_key
      if (record.source !== 'mock' || (key !== 'category' && key !== 'budget' && key !== 'attribute') ||
          record.message_key !== CLARIFICATION_MESSAGES[key]) return failure('clarification_key')
      decoded = { ...base, kind, source: 'mock', clarification_key: key, message_key: CLARIFICATION_MESSAGES[key] }
    } else {
      if (record.source !== 'search' && (kind !== 'recommendations' || record.source !== 'mock')) return failure('source')
      const products = items(record.products, LIMITS.recommendations)
      if (!products || (kind === 'recommendations' && !products.length)) return failure('products')
      const seen = new Set<string>()
      const decodedProducts: DisplayProductV1[] = []
      for (const product of products) {
        const entry = displayProduct(product)
        if (!entry || seen.has(entry.product_id)) return failure('products')
        seen.add(entry.product_id)
        decodedProducts.push(entry)
      }
      if (kind === 'fallback') {
        if (!fallbackCode(record.code) || record.message_key !== PUBLIC_MESSAGES[record.code]) return failure('code')
        decoded = { ...base, kind, source: 'search', code: record.code,
          message_key: PUBLIC_MESSAGES[record.code], products: decodedProducts }
      } else decoded = { ...base, kind: 'recommendations', source: record.source, products: decodedProducts }
    }
    return withinBytes(decoded, LIMITS.response_bytes) ? { ok: true, value: decoded } : failure('$', 'LIMIT_EXCEEDED')
  } catch {
    return failure('$')
  }
}

export function parsePublicResultJson(value: unknown): ValidationResult<PublicResultV1> {
  if (typeof value !== 'string') return failure('$')
  if (value.length > LIMITS.response_bytes || encoder.encode(value).length > LIMITS.response_bytes) {
    return failure('$', 'LIMIT_EXCEEDED')
  }
  try {
    return validatePublicResult(JSON.parse(value))
  } catch {
    return failure('$')
  }
}

function provenance(value: unknown): ProvenanceV1 | null {
  const record = fields(value, ['kind', 'environment'])
  if (record?.kind === 'synthetic' && record.environment === 'local_mock') return { kind: 'synthetic', environment: 'local_mock' }
  if (record?.kind === 'observed' && (record.environment === 'staging' || record.environment === 'production')) {
    return { kind: 'observed', environment: record.environment }
  }
  return null
}

function costEvidence(value: unknown): CostEvidenceV1 | null {
  if (!value || typeof value !== 'object') return null
  const kind = Object.getOwnPropertyDescriptor(value, 'kind')?.value
  if (kind === 'unknown') return fields(value, ['kind']) ? { kind: 'unknown' } : null
  const record = fields(value, ['kind', 'amount_micros', 'currency'])
  if (!record || (record.kind !== 'estimated' && record.kind !== 'observed') ||
      !safeCount(record.amount_micros) || (record.currency !== 'NGN' && record.currency !== 'USD')) return null
  return { kind: record.kind, amount_micros: record.amount_micros, currency: record.currency }
}

const evidenceKeys = ['version', 'request_id', 'captured_at', 'provenance', 'kind']
function evidenceBase(record: Fields) {
  const decoded = provenance(record.provenance)
  if (record.version !== 1 || !uuid(record.request_id) || !timestamp(record.captured_at) || !decoded) return null
  return { version: 1 as const, request_id: record.request_id, captured_at: record.captured_at, provenance: decoded }
}

export function validateUsageEvidence(value: unknown): ValidationResult<UsageEvidenceV1> {
  try {
    if (!value || typeof value !== 'object') return failure('$')
    const kind = Object.getOwnPropertyDescriptor(value, 'kind')?.value
    let extra: string[]
    if (kind === 'reserved') extra = ['reservation_id', 'output_tokens_limit', 'cost']
    else if (kind === 'known') extra = ['reservation_id', 'output_tokens', 'cost']
    else if (kind === 'unknown' || kind === 'released') extra = ['reservation_id', 'reason']
    else if (kind === 'rejected' || kind === 'unavailable') extra = ['code']
    else return failure('kind')
    const record = fields(value, [...evidenceKeys, ...extra])
    const base = record && evidenceBase(record)
    if (!record || !base || record.kind !== kind) return failure('$')
    if (kind === 'unavailable') return record.code === 'REPOSITORY_UNAVAILABLE'
      ? { ok: true, value: { ...base, kind, code: 'REPOSITORY_UNAVAILABLE' } } : failure('code')
    if (kind === 'rejected') return record.code === 'LIMIT_EXCEEDED' || record.code === 'BUDGET_UNAVAILABLE'
      ? { ok: true, value: { ...base, kind, code: record.code } } : failure('code')
    if (!uuid(record.reservation_id)) return failure('reservation_id')
    const bound = { ...base, reservation_id: record.reservation_id }
    if (kind === 'unknown') return record.reason === 'timeout' || record.reason === 'cancelled' || record.reason === 'unreported'
      ? { ok: true, value: { ...bound, kind, reason: record.reason } } : failure('reason')
    if (kind === 'released') return record.reason === 'not_dispatched' || record.reason === 'cancelled_before_dispatch'
      ? { ok: true, value: { ...bound, kind, reason: record.reason } } : failure('reason')
    const cost = costEvidence(record.cost)
    const tokens = kind === 'known' ? record.output_tokens : record.output_tokens_limit
    if (!cost || !safeCount(tokens) || (base.provenance.kind === 'synthetic' &&
        (tokens > LIMITS.simulated_output_tokens || cost.kind === 'observed'))) return failure('$')
    if (kind === 'reserved') {
      if (cost.kind !== 'estimated') return failure('cost')
      return { ok: true, value: { ...bound, kind, output_tokens_limit: tokens,
        cost: { kind: 'estimated', currency: cost.currency, amount_micros: cost.amount_micros } } }
    }
    return { ok: true, value: { ...bound, kind: 'known', output_tokens: tokens, cost } }
  } catch {
    return failure('$')
  }
}

const agentId = (value: unknown): value is AgentId => typeof value === 'string' && AGENT_IDS.some(id => id === value)
const environmentId = (value: unknown): value is EnvironmentId => value === 'local_mock' || value === 'staging' || value === 'production'
const opaqueKey = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(value)
const fingerprint = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)

function replayScope(value: unknown): ReplayScopeV1 | null {
  const record = fields(value, ['environment', 'principal_id', 'agent', 'idempotency_key'])
  if (!record || !environmentId(record.environment) || !uuid(record.principal_id) ||
      !agentId(record.agent) || !opaqueKey(record.idempotency_key)) return null
  return { environment: record.environment, principal_id: record.principal_id,
    agent: record.agent, idempotency_key: record.idempotency_key }
}

export function validateReplayReceipt(value: unknown, expected: unknown): ValidationResult<ReplayReceiptV1> {
  try {
    const binding = fields(expected, ['scope', 'request_fingerprint'])
    const expectedScope = binding && replayScope(binding.scope)
    if (!binding || !expectedScope || !fingerprint(binding.request_fingerprint) ||
        !value || typeof value !== 'object') return failure('$')
    const kind = Object.getOwnPropertyDescriptor(value, 'kind')?.value
    let extra: string[]
    if (kind === 'claimed') extra = ['claim_token', 'lease_expires_at']
    else if (kind === 'replayed') extra = ['result']
    else if (kind === 'conflict') extra = []
    else if (kind === 'unavailable') extra = ['code']
    else return failure('kind')
    const record = fields(value, ['version', 'kind', 'scope', 'request_fingerprint', ...extra])
    const scope = record && replayScope(record.scope)
    if (!record || record.version !== 1 || record.kind !== kind || !scope ||
        record.request_fingerprint !== binding.request_fingerprint || scope.environment !== expectedScope.environment ||
        scope.principal_id !== expectedScope.principal_id || scope.agent !== expectedScope.agent ||
        scope.idempotency_key !== expectedScope.idempotency_key) return failure('$')
    const base = { version: 1 as const, scope, request_fingerprint: binding.request_fingerprint }
    if (kind === 'conflict') return { ok: true, value: { ...base, kind } }
    if (kind === 'unavailable') return record.code === 'REPOSITORY_UNAVAILABLE'
      ? { ok: true, value: { ...base, kind, code: 'REPOSITORY_UNAVAILABLE' } } : failure('code')
    if (kind === 'claimed') return opaqueKey(record.claim_token) && timestamp(record.lease_expires_at)
      ? { ok: true, value: { ...base, kind, claim_token: record.claim_token, lease_expires_at: record.lease_expires_at } }
      : failure('claim_token')
    const result = validatePublicResult(record.result)
    if (!result.ok || (scope.environment === 'local_mock' && !result.value.synthetic)) return failure('result')
    return { ok: true, value: { ...base, kind: 'replayed', result: result.value } }
  } catch {
    return failure('$')
  }
}

export function validateAuditEvidence(value: unknown): ValidationResult<AuditEvidenceV1> {
  try {
    const record = fields(value, [...evidenceKeys, 'agent', 'agent_version', 'scope_ref', 'policy_epoch', 'outcome', 'code'])
    const base = record && evidenceBase(record)
    if (!record || !base || record.kind !== 'audit' || !agentId(record.agent) || record.agent_version !== 1 ||
        !opaqueKey(record.scope_ref) || !safeCount(record.policy_epoch) || record.policy_epoch === 0 ||
        (record.code !== null && !publicCode(record.code))) return failure('$')
    const outcome = record.outcome
    if (outcome !== 'admitted' && outcome !== 'denied' && outcome !== 'fallback' && outcome !== 'cancelled' &&
        outcome !== 'completed' && outcome !== 'unknown') return failure('outcome')
    return { ok: true, value: { ...base, kind: 'audit', agent: record.agent, agent_version: 1,
      scope_ref: record.scope_ref, policy_epoch: record.policy_epoch, outcome, code: record.code } }
  } catch {
    return failure('$')
  }
}

export function validateNoopApproval(value: unknown, expected: unknown): ValidationResult<NoopApprovalReceiptV1> {
  try {
    const binding = fields(expected, ['request_id', 'scope_ref', 'action_hash', 'policy_epoch'])
    if (!binding || !uuid(binding.request_id) || !opaqueKey(binding.scope_ref) || !fingerprint(binding.action_hash) ||
        !safeCount(binding.policy_epoch) || binding.policy_epoch === 0 || !value || typeof value !== 'object') return failure('$')
    const state = Object.getOwnPropertyDescriptor(value, 'state')?.value
    if (state !== 'pending' && state !== 'approved' && state !== 'rejected') return failure('state')
    const record = fields(value, ['version', 'kind', 'synthetic', 'environment', 'action', 'request_id', 'scope_ref',
      'action_hash', 'policy_epoch', 'proposed_by', 'created_at', 'expires_at', 'state',
      ...(state === 'pending' ? [] : ['reviewed_by', 'reviewed_at'])])
    if (!record || record.version !== 1 || record.kind !== 'noop_approval' || record.synthetic !== true ||
        record.environment !== 'local_mock' || record.action !== 'noop_review' || record.state !== state ||
        record.request_id !== binding.request_id || record.scope_ref !== binding.scope_ref ||
        record.action_hash !== binding.action_hash || record.policy_epoch !== binding.policy_epoch ||
        !uuid(record.proposed_by) || !timestamp(record.created_at) || !timestamp(record.expires_at) ||
        record.expires_at <= record.created_at) return failure('$')
    const base = { version: 1 as const, kind: 'noop_approval' as const, synthetic: true as const,
      environment: 'local_mock' as const, action: 'noop_review' as const, request_id: binding.request_id,
      scope_ref: binding.scope_ref, action_hash: binding.action_hash, policy_epoch: binding.policy_epoch,
      proposed_by: record.proposed_by, created_at: record.created_at, expires_at: record.expires_at }
    if (state === 'pending') return { ok: true, value: { ...base, state } }
    if (!uuid(record.reviewed_by) || record.reviewed_by === record.proposed_by || !timestamp(record.reviewed_at) ||
        record.reviewed_at < record.created_at || record.reviewed_at >= record.expires_at) return failure('reviewed_by')
    return { ok: true, value: { ...base, state, reviewed_by: record.reviewed_by, reviewed_at: record.reviewed_at } }
  } catch {
    return failure('$')
  }
}

export function validateSyntheticJob(value: unknown, expected: unknown): ValidationResult<SyntheticJobReceiptV1> {
  try {
    const binding = fields(expected, ['event_id', 'scope', 'event_fingerprint'])
    const expectedScope = binding && replayScope(binding.scope)
    if (!binding || !expectedScope || expectedScope.environment !== 'local_mock' || !uuid(binding.event_id) ||
        !fingerprint(binding.event_fingerprint) || !value || typeof value !== 'object') return failure('$')
    const state = Object.getOwnPropertyDescriptor(value, 'state')?.value
    let extra: string[]
    if (state === 'queued') extra = []
    else if (state === 'leased') extra = ['lease_token', 'lease_deadline']
    else if (state === 'completed') extra = ['outcome']
    else if (state === 'dead_letter') extra = ['code']
    else return failure('state')
    const record = fields(value, ['version', 'kind', 'synthetic', 'environment', 'captured_at', 'state',
      'attempt', 'event_id', 'scope', 'event_fingerprint', ...extra])
    const scope = record && replayScope(record.scope)
    if (!record || !scope || record.version !== 1 || record.kind !== 'synthetic_job' || record.synthetic !== true ||
        record.environment !== 'local_mock' || record.state !== state || !timestamp(record.captured_at) ||
        !safeCount(record.attempt) || record.event_id !== binding.event_id ||
        record.event_fingerprint !== binding.event_fingerprint || scope.environment !== expectedScope.environment ||
        scope.principal_id !== expectedScope.principal_id || scope.agent !== expectedScope.agent ||
        scope.idempotency_key !== expectedScope.idempotency_key) return failure('$')
    const base = { version: 1 as const, kind: 'synthetic_job' as const, synthetic: true as const,
      environment: 'local_mock' as const, event_id: binding.event_id, scope,
      event_fingerprint: binding.event_fingerprint, captured_at: record.captured_at }
    if (state === 'queued') return record.attempt === 0
      ? { ok: true, value: { ...base, state, attempt: 0 } } : failure('attempt')
    if (record.attempt === 0) return failure('attempt')
    if (state === 'completed') return record.outcome === 'noop'
      ? { ok: true, value: { ...base, state, attempt: record.attempt, outcome: 'noop' } } : failure('outcome')
    if (state === 'dead_letter') return record.code === 'ATTEMPTS_EXHAUSTED'
      ? { ok: true, value: { ...base, state, attempt: record.attempt, code: 'ATTEMPTS_EXHAUSTED' } } : failure('code')
    if (!opaqueKey(record.lease_token) || !timestamp(record.lease_deadline) || record.lease_deadline <= record.captured_at) return failure('lease_deadline')
    return { ok: true, value: { ...base, state: 'leased', attempt: record.attempt,
      lease_token: record.lease_token, lease_deadline: record.lease_deadline } }
  } catch {
    return failure('$')
  }
}

export function validateCatalogueReadRequest(value: unknown): ValidationResult<CatalogueReadRequestV1> {
  try {
    if (!value || typeof value !== 'object') return failure('$')
    const tool = Object.getOwnPropertyDescriptor(value, 'tool')?.value
    if (tool === 'catalogue_search') {
      const record = fields(value, ['version', 'tool', 'query', 'limit'])
      if (!record || record.version !== 1 || record.tool !== tool || !boundedText(record.query, LIMITS.question_bytes) ||
          !safeCount(record.limit) || record.limit === 0 || record.limit > LIMITS.candidates) return failure('$')
      return { ok: true, value: { version: 1, tool, query: record.query, limit: record.limit } }
    }
    if (tool !== 'product_detail' && tool !== 'availability') return failure('tool')
    const record = fields(value, ['version', 'tool', 'product_id'])
    return record?.version === 1 && record.tool === tool && uuid(record.product_id)
      ? { ok: true, value: { version: 1, tool, product_id: record.product_id } } : failure('$')
  } catch {
    return failure('$')
  }
}

export function validateCatalogueReadResult(value: unknown, expected: unknown): ValidationResult<CatalogueReadResultV1> {
  try {
    const request = validateCatalogueReadRequest(expected)
    if (!request.ok || !value || typeof value !== 'object') return failure('$')
    const kind = Object.getOwnPropertyDescriptor(value, 'kind')?.value
    let extra: string[]
    if (kind === 'success') extra = ['candidates']
    else if (kind === 'available') extra = ['product']
    else if (kind === 'unknown' || kind === 'unavailable') extra = ['product_id', 'source', 'captured_at']
    else if (kind === 'failed') extra = ['code']
    else return failure('kind')
    const record = fields(value, ['version', 'tool', 'kind', ...extra])
    if (!record || record.version !== 1 || record.tool !== request.value.tool || record.kind !== kind) return failure('$')
    const tool = request.value.tool
    if (kind === 'failed') return record.code === 'CATALOGUE_UNAVAILABLE'
      ? { ok: true, value: { version: 1, tool, kind, code: 'CATALOGUE_UNAVAILABLE' } } : failure('code')
    if (request.value.tool === 'catalogue_search') {
      const candidates = validateCandidateSet(record.candidates)
      if (kind !== 'success' || !candidates.ok || candidates.value.candidates.length > request.value.limit) return failure('candidates')
      return { ok: true, value: { version: 1, tool: 'catalogue_search', kind, candidates: candidates.value } }
    }
    if (tool !== 'product_detail' && tool !== 'availability') return failure('tool')
    if (kind === 'available') {
      const product = displayProduct(record.product)
      if (!product || product.product_id !== request.value.product_id || product.evidence.source !== 'public_product') return failure('product')
      return { ok: true, value: { version: 1, tool, kind, product } }
    }
    if ((kind !== 'unknown' && kind !== 'unavailable') || record.product_id !== request.value.product_id ||
        record.source !== 'public_product' || !timestamp(record.captured_at)) return failure('$')
    return { ok: true, value: { version: 1, tool, kind, product_id: request.value.product_id,
      source: 'public_product', captured_at: record.captured_at } }
  } catch {
    return failure('$')
  }
}
