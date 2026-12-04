import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

import { glados } from './main.js'

test('checkin sends the challenge proof required by the current API', async () => {
  const originalFetch = globalThis.fetch
  const originalSetTimeout = globalThis.setTimeout
  const originalEnv = {
    GLADOS: process.env.GLADOS,
    DOMAIN: process.env.DOMAIN,
  }
  const requests = []
  const waits = []

  globalThis.fetch = async (url, options = {}) => {
    requests.push({ url, options })
    if (url.endsWith('/api/user/checkin/challenge')) {
      return Response.json({ code: 0, nonce: 'nonce-123', ttl: 600 })
    }
    if (url.endsWith('/api/user/checkin')) {
      return Response.json({ code: 0, message: 'checked in' })
    }
    if (url.endsWith('/api/user/status')) {
      return Response.json({ code: 0, data: { leftDays: 12 } })
    }
    throw new Error(`Unexpected request: ${url}`)
  }
  globalThis.setTimeout = (callback, delay, ...args) => {
    waits.push(delay)
    return originalSetTimeout(callback, 0, ...args)
  }

  process.env.GLADOS = 'gld:sess=secret'
  process.env.DOMAIN = 'example.test'

  try {
    const notice = await glados()
    const checkin = requests.find(({ url }) => url.endsWith('/api/user/checkin'))
    const body = JSON.parse(checkin.options.body)
    const expectedProof = createHash('sha256')
      .update('nonce-123.glados-observe-v1')
      .digest('hex')

    assert.deepEqual(body, {
      token: 'example.test',
      nonce: 'nonce-123',
      proof: expectedProof,
      tsState: 'off',
    })
    assert.ok(waits.includes(2500))
    assert.deepEqual(notice.slice(0, 3), ['Checkin OK', 'checked in', 'Left Days 12'])
  } finally {
    globalThis.fetch = originalFetch
    globalThis.setTimeout = originalSetTimeout
    if (originalEnv.GLADOS === undefined) delete process.env.GLADOS
    else process.env.GLADOS = originalEnv.GLADOS
    if (originalEnv.DOMAIN === undefined) delete process.env.DOMAIN
    else process.env.DOMAIN = originalEnv.DOMAIN
  }
})

test('checkin stops before POST when the challenge requires Turnstile', async () => {
  const originalFetch = globalThis.fetch
  const originalEnv = {
    GLADOS: process.env.GLADOS,
    DOMAIN: process.env.DOMAIN,
  }
  const requests = []

  globalThis.fetch = async (url) => {
    requests.push(url)
    if (url.endsWith('/api/user/checkin/challenge')) {
      return Response.json({ code: 0, nonce: 'nonce-123', ttl: 600, turnstile: 'site-key' })
    }
    throw new Error(`Unexpected request: ${url}`)
  }

  process.env.GLADOS = 'gld:sess=secret'
  process.env.DOMAIN = 'example.test'

  try {
    const notice = await glados()
    assert.match(notice[1], /Cloudflare Turnstile is required/)
    assert.deepEqual(requests, ['https://example.test/api/user/checkin/challenge'])
  } finally {
    globalThis.fetch = originalFetch
    if (originalEnv.GLADOS === undefined) delete process.env.GLADOS
    else process.env.GLADOS = originalEnv.GLADOS
    if (originalEnv.DOMAIN === undefined) delete process.env.DOMAIN
    else process.env.DOMAIN = originalEnv.DOMAIN
  }
})
