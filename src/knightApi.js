// KnightBot API client (https://knightbotapi.stream). Used as the first source for
// YouTube audio/video; the older sources stay as fallbacks if it fails.
import { getJson } from './utils.js'

const BASE = (process.env.KNIGHT_API_URL || 'https://knightbotapi.stream').replace(/\/$/, '')
const KEY = process.env.KNIGHT_API_KEY || 'knight'
const AUDIO_ROUTE = process.env.KNIGHT_AUDIO_ROUTE || '/api/download/ytaudio'
const VIDEO_ROUTE = process.env.KNIGHT_VIDEO_ROUTE || '/api/download/ytvideo'

const isHttp = (v) => typeof v === 'string' && /^https?:\/\//i.test(v)

/** Returns { title, download } for a YouTube URL. kind = 'audio' | 'video'. */
export async function knightYoutube(url, kind = 'audio') {
  const route = kind === 'audio' ? AUDIO_ROUTE : VIDEO_ROUTE
  const q = new URLSearchParams({ apikey: KEY, url })
  if (kind === 'audio') q.set('format', '128kbps')
  const j = await getJson(`${BASE}${route}?${q}`, { signal: AbortSignal.timeout(45_000) })
  if (j.success === false || (j.status && j.status !== 200)) throw new Error(j.error || j.message || 'KnightBot refused')
  const r = j.result ?? {}
  const download = [r.download, r.download_url, r.url, r.link].find((v) => isHttp(v) && !/youtu\.?be/i.test(v))
  if (!download) throw new Error('KnightBot returned no download link')
  return { title: r.title || '', download }
}

const SPOTIFY_ROUTE = process.env.KNIGHT_SPOTIFY_ROUTE || '/api/spotify'

/** Returns { title, download } for an open.spotify.com track link. */
export async function knightSpotify(url) {
  const q = new URLSearchParams({ apikey: KEY, url })
  const j = await getJson(`${BASE}${SPOTIFY_ROUTE}?${q}`, { signal: AbortSignal.timeout(45_000) })
  if (j.success === false || (j.status && j.status !== 200)) throw new Error(j.error || j.message || 'KnightBot refused')
  const r = j.result ?? {}
  const download = [r.download, r.download_url, r.mp3, r.url, r.link, r.audio].find((v) => isHttp(v) && !/spotify\.com/i.test(v))
  if (!download) throw new Error('KnightBot returned no download link')
  return { title: r.title || r.name || '', download }
}
