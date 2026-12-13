// Music downloads: .play (.song .music .yta) and .spotify (.spdl)
// Tries free MP3 services first, then downloads from YouTube directly.
import { getBuffer, getJson } from '../utils.js'

const MAX_MB = 40
const MAX_SECONDS = 15 * 60
const NEXRAY = 'https://api.nexray.eu.cc'
const FAA = 'https://api-faa.my.id/faa'
const YT_RE = /(?:youtube\.com\/(?:watch\?v=|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/i

const enc = encodeURIComponent
const safeName = (s) => String(s || 'audio').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim().slice(0, 100) || 'audio'

const api = async (url) => {
  const j = await getJson(url, { signal: AbortSignal.timeout(45_000) })
  if (j.status === false) throw new Error(j.error || j.message || 'service refused')
  return j.result ?? {}
}
const pick = (r) =>
  [r.mp3, r.download_url, r.download, r.url, r.link, r.audio].find((v) => typeof v === 'string' && /^https?:/i.test(v) && !YT_RE.test(v))

async function fetchAudio(link) {
  if (!link) throw new Error('no download link')
  const { buffer } = await getBuffer(link, MAX_MB)
  if (buffer.length < 10_000 || buffer.subarray(0, 64).toString().toLowerCase().includes('<html') || buffer.subarray(0, 15).toString().toLowerCase() === '<!doctype html>') {
    throw new Error('the service did not return audio')
  }
  return buffer
}

async function findVideo(query) {
  const yts = (await import('yt-search')).default
  const id = query.match(YT_RE)?.[1]
  const v = id ? await yts({ videoId: id }) : (await yts(query)).videos[0]
  if (!v) throw new Error('No results found.')
  return { title: v.title, url: v.url ?? `https://youtu.be/${id}`, seconds: v.seconds ?? 0, time: v.timestamp ?? '', author: v.author?.name ?? '', thumb: v.thumbnail ?? v.image }
}

async function direct(url) {
  const ytdl = (await import('@distube/ytdl-core')).default
  const info = await ytdl.getInfo(url)
  const format = ytdl.chooseFormat(info.formats, { quality: 'highestaudio', filter: (f) => f.container === 'mp4' && f.hasAudio && !f.hasVideo })
  const chunks = []
  let size = 0
  for await (const c of ytdl.downloadFromInfo(info, { format })) {
    if ((size += c.length) > MAX_MB * 1e6) throw new Error('file is too large')
    chunks.push(c)
  }
  return Buffer.concat(chunks)
}

async function firstThatWorks(attempts) {
  const errors = []
  for (const [name, attempt] of attempts) {
    try {
      return await attempt()
    } catch (e) {
      errors.push(`${name}: ${e.message}`)
    }
  }
  console.error('[music] all sources failed:', errors.join(' | '))
  throw new Error('All download sources failed. Try again in a few minutes.')
}

const youtubeAudio = (url) =>
  firstThatWorks([
    ['nexray', async () => fetchAudio(pick(await api(`${NEXRAY}/downloader/ytmp3?url=${enc(url)}`)))],
    ['faa', async () => fetchAudio(pick(await api(`${FAA}/ytmp3?url=${enc(url)}`)))],
    ['youtube', () => direct(url)]
  ])

async function sendAudio({ sock, jid, msg }, buffer, title) {
  const m4a = buffer.subarray(4, 8).toString() === 'ftyp'
  await sock.sendMessage(
    jid,
    { audio: buffer, mimetype: m4a ? 'audio/mp4' : 'audio/mpeg', fileName: `${safeName(title)}.${m4a ? 'm4a' : 'mp3'}` },
    { quoted: msg }
  )
}

async function play(ctx, query) {
  const { sock, jid, msg, reply } = ctx
  const v = await findVideo(query)
  if (v.seconds > MAX_SECONDS) return reply('❌ That is longer than 15 minutes.')
  const caption = `🎵 *${v.title}*\n👤 ${v.author}\n⏱️ ${v.time}\n\n_Sending audio..._`
  try {
    await sock.sendMessage(jid, { image: { url: v.thumb }, caption }, { quoted: msg })
  } catch {
    await reply(caption)
  }
  await sendAudio(ctx, await youtubeAudio(v.url), v.title)
}

async function spotify(ctx, query) {
  const isLink = /open\.spotify\.com/i.test(query)
  let track
  try {
    let url = query
    if (!isLink) {
      const list = await api(`${NEXRAY}/search/spotify?q=${enc(query)}`)
      url = list[0]?.url || list[0]?.link
      if (!url) throw new Error('no results')
    }
    const r = await api(`${NEXRAY}/downloader/spotify?url=${enc(url)}`)
    track = { title: r.title || 'Spotify track', buffer: await fetchAudio(pick(r)) }
  } catch (e) {
    console.error('[music] spotify failed:', e.message)
    if (isLink) return ctx.reply('❌ Could not read that Spotify link. Try .play with the song name.')
    return play(ctx, query) // same song from YouTube
  }
  await ctx.reply(`🎧 *${track.title}*`)
  await sendAudio(ctx, track.buffer, track.title)
}

const command = (name, aliases, handler, description) => ({
  name,
  aliases,
  category: 'Download',
  description,
  usage: '<song name or link>',
  async run(ctx) {
    const query = (ctx.text || '').trim()
    if (!query) return ctx.reply(`Usage: .${name} burna boy last last`)
    try {
      await handler(ctx, query)
    } catch (e) {
      await ctx.reply(`❌ ${e.message}`)
    }
  }
})

export default [
  command('play', ['song', 'music', 'yta'], play, 'Download a song'),
  command('spotify', ['spdl'], spotify, 'Download a Spotify track')
]
