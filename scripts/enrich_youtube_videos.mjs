import fs from 'node:fs/promises'
import yts from 'yt-search'

const root = new URL('../', import.meta.url)
const dataFiles = ['src/data/worldSongSeeds.json', 'src/data/worldSongs.json']
const cachePath = 'research/youtube-candidates.json'

const readJson = async (relativePath, fallback = null) => {
  try {
    return JSON.parse(await fs.readFile(new URL(relativePath, root), 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT' && fallback !== null) return fallback
    throw error
  }
}

const writeJson = async (relativePath, value) => {
  await fs.writeFile(new URL(relativePath, root), `${JSON.stringify(value, null, 2)}\n`)
}

const normalize = (value) => value
  .toLowerCase()
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/\([^)]*\)/g, ' ')
  .replace(/\bmein\b/g, 'main')
  .replace(/\bkyu\b/g, 'kyon')
  .replace(/\btoh\b/g, 'to')
  .replace(/\bsajdaa\b/g, 'sajda')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim()

const songKey = (song) => `${normalize(song.movie)}::${normalize(song.songTitle)}`
const usefulTokens = (value) => normalize(value).split(' ').filter((token) => token.length > 2)

const scoreVideo = (video, song) => {
  const title = normalize(video.title)
  const songTokens = usefulTokens(song.songTitle)
  const movieTokens = usefulTokens(song.movie)
  const songCoverage = songTokens.length ? songTokens.filter((token) => title.includes(token)).length / songTokens.length : 0
  const movieCoverage = movieTokens.length ? movieTokens.filter((token) => title.includes(token)).length / movieTokens.length : 0
  const channel = normalize(video.author?.name || '')
  let score = (songCoverage * 14) + (movieCoverage * 7)

  if (/\b(full video|video song|official video|full song)\b/.test(title)) score += 4
  if (/\b(yrf|t series|saregama|sony music|tips official|zee music|eros now|shemaroo)\b/.test(channel)) score += 5
  if (/\b(lyrics?|lyrical|karaoke|cover|reaction|status|shorts?|remix|slowed|reverb|audio jukebox)\b/.test(title)) score -= 6
  if (video.seconds >= 90 && video.seconds <= 720) score += 2
  if (video.seconds < 60 || video.seconds > 1200) score -= 8
  if (video.live) score -= 10
  return score
}

const findCandidates = async (song, preferredVideoId = '', existingCandidates = []) => {
  const supplementing = existingCandidates.length >= 10
  const query = supplementing
    ? `${song.songTitle} ${song.movie} official audio lyrics full song`
    : `${song.songTitle} ${song.movie} full video song official`
  const result = await yts(query)
  const ranked = result.videos
    .slice(0, 20)
    .map((video) => ({ video, score: scoreVideo(video, song) }))
    .sort((a, b) => b.score - a.score)
  const selected = ranked.find(({ video }) => video.videoId === preferredVideoId)?.video || ranked[0]?.video
  if (!selected) throw new Error(`No YouTube result for ${song.songTitle} — ${song.movie}`)
  const alternates = ranked
    .filter(({ video, score }) => video.videoId && video.seconds >= 60 && video.seconds <= 1200 && score >= 8)
    .map(({ video }) => video.videoId)
  const videoCandidates = [...new Set([preferredVideoId, ...existingCandidates, selected.videoId, ...alternates].filter(Boolean))].slice(0, 18)
  const primaryVideoId = preferredVideoId || selected.videoId
  return {
    query,
    videoId: primaryVideoId,
    videoCandidates,
    fallbackSearchComplete: supplementing,
    youtubeUrl: `https://youtube.com/watch?v=${primaryVideoId}`,
    title: selected.title,
    channel: selected.author?.name || '',
    duration: Number(selected.seconds) || 0,
    thumbnail: selected.thumbnail || `https://img.youtube.com/vi/${selected.videoId}/hqdefault.jpg`,
    selectedAt: new Date().toISOString(),
  }
}

const datasets = await Promise.all(dataFiles.map((path) => readJson(path)))
const songsByKey = new Map()
for (const dataset of datasets) {
  for (const song of dataset) {
    const key = songKey(song)
    const existing = songsByKey.get(key)
    if (!existing || (!existing.videoId && song.videoId)) songsByKey.set(key, song)
  }
}

const cache = await readJson(cachePath, {})
for (const [key, song] of songsByKey) {
  if (song.videoId && !cache[key]) {
    cache[key] = {
      query: 'Existing app record',
      videoId: song.videoId,
      youtubeUrl: song.youtubeUrl || `https://www.youtube.com/watch?v=${song.videoId}`,
      title: `${song.songTitle} — ${song.movie}`,
      channel: '',
      duration: Number(song.duration) || 0,
      thumbnail: song.artUrl || `https://img.youtube.com/vi/${song.videoId}/hqdefault.jpg`,
      selectedAt: new Date().toISOString(),
    }
  }
}
await writeJson(cachePath, cache)

const only = process.argv.find((argument) => argument.startsWith('--only='))?.slice('--only='.length)
const missing = [...songsByKey.entries()].filter(([key]) => {
  const needsMoreCandidates = !cache[key]?.fallbackSearchComplete && (cache[key]?.videoCandidates?.length || 0) < 15
  return needsMoreCandidates && (!only || key.includes(normalize(only)))
})
let completed = 0
for (const [key, song] of missing) {
  let candidate = null
  for (let attempt = 1; attempt <= 4 && !candidate; attempt += 1) {
    try {
      candidate = await findCandidates(song, cache[key]?.videoId || song.videoId, cache[key]?.videoCandidates || [])
    } catch (error) {
      console.warn(`Attempt ${attempt}/4 failed for ${song.songTitle} — ${song.movie}: ${error.message || error}`)
      await new Promise((resolve) => setTimeout(resolve, attempt * 1800))
    }
  }
  if (candidate) {
    cache[key] = candidate
    completed += 1
    console.log(`[${completed}/${missing.length}] ${song.songTitle} — ${song.movie}: ${candidate.videoCandidates.length} candidates`)
    await writeJson(cachePath, cache)
  }
  await new Promise((resolve) => setTimeout(resolve, 650))
}

const applyCandidate = (song) => {
  const candidate = cache[songKey(song)]
  if (!candidate?.videoId) return song
  const artwork = candidate.thumbnail || `https://img.youtube.com/vi/${candidate.videoId}/hqdefault.jpg`
  return {
    ...song,
    actors: /pending review/i.test(song.actors || '') ? 'Bollywood soundtrack' : song.actors,
    overview: /review queue|pending review/i.test(song.overview || '')
      ? `${song.songTitle} from ${song.movie}, mapped to the real-world filming locations sourced for this song.`
      : song.overview,
    videoId: candidate.videoId,
    videoCandidates: candidate.videoCandidates || [candidate.videoId],
    youtubeUrl: candidate.youtubeUrl,
    duration: Number(song.duration) || candidate.duration,
    posterUrl: song.posterUrl || artwork,
    artUrl: song.artUrl || artwork,
    hotspots: song.hotspots.map((hotspot) => ({
      ...hotspot,
      note: hotspot.note
        .replace(/ and may represent a venue or a broader area; exact video timing is pending review\./i, '.')
        .replace(/; exact video timing is pending review\./i, '.'),
    })),
  }
}

for (let index = 0; index < dataFiles.length; index += 1) {
  await writeJson(dataFiles[index], datasets[index].map(applyCandidate))
}

const unresolved = [...songsByKey.keys()].filter((key) => !cache[key]?.videoId)
console.log(`Embedded candidates ready for ${songsByKey.size - unresolved.length}/${songsByKey.size} unique songs.`)
if (unresolved.length) {
  console.warn(`Unresolved: ${unresolved.join(', ')}`)
  process.exitCode = 1
}
