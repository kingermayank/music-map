import fs from 'node:fs/promises'

const root = new URL('../', import.meta.url)
const source = JSON.parse(await fs.readFile(new URL('research/bulk-locations.json', root), 'utf8'))
const palette = ['#2D55B4', '#E04F84', '#E36D43', '#008D79', '#7657E8', '#C28A00', '#4D79CC', '#D2476F']
const slugify = (value) => value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const cleanSongTitle = (label) => label
  .replace(/[“”\"'‘’]/g, '')
  .replace(/\s*[-–]?\s*song\s*[-–]?\s*(?:[ivxlcdm]+|\d+)?\s*$/i, '')
  .replace(/\s+/g, ' ')
  .trim()

const grouped = new Map()
for (const record of source.records) {
  if (record.songSpecificity.evidenceField !== 'scene.title') continue
  if (!/\b(song|ghazal|qawwali|soundtrack|music video)\b/i.test(record.sourceSongSceneLabel)) continue
  const songTitle = cleanSongTitle(record.sourceSongSceneLabel)
  if (!songTitle) continue
  const key = `${record.movie.title.toLowerCase()}::${songTitle.toLowerCase()}`
  const country = record.location.addressComponents.at(-1) || 'Location pending'
  const city = record.location.addressComponents[1] || record.location.primaryName
  const hotspot = {
    id: `seed-${record.id}`,
    location: record.location.primaryName,
    neighborhood: record.location.addressComponents.slice(1, -1).join(', '),
    city,
    country,
    start: 0,
    longitude: record.location.longitude,
    latitude: record.location.latitude,
    note: `Filmapia source scene: ${record.sourceSongSceneLabel}. Coordinate comes from the linked place record and may represent a venue or a broader area; exact video timing is pending review.`,
    confidence: 'Visible landmark',
  }
  const existing = grouped.get(key)
  if (existing) {
    const duplicate = existing.hotspots.some((spot) => spot.location === hotspot.location && Math.abs(spot.latitude - hotspot.latitude) < .00001 && Math.abs(spot.longitude - hotspot.longitude) < .00001)
    if (!duplicate) existing.hotspots.push(hotspot)
    continue
  }
  grouped.set(key, {
    id: `seed-${slugify(record.movie.title)}-${slugify(songTitle)}`,
    movie: record.movie.title,
    year: record.movie.year,
    songTitle,
    actors: 'Cast details pending review',
    overview: `Filmapia links this song to one or more real-world filming locations. The source assertion is mapped now; official media and exact scene timing remain in the review queue.`,
    posterUrl: '',
    artUrl: '',
    color: palette[(record.movie.rank - 1) % palette.length],
    videoId: '',
    youtubeUrl: '',
    duration: 0,
    spotifyTrackId: '',
    sourceUrl: record.evidence.sceneUrl,
    sourceLabel: 'Filmapia source assertion',
    hotspots: [hotspot],
  })
}

const songs = [...grouped.values()].sort((a, b) => a.movie.localeCompare(b.movie) || a.songTitle.localeCompare(b.songTitle))
await fs.writeFile(new URL('src/data/worldSongSeeds.json', root), `${JSON.stringify(songs, null, 2)}\n`)
console.log(`Built ${songs.length} source-asserted songs with ${songs.reduce((sum, song) => sum + song.hotspots.length, 0)} distinct hotspots.`)
