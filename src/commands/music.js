// Music downloads: .play (.song .music .yta) and .spotify (.spdl)
// Tries free MP3 services first, then downloads from YouTube directly.
import { execFile } from 'node:child_process'
import { chmod, mkdtemp, readdir, readFile, rename, rm, stat, writeFile, copyFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { getBuffer, getJson } from '../utils.js'
import { knightSpotify, knightYoutube } from '../knightApi.js'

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

// yt-dlp is fetched once from its official GitHub releases, so no server setup is needed
let binary
function ytDlp() {
  return (binary ??= (async () => {
    const name = process.platform === 'win32' ? 'yt-dlp.exe' : process.platform === 'darwin' ? 'yt-dlp_macos' : process.arch === 'arm64' ? 'yt-dlp_linux_aarch64' : 'yt-dlp_linux'
    const file = path.join(os.tmpdir(), name)
    if (await stat(file).catch(() => null)) return file
    const r = await fetch(`https://github.com/yt-dlp/yt-dlp/releases/latest/download/${name}`, { signal: AbortSignal.timeout(180_000) })
    if (!r.ok) throw new Error(`could not get yt-dlp (HTTP ${r.status})`)
    await writeFile(`${file}.part`, Buffer.from(await r.arrayBuffer()))
    await chmod(`${file}.part`, 0o755)
    await rename(`${file}.part`, file)
    return file
  })().catch((e) => {
    binary = undefined
    throw e
  }))
}

async function ytdlp(target, extra = []) {
  const bin = await ytDlp()
  const dir = await mkdtemp(path.join(os.tmpdir(), 'music-'))
  try {
    const args = ['--no-playlist', '--no-warnings', '--no-part', '--max-filesize', `${MAX_MB}M`, '--js-runtimes', `node:${process.execPath}`,
      '-f', 'bestaudio[ext=m4a]/bestaudio[ext=mp3]', '-o', path.join(dir, 'audio.%(ext)s'), ...extra]
    if (process.env.YT_COOKIES_FILE) {
      // yt-dlp writes back to the cookie file, and Render secret files are read-only
      const cookies = path.join(dir, 'cookies.txt')
      await copyFile(process.env.YT_COOKIES_FILE, cookies)
      args.push('--cookies', cookies)
    }
    const stderr = await new Promise((done) =>
      execFile(bin, [...args, '--', target], { timeout: 150_000, maxBuffer: 5e6 }, (err, _out, errText) => done(errText || err?.message || ''))
    )
    const file = (await readdir(dir)).find((n) => n.startsWith('audio.'))
    if (!file) throw new Error(stderr.split('\n').find((l) => l.startsWith('ERROR'))?.slice(0, 150) || 'nothing downloaded')
    return await readFile(path.join(dir, file))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

// last resort: the same title on SoundCloud (skips 30 second previews and long mixes)
const soundcloud = (title) => ytdlp(`scsearch5:${title}`, ['--match-filter', `duration>60 & duration<${MAX_SECONDS}`, '--max-downloads', '1'])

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
  throw new Error(`All download sources failed.\n\n${errors.map((e) => `• ${e.slice(0, 160)}`).join('\n')}`)
}

const youtubeAudio = (url, title) =>
  firstThatWorks([
    ['knightbot', async () => fetchAudio((await knightYoutube(url, 'audio')).download)],
    ['nexray', async () => fetchAudio(pick(await api(`${NEXRAY}/downloader/ytmp3?url=${enc(url)}`)))],
    ['faa', async () => fetchAudio(pick(await api(`${FAA}/ytmp3?url=${enc(url)}`)))],
    ['youtube', () => ytdlp(url)],
    ['soundcloud', () => soundcloud(title)]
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
  await sendAudio(ctx, await youtubeAudio(v.url, v.title), v.title)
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
    try {
      const k = await knightSpotify(url)
      track = { title: k.title || 'Spotify track', buffer: await fetchAudio(k.download) }
    } catch (e) {
      console.error('[music] knightbot spotify failed, trying nexray:', e.message)
      const r = await api(`${NEXRAY}/downloader/spotify?url=${enc(url)}`)
      track = { title: r.title || 'Spotify track', buffer: await fetchAudio(pick(r)) }
    }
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
