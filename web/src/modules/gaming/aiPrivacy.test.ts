import { describe, expect, it } from 'vitest'
import { choicesFor, recipient } from './aiPrivacy'

describe('recipient', () => {
  it('says nothing leaves the PC for local AIs', () => {
    expect(recipient('', '')).toBeNull()
    expect(recipient('off', '')).toBeNull()
    expect(recipient('openai', 'http://localhost:1234/v1')).toBeNull()
    expect(recipient('openai', 'http://127.0.0.1:11434/v1')).toBeNull()
    expect(recipient('openai', 'http://[::1]:1234/v1')).toBeNull()
  })
  it('names who receives the texts otherwise', () => {
    expect(recipient('mistral', 'http://localhost:1234')).toBe('Mistral')
    expect(recipient('openrouter', '')).toBe('OpenRouter')
    expect(recipient('groq', '')).toBe('Groq')
    expect(recipient('claude-code', '')).toContain('Anthropic')
    expect(recipient('openai', 'https://api.openai.com/v1')).toBe('api.openai.com')
    expect(recipient('openai', 'http://127.0.0.1.evil.com/v1')).toBe('127.0.0.1.evil.com')
    expect(recipient('openai', 'pas une adresse')).toBe('le service que tu choisis')
  })
})

describe('choicesFor', () => {
  it('only offers the free AI, and keeps an older one whose key is saved', () => {
    expect(choicesFor('', false)).toEqual(['openrouter'])
    expect(choicesFor('openrouter', true)).toEqual(['openrouter'])
    expect(choicesFor('groq', true)).toEqual(['openrouter', 'groq'])
    expect(choicesFor('mistral', false)).toEqual(['openrouter'])
    expect(choicesFor('anthropic', true)).toEqual(['openrouter'])
  })
})
