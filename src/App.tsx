import { useEffect, useState } from 'react'
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  BadgeCheck,
  Check,
  ChevronDown,
  CircleAlert,
  Clock3,
  FileImage,
  FileText,
  Globe2,
  History,
  LayoutDashboard,
  LockKeyhole,
  Mail,
  Menu,
  MessageSquareText,
  ScanLine,
  Search,
  Settings2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
  Bell,
} from 'lucide-react'
import { analyzeContent, clearCloudScans, completeGmailConnection, connectGmail, deleteAccount, deleteCloudScan, disconnectGmail, getCloudScans, getGmailStatus, getServiceHealth, saveCloudScan } from './api'
import type { Analysis, ScanRecord, ScanType } from './types'
import './App.css'

type Page = 'landing' | 'overview' | 'message' | 'url' | 'email' | 'image' | 'history' | 'settings'

const scanLabels: Record<ScanType, string> = {
  message: 'Message scanner',
  url: 'URL analyzer',
  email: 'Email analyzer',
  image: 'Screenshot analyzer',
}
const storeKey = 'fraud-shield-history-v1'
const consentKey = 'fraud-shield-history-consent'
const accentKey = 'fraud-shield-accent'

function readHistory(): ScanRecord[] {
  try {
    const stored = localStorage.getItem(storeKey)
    return stored ? (JSON.parse(stored) as ScanRecord[]) : []
  } catch {
    return []
  }
}

function App() {
  const [page, setPage] = useState<Page>('landing')
  const [consent, setConsent] = useState(() => localStorage.getItem(consentKey) === 'true')
  const [history, setHistory] = useState<ScanRecord[]>(() =>
    localStorage.getItem(consentKey) === 'true' ? readHistory() : [],
  )
  const [activeRecord, setActiveRecord] = useState<ScanRecord | null>(null)
  const [mobileNav, setMobileNav] = useState(false)
  const [accent, setAccent] = useState<'cyan' | 'violet'>(() =>
    localStorage.getItem(accentKey) === 'violet' ? 'violet' : 'cyan',
  )
  const [apiStatus, setApiStatus] = useState<'checking' | 'ready' | 'setup' | 'offline'>('checking')
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>('default')

  useEffect(() => {
    document.documentElement.dataset.accent = accent
    localStorage.setItem(accentKey, accent)
  }, [accent])

  useEffect(() => {
    let active = true
    getServiceHealth()
      .then((health) => {
        if (active) setApiStatus(health.gemini_configured ? 'ready' : 'setup')
      })
      .catch(() => {
        if (active) setApiStatus('offline')
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (consent) localStorage.setItem(storeKey, JSON.stringify(history))
  }, [consent, history])

  useEffect(() => {
    let active = true
    getCloudScans(100)
      .then(({ scans }) => {
        if (!active) return
        setHistory((current) => {
          const byId = new Map(current.map((record) => [record.id, record]))
          scans.forEach((record) => byId.set(record.id, record))
          return Array.from(byId.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        })
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/sw.js').catch(() => undefined)
    }
  }, [])

  useEffect(() => {
    if ('Notification' in window) setNotificationPermission(Notification.permission)
  }, [])

  async function enableNotifications() {
    if (!('Notification' in window) || notificationPermission === 'denied') return
    const permission = await Notification.requestPermission()
    setNotificationPermission(permission)
  }

  function navigate(next: Page) {
    setPage(next)
    setMobileNav(false)
    setActiveRecord(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function addAnalysis(type: ScanType, analysis: Analysis) {
    const record: ScanRecord = {
      id: crypto.randomUUID(),
      type,
      createdAt: new Date().toISOString(),
      analysis,
    }
    setHistory((current) => [record, ...current])
    setActiveRecord(record)
    void saveCloudScan(record).catch(() => undefined)
  }

  function updateConsent(next: boolean) {
    setConsent(next)
    localStorage.setItem(consentKey, String(next))
    if (!next) {
      localStorage.removeItem(storeKey)
      setHistory([])
    }
  }

  function clearHistory() {
    localStorage.removeItem(storeKey)
    setHistory([])
    setActiveRecord(null)
    void clearCloudScans().catch(() => undefined)
  }

  if (page === 'landing') return <Landing onStart={() => navigate('overview')} onNavigate={navigate} />

  const pageTitles: Record<Exclude<Page, 'landing'>, string> = {
    overview: 'Overview',
    message: 'Message scanner',
    url: 'URL analyzer',
    email: 'Email analyzer',
    image: 'Screenshot analyzer',
    history: 'Scan history',
    settings: 'Settings',
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? 'sidebar-open' : ''}`}>
        <button className="brand brand-button" onClick={() => navigate('overview')} aria-label="Fraud Shield dashboard">
          <span className="brand-mark">
            <ShieldCheck size={19} />
          </span>
          <span className="brand-name">
            FRAUD<span>SHIELD</span>
          </span>
        </button>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          <NavItem
            icon={<LayoutDashboard size={17} />}
            label="Overview"
            active={page === 'overview'}
            onClick={() => navigate('overview')}
          />
          <div className="nav-group-label">THREAT ANALYSIS</div>
          <NavItem
            icon={<MessageSquareText size={17} />}
            label="Message scanner"
            active={page === 'message'}
            onClick={() => navigate('message')}
          />
          <NavItem
            icon={<Globe2 size={17} />}
            label="URL analyzer"
            active={page === 'url'}
            onClick={() => navigate('url')}
          />
          <NavItem
            icon={<FileText size={17} />}
            label="Email analyzer"
            active={page === 'email'}
            onClick={() => navigate('email')}
          />
          <NavItem
            icon={<FileImage size={17} />}
            label="Screenshot analyzer"
            active={page === 'image'}
            onClick={() => navigate('image')}
          />
          <div className="nav-group-label nav-group-spaced">MANAGE</div>
          <NavItem
            icon={<History size={17} />}
            label="Scan history"
            active={page === 'history'}
            onClick={() => navigate('history')}
            count={history.length || undefined}
          />
          <NavItem
            icon={<Settings2 size={17} />}
            label="Settings"
            active={page === 'settings'}
            onClick={() => navigate('settings')}
          />
        </nav>
        <div className="sidebar-bottom">
          <div className="privacy-chip">
            <span className="privacy-dot" /> Your data stays yours
          </div>
          <div className="profile-row">
            <div className="avatar">FS</div>
            <div className="profile-copy">
              <strong>Personal workspace</strong>
              <span>Free plan</span>
            </div>
            <ChevronDown size={15} />
          </div>
        </div>
      </aside>
      {mobileNav && (
        <button className="nav-backdrop" onClick={() => setMobileNav(false)} aria-label="Close navigation" />
      )}

      <main className="main-shell">
        <header className="topbar">
          <button className="icon-button mobile-menu" onClick={() => setMobileNav(true)} aria-label="Open navigation">
            <Menu size={19} />
          </button>
          <div className="breadcrumb">
            <span>Workspace</span>
            <span className="breadcrumb-slash">/</span>
            <strong>{pageTitles[page]}</strong>
          </div>
          <div className="topbar-actions">
            <div className={`system-status service-${apiStatus}`}>
              <span className="status-dot" /> Analysis service{' '}
              <span className="status-label">
                {apiStatus === 'ready'
                  ? 'ready'
                  : apiStatus === 'setup'
                    ? 'setup needed'
                    : apiStatus === 'checking'
                      ? 'checking'
                      : 'offline'}
              </span>
            </div>
            <div className="top-avatar" aria-label="Personal workspace">A</div>
          </div>
        </header>
        <div className="page-content">
          {page === 'overview' && <Overview history={history} consent={consent} onNavigate={navigate} />}
          {(['message', 'url', 'email', 'image'] as ScanType[]).includes(page as ScanType) && (
            <ScannerPage type={page as ScanType} record={activeRecord} onAnalyze={addAnalysis} />
          )}
          {page === 'history' && (
            <HistoryPage
              history={history}
              consent={consent}
              onDelete={(id) => {
                setHistory((items) => items.filter((item) => item.id !== id))
                void deleteCloudScan(id).catch(() => undefined)
              }}
              onOpen={setActiveRecord}
              activeRecord={activeRecord}
            />
          )}
          {page === 'settings' && (
            <SettingsPage
              consent={consent}
              onConsentChange={updateConsent}
              onClear={clearHistory}
              accent={accent}
              onAccentChange={setAccent}
              notificationPermission={notificationPermission}
              onEnableNotifications={enableNotifications}
            />
          )}
        </div>
      </main>
    </div>
  )
}

function NavItem({
  icon,
  label,
  active,
  onClick,
  count,
}: {
  icon: React.ReactNode
  label: string
  active: boolean
  onClick: () => void
  count?: number
}) {
  return (
    <button className={`nav-item ${active ? 'nav-active' : ''}`} onClick={onClick}>
      {icon}
      <span>{label}</span>
      {count !== undefined && <span className="nav-count">{count}</span>}
    </button>
  )
}

function Landing({ onStart, onNavigate }: { onStart: () => void; onNavigate: (page: Page) => void }) {
  return (
    <div className="landing">
      <header className="landing-nav">
        <button className="brand brand-button" onClick={onStart} aria-label="Fraud Shield home">
          <span className="brand-mark">
            <ShieldCheck size={19} />
          </span>
          <span className="brand-name">
            FRAUD<span>SHIELD</span>
          </span>
        </button>
        <nav className="landing-links">
          <a href="#how-it-works">How it works</a>
          <a href="#capabilities">Capabilities</a>
          <a href="#privacy">Privacy</a>
        </nav>
        <div className="landing-actions">
          <button className="nav-signin" onClick={onStart}>
            Open workspace
          </button>
          <button className="button button-primary nav-cta" onClick={onStart}>
            Analyze a threat <ArrowRight size={15} />
          </button>
        </div>
      </header>
      <section className="landing-hero">
        <div className="hero-copy">
          <div className="eyebrow">
            <span className="eyebrow-pulse" /> PERSONAL THREAT INTELLIGENCE
          </div>
          <h1>
            Think before you trust.
            <br />
            <span>Detect before you lose.</span>
          </h1>
          <p>Suspicious message? Unfamiliar link? Get a clear, AI-assisted read on the warning signs before you act.</p>
          <div className="hero-actions">
            <button className="button button-primary button-large" onClick={onStart}>
              Analyze a threat <ArrowRight size={17} />
            </button>
            <a className="button button-quiet button-large" href="#capabilities">
              Explore features <ArrowDownRight size={16} />
            </a>
          </div>
          <div className="hero-reassurance">
            <LockKeyhole size={14} />
            <span>Your content is analyzed on demand. No link is opened.</span>
          </div>
        </div>
        <div className="hero-art" aria-label="Fraud Shield threat analysis preview">
          <div className="art-grid" />
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <div className="orbit orbit-three" />
          <div className="core-shield">
            <div className="core-inner">
              <ShieldCheck size={55} strokeWidth={1.35} />
            </div>
          </div>
          <div className="signal signal-top">
            <span className="signal-icon">
              <MessageSquareText size={15} />
            </span>
            <span>
              <b>Example message</b>
              <small>Urgency phrase marker</small>
            </span>
            <i className="signal-warning">!</i>
          </div>
          <div className="signal signal-bottom">
            <span className="signal-icon signal-link">
              <Globe2 size={15} />
            </span>
            <span>
              <b>URL pattern preview</b>
              <small>Lookalike structure marker</small>
            </span>
            <span className="signal-score">EXAMPLE</span>
          </div>
          <div className="art-caption">
            <span className="caption-line" /> ILLUSTRATIVE · NOT A LIVE SCAN
          </div>
        </div>
        <div className="hero-footnote">
          <span>01</span>
          <span className="footnote-rule" /> A calmer way to check what feels off
        </div>
      </section>
      <div className="trust-strip">
        <div>
          <span className="trust-icon">
            <ScanLine size={17} />
          </span>
          <span>
            <b>Four ways to investigate</b>
            <small>Messages, links, email and screenshots</small>
          </span>
        </div>
        <div>
          <span className="trust-icon">
            <BadgeCheck size={17} />
          </span>
          <span>
            <b>Explainable assessments</b>
            <small>Understand the signals, not just a score</small>
          </span>
        </div>
        <div>
          <span className="trust-icon">
            <LockKeyhole size={17} />
          </span>
          <span>
            <b>Privacy by choice</b>
            <small>History is saved only with your consent</small>
          </span>
        </div>
      </div>
      <section className="landing-section how-section" id="how-it-works">
        <div className="section-kicker">A SECOND LOOK, IN THREE STEPS</div>
        <div className="section-heading-row">
          <h2>
            Clarity before
            <br />
            you click.
          </h2>
          <p>
            Fraud attempts are designed to rush you. Fraud Shield gives you space to inspect the details and choose your
            next move.
          </p>
        </div>
        <div className="steps-grid">
          <Step
            number="01"
            title="Bring the evidence"
            text="Paste a message, share email text, check a URL, or upload a screenshot."
          />
          <Step
            number="02"
            title="Review the signals"
            text="AI highlights suspicious patterns and explains where it may be uncertain."
          />
          <Step
            number="03"
            title="Choose your next step"
            text="Get practical recommendations. When in doubt, verify through a known, trusted channel."
          />
        </div>
      </section>
      <section className="landing-section capability-section" id="capabilities">
        <div className="capability-head">
          <div>
            <div className="section-kicker">ONE WORKSPACE, FOUR LENSES</div>
            <h2>
              Look closer at
              <br />
              what doesn't add up.
            </h2>
          </div>
          <button className="text-link" onClick={() => onNavigate('overview')}>
            Open workspace <ArrowRight size={15} />
          </button>
        </div>
        <div className="capability-grid">
          <Capability
            icon={<MessageSquareText size={19} />}
            title="Message scanner"
            text="Spot pressure tactics, unusual requests, and suspicious wording in texts and DMs."
            onClick={() => onNavigate('message')}
          />
          <Capability
            icon={<Globe2 size={19} />}
            title="URL analyzer"
            text="Inspect domain structure and URL patterns without visiting the submitted address."
            onClick={() => onNavigate('url')}
          />
          <Capability
            icon={<FileText size={19} />}
            title="Email analyzer"
            text="Review sender claims, payment instructions, credential requests, and embedded links."
            onClick={() => onNavigate('email')}
          />
          <Capability
            icon={<FileImage size={19} />}
            title="Screenshot analyzer"
            text="Use visual AI to inspect the visible content of a suspicious message or payment request."
            onClick={() => onNavigate('image')}
          />
        </div>
      </section>
      <section className="landing-section why-section">
        <div className="section-kicker">WHY FRAUD SHIELD</div>
        <div className="section-heading-row">
          <h2>
            Built to help you
            <br />
            pause, not panic.
          </h2>
          <p>Fraud attempts thrive on urgency and uncertainty. Fraud Shield gives you grounded signals and a moment to verify before acting.</p>
        </div>
        <div className="why-principles">
          <article><span>01</span><h3>Reasoning over verdicts</h3><p>See what raised concern and what could not be established from the evidence.</p></article>
          <article><span>02</span><h3>Inspect without visiting</h3><p>Submitted URLs are examined as text. The analyzer never opens the destination.</p></article>
          <article><span>03</span><h3>Advice you can act on</h3><p>Get practical steps like contacting an organization through a known, trusted channel.</p></article>
        </div>
      </section>
      <section className="privacy-band" id="privacy">
        <div className="privacy-visual">
          <div className="privacy-ring">
            <LockKeyhole size={25} />
          </div>
          <div className="privacy-orbit privacy-orbit-a" />
          <div className="privacy-orbit privacy-orbit-b" />
        </div>
        <div>
          <div className="section-kicker">BUILT FOR CAUTION</div>
          <h2>
            Your evidence.
            <br />
            Your call.
          </h2>
          <p>
            Submissions are sent to the configured analysis service only when you choose to scan. Scan history stays in
            this browser and is saved only when you opt in.
          </p>
          <button className="text-link" onClick={() => onNavigate('settings')}>
            Explore privacy settings <ArrowRight size={15} />
          </button>
        </div>
      </section>
      <footer className="landing-footer">
        <button className="brand brand-button" onClick={onStart}>
          <span className="brand-mark">
            <ShieldCheck size={17} />
          </span>
          <span className="brand-name">
            FRAUD<span>SHIELD</span>
          </span>
        </button>
        <span>Think Before You Trust. Detect Before You Lose.</span>
        <button className="footer-link" onClick={onStart}>
          Open workspace <ArrowRight size={14} />
        </button>
      </footer>
    </div>
  )
}

function Step({ number, title, text }: { number: string; title: string; text: string }) {
  return (
    <article className="step">
      <span className="step-number">{number}</span>
      <div className="step-mark">
        <span />
      </div>
      <h3>{title}</h3>
      <p>{text}</p>
    </article>
  )
}

function Capability({
  icon,
  title,
  text,
  onClick,
}: {
  icon: React.ReactNode
  title: string
  text: string
  onClick: () => void
}) {
  return (
    <button className="capability-item" onClick={onClick}>
      <span className="cap-icon">{icon}</span>
      <span className="cap-title">
        {title}
        <ArrowRight size={14} />
      </span>
      <span className="cap-text">{text}</span>
    </button>
  )
}

function Overview({ history, consent, onNavigate }: { history: ScanRecord[]; consent: boolean; onNavigate: (page: Page) => void }) {
  const highRisk = history.filter(
    (record) => record.analysis.risk_level === 'HIGH' || record.analysis.risk_level === 'CRITICAL',
  ).length
  const recent = history.slice(0, 4)
  return (
    <>
      <div className="welcome-row">
        <div>
          <div className="section-kicker">PERSONAL SECURITY WORKSPACE</div>
          <h1>
            Stay one step
            <br className="mobile-break" /> ahead.
          </h1>
          <p>A second opinion for the messages, links, and requests that don't feel right.</p>
        </div>
        <div className="welcome-date">
          <span className="welcome-date-dot" />
          PRIVATE WORKSPACE
        </div>
      </div>
      <div className="quick-scan-section">
        <div className="content-heading">
          <div>
            <h2>What would you like to check?</h2>
            <p>Choose an analyzer to start a new assessment.</p>
          </div>
          <span className="quick-count">
            {history.length} {history.length === 1 ? 'scan' : 'scans'} {consent ? 'saved' : 'this session'}
          </span>
        </div>
        <div className="quick-grid">
          <QuickScan
            icon={<MessageSquareText size={19} />}
            title="Suspicious message"
            detail="SMS, chat or social DM"
            onClick={() => onNavigate('message')}
          />
          <QuickScan
            icon={<Globe2 size={19} />}
            title="A web link"
            detail="Inspect URL patterns"
            onClick={() => onNavigate('url')}
          />
          <QuickScan
            icon={<FileText size={19} />}
            title="An email"
            detail="Sender, body and links"
            onClick={() => onNavigate('email')}
          />
          <QuickScan
            icon={<FileImage size={19} />}
            title="A screenshot"
            detail="Image-based review"
            onClick={() => onNavigate('image')}
          />
        </div>
      </div>
      <div className="overview-lower">
        <section className="panel recent-panel">
          <div className="panel-heading">
            <div>
              <h2>Recent activity</h2>
              <p>Your latest analyses</p>
            </div>
            <button className="text-link" onClick={() => onNavigate('history')}>
              View history <ArrowRight size={14} />
            </button>
          </div>
          {recent.length ? (
            <div className="recent-list">
              {recent.map((record) => (
                <RecentRow key={record.id} record={record} />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<History size={21} />}
              title="Nothing checked yet"
              text="Your analyses will appear here after your first check."
              action="Start a scan"
              onClick={() => onNavigate('message')}
            />
          )}
        </section>
        <section className="panel summary-panel">
          <div className="panel-heading">
            <div>
              <h2>Signal overview</h2>
              <p>{consent ? 'Based on your saved scans' : 'Based on scans this session'}</p>
            </div>
            <Activity size={17} className="muted-icon" />
          </div>
          {history.length ? (
            <>
              <div className="summary-number">
                {history.length}
                <span> total assessments</span>
              </div>
              <div className="risk-bar">
                <span
                  className="risk-bar-low"
                  style={{
                    width: `${(history.filter((r) => r.analysis.risk_level === 'LOW').length / history.length) * 100}%`,
                  }}
                />
                <span
                  className="risk-bar-med"
                  style={{
                    width: `${(history.filter((r) => r.analysis.risk_level === 'MEDIUM').length / history.length) * 100}%`,
                  }}
                />
                <span className="risk-bar-high" style={{ width: `${(highRisk / history.length) * 100}%` }} />
              </div>
              <div className="risk-legend">
                <span>
                  <i className="legend-low" />
                  Low <b>{history.filter((r) => r.analysis.risk_level === 'LOW').length}</b>
                </span>
                <span>
                  <i className="legend-med" />
                  Medium <b>{history.filter((r) => r.analysis.risk_level === 'MEDIUM').length}</b>
                </span>
                <span>
                  <i className="legend-high" />
                  High+ <b>{highRisk}</b>
                </span>
              </div>
              <div className="summary-note">
                <CircleAlert size={14} /> AI assessments are indicative, not calibrated probabilities.
              </div>
            </>
          ) : (
            <EmptyState
              icon={<Activity size={21} />}
              title="No signal data yet"
              text="Risk distribution appears here after an analysis."
            />
          )}
        </section>
      </div>
      <div className="dashboard-disclaimer">
        <Shield size={15} />
        <span>
          Fraud Shield can help surface warning signs, but it cannot guarantee detection. Independently verify important
          requests.
        </span>
      </div>
    </>
  )
}

function QuickScan({
  icon,
  title,
  detail,
  onClick,
}: {
  icon: React.ReactNode
  title: string
  detail: string
  onClick: () => void
}) {
  return (
    <button className="quick-card" onClick={onClick}>
      <span className="quick-icon">{icon}</span>
      <span className="quick-card-title">
        {title}
        <ArrowRight size={14} />
      </span>
      <span className="quick-card-detail">{detail}</span>
    </button>
  )
}

function EmptyState({
  icon,
  title,
  text,
  action,
  onClick,
}: {
  icon: React.ReactNode
  title: string
  text: string
  action?: string
  onClick?: () => void
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon">{icon}</span>
      <strong>{title}</strong>
      <p>{text}</p>
      {action && onClick && (
        <button className="text-link" onClick={onClick}>
          {action} <ArrowRight size={14} />
        </button>
      )}
    </div>
  )
}

function ScannerPage({
  type,
  record,
  onAnalyze,
}: {
  type: ScanType
  record: ScanRecord | null
  onAnalyze: (type: ScanType, analysis: Analysis) => void
}) {
  const [input, setInput] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const configs: Record<
    ScanType,
    { icon: React.ReactNode; title: string; subtitle: string; label: string; placeholder: string; helper: string }
  > = {
    message: {
      icon: <MessageSquareText size={18} />,
      title: 'Message scanner',
      subtitle:
        'Paste a message that feels unusual. We’ll look for pressure tactics, impersonation, and other warning signs.',
      label: 'MESSAGE CONTENT',
      placeholder: 'Paste the text of the message here…',
      helper: 'Remove personal details you do not need analyzed.',
    },
    url: {
      icon: <Globe2 size={18} />,
      title: 'URL analyzer',
      subtitle: 'Inspect the structure and signals in a URL without opening or fetching the page.',
      label: 'URL TO INSPECT',
      placeholder: 'https://example.com/account/verify',
      helper: 'The submitted URL is analyzed as text only and is never visited.',
    },
    email: {
      icon: <FileText size={18} />,
      title: 'Email analyzer',
      subtitle: 'Review suspicious emails for sender claims, urgent requests, payment changes, and links.',
      label: 'EMAIL CONTENT',
      placeholder: 'Paste the sender, subject, and body of the email…',
      helper: 'You can omit addresses and other identifying details.',
    },
    image: {
      icon: <FileImage size={18} />,
      title: 'Screenshot analyzer',
      subtitle: 'Upload an image of a suspicious message or payment-related communication for visual review.',
      label: 'SCREENSHOT',
      placeholder: '',
      helper: 'PNG, JPEG or WebP. Maximum file size: 5 MB.',
    },
  }
  const config = configs[type]

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview)
    }
  }, [preview])

  function selectImage(selected?: File) {
    if (!selected) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(selected.type)) {
      setError('Choose a PNG, JPEG or WebP image.')
      return
    }
    if (selected.size > 5 * 1024 * 1024) {
      setError('The image must be smaller than 5 MB.')
      return
    }
    setError('')
    setFile(selected)
    setPreview(URL.createObjectURL(selected))
  }

  function clearImage() {
    setFile(null)
    setPreview('')
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    if (type === 'image') {
      if (!file) {
        setError('Choose an image to analyze.')
        return
      }
    } else {
      const trimmed = input.trim()
      if (!trimmed) {
        setError('Add content before starting an analysis.')
        return
      }
      if (trimmed.length > 12000) {
        setError('Keep the submitted content under 12,000 characters.')
        return
      }
      if (type === 'url') {
        try {
          const parsed = new URL(trimmed)
          if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname.includes('.')) throw new Error()
        } catch {
          setError('Enter a complete web address beginning with http:// or https://.')
          return
        }
      }
    }
    setLoading(true)
    try {
      const content = type === 'image' ? file : input.trim()
      if (!content) throw new Error('Choose an image to analyze.')
      const result = await analyzeContent(type, content)
      onAnalyze(type, result)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The analysis could not be completed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="scanner-page">
      <div className="scanner-intro">
        <div className="section-kicker">THREAT ANALYSIS</div>
        <h1>{config.title}</h1>
        <p>{config.subtitle}</p>
      </div>
      <div className="scanner-layout">
        <form className="panel scanner-form" onSubmit={submit}>
          <div className="scanner-form-heading">
            <span className="scanner-type-icon">{config.icon}</span>
            <div>
              <strong>{config.label}</strong>
              <small>Content is sent securely for on-demand analysis.</small>
            </div>
          </div>
          {type === 'image' ? (
            <div className="upload-area" onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
              event.preventDefault()
              selectImage(event.dataTransfer.files[0])
            }}>
              {preview ? (
                <div className="image-preview">
                  <img src={preview} alt="Selected screenshot preview" />
                  <button
                    type="button"
                    className="remove-image"
                    onClick={clearImage}
                    aria-label="Remove image"
                  >
                    <X size={15} />
                  </button>
                </div>
              ) : (
                <label className="upload-prompt">
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(event) => selectImage(event.target.files?.[0])}
                  />
                  <span className="upload-icon">
                    <Upload size={20} />
                  </span>
                  <strong>Choose a screenshot</strong>
                  <span>or drop an image here</span>
                  <small>PNG, JPG, WEBP · MAX 5 MB</small>
                </label>
              )}
            </div>
          ) : (
            <>
              <textarea
                className="scan-input"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder={config.placeholder}
                rows={type === 'url' ? 3 : 9}
                maxLength={12001}
                aria-label={config.label}
              />
              <div className="input-meta">
                <span>{config.helper}</span>
                <span>{input.length.toLocaleString()} / 12,000</span>
              </div>
            </>
          )}
          {type === 'image' && file && (
            <div className="file-meta">
              <span>{file.name}</span>
              <span>{(file.size / 1024).toFixed(0)} KB</span>
            </div>
          )}
          {error && (
            <div className="form-error" role="alert">
              <CircleAlert size={15} />
              {error}
            </div>
          )}
          <button className="button button-primary analyze-button" type="submit" disabled={loading}>
            {loading ? (
              <>
                <span className="spinner" />
                Analyzing content…
              </>
            ) : (
              <>
                Analyze for warning signs <ArrowRight size={16} />
              </>
            )}
          </button>
          <p className="form-privacy">
            <LockKeyhole size={13} /> Never use a scan result as the only basis for a financial decision.
          </p>
        </form>
        <div className="result-column">
          {record ? (
            <AnalysisResult record={record} />
          ) : (
            <div className="panel result-empty">
              <div className="result-orb">
                <Sparkles size={22} />
              </div>
              <h2>Your assessment will appear here</h2>
              <p>Results include an indicative risk level, the signals detected, and practical next steps.</p>
              <div className="result-separator" />
              <div className="result-points">
                <span>
                  <Check size={14} /> Clear reasoning
                </span>
                <span>
                  <Check size={14} /> Explicit uncertainty
                </span>
                <span>
                  <Check size={14} /> No certainty claims
                </span>
              </div>
            </div>
          )}
          <div className="caution-note">
            <ShieldAlert size={16} />
            <span>
              <b>A note on accuracy</b> AI can miss context or misread legitimate content. Verify through a trusted
              channel before acting.
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

function AnalysisResult({ record }: { record: ScanRecord }) {
  const { analysis } = record
  return (
    <section className={`panel analysis-result risk-${analysis.risk_level.toLowerCase()}`}>
      <div className="result-topline">
        <span className="result-label">
          <span className="result-live-dot" /> ANALYSIS COMPLETE
        </span>
        <span className="result-time">
          <Clock3 size={12} /> JUST NOW
        </span>
      </div>
      <div className="risk-summary">
        <div className="risk-gauge" style={{ '--score': `${analysis.risk_score}%` } as React.CSSProperties}>
          <div>
            <strong>{analysis.risk_score}</strong>
            <small>/ 100</small>
          </div>
        </div>
        <div className="risk-copy">
          <span className={`risk-pill pill-${analysis.risk_level.toLowerCase()}`}>{analysis.risk_level} RISK</span>
          <h2>Indicative AI assessment</h2>
          <p>{analysis.summary}</p>
        </div>
      </div>
      <p className="score-disclaimer">
        This is an indicative AI assessment, not a calibrated probability or guarantee.
      </p>
      {analysis.extracted_text && (
        <div className="result-block">
          <h3>Visible text detected</h3>
          <p className="extracted-text">{analysis.extracted_text}</p>
        </div>
      )}
      {analysis.suspicious_phrases.length > 0 && (
        <div className="result-block">
          <h3>Suspicious phrases</h3>
          <div className="phrase-list">
            {analysis.suspicious_phrases.map((phrase, index) => (
              <span className="phrase-chip" key={`${phrase}-${index}`}>
                “{phrase}”
              </span>
            ))}
          </div>
        </div>
      )}
      <div className="result-block">
        <h3>Signals to review</h3>
        {analysis.red_flags.length ? (
          <ul className="flag-list">
            {analysis.red_flags.map((flag, index) => (
              <li key={`${flag}-${index}`}>
                <span className="flag-dot" />
                {flag}
              </li>
            ))}
          </ul>
        ) : (
          <p className="no-flags">
            No specific warning signs were identified. This does not establish that the content is safe.
          </p>
        )}
      </div>
      <div className="result-block">
        <h3>Why it may be suspicious</h3>
        <p>{analysis.explanation}</p>
      </div>
      <div className="result-block next-steps-block">
        <h3>Recommended next steps</h3>
        <ol>
          {analysis.recommended_actions.map((action, index) => (
            <li key={`${action}-${index}`}>
              <span>{String(index + 1).padStart(2, '0')}</span>
              {action}
            </li>
          ))}
        </ol>
      </div>
      <div className="uncertainty-box">
        <CircleAlert size={15} />
        <div>
          <strong>Uncertainty</strong>
          <p>{analysis.uncertainty}</p>
        </div>
      </div>
      {analysis.domain && (
        <div className="url-details">
          <span>
            <b>Domain</b>
            {analysis.domain}
          </span>
          <span>
            <b>Connection</b>
            {analysis.uses_https ? 'HTTPS present' : 'No HTTPS'}
          </span>
          <span>
            <b>Reputation</b>
            {analysis.reputation_status ?? 'Not checked'}
          </span>
        </div>
      )}
    </section>
  )
}

function RecentRow({ record }: { record: ScanRecord }) {
  const icons: Record<ScanType, React.ReactNode> = {
    message: <MessageSquareText size={16} />,
    url: <Globe2 size={16} />,
    email: <FileText size={16} />,
    image: <FileImage size={16} />,
  }
  return (
    <div className="recent-row">
      <span className="recent-type-icon">{icons[record.type]}</span>
      <div className="recent-copy">
        <strong>{scanLabels[record.type]}</strong>
        <span>{record.analysis.summary}</span>
      </div>
      <span className={`table-risk risk-text-${record.analysis.risk_level.toLowerCase()}`}>
        {record.analysis.risk_level}
      </span>
      <span className="recent-date">{new Date(record.createdAt).toLocaleDateString()}</span>
    </div>
  )
}

function HistoryPage({
  history,
  consent,
  onDelete,
  onOpen,
  activeRecord,
}: {
  history: ScanRecord[]
  consent: boolean
  onDelete: (id: string) => void
  onOpen: (record: ScanRecord | null) => void
  activeRecord: ScanRecord | null
}) {
  const [filter, setFilter] = useState('all')
  const filtered = history.filter((record) => filter === 'all' || record.type === filter)
  return (
    <div className="history-page">
      <div className="scanner-intro">
        <div className="section-kicker">YOUR ACTIVITY</div>
        <h1>Scan history</h1>
        <p>{consent ? 'Assessments saved in this browser with your permission.' : 'Assessments are held in this session only. Enable history in Settings to keep them in this browser.'}</p>
      </div>
      <div className="history-toolbar">
        <div className="filter-tabs">
          <button className={filter === 'all' ? 'filter-active' : ''} onClick={() => setFilter('all')}>
            All <span>{history.length}</span>
          </button>
          {(['message', 'url', 'email', 'image'] as ScanType[]).map((type) => (
            <button key={type} className={filter === type ? 'filter-active' : ''} onClick={() => setFilter(type)}>
              {scanLabels[type].replace(' analyzer', '').replace(' scanner', '').replace('Screenshot', 'Image')}
            </button>
          ))}
        </div>
        <span className="history-count">{filtered.length} results</span>
      </div>
      {filtered.length ? (
        <div className="panel history-table">
          <div className="table-head">
            <span>TYPE</span>
            <span>SUMMARY</span>
            <span>RISK</span>
            <span>DATE</span>
            <span>ACTIONS</span>
          </div>
          {filtered.map((record) => (
            <div className="history-row" key={record.id}>
              <span className="history-type">
                <span className="recent-type-icon">
                  <ScanLine size={15} />
                </span>
                {scanLabels[record.type]}
              </span>
              <span className="history-summary">{record.analysis.summary}</span>
              <span className={`table-risk risk-text-${record.analysis.risk_level.toLowerCase()}`}>
                {record.analysis.risk_level}
              </span>
              <span className="history-date">{new Date(record.createdAt).toLocaleString()}</span>
              <span className="row-actions">
                <button title="View details" aria-label="View details" onClick={() => onOpen(record)}>
                  <Search size={15} />
                </button>
                <button title="Delete scan" aria-label="Delete scan" onClick={() => onDelete(record.id)}>
                  <X size={15} />
                </button>
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="panel history-empty">
          <EmptyState
            icon={<History size={21} />}
            title="No saved scans"
            text="Completed scans appear here after an analysis. Enable scan history in Settings to keep them across sessions."
          />
        </div>
      )}
      {activeRecord && (
        <div className="modal-backdrop" role="presentation" onClick={() => onOpen(null)}>
          <div
            className="history-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Scan details"
            onClick={(event) => event.stopPropagation()}
          >
            <button className="modal-close" onClick={() => onOpen(null)} aria-label="Close details">
              <X size={18} />
            </button>
            <h2>{scanLabels[activeRecord.type]}</h2>
            <p className="modal-date">{new Date(activeRecord.createdAt).toLocaleString()}</p>
            <AnalysisResult record={activeRecord} />
          </div>
        </div>
      )}
    </div>
  )
}

function SettingsPage({
  consent,
  onConsentChange,
  onClear,
  accent,
  onAccentChange,
  notificationPermission,
  onEnableNotifications,
}: {
  consent: boolean
  onConsentChange: (value: boolean) => void
  onClear: () => void
  accent: 'cyan' | 'violet'
  onAccentChange: (value: 'cyan' | 'violet') => void
  notificationPermission: NotificationPermission
  onEnableNotifications: () => void
}) {
  const [gmailStatus, setGmailStatus] = useState<'connecting' | 'connected' | 'disconnected' | 'error'>('connecting')

  useEffect(() => {
    let active = true
    const code = new URLSearchParams(window.location.search).get('code')
    if (code) {
      completeGmailConnection(code)
        .then(() => {
          if (active) setGmailStatus('connected')
          window.history.replaceState({}, '', window.location.pathname)
        })
        .catch(() => {
          if (active) setGmailStatus('error')
        })
    } else {
      getGmailStatus()
        .then((status) => {
          if (active) setGmailStatus(status.connected ? 'connected' : 'disconnected')
        })
        .catch(() => {
          if (active) setGmailStatus('error')
        })
    }
    return () => { active = false }
  }, [])

  function handleConnectGmail() {
    setGmailStatus('connecting')
    connectGmail()
      .then(({ authorization_url }) => window.location.assign(authorization_url))
      .catch(() => setGmailStatus('error'))
  }

  function handleDisconnectGmail() {
    setGmailStatus('disconnected')
    void disconnectGmail().catch(() => undefined)
  }

  return (
    <div className="settings-page">
      <div className="scanner-intro">
        <div className="section-kicker">PREFERENCES</div>
        <h1>Settings</h1>
        <p>Choose how this workspace handles your analysis data.</p>
      </div>
      <section className="panel settings-panel">
        <div className="settings-section-heading">
          <span className="settings-icon">
            <LockKeyhole size={17} />
          </span>
          <div>
            <h2>Privacy & data</h2>
            <p>Your scans are sent to the configured AI service only when you submit them.</p>
          </div>
        </div>
        <div className="setting-row">
          <div>
            <strong>Accent theme</strong>
            <p>Choose the highlight color used throughout this workspace.</p>
          </div>
          <div className="accent-options" role="radiogroup" aria-label="Accent theme">
            <button
              className={`accent-choice accent-cyan ${accent === 'cyan' ? 'accent-selected' : ''}`}
              role="radio"
              aria-checked={accent === 'cyan'}
              onClick={() => onAccentChange('cyan')}
            >
              <span />
              Cyan
            </button>
            <button
              className={`accent-choice accent-violet ${accent === 'violet' ? 'accent-selected' : ''}`}
              role="radio"
              aria-checked={accent === 'violet'}
              onClick={() => onAccentChange('violet')}
            >
              <span />
              Violet
            </button>
          </div>
        </div>
        <div className="setting-row">
          <div>
            <strong>Save scan history in this browser</strong>
            <p>
              Store completed results locally so they appear in your dashboard history. Content is not sent to a
              database.
            </p>
          </div>
          <button
            className={`toggle ${consent ? 'toggle-on' : ''}`}
            role="switch"
            aria-checked={consent}
            onClick={() => onConsentChange(!consent)}
            aria-label="Save scan history"
          >
            <span />
          </button>
        </div>
        <div className="setting-row">
          <div>
            <strong>Clear saved scans</strong>
            <p>Remove all scan history and summaries from this browser.</p>
          </div>
          <button className="button button-danger" onClick={onClear}>
            Clear history
          </button>
        </div>
        <div className="settings-callout">
          <CircleAlert size={16} />
          <span>
            Do not submit passwords, full card numbers, account recovery codes, or other secrets. Screenshot analysis
            cannot verify that a payment was made.
          </span>
        </div>
      </section>
      <section className="panel settings-panel">
        <div className="settings-section-heading">
          <span className="settings-icon">
            <ShieldCheck size={17} />
          </span>
          <div>
            <h2>About assessments</h2>
            <p>Fraud Shield provides indicators to support your judgment, not definitive verdicts.</p>
          </div>
        </div>
        <div className="about-grid">
          <div>
            <span>AI output</span>
            <strong>Indicative, not calibrated</strong>
          </div>
          <div>
            <span>URL handling</span>
            <strong>Text-only inspection, never fetched</strong>
          </div>
          <div>
            <span>Reputation checks</span>
            <strong>Not configured</strong>
          </div>
        </div>
      </section>
      <section className="panel settings-panel">
        <div className="settings-section-heading">
          <span className="settings-icon">
            <Mail size={17} />
          </span>
          <div>
            <h2>Gmail connection</h2>
            <p>Connect your Google account to enable email analysis and alerts.</p>
          </div>
        </div>
        <div className="setting-row">
          <div>
            <strong>Connection status</strong>
            <p>
              {gmailStatus === 'connected'
                ? 'Your Google account is connected.'
                : gmailStatus === 'disconnected'
                  ? 'Not connected. Analysis features are limited.'
                  : gmailStatus === 'connecting'
                    ? 'Connecting to Google...'
                    : 'Error connecting to Google.'}
            </p>
          </div>
          {gmailStatus === 'connected' ? (
            <button className="button button-danger" onClick={handleDisconnectGmail}>
              Disconnect
            </button>
          ) : (
            <button className="button" onClick={handleConnectGmail} disabled={gmailStatus === 'connecting'}>
              {gmailStatus === 'connecting' ? 'Connecting...' : 'Connect Google Account'}
            </button>
          )}
        </div>
        <div className="setting-row">
          <div>
            <strong>Data usage</strong>
            <p>
              Scans of email content are sent to the analysis service. No other data is shared without your consent.
            </p>
          </div>
        </div>
        <div className="setting-row">
          <div>
            <strong>Delete account and data</strong>
            <p>Permanently delete the authentication account and Fraud Shield cloud data.</p>
          </div>
          <button className="button button-danger" onClick={() => {
            if (window.confirm('Delete your account and all cloud scan history? This cannot be undone.')) {
              deleteAccount().then(() => window.location.reload()).catch(() => setGmailStatus('error'))
            }
          }}>Delete account</button>
        </div>
      </section>
      <section className="panel settings-panel">
        <div className="settings-section-heading">
          <span className="settings-icon">
            <Bell size={17} />
          </span>
          <div>
            <h2>Notifications</h2>
            <p>Control how this workspace can send you alerts and updates.</p>
          </div>
        </div>
        <div className="setting-row">
          <div>
            <strong>Browser notifications</strong>
            <p>
              {notificationPermission === 'granted'
                ? 'You will receive notifications for important alerts.'
                : notificationPermission === 'denied'
                  ? 'Notifications are blocked. You can enable them in your browser settings.'
                  : 'You can enable browser notifications for important alerts.'}
            </p>
          </div>
          <button
            className="button"
            onClick={onEnableNotifications}
            disabled={notificationPermission === 'granted' || notificationPermission === 'denied'}
          >
            {notificationPermission === 'granted' ? 'Enabled' : 'Enable notifications'}
          </button>
        </div>
      </section>
    </div>
  )
}

export default App
