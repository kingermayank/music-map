import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { MutableRefObject } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import Map, { Layer, Marker, NavigationControl, Source } from 'react-map-gl/mapbox'
import type { Map as MapboxMap } from 'mapbox-gl'
import { Clock3, Globe2, MapPin, Play, Search, SlidersHorizontal, X } from 'lucide-react'
import 'mapbox-gl/dist/mapbox-gl.css'
import './styles.css'
import movieCatalog from './data/movieCatalog.json'
import worldSongRecords from './data/worldSongs.json'
import worldSeedRecords from './data/worldSongSeeds.json'

type Confidence = 'Confirmed landmark' | 'Visible landmark'
type Hotspot = {
  id: string
  location: string
  neighborhood: string
  start: number
  longitude: number
  latitude: number
  note: string
  confidence: Confidence
  city?: string
  country?: string
}
type SongMoment = {
  id: string
  movie: string
  year: number
  songTitle: string
  actors: string
  overview: string
  posterUrl: string
  artUrl: string
  color: string
  videoId: string
  videoCandidates?: string[]
  youtubeUrl?: string
  duration: number
  spotifyTrackId: string
  sourceUrl: string
  sourceLabel: string
  markerOffset?: [number, number]
  hotspots: Hotspot[]
}

type MapMode = 'nyc' | 'world'

type YouTubePlayer = {
  destroy: () => void
  seekTo: (seconds: number, allowSeekAhead: boolean) => void
}

type YouTubePlayerApi = {
  Player: new (element: HTMLElement, options: {
    videoId: string
    playerVars: Record<string, string | number>
    events: {
      onReady: (event: { target: YouTubePlayer }) => void
      onError: (event: { data: number }) => void
    }
  }) => YouTubePlayer
}

let youtubeApiPromise: Promise<YouTubePlayerApi> | null = null
const loadYouTubeApi = () => {
  if (window.YT?.Player) return Promise.resolve(window.YT)
  if (youtubeApiPromise) return youtubeApiPromise
  youtubeApiPromise = new Promise((resolve) => {
    const previousReady = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      previousReady?.()
      if (window.YT) resolve(window.YT)
    }
    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const script = document.createElement('script')
      script.src = 'https://www.youtube.com/iframe_api'
      script.async = true
      document.head.appendChild(script)
    }
  })
  return youtubeApiPromise
}

const YouTubePlayerInstance = ({ videoId, start, title, playerRef, onBlocked }: {
  videoId: string
  start: number
  title: string
  playerRef: MutableRefObject<YouTubePlayer | null>
  onBlocked: () => void
}) => {
  const hostRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let disposed = false
    let player: YouTubePlayer | null = null
    const mountNode = document.createElement('div')
    hostRef.current?.replaceChildren(mountNode)
    loadYouTubeApi().then((YT) => {
      if (disposed) return
      player = new YT.Player(mountNode, {
        videoId,
        playerVars: {
          start,
          playsinline: 1,
          controls: 1,
          fs: 1,
          rel: 0,
          enablejsapi: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: (event) => { playerRef.current = event.target },
          onError: (event) => {
            if ([2, 5, 100, 101, 150, 153].includes(event.data)) onBlocked()
          },
        },
      })
    })
    return () => {
      disposed = true
      if (playerRef.current === player) playerRef.current = null
      player?.destroy()
      hostRef.current?.replaceChildren()
    }
  }, [videoId, start, playerRef, onBlocked])

  return <div ref={hostRef} title={title} />
}

const YouTubeScenePlayer = ({ song, hotspot, playerRef }: {
  song: SongMoment
  hotspot: Hotspot
  playerRef: MutableRefObject<YouTubePlayer | null>
}) => {
  const candidates = useMemo(() => [...new Set([song.videoId, ...(song.videoCandidates || [])].filter(Boolean))], [song.videoId, song.videoCandidates])
  const [candidateIndex, setCandidateIndex] = useState(0)
  const [exhausted, setExhausted] = useState(false)
  const activeVideoId = candidates[candidateIndex]
  const tryNextCandidate = useCallback(() => {
    setCandidateIndex((current) => {
      if (current + 1 < candidates.length) return current + 1
      setExhausted(true)
      return current
    })
  }, [candidates.length])

  if (!activeVideoId) return <div className="video-pending"><Play size={28} /><strong>Open this song on YouTube</strong></div>
  return <>
    <YouTubePlayerInstance key={activeVideoId} videoId={activeVideoId} start={hotspot.start} title={`${song.songTitle} at ${hotspot.location}`} playerRef={playerRef} onBlocked={tryNextCandidate} />
    {candidateIndex > 0 && !exhausted && <span className="alternate-video">Playing alternate upload {candidateIndex + 1}/{candidates.length}</span>}
    {exhausted && <a className="video-error-fallback" href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${song.songTitle} ${song.movie}`)}`} target="_blank" rel="noreferrer"><Play size={18} fill="currentColor" /> Open this song on YouTube</a>}
  </>
}

const songs: SongMoment[] = [
  {
    id: 'kal-ho-naa-ho', movie: 'Kal Ho Naa Ho', year: 2003, songTitle: 'Kal Ho Naa Ho', actors: 'Shah Rukh Khan · Preity Zinta · Saif Ali Khan', color: '#ec6b51', videoId: 'g0eO74UmRBs', duration: 288, spotifyTrackId: '251PNRmJU9KcUnFQAB5t6I', posterUrl: 'https://image.tmdb.org/t/p/w500/zhMI6I0kSLnewTMwE0A8Tz3Cj2f.jpg', artUrl: 'https://image-cdn-fa.spotifycdn.com/image/ab67616d00001e02c1d92478bb2361b783b3e4c5', sourceUrl: 'https://www.onthesetofnewyork.com/kalhonaaho.html', sourceLabel: 'On the Set of New York', markerOffset: [-24, 0], overview: 'Aman moves through bridges and park paths as the title song turns New York into a reminder to live in the present.',
    hotspots: [
      { id: 'khnh-brooklyn', location: 'Brooklyn Bridge', neighborhood: 'Lower Manhattan / Brooklyn', start: 18, longitude: -73.9969, latitude: 40.7061, confidence: 'Confirmed landmark', note: 'Aman sings on the bridge promenade with its stone towers and cables filling the frame.' },
      { id: 'khnh-sheep-meadow', location: 'Sheep Meadow', neighborhood: 'Central Park', start: 58, longitude: -73.974, latitude: 40.7711, confidence: 'Visible landmark', note: 'The sequence opens onto Sheep Meadow, with Central Park and the Midtown skyline behind the couple.' },
      { id: 'khnh-bethesda', location: 'Bethesda Terrace', neighborhood: 'Central Park', start: 214, longitude: -73.9709, latitude: 40.773, confidence: 'Confirmed landmark', note: 'Aman sings through the terrace arcade and fountain overlook late in the video.' },
    ],
  },
  {
    id: 'tumhi-dekho-naa', movie: 'Kabhi Alvida Naa Kehna', year: 2006, songTitle: 'Tumhi Dekho Naa', actors: 'Shah Rukh Khan · Rani Mukerji', color: '#5067d9', videoId: 'DULDIS2qlCU', duration: 296, spotifyTrackId: '2ILhVeTkbDAYEvesCCBsNo', posterUrl: 'https://image.tmdb.org/t/p/w500/lwgH4S0km8lD7rk5qy78EKW8YEn.jpg', artUrl: 'https://image-cdn-fa.spotifycdn.com/image/ab67616d00001e02afbf50bfb7b032b69deabade', sourceUrl: 'https://www.filmapia.com/where-is-it-shot/films/kabhi-alvida-naa-kehna', sourceLabel: 'Filmapia location guide', overview: 'The romance moves through color-coded New York tableaux, turning each landmark into a new emotional chapter.',
    hotspots: [
      { id: 'tumhi-columbia', location: 'Columbia University', neighborhood: 'Morningside Heights', start: 5, longitude: -73.9626, latitude: 40.8075, confidence: 'Confirmed landmark', note: 'The blue chapter opens around Columbia University’s campus architecture.' },
      { id: 'tumhi-wall-street', location: 'Wall Street', neighborhood: 'Financial District', start: 65, longitude: -74.009, latitude: 40.7069, confidence: 'Confirmed landmark', note: 'Yellow costumes and taxis turn the Financial District into a moving stage.' },
      { id: 'tumhi-central-park', location: 'Central Park', neighborhood: 'Manhattan', start: 110, longitude: -73.9683, latitude: 40.7812, confidence: 'Confirmed landmark', note: 'The orange autumn chapter moves through the park beneath a dense canopy of fall leaves.' },
      { id: 'tumhi-st-patricks', location: 'St. Patrick’s Cathedral', neighborhood: 'Midtown Manhattan', start: 160, longitude: -73.9762, latitude: 40.7586, confidence: 'Confirmed landmark', note: 'The pink passage enters the cathedral’s Gothic interior and surrounding Midtown streets.' },
    ],
  },
  {
    id: 'aas-paas-khuda', movie: 'Anjaana Anjaani', year: 2010, songTitle: 'Aas Paas Khuda', actors: 'Ranbir Kapoor · Priyanka Chopra', color: '#2aa9d6', videoId: 'jAUSF4_ygJg', duration: 303, spotifyTrackId: '0iLwN5OzrrIrzEVsVDmJTw', posterUrl: 'https://image.tmdb.org/t/p/w500/me3GHLnVREOlRdJPGmBPqsZBJTT.jpg', artUrl: 'https://image-cdn-ak.spotifycdn.com/image/ab67616d00001e021da0a37c5bad81580d49ef05', sourceUrl: 'https://onthesetofnewyork.com/anjaanaanjaani.html', sourceLabel: 'On the Set of New York', markerOffset: [-26, 0], overview: 'A quieter New York wish unfolds on the ice, with Midtown rising just beyond Central Park.',
    hotspots: [{ id: 'aas-paas-wollman', location: 'Wollman Rink', neighborhood: 'Central Park', start: 138, longitude: -73.9747, latitude: 40.7678, confidence: 'Visible landmark', note: 'Kiara skates at Wollman Rink beneath the Manhattan skyline.' }],
  },
  {
    id: 'manhattan', movie: 'English Vinglish', year: 2012, songTitle: 'Manhattan', actors: 'Sridevi · Priya Anand', color: '#7657e8', videoId: 'grJG1gfnH58', duration: 115, spotifyTrackId: '7ChycbSNFLL7UbOZIRLUiB', posterUrl: 'https://image.tmdb.org/t/p/w500/ccEVR8sf18psGH5daio9y7OGu93.jpg', artUrl: 'https://image-cdn-fa.spotifycdn.com/image/ab67616d00001e02ca3789155cdfd0abdc9ad225', sourceUrl: 'https://filminutz.in/bollywood-movies-shot-in-new-york/', sourceLabel: 'NYC Bollywood filming guide', overview: 'Shashi learns the city one word and landmark at a time; its many quick cuts now live inside one route instead of crowding the map.',
    hotspots: [
      { id: 'manhattan-civic', location: 'Civic Center', neighborhood: 'Lower Manhattan', start: 2, longitude: -74.0054, latitude: 40.7125, confidence: 'Visible landmark', note: 'The song opens among the Municipal Building and downtown civic architecture.' },
      { id: 'manhattan-wall', location: 'Wall Street', neighborhood: 'Financial District', start: 5, longitude: -74.009, latitude: 40.7069, confidence: 'Visible landmark', note: 'The Wall Street sign appears as Shashi begins decoding the city’s language.' },
      { id: 'manhattan-fifth', location: 'Fifth Avenue & Broadway', neighborhood: 'Flatiron District', start: 70, longitude: -73.9905, latitude: 40.7389, confidence: 'Visible landmark', note: 'Street signs place the walking tour at Fifth Avenue, Broadway and East 17th Street.' },
      { id: 'manhattan-times', location: 'Times Square', neighborhood: 'Midtown Manhattan', start: 95, longitude: -73.9855, latitude: 40.758, confidence: 'Visible landmark', note: 'The sequence peaks among Times Square’s moving signs and crowds.' },
    ],
  },
  {
    id: 'hey-shona', movie: 'Ta Ra Rum Pum', year: 2007, songTitle: 'Hey Shona', actors: 'Saif Ali Khan · Rani Mukerji', color: '#00a891', videoId: 'vxVsDSB5UWw', duration: 310, spotifyTrackId: '2H9SvhMVXSYPxxkQgzkTKp', posterUrl: 'https://image.tmdb.org/t/p/w500/2KfeenEAF4rgGW6wX9o6ejzL53G.jpg', artUrl: 'https://image-cdn-ak.spotifycdn.com/image/ab67616d00001e02ae7fac16cc9e47edb2cd687c', sourceUrl: 'https://www.imdb.com/title/tt0833553/trivia/', sourceLabel: 'IMDb production trivia', markerOffset: [38, -8], overview: 'An unusually empty Times Square becomes a private romantic stage at the start of the day.',
    hotspots: [{ id: 'hey-shona-times', location: 'Times Square', neighborhood: 'Midtown Manhattan', start: 12, longitude: -73.9837, latitude: 40.7576, confidence: 'Confirmed landmark', note: 'Filmed at dawn to make Times Square feel as if it belonged only to the couple.' }],
  },
  {
    id: 'mitwa', movie: 'Kabhi Alvida Naa Kehna', year: 2006, songTitle: 'Mitwa', actors: 'Shah Rukh Khan · Rani Mukerji', color: '#d45f36', videoId: 'O8h4GU95aZA', duration: 363, spotifyTrackId: '4BTPzhEsyW3blWcxcuhLM0', posterUrl: 'https://image.tmdb.org/t/p/w500/lwgH4S0km8lD7rk5qy78EKW8YEn.jpg', artUrl: 'https://image-cdn-fa.spotifycdn.com/image/ab67616d00001e02afbf50bfb7b032b69deabade', sourceUrl: 'https://www.filmapia.com/where-is-it-shot/films/kabhi-alvida-naa-kehna', sourceLabel: 'Filmapia location guide', markerOffset: [32, 8], overview: 'The song’s New York passage gives Dev and Maya a waterfront pause amid the city’s emotional noise.',
    hotspots: [{ id: 'mitwa-pier17', location: 'Pier 17', neighborhood: 'South Street Seaport', start: 174, longitude: -74.001, latitude: 40.7068, confidence: 'Confirmed landmark', note: 'The couple meet along the East River promenade at Pier 17.' }],
  },
  {
    id: 'mere-sang', movie: 'New York', year: 2009, songTitle: 'Mere Sang', actors: 'John Abraham · Katrina Kaif', color: '#278862', videoId: 'Lby5imWVHa8', duration: 279, spotifyTrackId: '585SYEI9JiuPwTifUycHe0', posterUrl: 'https://image.tmdb.org/t/p/w500/rjG0zZN6cRq4SJZRonI3HhvZtrg.jpg', artUrl: 'https://image-cdn-fa.spotifycdn.com/image/ab67616d00001e02d567bc615d8d891d112c8a35', sourceUrl: 'https://www.yashrajfilms.com/news/detail/2016/06/03/music-of-yash-raj-films-new-york-released', sourceLabel: 'Yash Raj Films', markerOffset: [30, 0], overview: 'A tender Central Park sequence follows Maya and Sam through the park’s lawns and bridges.',
    hotspots: [
      { id: 'mere-sang-bow', location: 'Bow Bridge', neighborhood: 'Central Park', start: 84, longitude: -73.9718, latitude: 40.7757, confidence: 'Visible landmark', note: 'Bow Bridge appears behind the couple during the song’s Central Park passage.' },
      { id: 'mere-sang-loop', location: 'Central Park Loop', neighborhood: 'Central Park', start: 270, longitude: -73.9747, latitude: 40.7739, confidence: 'Visible landmark', note: 'The closing montage returns to Central Park’s loop road, looking down over runners, pedestrians, taxis and a passing carriage.' },
    ],
  },
]

// V2 records live separately from the NYC cut. Only evidence-backed,
// song-specific locations belong here; the 200-film workbook is the research queue.
const worldSongs = worldSongRecords as SongMoment[]
const normalizeSongKey = (song: Pick<SongMoment, 'movie' | 'songTitle'>) => `${song.movie}::${song.songTitle}`
  .toLowerCase()
  .replace(/\([^)]*\)/g, '')
  .replace(/\bmein\b/g, 'main')
  .replace(/\bkyu\b/g, 'kyon')
  .replace(/\btoh\b/g, 'to')
  .replace(/\bsajdaa\b/g, 'sajda')
  .replace(/[^a-z0-9]+/g, '')
const mergeWorldSongs = (curated: SongMoment[], seeds: SongMoment[]) => {
  const merged = curated.map((song) => ({ ...song, hotspots: [...song.hotspots] }))
  const indexByKey = new globalThis.Map(merged.map((song, index) => [normalizeSongKey(song), index]))
  for (const seed of seeds) {
    const key = normalizeSongKey(seed)
    const existingIndex = indexByKey.get(key)
    if (existingIndex === undefined) {
      indexByKey.set(key, merged.length)
      merged.push(seed)
      continue
    }
    const existing = merged[existingIndex]
    for (const hotspot of seed.hotspots) {
      const duplicate = existing.hotspots.some((spot) => spot.location.toLowerCase() === hotspot.location.toLowerCase() && Math.abs(spot.latitude - hotspot.latitude) < .0001 && Math.abs(spot.longitude - hotspot.longitude) < .0001)
      if (!duplicate) existing.hotspots.push(hotspot)
    }
  }
  return merged.sort((a, b) => a.movie.localeCompare(b.movie) || a.songTitle.localeCompare(b.songTitle))
}
const allWorldSongs = mergeWorldSongs(worldSongs, worldSeedRecords as SongMoment[])
const allWorldHotspotCount = allWorldSongs.reduce((sum, song) => sum + song.hotspots.length, 0)

const keyAttractionPoints = [
  { name: 'Columbia University', coordinates: [-73.9626, 40.8075], priority: true },
  { name: 'Central Park', coordinates: [-73.9654, 40.7829], priority: true },
  { name: 'Madison Square Garden', coordinates: [-73.9934, 40.7505], priority: true },
  { name: 'Times Square', coordinates: [-73.9855, 40.758], priority: true },
  { name: 'Brooklyn Bridge', coordinates: [-73.9969, 40.7061], priority: true },
  { name: 'Empire State Building', coordinates: [-73.9857, 40.7484], priority: false },
  { name: 'Grand Central Terminal', coordinates: [-73.9772, 40.7527], priority: false },
  { name: 'Rockefeller Center', coordinates: [-73.9787, 40.7587], priority: false },
  { name: 'The Metropolitan Museum of Art', coordinates: [-73.9632, 40.7794], priority: false },
  { name: 'Lincoln Center', coordinates: [-73.9835, 40.7725], priority: false },
  { name: 'Museum of Modern Art', coordinates: [-73.9776, 40.7614], priority: false },
  { name: 'American Museum of Natural History', coordinates: [-73.9739, 40.7813], priority: false },
  { name: 'One World Trade Center', coordinates: [-74.0134, 40.7127], priority: false },
  { name: 'Statue of Liberty', coordinates: [-74.0445, 40.6892], priority: false },
  { name: 'Flatiron Building', coordinates: [-73.9887, 40.7411], priority: false },
  { name: 'Washington Square Park', coordinates: [-73.9973, 40.7308], priority: false },
  { name: 'Yankee Stadium', coordinates: [-73.9262, 40.8296], priority: false },
  { name: 'Prospect Park', coordinates: [-73.9708, 40.6602], priority: false },
]
const keyAttractions = {
  type: 'FeatureCollection' as const,
  features: keyAttractionPoints.map((attraction) => ({
    type: 'Feature' as const,
    properties: { name: attraction.name, priority: attraction.priority },
    geometry: { type: 'Point' as const, coordinates: attraction.coordinates },
  })),
}
const simplifyBasemap = (map: MapboxMap) => {
  if (map.getLayer('poi-label')) map.setLayoutProperty('poi-label', 'visibility', 'none')
  const hiddenLayers = ['building-number-label', 'block-number-label', 'road-number-shield', 'road-exit-shield', 'golf-hole-label']
  hiddenLayers.forEach((layer) => {
    if (map.getLayer(layer)) map.setLayoutProperty(layer, 'visibility', 'none')
  })
}
const formatTime = (seconds: number) => {
  const total = Math.max(0, Math.floor(seconds))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}
const getSongArt = (song: SongMoment) => {
  if (song.artUrl) return song.artUrl
  const initials = song.songTitle.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || '♪'
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120"><rect width="120" height="120" rx="24" fill="${song.color}"/><circle cx="60" cy="48" r="29" fill="#fffaf0" fill-opacity=".92"/><path d="M50 40v34c0 7-12 8-12 0 0-5 6-8 12-6V37l30-7v36c0 7-12 8-12 0 0-5 6-8 12-6V24z" fill="#17152a"/><text x="60" y="108" text-anchor="middle" fill="#fffaf0" font-family="Arial,sans-serif" font-size="17" font-weight="700">${initials}</text></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

function App() {
  const scenePlayerRef = useRef<YouTubePlayer | null>(null)
  const [mode, setMode] = useState<MapMode>('nyc')
  const [selected, setSelected] = useState<SongMoment | null>(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const [query, setQuery] = useState('')
  const [film, setFilm] = useState('All films')
  const [country, setCountry] = useState('All countries')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [zoom, setZoom] = useState(11.72)
  const [currentTime, setCurrentTime] = useState(0)

  const activeSongs = mode === 'nyc' ? songs : allWorldSongs
  const filmOptions = useMemo(() => mode === 'world'
    ? [{ value: 'All films', label: 'All films' }, ...movieCatalog.map((movie) => ({ value: `${movie.title}::${movie.year}`, label: `${movie.title} (${movie.year})` }))]
    : [{ value: 'All films', label: 'All films' }, ...Array.from(new Set(activeSongs.map((song) => song.movie))).map((title) => ({ value: title, label: title }))], [activeSongs, mode])
  const countries = useMemo(() => ['All countries', ...Array.from(new Set(activeSongs.flatMap((song) => song.hotspots.map((spot) => spot.country).filter(Boolean) as string[]))).sort()], [activeSongs])
  const filtered = useMemo(() => activeSongs.filter((song) => {
    const locations = song.hotspots.map((spot) => `${spot.location} ${spot.neighborhood}`).join(' ')
    const matchesCountry = country === 'All countries' || song.hotspots.some((spot) => spot.country === country)
    const filmValue = mode === 'world' ? `${song.movie}::${song.year}` : song.movie
    return `${song.songTitle} ${song.movie} ${song.actors} ${locations}`.toLowerCase().includes(query.toLowerCase()) && (film === 'All films' || filmValue === film) && matchesCountry
  }), [activeSongs, query, film, country])

  const activeHotspot = selected?.hotspots[activeIndex]
  const markerScale = mode === 'nyc'
    ? Math.max(.58, Math.min(1, .58 + (zoom - 10.7) * .4))
    : Math.max(.32, Math.min(.94, .32 + (zoom - .75) * .12))
  const route = selected && selected.hotspots.length > 1 ? {
    type: 'Feature' as const,
    properties: {},
    geometry: { type: 'LineString' as const, coordinates: selected.hotspots.map((spot) => [spot.longitude, spot.latitude]) },
  } : null

  const focusHotspot = (song: SongMoment, index: number) => {
    setSelected(song)
    setActiveIndex(index)
    setCurrentTime(song.hotspots[index].start)
  }

  const switchMode = (nextMode: MapMode) => {
    if (nextMode === mode) return
    setMode(nextMode)
    setSelected(null)
    setActiveIndex(0)
    setFilm('All films')
    setCountry('All countries')
    setFiltersOpen(false)
    setCurrentTime(0)
    setZoom(nextMode === 'nyc' ? 11.72 : 1.05)
  }

  const seekVideo = (seconds: number) => {
    setCurrentTime(seconds)
    scenePlayerRef.current?.seekTo(seconds, true)
  }

  const isWorld = mode === 'world'
  const selectedFilmLabel = filmOptions.find((option) => option.value === film)?.label ?? film

  return <main className={`${selected ? 'has-detail' : 'map-only'} ${isWorld ? 'world-mode' : 'nyc-mode'}`}>
    <a className="skip" href="#details">Skip to song details</a>
    <section className="map-stage" aria-label={isWorld ? 'Interactive world map of Bollywood song filming locations' : 'Interactive map of Bollywood songs filmed in New York City'}>
      <div className="map-canvas"><Map key={mode} mapboxAccessToken={import.meta.env.VITE_MAPBOX_ACCESS_TOKEN} initialViewState={isWorld ? { longitude: 18, latitude: 18, zoom: .75 } : { longitude: -73.978, latitude: 40.75, zoom: 11.72 }} minZoom={isWorld ? .5 : 10.7} maxZoom={15.5} maxBounds={isWorld ? undefined : [[-74.17, 40.55], [-73.72, 40.92]]} renderWorldCopies={false} projection={isWorld ? { name: 'mercator' } : undefined} onLoad={(event) => simplifyBasemap(event.target)} onZoom={(event) => setZoom(event.viewState.zoom)} mapStyle={isWorld ? 'mapbox://styles/mapbox/light-v11' : 'mapbox://styles/mapbox/streets-v12'} attributionControl={false}>
        <NavigationControl position="bottom-right" showCompass={false} />
        {!isWorld && <Source id="key-attractions" type="geojson" data={keyAttractions}>
          <Layer id="key-attraction-dots" type="circle" minzoom={11.25} paint={{ 'circle-color': '#ef4f9a', 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11.25, 2.5, 15, 4], 'circle-stroke-color': '#fffaf0', 'circle-stroke-width': 1.5 }} />
          <Layer id="key-attraction-labels" type="symbol" minzoom={11.25} filter={['==', ['get', 'priority'], false]} layout={{ 'text-field': ['get', 'name'], 'text-size': ['interpolate', ['linear'], ['zoom'], 11.25, 9, 15, 11], 'text-variable-anchor': ['top', 'bottom', 'left', 'right'], 'text-radial-offset': .7, 'text-padding': 5, 'text-max-width': 12, 'text-letter-spacing': .01 }} paint={{ 'text-color': '#bf2675', 'text-halo-color': '#fffaf0', 'text-halo-width': 1.5 }} />
          <Layer id="priority-attraction-labels" type="symbol" minzoom={11.25} filter={['==', ['get', 'priority'], true]} layout={{ 'text-field': ['get', 'name'], 'text-size': ['interpolate', ['linear'], ['zoom'], 11.25, 9.5, 15, 11.5], 'text-variable-anchor': ['top', 'bottom', 'left', 'right'], 'text-radial-offset': .7, 'text-padding': 5, 'text-max-width': 12, 'text-letter-spacing': .01, 'text-allow-overlap': true }} paint={{ 'text-color': '#a91964', 'text-halo-color': '#fffaf0', 'text-halo-width': 1.75 }} />
        </Source>}
        {route && <Source id="active-song-route" type="geojson" data={route}><Layer id="active-song-route-line" type="line" paint={{ 'line-color': selected?.color ?? '#17152a', 'line-width': 4, 'line-opacity': .82, 'line-dasharray': [1.3, 1.3] }} /></Source>}
        {filtered.map((song) => {
          const spot = song.hotspots[0]
          const isSelected = selected?.id === song.id
          return <Marker key={song.id} longitude={spot.longitude} latitude={spot.latitude} anchor="bottom" offset={isSelected ? undefined : song.markerOffset}><button className={`song-pin ${isSelected ? 'active' : ''} ${selected && !isSelected ? 'dimmed' : ''}`} style={{ '--pin': song.color, '--zoom-scale': markerScale } as React.CSSProperties} onClick={() => focusHotspot(song, 0)} aria-label={`Explore ${song.songTitle} at ${spot.location}`}><span>{song.songTitle}</span><img src={getSongArt(song)} alt="" />{song.hotspots.length > 1 && <small>{song.hotspots.length} stops</small>}</button></Marker>
        })}
        {selected?.hotspots.map((spot, index) => index > 0 && <Marker key={spot.id} longitude={spot.longitude} latitude={spot.latitude}><button className={`route-node ${activeIndex === index ? 'active' : ''}`} style={{ '--pin': selected.color, '--zoom-scale': markerScale } as React.CSSProperties} onClick={() => focusHotspot(selected, index)} aria-label={`Jump to ${spot.location} at ${formatTime(spot.start)}`}>{index + 1}<span>{spot.location}</span></button></Marker>)}
      </Map></div>

      <header className="topbar"><a className="brand" href="#top" aria-label="Bollywood Was Here"><span className="brand-mark">BW</span><span>Bollywood<br /><em>{isWorld ? 'World Atlas' : 'Was Here'}</em></span></a></header>
      <div className="map-controls">
        <label className="search"><Search size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={isWorld ? 'Search the world atlas' : 'Search songs, films, places'} /></label>
        <button className="filter-trigger" type="button" onClick={() => setFiltersOpen(!filtersOpen)} aria-expanded={filtersOpen}><SlidersHorizontal size={17} /> Filters{(film !== 'All films' || country !== 'All countries') && <span className="filter-count">{Number(film !== 'All films') + Number(country !== 'All countries')}</span>}</button>
        <div className="version-switch" role="group" aria-label="Choose map version"><button type="button" className={!isWorld ? 'active' : ''} onClick={() => switchMode('nyc')} aria-pressed={!isWorld}>V1 <span>NYC</span></button><button type="button" className={isWorld ? 'active' : ''} onClick={() => switchMode('world')} aria-pressed={isWorld}>V2 <span>World</span><Globe2 size={14} /></button></div>
        {filtersOpen && <div className="filter-popover"><label>Film<select value={film} onChange={(event) => setFilm(event.target.value)}>{filmOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>{isWorld && <label>Country<select value={country} onChange={(event) => setCountry(event.target.value)}>{countries.map((item) => <option key={item}>{item}</option>)}</select></label>}<button type="button" onClick={() => { setFilm('All films'); setCountry('All countries') }}>Clear filters</button></div>}
      </div>
      {isWorld && <div className="world-status"><span>V2 WORLD ATLAS</span><strong>{movieCatalog.length} films</strong><small>{allWorldSongs.length} songs · {allWorldHotspotCount} scene pins</small></div>}
      {isWorld && filtered.length === 0 && <div className="empty-map-state" role="status"><strong>{film === 'All films' ? 'No songs match these filters' : selectedFilmLabel}</strong><span>{film === 'All films' ? 'Try another song, film, location, or country.' : 'No mapped song location is available for this film yet.'}</span></div>}
      <div className="map-key"><span><i className="pin-key" /> {selected ? `${selected.hotspots.length} ${isWorld ? 'source-backed' : 'verified'} stops` : `${filtered.length} ${isWorld ? 'sourced' : 'verified'} songs`}</span><span>{selected ? 'Select a numbered stop' : 'Select album art to explore'}</span></div>
      <div className="map-attribution">© Mapbox © OpenStreetMap</div>
    </section>

    {selected && activeHotspot && <aside id="details" className="detail-panel" aria-live="polite">
      <header className="detail-top">
        <img className="detail-art" src={getSongArt(selected)} alt={`${selected.songTitle} artwork`} />
        <div className="detail-heading"><span className="eyebrow">{selected.movie} · {selected.year}</span><h1>{selected.songTitle}</h1><p>{selected.actors}</p></div>
        <button className="close" onClick={() => setSelected(null)} aria-label="Close song details"><X size={18} strokeWidth={2.4} /></button>
      </header>

      <div className="video-wrap">
        <div className="video-frame">{selected.videoId ? <YouTubeScenePlayer key={`${selected.id}-${activeHotspot.id}`} song={selected} hotspot={activeHotspot} playerRef={scenePlayerRef} /> : <div className="video-pending"><Play size={28} /><strong>Open this song on YouTube</strong>{selected.youtubeUrl && <a href={selected.youtubeUrl} target="_blank" rel="noreferrer">Watch and listen</a>}</div>}</div>
        <div className="now-playing">
          <div className="playback-row"><span className="pulse" /><div><small>YOUTUBE VIDEO · SCENE START {formatTime(activeHotspot.start)}</small><b>{activeHotspot.location}</b></div>{selected.youtubeUrl && <a className="youtube-fallback" href={selected.youtubeUrl} target="_blank" rel="noreferrer">Open on YouTube ↗</a>}</div>
          {selected.duration > 0 ? <label className="scrubber"><span>{formatTime(currentTime)}</span><input type="range" min="0" max={selected.duration} step="1" value={currentTime} onChange={(event) => seekVideo(Number(event.target.value))} aria-label={`Seek through ${selected.songTitle}`} aria-valuetext={`${formatTime(currentTime)} of ${formatTime(selected.duration)}`} style={{ '--progress': `${(currentTime / selected.duration) * 100}%` } as React.CSSProperties} /><span>{formatTime(selected.duration)}</span></label> : <div className="timing-pending">Use the YouTube controls to play and seek through the full video.</div>}
        </div>
      </div>

      <section className="scene-timeline" aria-label={isWorld ? 'Filming location scene timeline' : 'New York scene timeline'}>
        <div className="section-heading"><div><span>{isWorld ? 'LOCATION SCENE TIMELINE' : 'NYC SCENE TIMELINE'}</span><p>{isWorld ? 'Choose a filming stop to open it in the video.' : 'Choose a stop to jump to its exact moment.'}</p></div><strong>{activeIndex + 1}/{selected.hotspots.length}</strong></div>
        <div className="timeline-rail">{selected.hotspots.map((spot, index) => <button key={spot.id} className={activeIndex === index ? 'active' : ''} onClick={() => focusHotspot(selected, index)} aria-pressed={activeIndex === index}><i>{index + 1}</i><span>{spot.location}<small><Clock3 size={11} /> {formatTime(spot.start)}</small></span></button>)}</div>
      </section>

      <article className="moment-info">
        <div className="location-title"><div><span className="eyebrow"><MapPin size={13} /> {activeHotspot.neighborhood}</span><h2>{activeHotspot.location}</h2></div><span className="confidence">{activeHotspot.confidence}</span></div>
        <p>{activeHotspot.note}</p>
        <p className="overview">{selected.overview}</p>
        <a className="research-link" href={selected.sourceUrl} target="_blank" rel="noreferrer">Location research · {selected.sourceLabel}</a>
      </article>

      {selected.spotifyTrackId && <div className="spotify-player"><span>LISTEN ON SPOTIFY</span><iframe title={`${selected.songTitle} on Spotify`} src={`https://open.spotify.com/embed/track/${selected.spotifyTrackId}?utm_source=generator&theme=0`} width="100%" height="152" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy" /></div>}
      <footer>Movie imagery and metadata are attributed to their respective services. Independent fan discovery project.</footer>
    </aside>}
  </main>
}

declare global {
  interface Window {
    __bollywoodMapRoot?: Root
    YT?: YouTubePlayerApi
    onYouTubeIframeAPIReady?: () => void
  }
}

const rootElement = document.getElementById('root')!
const appRoot = window.__bollywoodMapRoot ?? createRoot(rootElement)
window.__bollywoodMapRoot = appRoot
appRoot.render(<App />)
