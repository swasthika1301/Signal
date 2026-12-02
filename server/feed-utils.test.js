import test from 'node:test'
import assert from 'node:assert/strict'
import {
  classifySource,
  extractiveBrief,
  getRegion,
  groupStories,
  normalizeFeedItem,
  publisherTitle,
  safeHttpUrl,
  titlesReferToSameStory,
} from './feed-utils.js'

test('removes a publisher suffix without changing the article title', () => {
  assert.equal(publisherTitle('AI lab releases new model - Example News', 'Example News'), 'AI lab releases new model')
  assert.equal(publisherTitle('AI lab releases new model', 'Example News'), 'AI lab releases new model')
})

test('classifies official domains separately from reporting sources', () => {
  assert.equal(classifySource('https://www.gov.uk/department/news'), 'Primary source')
  assert.equal(classifySource('https://openai.com/index/'), 'Primary source')
  assert.equal(classifySource('https://example-news.com/story'), 'News reporting')
  assert.equal(classifySource('not-a-url'), 'Publisher')
})

test('extractive briefing only returns text present in the publisher snippet', () => {
  const snippet = 'First reported detail. Second reported detail. Third detail.'
  assert.equal(extractiveBrief(snippet, 2), 'First reported detail. Second reported detail.')
  assert.equal(extractiveBrief('   '), '')
})

test('groups similar coverage across sources and preserves each publisher link', () => {
  const stories = [
    { id: 'one', title: 'Sam Altman and Dario Amodei urge shared AI safety standards', source: 'News One', link: 'https://one.example/story', publisherUrl: 'https://one.example', publisherSummary: 'A publisher-provided source detail.', publishedAt: '2026-12-01T10:00:00Z' },
    { id: 'two', title: 'Altman, Amodei urge shared safety standards', source: 'News Two', link: 'https://two.example/story', publisherUrl: 'https://two.example', publisherSummary: '', publishedAt: '2026-12-01T11:00:00Z' },
    { id: 'three', title: 'New AI chip announced by hardware firm', source: 'News Three', link: 'https://three.example/story', publisherUrl: 'https://three.example', publishedAt: '2026-12-01T09:00:00Z' },
  ]

  const grouped = groupStories(stories)
  assert.equal(grouped.length, 2)
  assert.equal(grouped[0].coverageCount, 2)
  assert.deepEqual(grouped[0].sources.map((source) => source.link), ['https://two.example/story', 'https://one.example/story'])
  assert.equal(grouped[0].briefingSource, 'News One')
  assert.equal(grouped[0].publisherSummary, 'A publisher-provided source detail.')
  assert.equal(grouped[1].coverageCount, 1)
})

test('only similar headlines are treated as the same coverage event', () => {
  assert.equal(titlesReferToSameStory('AI lab launches a new model for developers', 'New AI model launched by the lab for developers'), true)
  assert.equal(titlesReferToSameStory('AI lab launches a new model for developers', 'A new electric car is available today'), false)
})

test('only supported region codes resolve', () => {
  assert.equal(getRegion('IN').label, 'India')
  assert.equal(getRegion('__proto__'), null)
  assert.equal(getRegion('XX'), null)
})

test('only HTTP(S) publisher links are exposed', () => {
  assert.equal(safeHttpUrl('https://example.com/story'), 'https://example.com/story')
  assert.equal(safeHttpUrl('javascript:alert(1)'), '')
  assert.equal(safeHttpUrl('not a url'), '')
})

test('normalizes publisher RSS items with attribution and source-provided summaries', () => {
  const story = normalizeFeedItem({
    title: 'A new AI research release',
    link: 'https://openai.com/index/research-release',
    description: 'The publisher explains its new research and why it matters.',
    pubDate: 'Mon, 30 Nov 2026 08:00:00 GMT',
  }, {
    name: 'OpenAI',
    url: 'https://openai.com/news/',
  })

  assert.equal(story.source, 'OpenAI')
  assert.equal(story.sourceType, 'Primary source')
  assert.equal(story.publisherSummary, 'The publisher explains its new research and why it matters.')
  assert.equal(story.description, story.publisherSummary)
  assert.equal(story.publisherUrl, 'https://openai.com/news/')
  assert.equal(story.topic, 'Research')
})

test('does not fabricate a summary for a headline-only publisher feed item', () => {
  const story = normalizeFeedItem({
    title: 'An AI publisher post without a summary',
    link: 'https://huggingface.co/blog/post',
    pubDate: 'Mon, 30 Nov 2026 08:00:00 GMT',
  }, {
    name: 'Hugging Face',
    url: 'https://huggingface.co/blog',
  })

  assert.equal(story.publisherSummary, '')
  assert.match(story.description, /did not provide a separate summary/)
})
