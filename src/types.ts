export type ScanType = 'message' | 'url' | 'email' | 'image'
export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'

export interface Analysis {
  risk_level: RiskLevel
  risk_score: number
  summary: string
  suspicious_phrases: string[]
  red_flags: string[]
  explanation: string
  recommended_actions: string[]
  uncertainty: string
  confidence?: 'LOW' | 'MEDIUM' | 'HIGH' | null
  evidence?: string[]
  extracted_text?: string | null
  domain?: string | null
  uses_https?: boolean | null
  reputation_status?: string | null
}

export interface ScanRecord {
  id: string
  type: ScanType
  createdAt: string
  analysis: Analysis
}