import fs from 'node:fs/promises'

const root = new URL('../', import.meta.url)
const readJson = async (relativePath) => JSON.parse(await fs.readFile(new URL(relativePath, root), 'utf8'))
const exists = async (relativePath) => fs.access(new URL(relativePath, root)).then(() => true).catch(() => false)

const sources = [await readJson('src/data/worldSongs.seed.json')]
for (const batch of ['research/batch-a.json', 'research/batch-b.json']) {
  if (await exists(batch)) sources.push(await readJson(batch))
}

const normalize = (song) => {
  const actors = Array.isArray(song.actors) ? song.actors.join(' · ') : (song.actors || 'Cast details pending')
  const videoId = song.videoId || ''
  return {
    ...song,
    actors,
    duration: Number(song.duration) || 0,
    youtubeUrl: song.youtubeUrl || (videoId ? `https://www.youtube.com/watch?v=${videoId}` : ''),
    spotifyTrackId: song.spotifyTrackId || '',
    posterUrl: song.posterUrl || (videoId ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` : ''),
    artUrl: song.artUrl || (videoId ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` : ''),
    hotspots: song.hotspots.map((spot) => ({ ...spot, start: Number(spot.start) || 0 })),
  }
}

const bySong = new Map()
for (const source of sources) {
  for (const rawSong of source) {
    const song = normalize(rawSong)
    const key = `${song.movie.toLowerCase()}::${song.songTitle.toLowerCase()}`
    const existing = bySong.get(key)
    if (!existing || (existing.duration === 0 && song.duration > 0)) bySong.set(key, song)
  }
}

const merged = [...bySong.values()].sort((a, b) => a.movie.localeCompare(b.movie) || a.songTitle.localeCompare(b.songTitle))
await fs.writeFile(new URL('src/data/worldSongs.json', root), `${JSON.stringify(merged, null, 2)}\n`)
console.log(`Merged ${merged.length} verified song records with ${merged.reduce((sum, song) => sum + song.hotspots.length, 0)} hotspots.`)
