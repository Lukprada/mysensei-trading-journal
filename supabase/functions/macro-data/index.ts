import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors'
import { z } from 'npm:zod@3.25.76'

const QuerySchema = z.object({ range: z.enum(['1y', '3y', '5y']).default('3y') }).strict()
const BLS_SERIES = {
  coreCpi: { id: 'CUSR0000SA0L1E', label: 'Core CPI index', unit: 'Index, 1982–84=100' },
  unemployment: { id: 'LNS14000000', label: 'Unemployment rate', unit: 'Percent' },
  nonfarmPayrolls: { id: 'CES0000000001', label: 'Total nonfarm employment', unit: 'Thousands of jobs' },
} as const

type Observation = { date: string; value: number }

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

async function fetchClaims(startDate: string) {
  const url = 'https://oui.doleta.gov/unemploy/csv/us_claims.csv'
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) })
  if (!response.ok) throw new Error(`DOL claims feed returned HTTP ${response.status}`)

  const rows = (await response.text()).split(/\r?\n/).filter(Boolean)
  const observations: Observation[] = []
  for (const row of rows.slice(1)) {
    const cells = row.replaceAll('"', '').split(',')
    const date = cells[0]
    const value = Number(cells[1])
    if (date >= startDate && Number.isFinite(value)) observations.push({ date, value })
  }
  if (!observations.length) throw new Error('DOL claims feed returned no observations for this range')

  return {
    name: 'Initial claims, seasonally adjusted',
    unit: 'Thousands of claims',
    source: 'U.S. Department of Labor',
    sourceUrl: url,
    observations: observations.sort((a, b) => a.date.localeCompare(b.date)),
  }
}

async function fetchBls(startYear: number, endYear: number) {
  const url = 'https://api.bls.gov/publicAPI/v1/timeseries/data/'
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      seriesid: Object.values(BLS_SERIES).map((series) => series.id),
      startyear: String(startYear),
      endyear: String(endYear),
    }),
    signal: AbortSignal.timeout(20000),
  })
  if (!response.ok) throw new Error(`BLS public API returned HTTP ${response.status}`)

  const body = await response.json()
  if (body.status !== 'REQUEST_SUCCEEDED') throw new Error('BLS public API did not return REQUEST_SUCCEEDED')
  const seriesRows = body.Results?.series ?? []
  const series: Record<string, { label: string; unit: string; observations: Observation[] }> = {}

  for (const [key, config] of Object.entries(BLS_SERIES)) {
    const raw = seriesRows.find((item: { seriesID?: string }) => item.seriesID === config.id)
    const observations: Observation[] = (raw?.data ?? [])
      .filter((item: { period?: string }) => /^M\d{2}$/.test(item.period ?? ''))
      .map((item: { year: string; period: string; value: string }) => ({
        date: `${item.year}-${item.period.slice(1)}-01`,
        value: Number(item.value),
      }))
      .filter((item: Observation) => Number.isFinite(item.value))
      .sort((a: Observation, b: Observation) => a.date.localeCompare(b.date))
    if (!observations.length) throw new Error(`BLS series ${config.id} returned no monthly observations`)
    series[key] = { label: config.label, unit: config.unit, observations }
  }

  return {
    source: 'U.S. Bureau of Labor Statistics',
    sourceUrl: url,
    series,
  }
}

function xmlValue(entry: string, field: string): string | null {
  const match = entry.match(new RegExp(`<d:${field}\\b[^>]*>([^<]*)<\\/d:${field}>`))
  return match?.[1] ?? null
}

async function fetchTreasuryYear(year: number) {
  const query = new URLSearchParams({ data: 'daily_treasury_yield_curve', field_tdr_date_value: String(year) })
  const url = `https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?${query}`
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) })
  if (!response.ok) throw new Error(`Treasury yield feed returned HTTP ${response.status}`)
  const xml = await response.text()
  const observations: Array<{ date: string; twoYear: number; tenYear: number }> = []
  for (const match of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const entry = match[1]
    const date = xmlValue(entry, 'NEW_DATE')?.slice(0, 10)
    const twoYear = Number(xmlValue(entry, 'BC_2YEAR'))
    const tenYear = Number(xmlValue(entry, 'BC_10YEAR'))
    if (date && Number.isFinite(twoYear) && Number.isFinite(tenYear)) {
      observations.push({ date, twoYear, tenYear })
    }
  }
  return observations
}

async function fetchTreasury(startYear: number, endYear: number) {
  const years = Array.from({ length: endYear - startYear + 1 }, (_, index) => startYear + index)
  const results = await Promise.allSettled(years.map(fetchTreasuryYear))
  const observations = results.flatMap((result) => result.status === 'fulfilled' ? result.value : [])
    .sort((a, b) => a.date.localeCompare(b.date))
  if (!observations.length) {
    const failed = results.find((result) => result.status === 'rejected')
    throw new Error(failed?.status === 'rejected' ? String(failed.reason?.message ?? 'Treasury feed unavailable') : 'Treasury feed returned no observations')
  }
  return {
    source: 'U.S. Department of the Treasury',
    sourceUrl: 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates',
    observations,
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Use POST with a supported range.' }, 405)

  const authorization = req.headers.get('Authorization')
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY')
  if (!authorization || !supabaseUrl || !anonKey) return json({ error: 'Sign in is required.' }, 401)

  const authClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } },
  })
  const { data: { user }, error: authError } = await authClient.auth.getUser()
  if (authError || !user) return json({ error: 'Your session could not be verified. Please sign in again.' }, 401)

  let input: unknown
  try {
    input = await req.json()
  } catch {
    return json({ error: 'Request body must be valid JSON.' }, 400)
  }
  const parsed = QuerySchema.safeParse(input)
  if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400)

  const currentYear = new Date().getUTCFullYear()
  const years = Number(parsed.data.range.slice(0, 1))
  const startYear = currentYear - years + 1
  const startDate = `${startYear}-01-01`

  const [claimsResult, blsResult, treasuryResult] = await Promise.allSettled([
    fetchClaims(startDate),
    fetchBls(startYear, currentYear),
    fetchTreasury(startYear, currentYear),
  ])

  const sourceResult = <T,>(result: PromiseSettledResult<T>) => result.status === 'fulfilled'
    ? { available: true as const, data: result.value }
    : { available: false as const, error: String(result.reason?.message ?? 'Source unavailable') }

  const payload = {
    fetchedAt: new Date().toISOString(),
    range: parsed.data.range,
    claims: sourceResult(claimsResult),
    labor: sourceResult(blsResult),
    treasury: sourceResult(treasuryResult),
    dataBoundary: 'Official observations only. This feed does not include analyst consensus, real-time market prices, or forecasts.',
  }
  const anyAvailable = payload.claims.available || payload.labor.available || payload.treasury.available
  return json(payload, anyAvailable ? 200 : 503)
})