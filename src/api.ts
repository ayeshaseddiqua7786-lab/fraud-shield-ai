import type { Analysis, ScanType } from './types'
import { auth } from './firebase'

const apiBase = (
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_API_BASE_URL ||
  ''
).replace(/\/$/, '')

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

function isAnalysis(value: unknown): value is Analysis {
  if (!value || typeof value !== 'object') return false
  const analysis = value as Record<string, unknown>
  const optionalString = (field: string) =>
    analysis[field] === undefined || analysis[field] === null || typeof analysis[field] === 'string'

  return (
    ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(analysis.risk_level as string) &&
    Number.isInteger(analysis.risk_score) &&
    (analysis.risk_score as number) >= 0 &&
    (analysis.risk_score as number) <= 100 &&
    typeof analysis.summary === 'string' &&
    isStringArray(analysis.suspicious_phrases) &&
    isStringArray(analysis.red_flags) &&
    typeof analysis.explanation === 'string' &&
    isStringArray(analysis.recommended_actions) &&
    analysis.recommended_actions.length > 0 &&
    typeof analysis.uncertainty === 'string' &&
    (analysis.confidence === undefined || analysis.confidence === null || ['LOW', 'MEDIUM', 'HIGH'].includes(analysis.confidence as string)) &&
    (analysis.evidence === undefined || analysis.evidence === null || isStringArray(analysis.evidence)) &&
    optionalString('extracted_text') &&
    optionalString('domain') &&
    optionalString('reputation_status') &&
    (analysis.uses_https === undefined || analysis.uses_https === null || typeof analysis.uses_https === 'boolean')
  )
}

async function authorizedHeaders(includeJson = true): Promise<Record<string, string>> {
  if (!auth?.currentUser) throw new Error('Sign in to access your account data.')
  const token = await auth.currentUser.getIdToken()
  return {
    Authorization: `Bearer ${token}`,
    ...(includeJson ? { 'Content-Type': 'application/json' } : {}),
  }
}

export async function getServiceHealth(): Promise<{ gemini_configured: boolean }> {
  const response = await fetch(`${apiBase}/api/health`, { signal: AbortSignal.timeout(5_000) })
  if (!response.ok) throw new Error('Analysis service unavailable')
  return response.json() as Promise<{ gemini_configured: boolean }>
}

export async function analyzeContent(type: ScanType, content: string | File): Promise<Analysis> {
  const isImage = type === 'image'
  const endpoint = `${apiBase}/api/analyze/${type}`
  let body: BodyInit
  if (isImage) {
    if (!(content instanceof File)) throw new Error('Choose an image to analyze.')
    const formData = new FormData()
    formData.append('file', content)
    body = formData
  } else {
    if (typeof content !== 'string') throw new Error('Enter text to analyze.')
    body = JSON.stringify({ content })
  }

  let response: Response
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: isImage ? undefined : { 'Content-Type': 'application/json' },
      body,
      signal: AbortSignal.timeout(30_000),
    })
  } catch (reason) {
    if (reason instanceof DOMException && reason.name === 'TimeoutError') {
      throw new Error('Analysis request timed out. Please try again.')
    }
    throw new Error('Analysis service is unavailable. Start the FastAPI backend and try again.')
  }

  const payload: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const detail = payload && typeof payload === 'object' && 'detail' in payload && typeof payload.detail === 'string'
      ? payload.detail
      : 'Analysis could not be completed. Please try again.'
    throw new Error(detail)
  }
  if (!isAnalysis(payload)) {
    throw new Error('The analysis service returned an invalid response. No result was saved.')
  }
  return payload
}

export async function getProfile() {
  const response = await fetch(`${apiBase}/api/me/profile`, { headers: await authorizedHeaders(false) })
  if (!response.ok) throw new Error('Profile could not be loaded.')
  return response.json()
}

export async function updateProfileData(data: { display_name?: string; photo_url?: string | null }) {
  const response = await fetch(`${apiBase}/api/me/profile`, {
    method: 'POST', headers: await authorizedHeaders(), body: JSON.stringify(data),
  })
  if (!response.ok) throw new Error('Profile could not be updated.')
  return response.json()
}

export async function saveCloudScan(record: { id: string; type: ScanType; createdAt: string; analysis: Analysis }) {
  const response = await fetch(`${apiBase}/api/me/scans`, {
    method: 'POST', headers: await authorizedHeaders(), body: JSON.stringify(record),
  })
  if (!response.ok) throw new Error('The scan could not be synchronized to the cloud.')
  return response.json()
}

export async function getCloudScans(limit = 50, type?: ScanType) {
  const query = new URLSearchParams({ limit: String(limit) })
  if (type) query.set('scan_type', type)
  const response = await fetch(`${apiBase}/api/me/scans?${query}`, { headers: await authorizedHeaders(false) })
  if (!response.ok) throw new Error('Cloud scan history could not be loaded.')
  return response.json() as Promise<{ scans: Array<{ id: string; type: ScanType; createdAt: string; analysis: Analysis }> }>
}

export async function deleteCloudScan(id: string) {
  await fetch(`${apiBase}/api/me/scans/${encodeURIComponent(id)}`, {
    method: 'DELETE', headers: await authorizedHeaders(false),
  })
}

export async function clearCloudScans() {
  await fetch(`${apiBase}/api/me/scans`, { method: 'DELETE', headers: await authorizedHeaders(false) })
}

export async function getPreferences() {
  const response = await fetch(`${apiBase}/api/me/preferences`, { headers: await authorizedHeaders(false) })
  if (!response.ok) throw new Error('Preferences could not be loaded.')
  return response.json()
}

export async function updatePreferences(preferences: Record<string, unknown>) {
  const response = await fetch(`${apiBase}/api/me/preferences`, {
    method: 'POST', headers: await authorizedHeaders(), body: JSON.stringify(preferences),
  })
  if (!response.ok) throw new Error('Preferences could not be saved.')
  return response.json()
}

export async function getGmailStatus() {
  const response = await fetch(`${apiBase}/api/me/gmail/status`, { headers: await authorizedHeaders(false) })
  if (!response.ok) throw new Error('Gmail status could not be loaded.')
  return response.json() as Promise<{ connected: boolean; email: string | null }>
}

export async function connectGmail() {
  const response = await fetch(`${apiBase}/api/me/gmail/connect`, { headers: await authorizedHeaders(false) })
  if (!response.ok) throw new Error('Gmail OAuth could not be started.')
  return response.json() as Promise<{ authorization_url: string }>
}

export async function completeGmailConnection(code: string) {
  const response = await fetch(`${apiBase}/api/me/gmail/callback`, {
    method: 'POST', headers: await authorizedHeaders(), body: JSON.stringify({ code }),
  })
  if (!response.ok) throw new Error('Gmail authorization could not be completed.')
  return response.json()
}

export async function disconnectGmail() {
  await fetch(`${apiBase}/api/me/gmail`, { method: 'DELETE', headers: await authorizedHeaders(false) })
}

export async function getGmailMessages(limit = 10) {
  const response = await fetch(`${apiBase}/api/me/gmail/messages?limit=${limit}`, { headers: await authorizedHeaders(false) })
  if (!response.ok) throw new Error('Gmail messages could not be synchronized.')
  return response.json() as Promise<{ messages: Array<Record<string, unknown>> }>
}

export async function deleteAccount() {
  const response = await fetch(`${apiBase}/api/me`, { method: 'DELETE', headers: await authorizedHeaders(false) })
  if (!response.ok) throw new Error('Account deletion could not be completed.')
  return response.json()
}