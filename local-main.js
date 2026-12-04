import { readFile } from 'node:fs/promises'

import { glados, notify } from './main.js'

const cookieFile = new URL('./cookie.txt', import.meta.url)

const loadCookie = async () => {
  if (process.env.GLADOS?.trim()) return

  try {
    const cookie = await readFile(cookieFile, 'utf8')
    process.env.GLADOS = cookie.replace(/\r\n?/g, '\n').trim()
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw new Error('GLADOS is not configured. Put the complete Cookie in cookie.txt')
    }
    throw error
  }

  if (!process.env.GLADOS?.trim()) {
    throw new Error('GLADOS is not configured. Put the complete Cookie in cookie.txt')
  }
}

const main = async () => {
  await loadCookie()
  await notify(await glados())
}

main().catch((error) => {
  console.error('Checkin failed:', error)
  process.exitCode = 1
})
