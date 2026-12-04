import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'

const glados = async () => {
  const notice = []
  if (!process.env.GLADOS?.trim()) {
    throw new Error('GLADOS is not configured')
  }
  for (const cookie of String(process.env.GLADOS).split('\n')) {
    if (!cookie) continue
    try {
      const domain = process.env.DOMAIN || 'glados.cloud'
      const common = {
        'cookie': cookie,
        'referer': `https://${domain}/console/checkin`,
        'origin': `https://${domain}`,
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      }
      const challenge = await fetch(`https://${domain}/api/user/checkin/challenge`, {
        method: 'GET',
        headers: { ...common },
      }).then((r) => r.json())
      if (challenge?.code) throw new Error(challenge?.message)
      if (!challenge?.nonce) throw new Error('Checkin challenge did not return a nonce')
      if (challenge?.turnstile) {
        throw new Error('Cloudflare Turnstile is required. Complete check-in in a browser.')
      }
      await new Promise((resolve) => setTimeout(resolve, 2500))
      const proof = createHash('sha256')
        .update(`${challenge.nonce}.glados-observe-v1`)
        .digest('hex')
      const action = await fetch(`https://${domain}/api/user/checkin`, {
        method: 'POST',
        headers: { ...common, 'content-type': 'application/json' },
        body: JSON.stringify({
          token: domain,
          nonce: challenge.nonce,
          proof,
          tsState: 'off',
        }),
      }).then((r) => r.json())
      if (action?.code) throw new Error(action?.message)
      const status = await fetch(`https://${domain}/api/user/status`, {
        method: 'GET',
        headers: { ...common },
      }).then((r) => r.json())
      if (status?.code) throw new Error(status?.message)
      notice.push(
        'Checkin OK',
        `${action?.message}`,
        `Left Days ${Number(status?.data?.leftDays)}`
      )
    } catch (error) {
      notice.push(
        'Checkin Error',
        `${error}`,
        `<${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}>`
      )
    }
  }
  return notice
}

const notify = async (notice) => {
  if (!notice) return
  const options = process.env.NOTIFY?.trim()
    ? String(process.env.NOTIFY).split('\n')
    : ['console:log']
  for (const option of options) {
    if (!option) continue
    try {
      if (option.startsWith('console:')) {
        for (const line of notice) {
          console.log(line)
        }
      } else if (option.startsWith('wxpusher:')) {
        await fetch(`https://wxpusher.zjiecode.com/api/send/message`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            appToken: option.split(':')[1],
            summary: notice[0],
            content: notice.join('<br>'),
            contentType: 3,
            uids: option.split(':').slice(2),
          }),
        })
      } else if (option.startsWith('pushplus:')) {
        await fetch(`https://www.pushplus.plus/send`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            token: option.split(':')[1],
            title: notice[0],
            content: notice.join('<br>'),
            template: 'markdown',
          }),
        })
      } else if (option.startsWith('bark:')) {
        await fetch(`https://api.day.app/${option.split(':')[1]}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            title: notice[0],
            body: notice.slice(1).join('\n'),
          }),
        })
      } else if (option.startsWith('qyweixin:')) {
        const qyweixinToken = option.split(':')[1]
        const qyweixinNotifyRebotUrl = 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=' + qyweixinToken;
        await fetch(qyweixinNotifyRebotUrl, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            msgtype: 'markdown',
            markdown: {
                content: notice.join('<br>')
            }
          }),
        })
      } else {
        // fallback
        await fetch(`https://www.pushplus.plus/send`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            token: option,
            title: notice[0],
            content: notice.join('<br>'),
            template: 'markdown',
          }),
        })
      }
    } catch (error) {
      throw error
    }
  }
}

export { glados, notify }

const main = async () => {
  await notify(await glados())
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error('Checkin failed:', error)
    process.exitCode = 1
  })
}
