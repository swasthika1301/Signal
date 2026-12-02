import { createHash } from 'node:crypto'

export const TOPICS = {
  Research: '"artificial intelligence" research OR machine learning study OR AI science when:7d',
  Business: 'AI startup OR artificial intelligence company OR AI funding when:7d',
  Policy: 'artificial intelligence regulation OR AI policy OR AI law when:7d',
  Products: 'AI product launch OR artificial intelligence tool OR AI features when:7d',
}

export const REGIONS = {
  US: { label: 'United States', hl: 'en-US', gl: 'US', ceid: 'US:en' },
  GB: { label: 'United Kingdom', hl: 'en-GB', gl: 'GB', ceid: 'GB:en' },
  IN: { label: 'India', hl: 'en-IN', gl: 'IN', ceid: 'IN:en' },
  CA: { label: 'Canada', hl: 'en-CA', gl: 'CA', ceid: 'CA:en' },
  AU: { label: 'Australia', hl: 'en-AU', gl: 'AU', ceid: 'AU:en' },
  SG: { label: 'Singapore', hl: 'en-SG', gl: 'SG', ceid: 'SG:en' },
}

const broadQuery = '"artificial intelligence" OR generative AI OR machine learning when:7d'
const ignoredTitleWords = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'in', 'into',
  'is', 'it', 'its', 'of', 'on', 'or', 'says', 'said', 'the', 'to', 'with',
  'ai', 'artificial', 'intelligence', 'news', 'report', 'reports', 'update',
])
const primaryDomains = [
  'openai.com', 'anthropic.com', 'deepmind.google', 'google.com', 'meta.com',
  'microsoft.com', 'nvidia.com', 'apple.com', 'ibm.com', 'amazon.com',
  'aboutamazon.com', 'aws.amazon.com', 'blog.google', 'ai.meta.com', 'huggingface.co',
]

export function plainText(value = '') {
  return value
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim()
}

export function publisherName(item, title) {
  if (typeof item.source === 'string' && item.source.trim()) return plainText(item.source)
  if (item.source && typeof item.source._ === 'string' && item.source._.trim()) return plainText(item.source._)
  if (typeof item.creator === 'string' && item.creator.trim()) return plainText(item.creator)
  const suffix = title.match(/\s[-–—]\s([^–—-]+)$/)
  return suffix?.[1]?.trim() || 'Publisher'
}

export function publisherTitle(rawTitle, source) {
  const prefix = rawTitle.slice(0, -source.length)
  const hasPublisherSuffix = rawTitle.toLowerCase().endsWith(source.toLowerCase())
    && /\s[-–—]\s*$/.test(prefix)
  return hasPublisherSuffix ? prefix.replace(/\s[-–—]\s*$/, '').trim() : rawTitle
}

export function classifyTopic(title, description = '') {
  const text = `${title} ${description}`.toLowerCase()
  if (/\b(regulat|legislation|legislative|lawmakers|policy|senate|congress|bill|government|copyright|privacy|standard|safety)\b/.test(text)) return 'Policy'
  if (/\b(research|researchers|study|studies|paper|scientist|benchmark|academic|university|lab|findings)\b/.test(text)) return 'Research'
  if (/\b(fund|funding|raises|raised|investment|investor|startup|acqui|merger|revenue|enterprise|business|company|companies|market)\b/.test(text)) return 'Business'
  return 'Products'
}

export function classifySource(publisherUrl) {
  if (!publisherUrl) return 'Publisher'
  let hostname
  try {
    hostname = new URL(publisherUrl).hostname.toLowerCase().replace(/^www\./, '')
  } catch {
    return 'Publisher'
  }

  if (
    ['gov.uk', 'gov.in', 'gov.au', 'gc.ca'].includes(hostname)
    || /\.(gov|gov\.uk|gov\.in|gov\.au|gc\.ca|edu|ac\.uk|edu\.in)$/.test(hostname)
  ) return 'Primary source'
  if (primaryDomains.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`))) return 'Primary source'
  return 'News reporting'
}

export function safeHttpUrl(value) {
  try {
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) ? url.href : ''
  } catch {
    return ''
  }
}

export function normalizeFeedItem(item, source = {}) {
  const rawTitle = plainText(item.title ?? '')
  const sourceName = source.name
    || publisherName({ ...item, source: item.publisherSource?.[0] ?? item.source }, rawTitle)
  const title = publisherTitle(rawTitle, sourceName)
  const rawSummary = [
    item.contentSnippet,
    item.summary,
    item.description,
    item.content,
  ]
    .map((value) => plainText(typeof value === 'string' ? value : ''))
    .find(Boolean) ?? ''
  const publisherSummary = rawSummary
    && rawSummary !== rawTitle
    && rawSummary !== `${title} ${sourceName}`
    ? rawSummary.slice(0, 4_000)
    : ''
  const link = safeHttpUrl(item.link ?? '')
  if (!title || !link) return null

  const publisherUrl = safeHttpUrl(
    source.url
      ?? item.publisherSource?.[0]?.$?.url
      ?? item.source?.$?.url
      ?? '',
  )
  const publishedDate = new Date(item.isoDate ?? item.pubDate ?? item.published ?? Date.now())
  const publishedAt = Number.isNaN(publishedDate.getTime())
    ? new Date().toISOString()
    : publishedDate.toISOString()

  return {
    id: createHash('sha1').update(link).digest('hex'),
    title,
    description: publisherSummary || 'The publisher did not provide a separate summary. Open the source for the full story.',
    publisherSummary,
    link,
    source: sourceName,
    publisherUrl,
    sourceType: classifySource(publisherUrl),
    publishedAt,
    topic: source.topic || classifyTopic(title, publisherSummary),
  }
}

export function extractiveBrief(text, maxSentences = 3) {
  const content = plainText(text)
  if (!content) return ''

  const sentences = (content.match(/[^.!?]+(?:[.!?]+|$)/g) ?? [content])
    .map((sentence) => sentence.trim())
    .filter(Boolean)
  const selected = sentences.slice(0, maxSentences).join(' ').trim()
  if (selected.length <= 420) return selected
  const shortened = selected.slice(0, 417)
  const lastSpace = shortened.lastIndexOf(' ')
  return `${shortened.slice(0, lastSpace > 300 ? lastSpace : 417).trimEnd()}…`
}

export function normalizeTitle(title) {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word && !ignoredTitleWords.has(word))
    .join(' ')
}

function titleSimilarity(left, right) {
  const leftWords = new Set(normalizeTitle(left).split(' ').filter(Boolean))
  const rightWords = new Set(normalizeTitle(right).split(' ').filter(Boolean))
  if (!leftWords.size || !rightWords.size) return 0

  let overlap = 0
  for (const word of leftWords) {
    if (rightWords.has(word)) overlap += 1
  }

  const unionSize = leftWords.size + rightWords.size - overlap
  const containment = overlap / Math.min(leftWords.size, rightWords.size)
  return overlap >= 3 && (overlap / unionSize >= 0.55 || containment >= 0.67) ? containment : 0
}

export function titlesReferToSameStory(left, right) {
  return titleSimilarity(left, right) > 0
}

export function groupStories(stories) {
  const groups = []
  for (const story of stories) {
    const group = groups.find((candidate) => titleSimilarity(candidate.items[0].title, story.title) > 0)
    if (group) group.items.push(story)
    else groups.push({ items: [story] })
  }

  return groups
    .map(({ items }) => {
      const sorted = items.toSorted((left, right) => Date.parse(right.publishedAt) - Date.parse(left.publishedAt))
      const lead = sorted[0]
      const briefingSource = sorted.find((item) => item.publisherSummary) ?? lead
      const sourcesByPublisher = new Map()
      for (const item of sorted) {
        const key = item.publisherUrl || item.source.toLowerCase()
        if (!sourcesByPublisher.has(key)) {
          sourcesByPublisher.set(key, {
            id: item.id,
            name: item.source,
            link: item.link,
            publisherUrl: item.publisherUrl,
            sourceType: item.sourceType,
            publishedAt: item.publishedAt,
          })
        }
      }

      return {
        ...lead,
        id: createHash('sha1').update(normalizeTitle(lead.title) || lead.id).digest('hex'),
        publisherSummary: briefingSource.publisherSummary ?? '',
        briefingSource: briefingSource.source,
        briefingSourceUrl: briefingSource.publisherUrl || briefingSource.link,
        sourceIds: sorted.map((item) => item.id),
        sources: [...sourcesByPublisher.values()],
        coverageCount: sourcesByPublisher.size,
      }
    })
    .sort((left, right) => Date.parse(right.publishedAt) - Date.parse(left.publishedAt))
}

export function getRegion(code) {
  return Object.hasOwn(REGIONS, code) ? REGIONS[code] : null
}

export { broadQuery }
