import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  ArrowDownRight,
  ArrowRight,
  Bookmark,
  Check,
  Clock3,
  ExternalLink,
  Globe2,
  LoaderCircle,
  MessageCircle,
  Radio,
  Send,
  Settings2,
  Search,
  Share2,
  Sparkles,
  Zap,
} from 'lucide-react'
import './App.css'

const TOPICS = ['For you', 'All signals', 'Research', 'Business', 'Policy', 'Products'] as const
type Topic = (typeof TOPICS)[number]
type PreferenceTopic = Exclude<Topic, 'For you' | 'All signals'>
type RegionCode = 'US' | 'GB' | 'IN' | 'CA' | 'AU' | 'SG'
type BriefMode = 'extractive' | 'ollama'

const REGIONS: { code: RegionCode; label: string }[] = [
  { code: 'US', label: 'United States' },
  { code: 'GB', label: 'United Kingdom' },
  { code: 'IN', label: 'India' },
  { code: 'CA', label: 'Canada' },
  { code: 'AU', label: 'Australia' },
  { code: 'SG', label: 'Singapore' },
]
const PREFERENCE_TOPICS: PreferenceTopic[] = ['Research', 'Business', 'Policy', 'Products']

interface CoverageSource {
  id: string
  name: string
  link: string
  publisherUrl: string
  sourceType: string
  publishedAt: string
}

interface Story {
  id: string
  sourceIds: string[]
  title: string
  description: string
  publisherSummary: string
  link: string
  source: string
  publisherUrl: string
  sourceType: string
  briefingSource: string
  briefingSourceUrl: string
  publishedAt: string
  topic: PreferenceTopic
  sources: CoverageSource[]
  coverageCount: number
}

interface FeedSourceStatus {
  name: string
  kind: 'search' | 'publisher'
  available: boolean
  feedCount?: number
  error?: string
}

interface NewsResponse {
  items: Story[]
  sourceStatus: FeedSourceStatus[]
  updatedAt: string
  region: { code: RegionCode; label: string }
}

interface ReaderPreferences {
  interests: PreferenceTopic[]
  mutedSources: string[]
}

interface BriefingResult {
  mode: BriefMode
  summary: string
  keyPoints?: string[]
  caveat?: string
  source: string
  sourceUrl: string
  model?: string
}

interface BriefingState {
  storyId: string
  mode: BriefMode
  loading: boolean
  error?: string
  result?: BriefingResult
}

interface CoverageState {
  sources: CoverageSource[]
  coverageCount: number
  searchedAt?: string
  loading: boolean
  error?: string
}

function readSavedIds(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem('signal-saved-stories') ?? '[]')
    return Array.isArray(saved) && saved.every((id) => typeof id === 'string') ? saved : []
  } catch (error) {
    console.warn('Saved stories could not be read from local storage.', error)
    return []
  }
}

function isStorySnapshot(value: unknown): value is Story {
  if (!value || typeof value !== 'object') return false
  const story = value as Partial<Story>
  return typeof story.id === 'string'
    && typeof story.title === 'string'
    && typeof story.source === 'string'
    && typeof story.link === 'string'
    && Array.isArray(story.sourceIds)
    && story.sourceIds.every((id) => typeof id === 'string')
    && Array.isArray(story.sources)
    && story.sources.every((source) => typeof source.id === 'string' && typeof source.name === 'string')
}

function readSavedStories(): Story[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem('signal-saved-story-snapshots') ?? '[]')
    return Array.isArray(saved) ? saved.filter(isStorySnapshot) : []
  } catch (error) {
    console.warn('Saved story details could not be read from local storage.', error)
    return []
  }
}

function readRegion(): RegionCode {
  const saved = localStorage.getItem('signal-region')
  return REGIONS.find((region) => region.code === saved)?.code ?? 'US'
}

function readPreferences(): ReaderPreferences {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem('signal-preferences') ?? '{}')
    if (!saved || typeof saved !== 'object') return { interests: [], mutedSources: [] }
    const values = saved as { interests?: unknown; mutedSources?: unknown }
    const savedInterests = Array.isArray(values.interests)
      ? values.interests.filter((item): item is string => typeof item === 'string')
      : []
    return {
      interests: PREFERENCE_TOPICS.filter((item) => savedInterests.includes(item)),
      mutedSources: Array.isArray(values.mutedSources)
        ? values.mutedSources.filter((item): item is string => typeof item === 'string')
        : [],
    }
  } catch (error) {
    console.warn('Reader preferences could not be read from local storage.', error)
    return { interests: [], mutedSources: [] }
  }
}

function timeAgo(value: string): string {
  const date = new Date(value)
  const elapsedMinutes = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60_000))

  if (elapsedMinutes < 1) return 'Just now'
  if (elapsedMinutes < 60) return `${elapsedMinutes}m ago`
  if (elapsedMinutes < 1_440) return `${Math.floor(elapsedMinutes / 60)}h ago`
  return `${Math.floor(elapsedMinutes / 1_440)}d ago`
}

function App() {
  const [topic, setTopic] = useState<Topic>('All signals')
  const [region, setRegion] = useState<RegionCode>(readRegion)
  const [stories, setStories] = useState<Story[]>([])
  const [sourceStatus, setSourceStatus] = useState<FeedSourceStatus[]>([])
  const [updatedAt, setUpdatedAt] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [savedIds, setSavedIds] = useState<string[]>(readSavedIds)
  const [savedStories, setSavedStories] = useState<Story[]>(readSavedStories)
  const [showSaved, setShowSaved] = useState(false)
  const [refreshCount, setRefreshCount] = useState(0)
  const [toast, setToast] = useState('')
  const [preferences, setPreferences] = useState<ReaderPreferences>(readPreferences)
  const [preferencesOpen, setPreferencesOpen] = useState(false)
  const [ollamaModels, setOllamaModels] = useState<string[]>([])
  const [ollamaStatus, setOllamaStatus] = useState<'checking' | 'available' | 'offline'>('checking')
  const [ollamaError, setOllamaError] = useState('')
  const [selectedModel, setSelectedModel] = useState('')
  const [ollamaRefreshCount, setOllamaRefreshCount] = useState(0)
  const [briefing, setBriefing] = useState<BriefingState | null>(null)
  const [coverageByStory, setCoverageByStory] = useState<Record<string, CoverageState>>({})
  const searchInput = useRef<HTMLInputElement>(null)
  const newsSection = useRef<HTMLElement>(null)

  function refreshFeed() {
    setLoading(true)
    setError('')
    setRefreshCount((count) => count + 1)
  }

  function showSavedStories() {
    setShowSaved(true)
    if (topic !== 'All signals') {
      setLoading(true)
      setError('')
      setTopic('All signals')
    }
    window.requestAnimationFrame(() => {
      newsSection.current?.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        block: 'start',
      })
    })
  }

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    const params = new URLSearchParams()
    if (topic !== 'All signals' && topic !== 'For you') params.set('topic', topic)
    params.set('region', region)
    if (refreshCount > 0) params.set('fresh', '1')

    fetch(`/api/news?${params.toString()}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) {
          const body = (await response.json()) as { error?: string }
          throw new Error(body.error ?? 'The live news feed could not be loaded.')
        }
        return (await response.json()) as NewsResponse
      })
      .then((data) => {
        if (!active) return
        setStories(data.items)
        setSourceStatus(data.sourceStatus ?? [])
        setUpdatedAt(data.updatedAt)
      })
      .catch((cause: unknown) => {
        if (!active || (cause instanceof DOMException && cause.name === 'AbortError')) return
        setError(cause instanceof Error ? cause.message : 'The live news feed could not be loaded.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [topic, region, refreshCount])

  useEffect(() => {
    const interval = window.setInterval(refreshFeed, 5 * 60_000)
    return () => window.clearInterval(interval)
  }, [])

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      const target = event.target
      const isTyping = target instanceof HTMLElement
        && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
      if (event.key !== '/' || isTyping || event.ctrlKey || event.metaKey || event.altKey) return
      event.preventDefault()
      searchInput.current?.focus()
    }

    window.addEventListener('keydown', focusSearch)
    return () => window.removeEventListener('keydown', focusSearch)
  }, [])

  useEffect(() => {
    localStorage.setItem('signal-saved-stories', JSON.stringify(savedIds))
  }, [savedIds])

  useEffect(() => {
    localStorage.setItem('signal-saved-story-snapshots', JSON.stringify(savedStories))
  }, [savedStories])

  useEffect(() => {
    localStorage.setItem('signal-region', region)
  }, [region])

  useEffect(() => {
    localStorage.setItem('signal-preferences', JSON.stringify(preferences))
  }, [preferences])

  useEffect(() => {
    let active = true
    async function checkOllama() {
      try {
        const response = await fetch('/api/ollama/models')
        const data = (await response.json()) as { available: boolean; models: string[]; error?: string }
        if (!response.ok) throw new Error(data.error ?? 'Could not check the local Ollama service.')
        if (!active) return
        setOllamaModels(data.models)
        setOllamaStatus(data.available ? 'available' : 'offline')
        setOllamaError(data.error ?? '')
      } catch (cause) {
        if (!active) return
        setOllamaModels([])
        setOllamaStatus('offline')
        setOllamaError(cause instanceof Error ? cause.message : 'Could not check the local Ollama service.')
      }
    }
    void checkOllama()
    return () => { active = false }
  }, [ollamaRefreshCount])

  useEffect(() => {
    if (!toast) return
    const timeout = window.setTimeout(() => setToast(''), 2_500)
    return () => window.clearTimeout(timeout)
  }, [toast])

  const visibleStories = useMemo(() => {
    const savedFromCurrentFeed = stories.filter((story) => savedIds.includes(story.id) || story.sourceIds.some((id) => savedIds.includes(id)))
    const savedSnapshotIds = new Set(savedStories.map((story) => story.id))
    let matching = showSaved
      ? [...savedStories, ...savedFromCurrentFeed.filter((story) => !savedSnapshotIds.has(story.id))]
      : stories
    if (!showSaved && topic === 'For you' && preferences.interests.length > 0) {
      matching = matching.filter((story) => preferences.interests.includes(story.topic))
    }
    if (!showSaved && topic !== 'For you' && topic !== 'All signals') {
      matching = matching.filter((story) => story.topic === topic)
    }
    if (preferences.mutedSources.length > 0) {
      matching = matching.filter((story) => story.sources.some((source) => !preferences.mutedSources.includes(source.name)))
    }
    const normalizedQuery = query.trim().toLowerCase()
    if (!normalizedQuery) return matching
    return matching.filter((story) =>
      `${story.title} ${story.description} ${story.source} ${story.topic}`
        .toLowerCase()
        .includes(normalizedQuery),
    )
  }, [preferences, query, savedIds, savedStories, showSaved, stories, topic])

  const featuredStory = visibleStories[0]
  const otherStories = visibleStories.slice(1)
  const regionLabel = REGIONS.find((item) => item.code === region)?.label ?? 'United States'
  const availableSources = [...new Map(
    stories.flatMap((story) => story.sources.map((source) => [source.name, source] as const)),
  ).values()].sort((left, right) => left.name.localeCompare(right.name))
  const availablePublisherFeeds = sourceStatus.filter((source) => source.kind === 'publisher' && source.available)
  const unavailableFeeds = sourceStatus.filter((source) => !source.available)
  const activeModel = ollamaModels.includes(selectedModel) ? selectedModel : ollamaModels[0] ?? ''

  function toggleSaved(story: Story) {
    const storyIds = new Set([story.id, ...story.sourceIds])
    const currentlySaved = [...storyIds].some((id) => savedIds.includes(id))
    setSavedIds((current) => currentlySaved
      ? current.filter((id) => !storyIds.has(id))
      : [...current, story.id])
    setSavedStories((current) => currentlySaved
      ? current.filter((savedStory) => ![savedStory.id, ...savedStory.sourceIds].some((id) => storyIds.has(id)))
      : [...current.filter((savedStory) => savedStory.id !== story.id), story])
  }

  function isSaved(story: Story) {
    return savedIds.includes(story.id) || story.sourceIds.some((id) => savedIds.includes(id))
  }

  function togglePreferenceTopic(preferenceTopic: PreferenceTopic) {
    setPreferences((current) => ({
      ...current,
      interests: current.interests.includes(preferenceTopic)
        ? current.interests.filter((item) => item !== preferenceTopic)
        : [...current.interests, preferenceTopic],
    }))
  }

  function toggleMutedSource(source: string) {
    setPreferences((current) => ({
      ...current,
      mutedSources: current.mutedSources.includes(source)
        ? current.mutedSources.filter((item) => item !== source)
        : [...current.mutedSources, source],
    }))
  }

  function changeRegion(nextRegion: RegionCode) {
    if (nextRegion === region) return
    const savedInCurrentFeed = stories.filter((story) =>
      savedIds.includes(story.id) || story.sourceIds.some((id) => savedIds.includes(id)),
    )
    if (savedInCurrentFeed.length > 0) {
      setSavedStories((current) => {
        const existingIds = new Set(current.map((story) => story.id))
        return [...current, ...savedInCurrentFeed.filter((story) => !existingIds.has(story.id))]
      })
    }
    setStories([])
    setSourceStatus([])
    setLoading(true)
    setError('')
    setRegion(nextRegion)
  }

  async function findCoverage(story: Story) {
    setCoverageByStory((current) => ({
      ...current,
      [story.id]: {
        sources: current[story.id]?.sources ?? story.sources,
        coverageCount: current[story.id]?.coverageCount ?? story.coverageCount,
        loading: true,
      },
    }))
    try {
      const params = new URLSearchParams({ region })
      const response = await fetch(`/api/stories/${encodeURIComponent(story.id)}/coverage?${params}`)
      const data = (await response.json()) as Omit<CoverageState, 'loading'> | { error?: string }
      if (!response.ok) {
        throw new Error('error' in data ? data.error : 'Could not find related publisher coverage.')
      }
      setCoverageByStory((current) => ({
        ...current,
        [story.id]: { ...data as Omit<CoverageState, 'loading'>, loading: false },
      }))
    } catch (cause) {
      setCoverageByStory((current) => ({
        ...current,
        [story.id]: {
          sources: current[story.id]?.sources ?? story.sources,
          coverageCount: current[story.id]?.coverageCount ?? story.coverageCount,
          loading: false,
          error: cause instanceof Error ? cause.message : 'Could not find related publisher coverage.',
        },
      }))
    }
  }

  async function createBrief(story: Story, mode: BriefMode) {
    setBriefing({ storyId: story.id, mode, loading: true })
    try {
      const response = await fetch(`/api/stories/${encodeURIComponent(story.id)}/brief`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, model: mode === 'ollama' ? selectedModel : undefined }),
      })
      const data = (await response.json()) as BriefingResult | { error?: string }
      if (!response.ok) {
        throw new Error('error' in data ? data.error : 'Could not create a source-grounded briefing.')
      }
      setBriefing({ storyId: story.id, mode, loading: false, result: data as BriefingResult })
    } catch (cause) {
      setBriefing({
        storyId: story.id,
        mode,
        loading: false,
        error: cause instanceof Error ? cause.message : 'Could not create a source-grounded briefing.',
      })
    }
  }

  async function shareStory(story: Story) {
    try {
      if (navigator.share) {
        await navigator.share({ title: story.title, url: story.link })
      } else {
        await navigator.clipboard.writeText(story.link)
        setToast('Story link copied')
      }
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') return
      setToast('Could not share this story')
      console.error('Sharing the story failed.', cause)
    }
  }

  return (
    <div className="app-shell">
      <header className="site-header">
        <a className="brand" href="#" aria-label="Signal home" onClick={() => setShowSaved(false)}>
          <span className="brand-mark"><Radio size={19} strokeWidth={2.2} /></span>
          <span>signal<span className="brand-period">.</span></span>
        </a>
        <nav className="main-nav" aria-label="Main navigation">
          <a className="nav-link active" href="#latest">The briefing</a>
          <a className="nav-link" href="#about">Our approach</a>
        </nav>
        <div className="header-actions">
          <button
            className={`saved-nav ${showSaved ? 'selected' : ''}`}
            onClick={showSavedStories}
            type="button"
            aria-pressed={showSaved}
            aria-label={`View saved stories, ${Math.max(savedIds.length, savedStories.length)} saved`}
          >
            <Bookmark size={15} />
            <span>Saved</span>
            <span className="saved-count">{Math.max(savedIds.length, savedStories.length)}</span>
          </button>
          <a className="header-cta" href="#latest">Explore today <ArrowRight size={15} /></a>
        </div>
      </header>

      <main>
        <section className="hero-section">
          <div className="hero-copy">
            <div className="eyebrow"><span className="eyebrow-dot" /> YOUR DAILY AI FIELD GUIDE</div>
            <h1>Make sense of<br />what&apos;s <span>next.</span></h1>
            <p className="hero-description">
              The useful AI stories, seen clearly. Choose a region, follow the sources, and keep the signal that matters.
            </p>
            <a className="hero-link" href="#latest">Find your signal <ArrowDownRight size={17} /></a>
            <div className="hero-proof">
              <span className="proof-marker"><Check size={12} /></span>
              <span>Follow sources, not hype</span>
            </div>
          </div>
          <div className="signal-art" aria-label="Abstract signal visualization">
            <div className="art-glow" />
            <div className="orbit orbit-one" /><div className="orbit orbit-two" />
            <div className="orbit orbit-three" />
            <div className="art-core"><Sparkles size={29} strokeWidth={1.4} /></div>
            <span className="art-node node-a" /><span className="art-node node-b" />
            <span className="art-node node-c" /><span className="art-node node-d" />
            <div className="art-caption"><span className="live-dot" /> THE SIGNAL IS LIVE</div>
            <div className="art-index">01 — 05<br /><span>DAILY SCAN</span></div>
          </div>
          <div className="hero-index"><span>01</span><span className="index-line" /><span>05</span></div>
        </section>

        <section className="stats-strip" aria-label="About this news feed">
          <div className="stat-item"><Zap size={16} /><span><b>Live signal</b> refreshed every 5 minutes</span></div>
          <div className="stat-item"><Globe2 size={16} /><span><b>6 regions</b> local editions to explore</span></div>
          <div className="stat-note"><span className="status-pulse" /> Original coverage linked, not independently verified</div>
        </section>

        <RegionalSignalMap
          region={region}
          storiesCount={stories.length}
          onSelectRegion={changeRegion}
        />

        <section className="news-section" id="latest" ref={newsSection} data-view={showSaved ? 'saved' : 'latest'}>
          <div className="section-heading">
            <div>
              <div className="eyebrow section-eyebrow">{showSaved ? 'YOUR READING LIST' : 'THE LATEST SIGNAL'}</div>
              <h2>{showSaved ? 'Saved for later.' : 'What’s moving in AI.'}</h2>
              <p className="section-subtitle">
                {showSaved
                  ? 'Stories you’ve bookmarked on this device.'
                  : 'A fresh read on the stories shaping how AI gets made and used.'}
              </p>
            </div>
            <div className="feed-meta">
              <span className="live-label"><span className="live-dot" /> LIVE FEED</span>
              <span>{updatedAt ? `Updated ${timeAgo(updatedAt)} · ${regionLabel}` : 'Connecting to the feed'}</span>
              <button
                className="refresh-button"
                type="button"
                aria-label="Refresh news feed"
                title="Refresh feed"
                onClick={refreshFeed}
                disabled={loading}
              >
                <LoaderCircle size={16} className={loading ? 'spinning' : ''} />
              </button>
            </div>
          </div>

          <div className="feed-toolbar">
            <div className="topic-tabs" role="tablist" aria-label="Filter by topic">
              {TOPICS.map((item) => (
                <button
                  className={`topic-tab ${topic === item ? 'active' : ''}`}
                  key={item}
                  type="button"
                  role="tab"
                  aria-selected={topic === item}
                  onClick={() => {
                    if (topic !== item) {
                      setLoading(true)
                      setError('')
                    }
                    setTopic(item)
                    setShowSaved(false)
                  }}
                >
                  {item}
                </button>
              ))}
            </div>
            <label className="search-box">
              <Search size={16} />
              <input
                ref={searchInput}
                type="search"
                placeholder="Search the signal"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="Search stories"
              />
              <kbd>/</kbd>
            </label>
            <label className="region-picker">
              <Globe2 size={15} />
              <select
                aria-label="News region"
                value={region}
                onChange={(event) => {
                  const nextRegion = REGIONS.find((item) => item.code === event.target.value)?.code
                  if (nextRegion) changeRegion(nextRegion)
                }}
              >
                {REGIONS.map((item) => <option key={item.code} value={item.code}>{item.label}</option>)}
              </select>
            </label>
            <button
              className={`preferences-toggle ${preferencesOpen ? 'active' : ''}`}
              type="button"
              onClick={() => setPreferencesOpen((open) => !open)}
              aria-expanded={preferencesOpen}
            >
              <Settings2 size={15} /> Personalize
            </button>
          </div>

          <div className="publisher-feed-status" aria-live="polite">
            <span className="status-pulse" />
            <span>
              Live from {availablePublisherFeeds.length} publisher feeds
              {sourceStatus.some((source) => source.kind === 'search' && source.available) ? ' and regional news search' : ''}
              {availablePublisherFeeds.length > 0 && (
                <span className="publisher-feed-names"> · {availablePublisherFeeds.map((source) => source.name).join(', ')}</span>
              )}
            </span>
            {unavailableFeeds.length > 0 && (
              <span className="publisher-feed-warning" title={unavailableFeeds.map((source) => `${source.name}: ${source.error ?? 'unavailable'}`).join('\n')}>
                {unavailableFeeds.length} source{unavailableFeeds.length === 1 ? '' : 's'} unavailable
              </span>
            )}
          </div>

          {preferencesOpen && (
            <section className="preferences-panel" aria-label="Personalize your feed">
              <div className="preferences-heading">
                <div><h3>Make it yours.</h3><p>Your choices are saved in this browser only.</p></div>
                <button type="button" className="icon-button" aria-label="Close preferences" onClick={() => setPreferencesOpen(false)}>×</button>
              </div>
              <div className="preferences-grid">
                <div className="preference-group">
                  <h4>Topics for your feed</h4>
                  {PREFERENCE_TOPICS.map((item) => (
                    <label className="preference-option" key={item}>
                      <input type="checkbox" checked={preferences.interests.includes(item)} onChange={() => togglePreferenceTopic(item)} />
                      <span>{item}</span>
                    </label>
                  ))}
                  <small>Select “For you” to apply these interests.</small>
                </div>
                <div className="preference-group publisher-preferences">
                  <h4>Mute publishers</h4>
                  {availableSources.length > 0 ? availableSources.map((source) => (
                    <label className="preference-option" key={source.name}>
                      <input type="checkbox" checked={preferences.mutedSources.includes(source.name)} onChange={() => toggleMutedSource(source.name)} />
                      <span>{source.name}</span>
                    </label>
                  )) : <small>Publisher options appear after the live feed loads.</small>}
                  <small>Stories with other unmuted coverage remain visible.</small>
                </div>
                <div className="preference-group ollama-preferences">
                  <h4>Local AI briefing</h4>
                  <p className={`ollama-status ${ollamaStatus}`}>
                    <span className="status-pulse" />
                    {ollamaStatus === 'checking' ? 'Checking Ollama…' : ollamaStatus === 'available' ? `${ollamaModels.length} local model${ollamaModels.length === 1 ? '' : 's'} available` : 'Ollama is not reachable'}
                  </p>
                  {ollamaStatus === 'offline' && <small>{ollamaError || 'Ollama is not reachable.'} Run `ollama serve`, then refresh its status.</small>}
                  {ollamaStatus === 'available' && ollamaModels.length === 0 && <small>Ollama is running, but no models are installed yet.</small>}
                  {ollamaModels.length > 0 && (
                    <label className="model-select">
                      <span>Model for local briefs</span>
                      <select value={activeModel} onChange={(event) => setSelectedModel(event.target.value)}>
                        {ollamaModels.map((model) => <option key={model} value={model}>{model}</option>)}
                      </select>
                    </label>
                  )}
                  <button
                    className="text-button"
                    type="button"
                    disabled={ollamaStatus === 'checking'}
                    onClick={() => {
                      setOllamaStatus('checking')
                      setOllamaRefreshCount((count) => count + 1)
                    }}
                  >
                    Refresh Ollama status <ArrowRight size={14} />
                  </button>
                  <small>Ollama runs locally; summaries use only the publisher snippet and link back to its source.</small>
                </div>
              </div>
            </section>
          )}

          {error && (
            <div className="feed-error" role="alert">
              <span>{error}</span>
              <button type="button" onClick={refreshFeed}>Try again</button>
            </div>
          )}

          {loading && stories.length === 0 ? (
            <div className="loading-state"><LoaderCircle className="spinning" size={25} /><span>Scanning the latest coverage…</span></div>
          ) : featuredStory ? (
            <>
              <article className="featured-card">
                <div className="featured-art">
                  <div className="featured-art-orb orb-large" />
                  <div className="featured-art-orb orb-small" />
                  <span className="feature-coordinate">SIGNAL / 001</span>
                  <span className="feature-art-word">NOW<br /><i>IN AI</i></span>
                  <span className="feature-art-bottom">A WORLD IN MOTION <ArrowRight size={13} /></span>
                  <span className="feature-art-line" />
                </div>
                <div className="featured-content">
                  <div className="story-kicker"><span className="topic-dot" /> TOP SIGNAL <span className="kicker-divider">/</span> {featuredStory.topic.toUpperCase()}</div>
                  <a className="featured-title-link" href={featuredStory.link} target="_blank" rel="noreferrer">
                    <h3>{featuredStory.title}</h3>
                  </a>
                  <p className="featured-description">{featuredStory.description}</p>
                  <p className="summary-provenance">
                    {featuredStory.publisherSummary
                      ? `Publisher-provided summary · ${featuredStory.briefingSource}`
                      : 'Headline only · publisher supplied no summary'}
                  </p>
                  <div className="story-byline">
                    <span className="source-monogram">{featuredStory.source.slice(0, 1).toUpperCase()}</span>
                    <span className="source-name">{featuredStory.source}</span>
                    <span className={`source-type ${featuredStory.sourceType === 'Primary source' ? 'primary' : ''}`}>{featuredStory.sourceType}</span>
                    <span className="byline-separator" />
                    <Clock3 size={14} /><time dateTime={featuredStory.publishedAt} title={new Date(featuredStory.publishedAt).toLocaleString()}>{timeAgo(featuredStory.publishedAt)}</time>
                  </div>
                  <CoverageSources story={featuredStory} coverage={coverageByStory[featuredStory.id]} onFind={findCoverage} />
                  <BriefingActions
                    story={featuredStory}
                    briefing={briefing}
                    activeModel={activeModel}
                    ollamaAvailable={ollamaStatus === 'available'}
                    onBrief={createBrief}
                  />
                  <StoryAssistant story={featuredStory} />
                  <div className="featured-footer">
                    <a className="read-link" href={featuredStory.link} target="_blank" rel="noreferrer">
                      Read the original <ExternalLink size={14} />
                    </a>
                    <StoryActions
                      story={featuredStory}
                      saved={isSaved(featuredStory)}
                      onSave={toggleSaved}
                      onShare={shareStory}
                    />
                  </div>
                </div>
              </article>

              <div className="story-list-heading">
                <div><h3>{showSaved ? 'Your saved stories' : 'More to know'}</h3><span>{visibleStories.length.toString().padStart(2, '0')} STORIES</span></div>
                <span className="list-heading-note">Stories selected from publisher coverage</span>
              </div>
              {otherStories.length > 0 ? (
                <div className="story-grid">
                  {otherStories.map((story, index) => (
                    <article className={`story-card story-tone-${index % 4}`} key={story.id}>
                      <div className="card-topline"><span className="topic-tag">{story.topic}</span><span className="story-time" title={new Date(story.publishedAt).toLocaleString()}>{timeAgo(story.publishedAt)}</span></div>
                      <a href={story.link} className="card-title-link" target="_blank" rel="noreferrer"><h4>{story.title}</h4></a>
                      <p className="card-description">{story.description}</p>
                      <p className="summary-provenance">
                        {story.publisherSummary
                          ? `Publisher summary · ${story.briefingSource}`
                          : 'Headline only'}
                      </p>
                      <div className="card-source-meta">
                        <span className={`source-type ${story.sourceType === 'Primary source' ? 'primary' : ''}`}>{story.sourceType}</span>
                        <CoverageSources story={story} coverage={coverageByStory[story.id]} onFind={findCoverage} />
                      </div>
                      <BriefingActions
                        story={story}
                        briefing={briefing}
                        activeModel={activeModel}
                        ollamaAvailable={ollamaStatus === 'available'}
                        onBrief={createBrief}
                      />
                      <StoryAssistant story={story} />
                      <div className="card-footer">
                        <span className="card-source">{story.source}</span>
                        <StoryActions
                          story={story}
                          saved={isSaved(story)}
                          onSave={toggleSaved}
                          onShare={shareStory}
                        />
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="end-note"><span className="end-note-mark">✳</span><p>You’re all caught up.<br /><span>Check back soon for the next signal.</span></p></div>
              )}
            </>
          ) : (
            <div className="empty-state">
              <div className="empty-icon"><Search size={21} /></div>
              <h3>{showSaved ? 'Nothing saved just yet.' : 'No stories found.'}</h3>
              <p>{showSaved ? 'Bookmark a story and it’ll be waiting here.' : 'Try a different search or topic, or check back in a little while.'}</p>
              {showSaved && <button className="text-button" onClick={() => setShowSaved(false)} type="button">Browse the latest <ArrowRight size={15} /></button>}
            </div>
          )}
        </section>

        <section className="approach-section" id="about">
          <div className="approach-intro">
            <div className="eyebrow section-eyebrow">A LITTLE LESS NOISE</div>
            <h2>Context is the<br />real breakthrough.</h2>
            <p>AI moves fast. Understanding it shouldn’t feel like a full-time job.</p>
          </div>
          <div className="approach-points">
            <div className="approach-point"><span className="point-number">01</span><div><h3>Follow the source</h3><p>Every headline takes you to the publisher’s original coverage. Start with the reporting, not the reposts.</p></div><Check size={17} /></div>
            <div className="approach-point"><span className="point-number">02</span><div><h3>See the whole picture</h3><p>Research, policy, business, and products—because the interesting bits rarely happen in one lane.</p></div><Check size={17} /></div>
            <div className="approach-point"><span className="point-number">03</span><div><h3>Keep your own pace</h3><p>Save what matters, skip what doesn’t, and come back when you’re ready for your next signal.</p></div><Check size={17} /></div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <a className="brand footer-brand" href="#"><span className="brand-mark"><Radio size={17} /></span><span>signal<span className="brand-period">.</span></span></a>
        <span>Curiosity, with a little more clarity.</span>
        <a href="#latest">Back to the signal ↑</a>
      </footer>
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  )
}

interface RegionalSignalMapProps {
  region: RegionCode
  storiesCount: number
  onSelectRegion: (region: RegionCode) => void
}

function RegionalSignalMap({ region, storiesCount, onSelectRegion }: RegionalSignalMapProps) {
  const editions: { code: RegionCode; label: string; x: number; y: number }[] = [
    { code: 'CA', label: 'Canada', x: 208, y: 105 },
    { code: 'US', label: 'United States', x: 216, y: 132 },
    { code: 'GB', label: 'United Kingdom', x: 379, y: 100 },
    { code: 'IN', label: 'India', x: 493, y: 151 },
    { code: 'SG', label: 'Singapore', x: 510, y: 188 },
    { code: 'AU', label: 'Australia', x: 584, y: 247 },
  ]

  function activateRegion(code: RegionCode) {
    onSelectRegion(code)
  }

  return (
    <section className="regional-map-section" aria-labelledby="regional-map-title">
      <div className="regional-map-heading">
        <div>
          <div className="eyebrow section-eyebrow">THE WORLD, IN SIX EDITIONS</div>
          <h2 id="regional-map-title">Follow the signal<br />across borders.</h2>
          <p>Choose a regional news edition. Pins show feed editions, not where a story happened.</p>
        </div>
        <div className="map-live-count">
          <span className="live-label"><span className="live-dot" /> LIVE EDITION</span>
          <strong>{REGIONS.find((item) => item.code === region)?.label}</strong>
          <span>{storiesCount} stories in this feed</span>
        </div>
      </div>
      <div className="world-map-panel">
        <div className="map-grid" />
        <svg className="world-map-art" viewBox="0 0 760 340" role="group" aria-label="Select a regional news edition">
          <path className="map-land" d="M75 85 105 63 143 57 164 69 189 67 212 79 234 76 252 92 244 111 226 119 217 139 197 145 185 159 168 155 155 143 136 141 126 124 105 117 94 102Z" />
          <path className="map-land" d="m178 44 24-19 35 5 17 20-20 18-31-5Z" />
          <path className="map-land" d="m226 166 22 5 17 20-4 24-12 22-4 28-13 25-11-8-4-26-13-24 3-23-8-19 11-15Z" />
          <path className="map-land" d="m341 80 20-15 25 3 12 13-9 13-23 3-14-6Z" />
          <path className="map-land" d="m372 101 22-8 22 7 11 19-4 24-14 14-9 27-16 31-13-9-2-26-12-19 3-22-10-19Z" />
          <path className="map-land" d="m399 66 29-20 46 2 24-12 47 7 33 12 43-2 39 15 26 19-12 18-34 2-17 16-34-4-14 19-31-5-17 11-27-15-17-2-20-19-28 3-18-15-25 2-13-14-18 2-16-9Z" />
          <path className="map-land" d="m527 143 14-5 12 7-5 12-15 1Z" />
          <path className="map-land" d="m559 226 25-10 31 5 20 18-9 22-26 8-27-10-20-17Z" />
          <path className="map-land map-island" d="m644 186 7-3 5 7-5 6-7-3Z" />
          <path className="map-land map-island" d="m490 202 7-2 4 5-6 4Z" />
          <g className="map-connections" aria-hidden="true">
            <path d="M216 132 Q290 28 379 100" />
            <path d="M379 100 Q432 85 493 151" />
            <path d="M493 151 Q518 164 510 188" />
            <path d="M510 188 Q553 222 584 247" />
            <path d="M208 105 Q325 25 493 151" />
            <path d="M379 100 Q440 250 584 247" />
          </g>
          {editions.map((edition) => (
            <g
              className={`map-edition ${region === edition.code ? 'active' : ''}`}
              key={edition.code}
              role="button"
              tabIndex={0}
              aria-label={`Show ${edition.label} edition`}
              aria-pressed={region === edition.code}
              onClick={() => activateRegion(edition.code)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  activateRegion(edition.code)
                }
              }}
            >
              <circle className="map-marker-halo" cx={edition.x} cy={edition.y} r="12" />
              <circle className="map-marker" cx={edition.x} cy={edition.y} r="4.5" />
              <text x={edition.x + 10} y={edition.y - 8}>{edition.code}</text>
              <title>{edition.label}</title>
            </g>
          ))}
        </svg>
        <div className="map-edition-list">
          {editions.map((edition) => (
            <button
              key={edition.code}
              type="button"
              className={region === edition.code ? 'active' : ''}
              aria-pressed={region === edition.code}
              onClick={() => activateRegion(edition.code)}
            >
              {edition.code} <span>{edition.label}</span>
            </button>
          ))}
        </div>
        <div className="map-footnote"><span className="status-pulse" /> Regional editions · Not event-location data</div>
      </div>
    </section>
  )
}

interface StoryAssistantResponse {
  answer: string
  source: string
  sourceUrl: string
  model: string
  contextLevel: 'publisher-summary' | 'headline-only'
}

interface StoryAssistantProps {
  story: Story
}

function StoryAssistant({ story }: StoryAssistantProps) {
  const [open, setOpen] = useState(false)
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState<StoryAssistantResponse | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function ask(questionToAsk: string) {
    const trimmedQuestion = questionToAsk.trim()
    if (!trimmedQuestion || loading) return
    setOpen(true)
    setLoading(true)
    setError('')
    try {
      const response = await fetch(`/api/stories/${encodeURIComponent(story.id)}/assistant`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: trimmedQuestion }),
      })
      const data = (await response.json()) as StoryAssistantResponse | { error?: string }
      if (!response.ok) {
        throw new Error('error' in data ? data.error : 'The story assistant could not answer.')
      }
      setAnswer(data as StoryAssistantResponse)
      setQuestion('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The story assistant could not answer.')
    } finally {
      setLoading(false)
    }
  }

  function submitQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void ask(question)
  }

  return (
    <section className="story-assistant">
      <button
        type="button"
        className={`assistant-toggle ${open ? 'active' : ''}`}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <MessageCircle size={14} />
        Ask AI about this story
        <span className="assistant-model-label">Gemini</span>
      </button>
      {open && (
        <div className="assistant-panel">
          <p className="assistant-intro">
            Ask about this story. Gemini uses only the headline and available publisher summary.
          </p>
          <div className="assistant-suggestions">
            <button type="button" disabled={loading} onClick={() => void ask('Explain this story in simple terms.')}>Explain simply</button>
            <button type="button" disabled={loading} onClick={() => void ask('What does the source say, and what remains uncertain?')}>What’s uncertain?</button>
          </div>
          <form className="assistant-form" onSubmit={submitQuestion}>
            <input
              type="text"
              maxLength={1200}
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="Ask a question about this story…"
              aria-label={`Ask Gemini about ${story.title}`}
            />
            <button type="submit" disabled={!question.trim() || loading} aria-label="Send question">
              {loading ? <LoaderCircle size={14} className="spinning" /> : <Send size={14} />}
            </button>
          </form>
          {loading && <p className="assistant-loading"><LoaderCircle size={13} className="spinning" /> Gemini is reading the story context…</p>}
          {error && <p className="assistant-error" role="alert">{error}</p>}
          {answer && (
            <div className="assistant-answer" aria-live="polite">
              <p>{answer.answer}</p>
              <div>
                <span>{answer.model} · {answer.contextLevel === 'publisher-summary' ? 'publisher summary' : 'headline only'}</span>
                <a href={answer.sourceUrl} target="_blank" rel="noreferrer">Source: {answer.source} <ExternalLink size={11} /></a>
              </div>
              <small>AI-generated explanation; not independent fact-checking.</small>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

interface StoryActionsProps {
  story: Story
  saved: boolean
  onSave: (story: Story) => void
  onShare: (story: Story) => void
}

function StoryActions({ story, saved, onSave, onShare }: StoryActionsProps) {
  return (
    <div className="story-actions">
      <button type="button" className={`icon-button ${saved ? 'is-saved' : ''}`} onClick={() => onSave(story)} aria-label={saved ? 'Remove saved story' : 'Save story'} title={saved ? 'Remove saved story' : 'Save story'}>
        {saved ? <Check size={15} /> : <Bookmark size={15} />}
      </button>
      <button type="button" className="icon-button" onClick={() => onShare(story)} aria-label="Share story" title="Share story"><Share2 size={15} /></button>
    </div>
  )
}

interface CoverageSourcesProps {
  story: Story
  coverage?: CoverageState
  onFind: (story: Story) => void
}

function CoverageSources({ story, coverage, onFind }: CoverageSourcesProps) {
  const sources = coverage?.sources ?? story.sources
  const count = coverage?.coverageCount ?? story.coverageCount
  return (
    <details className="coverage-details" open={Boolean(coverage?.loading || coverage?.error || count > 1)}>
      <summary><Globe2 size={13} /> {count} publisher{count === 1 ? '' : 's'}</summary>
      {count < 2 && !coverage?.searchedAt && !coverage?.loading && (
        <button className="coverage-search-button" type="button" onClick={() => onFind(story)}>Find more coverage</button>
      )}
      {coverage?.loading && <p className="coverage-status"><LoaderCircle size={13} className="spinning" /> Searching for related reporting…</p>}
      {coverage?.error && <p className="coverage-error" role="alert">{coverage.error}</p>}
      <ul>
        {sources.map((source) => (
          <li key={source.id}>
            <div>
              <strong>{source.name}</strong>
              <span>{source.sourceType} · {timeAgo(source.publishedAt)}</span>
            </div>
            <a href={source.link} target="_blank" rel="noreferrer" aria-label={`Read ${source.name} coverage`}>
              Read <ExternalLink size={12} />
            </a>
          </li>
        ))}
      </ul>
      {coverage?.searchedAt && count < 2 && <p className="coverage-status">No additional matching coverage was found in this region.</p>}
      {coverage?.searchedAt && count > 1 && <p className="coverage-status">Related headlines found. Compare the original publisher links above.</p>}
    </details>
  )
}

interface BriefingActionsProps {
  story: Story
  briefing: BriefingState | null
  activeModel: string
  ollamaAvailable: boolean
  onBrief: (story: Story, mode: BriefMode) => void
}

function BriefingActions({ story, briefing, activeModel, ollamaAvailable, onBrief }: BriefingActionsProps) {
  const isActive = briefing?.storyId === story.id
  const canBrief = Boolean(story.publisherSummary)

  return (
    <div className="briefing-actions">
      <div className="briefing-buttons">
        <button type="button" onClick={() => onBrief(story, 'extractive')} disabled={!canBrief || briefing?.loading}>
          <Sparkles size={13} /> Source brief
        </button>
        <button
          type="button"
          onClick={() => onBrief(story, 'ollama')}
          disabled={!canBrief || !ollamaAvailable || !activeModel || briefing?.loading}
          title={!ollamaAvailable ? 'Start Ollama locally and refresh its status to enable this.' : undefined}
        >
          Local AI brief
        </button>
      </div>
      {!canBrief && <small className="briefing-note">No publisher summary was supplied for this story.</small>}
      {isActive && briefing.loading && <p className="briefing-loading"><LoaderCircle size={14} className="spinning" /> Preparing a source-grounded brief…</p>}
      {isActive && briefing.error && <p className="briefing-error" role="alert">{briefing.error}</p>}
      {isActive && briefing.result && (
        <section className="briefing-result" aria-live="polite">
          <div className="briefing-result-heading">
            <strong>{briefing.result.mode === 'ollama' ? `Local model · ${briefing.result.model}` : 'Extracted from publisher text'}</strong>
            <a href={briefing.result.sourceUrl} target="_blank" rel="noreferrer">{briefing.result.source} <ExternalLink size={12} /></a>
          </div>
          <p>{briefing.result.summary}</p>
          {briefing.result.keyPoints && <ul>{briefing.result.keyPoints.map((point) => <li key={point}>{point}</li>)}</ul>}
          {briefing.result.caveat && <small>{briefing.result.caveat}</small>}
          {briefing.result.mode === 'ollama' && <small>AI-generated from the publisher snippet; check the linked source for full context.</small>}
        </section>
      )}
    </div>
  )
}

export default App
