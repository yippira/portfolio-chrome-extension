/**
 * Interactive Brokers Flex Web Service client (version 3).
 *
 * Two-step protocol, both plain HTTPS GETs that return XML:
 *   1. SendRequest  -> a reference code for the generated statement
 *   2. GetStatement -> the statement XML (poll while code 1019 = "in progress")
 *
 * The token is a read-only credential generated in the IBKR Client Portal.
 * It cannot place trades and IBKR never asks for the account password here.
 *
 * Docs: https://www.ibkrguides.com/complianceportal/complianceportal/flexwebserviceversion2.htm
 */

import { XMLParser } from 'fast-xml-parser'
import { ProviderError } from '../types'

/**
 * Known Flex Web Service endpoint pairs. IBKR geo-routes Flex traffic, so which
 * host answers depends on the client's region — we try each pair in order until
 * one responds. Note the two URL styles: `/FlexWebService/SendRequest` (path)
 * vs `FlexStatementService.SendRequest` (dot).
 */
interface FlexEndpoint {
  sendRequest: string
  getStatement: string
}

const ENDPOINTS: readonly FlexEndpoint[] = [
  {
    sendRequest:
      'https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService/SendRequest',
    getStatement:
      'https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService/GetStatement',
  },
  {
    sendRequest:
      'https://gdcdyn.interactivebrokers.com/Universal/servlet/FlexStatementService.SendRequest',
    getStatement:
      'https://gdcdyn.interactivebrokers.com/Universal/servlet/FlexStatementService.GetStatement',
  },
  {
    sendRequest:
      'https://www.interactivebrokers.com/Universal/servlet/FlexStatementService.SendRequest',
    getStatement:
      'https://www.interactivebrokers.com/Universal/servlet/FlexStatementService.GetStatement',
  },
]

const REQUEST_TIMEOUT_MS = 30_000
const POLL_INTERVAL_MS = 3_000
const MAX_POLLS = 8

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '',
  parseAttributeValue: false,
  trimValues: true,
})

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Codes that mean "not ready yet, ask again shortly". */
const TRANSIENT_CODES = new Set(['1003', '1004', '1005', '1006', '1007', '1008', '1009', '1021'])

function classify(code: string, message: string): ProviderError {
  switch (code) {
    case '1012': // token expired
    case '1015': // token invalid
      return new ProviderError('AUTH', `Flex token rejected (code ${code}): ${message}`)
    case '1013': // IP restriction
      return new ProviderError('AUTH', `Flex token is IP-restricted (code ${code}): ${message}`)
    case '1014': // query invalid
    case '1010': // legacy query
    case '1020': // invalid request
      return new ProviderError('PARSE', `Flex query rejected (code ${code}): ${message}`)
    case '1018': // too many requests
      return new ProviderError(
        'RATE_LIMITED',
        `IBKR is rate-limiting Flex requests (code ${code}). Try again in a few minutes.`,
        true,
      )
    case '1016': // account invalid state
    case '1011': // service account inactive
      return new ProviderError('AUTH', `Account not available for Flex (code ${code}): ${message}`)
    case '1017': // reference code expired
      return new ProviderError('IN_PROGRESS_TIMEOUT', `Reference code expired (code ${code}).`, true)
    default:
      if (TRANSIENT_CODES.has(code)) {
        return new ProviderError('IN_PROGRESS_TIMEOUT', `Statement not ready (code ${code}): ${message}`, true)
      }
      return new ProviderError('UNKNOWN', `Flex error (code ${code}): ${message}`)
  }
}

async function httpGet(url: string): Promise<string> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS)
  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: ctrl.signal,
      headers: { Accept: 'application/xml, text/xml, */*' },
      credentials: 'omit',
      cache: 'no-store',
    })
    if (!res.ok) {
      throw new ProviderError('NETWORK', `HTTP ${res.status} from IBKR Flex service.`, res.status >= 500)
    }
    return await res.text()
  } catch (err) {
    if (err instanceof ProviderError) throw err
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ProviderError('NETWORK', 'IBKR Flex request timed out.', true)
    }
    throw new ProviderError('NETWORK', `Could not reach IBKR Flex service: ${(err as Error).message}`, true)
  } finally {
    clearTimeout(timer)
  }
}

interface ParsedEnvelope {
  status?: string
  referenceCode?: string
  url?: string
  errorCode?: string
  errorMessage?: string
}

/** Parse the small SendRequest / in-progress GetStatement envelope. */
function parseEnvelope(xml: string): ParsedEnvelope | null {
  let doc: Record<string, unknown>
  try {
    doc = parser.parse(xml) as Record<string, unknown>
  } catch {
    return null
  }
  const resp = doc.FlexStatementResponse as Record<string, unknown> | undefined
  if (!resp) return null
  return {
    status: resp.Status as string | undefined,
    referenceCode: resp.ReferenceCode != null ? String(resp.ReferenceCode) : undefined,
    url: resp.Url as string | undefined,
    errorCode: resp.ErrorCode != null ? String(resp.ErrorCode) : undefined,
    errorMessage: resp.ErrorMessage as string | undefined,
  }
}

async function sendRequest(
  endpoint: string,
  token: string,
  queryId: string,
): Promise<ParsedEnvelope> {
  const url = `${endpoint}?t=${encodeURIComponent(token)}&q=${encodeURIComponent(queryId)}&v=3`
  const xml = await httpGet(url)
  const env = parseEnvelope(xml)
  if (!env) {
    throw new ProviderError('PARSE', 'Unexpected response from Flex SendRequest (not valid XML envelope).')
  }
  if (env.status !== 'Success' || !env.referenceCode) {
    throw classify(env.errorCode ?? 'unknown', env.errorMessage ?? 'SendRequest did not succeed.')
  }
  return env
}

async function getStatement(
  fallbackEndpoint: string,
  token: string,
  referenceCode: string,
  statementUrl?: string,
): Promise<string> {
  // IBKR's SendRequest response tells us where to fetch the statement; only
  // trust it when it is an absolute IBKR URL, otherwise use this pair's endpoint.
  const endpoint =
    statementUrl && /^https:\/\/[\w.-]*interactivebrokers\.com\/\S*GetStatement/i.test(statementUrl)
      ? statementUrl
      : fallbackEndpoint
  const url = `${endpoint}?t=${encodeURIComponent(token)}&q=${encodeURIComponent(referenceCode)}&v=3`

  for (let attempt = 0; attempt < MAX_POLLS; attempt++) {
    const xml = await httpGet(url)

    // Ready statements come back as <FlexQueryResponse ...>.
    if (xml.includes('<FlexQueryResponse')) return xml

    const env = parseEnvelope(xml)
    if (!env) {
      throw new ProviderError('PARSE', 'Unexpected response from Flex GetStatement.')
    }
    if (env.status === 'Success') {
      // Some deployments wrap the statement; treat as ready if it looks like one.
      if (xml.includes('<FlexStatement')) return xml
    }
    const code = env.errorCode ?? ''
    if (code === '1019' || TRANSIENT_CODES.has(code)) {
      await sleep(POLL_INTERVAL_MS)
      continue
    }
    throw classify(code || 'unknown', env.errorMessage ?? 'GetStatement did not succeed.')
  }

  throw new ProviderError(
    'IN_PROGRESS_TIMEOUT',
    'IBKR is still generating the statement. Try refreshing again in a minute.',
    true,
  )
}

/**
 * Run the full two-step flow and return the raw `<FlexQueryResponse>` XML.
 * Tries each known endpoint pair, moving on only when a host fails at the
 * transport level (unreachable / 404 / 5xx) — never on a Flex error code,
 * which is the same whichever host answers.
 */
export async function fetchFlexStatementXml(token: string, queryId: string): Promise<string> {
  let lastTransportError: ProviderError | null = null

  for (const endpoint of ENDPOINTS) {
    try {
      const env = await sendRequest(endpoint.sendRequest, token, queryId)
      return await getStatement(endpoint.getStatement, token, env.referenceCode!, env.url)
    } catch (err) {
      const pe = err instanceof ProviderError ? err : new ProviderError('UNKNOWN', String(err))
      if (pe.code === 'NETWORK') {
        lastTransportError = pe
        continue // try the next endpoint pair
      }
      throw pe
    }
  }
  throw (
    lastTransportError ??
    new ProviderError('NETWORK', 'Could not reach any IBKR Flex Web Service endpoint.')
  )
}
