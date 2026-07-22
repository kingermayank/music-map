# Bollywood V2 research pipeline

Generated: 2026-07-21

## Outcome of the source tests

- The tracker contains exactly 200 movie rows. `catalog-derived.json` preserves the source rank, title, year, priority tier, research status, and deterministic research URLs.
- Filmapia currently exposes read-only JSON endpoints used by its own public web client. An exact-title-and-year pass matched 81 of the 200 tracker movies. A conservative song filter produced 250 song/location assertions across 61 movies; all 250 have coordinates from linked Filmapia place records.
- These 250 records are useful seed data, not independently verified truth. Filmapia is user-contributed, its JSON interface is not presented as a documented public bulk API, and a place coordinate can be a venue point or a broad city/region/country centroid.
- Wikidata has structured film-level filming locations through property `P915` and coordinates through `P625`, but it does not connect a song or timestamp to a filming location. For the tested DDLJ entity (`Q849343`), `P915` returns Switzerland, London, and India—useful context, but much less specific than the Filmapia song scenes.
- Wikipedia can provide canonical film pages, soundtrack tables, and filming prose. Its schemas vary by article, and song-to-location relationships are usually prose rather than structured data.

## Delivered data

- `catalog-derived.json`: 200 normalized tracker rows.
- `bulk-locations.json`: exact Filmapia movie matches, conservative explicit-song scene assertions, linked coordinates, source URLs, and a complete unmatched list. Coverage is recorded in the top-level `coverage` object.

The bulk pass deliberately rejects fuzzy movie matches. A title must normalize exactly and the source release year must equal the tracker year. This avoids errors such as confusing a film with a same-named soundtrack album, remake, or sequel.

## Recommended evidence-preserving model

Do not store one denormalized map marker per result. Use four canonical records plus evidence assertions:

1. `Movie`: internal ID, tracker rank/title/year, Wikidata QID, TMDb ID, Wikipedia title.
2. `Song`: internal ID, canonical title, movie ID, soundtrack position, Spotify ID/ISRC, verified YouTube candidate IDs.
3. `Location`: internal ID, canonical venue name, coordinates, geographic specificity (`venue`, `neighborhood`, `city`, `region`, `country`), source place IDs.
4. `SongScene`: song ID + location ID + optional video start/end seconds. One song can have many locations; the UI should render one selected song with a line and multiple hotspots.
5. `Evidence`: source URL, API URL, source record/statement ID, retrieval timestamp, source revision date, quoted fact field (short), confidence, and reviewer status.

Every derived claim should retain all supporting evidence IDs. Never overwrite a disputed coordinate; add a competing assertion and resolve it in review.

Suggested confidence states:

- `source_asserted`: copied accurately from one source, not corroborated.
- `corroborated`: two independent sources agree at the same specificity.
- `visual_verified`: a reviewer confirmed the landmark in the official video.
- `timestamp_verified`: a reviewer scrubbed the official video and recorded start/end time.
- `rejected`: source or match was found to be wrong.

## Filmapia: tested request flow

Filmapia’s public client JavaScript currently calls these endpoints. Treat them as an observed implementation detail, not a stable or licensed bulk API. Review its terms and request permission before production-scale recurring ingestion. Use caching, a descriptive user agent, a low request rate, retries for `429`/`5xx`, and no parallel crawl bursts.

### 1. Resolve a film title

```http
POST https://www.filmapia.com/api/v1/search/films-scenes/
Content-Type: application/x-www-form-urlencoded

search_string=Dilwale+Dulhania+Le+Jayenge&language=Hindi&page_no=0
```

The response is an object with `results`. Some rows are films; scene hits can contain a nested `film` object. Normalize both shapes, deduplicate by film ID, then require exact normalized title plus exact `release_year`.

### 2. Read film scenes

```http
GET https://www.filmapia.com/api/v1/films/dilwale-dulhania-le-jayenge
Accept: application/json
```

Useful fields:

- Film: `id`, `title`, `release_year`, `slug`, `poster`, `video`, `scenes`.
- Scene: `id`, `title`, `description`, `get_place_details`, `scene_image`.
- `get_place_details` is an ordered array such as `[name, placeSlug]`; the first element is normally the most specific linked place.

The conservative bulk pass identifies a song scene only when the scene title or description explicitly contains `song`, `ghazal`, `qawwali`, `soundtrack`, or `music video`. This undercounts songs, but avoids guessing that every scene is musical.

### 3. Resolve the linked place and point

```http
GET https://www.filmapia.com/api/v1/places/saanen
Accept: application/json
```

The `geolocation` response is a string in `latitude,longitude` order—for example `46.487993,7.264365999999995`. Also retain the human-facing place URL:

```text
https://www.filmapia.com/scout/places/saanen
```

The scene evidence URL is the film page plus the same lowercase ASCII anchor generated by Filmapia’s client:

```text
https://www.filmapia.com/where-is-it-shot/films/dilwale-dulhania-le-jayenge#tujhe-dekha-toh-song-ii
```

### Filmapia limitations

- Coverage is incomplete: 119 tracker movies had no exact title/year result in this pass.
- Scene records do not provide official music-video IDs or start/end timestamps.
- Multiple Filmapia scene cards may be segments of one song. Group them by a reviewed canonical song ID; do not create duplicate song entities.
- A place point is not guaranteed to be camera-level precision. The address hierarchy must be retained and the point’s specificity reviewed before displaying it as exact.
- Descriptions and images should not be copied or hot-linked into the product without checking reuse rights. The seed file retains factual labels and source URLs, not full descriptions or images.
- The public JSON endpoints may change or disappear. Cache raw responses by URL and retrieval date if permission is obtained.

## Wikidata: tested request flow

Official data-access documentation:

- https://www.wikidata.org/wiki/Help:Data_access
- https://www.wikidata.org/wiki/Help:Queries

### 1. Search title-only, then disambiguate

```http
GET https://www.wikidata.org/w/api.php?action=wbsearchentities&search=Dilwale%20Dulhania%20Le%20Jayenge&language=en&type=item&limit=10&format=json&origin=*
```

Do not rely on the first result. The tested title returns both soundtrack-album and film entities. Appending `1995 film` to the search string returned no result in the test, so search title-only, then verify candidates using claims.

### 2. Fetch claims and the canonical Wikipedia sitelink

```http
GET https://www.wikidata.org/w/api.php?action=wbgetentities&ids=Q849343&props=claims%7Csitelinks%7Clabels%7Cdescriptions&languages=en&sitefilter=enwiki&format=json&origin=*
```

Validation rules:

- `P31` must identify a film (`Q11424`) or an accepted film subclass.
- A `P577` publication date must match the tracker release year. Preserve precision; some dates are year-only.
- Read film-level filming locations from `P915`.
- Preserve each Wikidata statement ID, rank, qualifiers, and references. A claim without references remains an uncorroborated Wikidata assertion.

### 3. Resolve filming-location labels and points in small batches

```sparql
SELECT ?film ?filmLabel ?location ?locationLabel ?coord WHERE {
  VALUES ?film { wd:Q849343 }
  ?film wdt:P915 ?location.
  OPTIONAL { ?location wdt:P625 ?coord. }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}
```

Endpoint:

```text
https://query.wikidata.org/sparql
```

Send `Accept: application/sparql-results+json`. Use small `VALUES` batches of already-resolved QIDs. Do not use regex title scans in WDQS; Wikidata’s own guidance says the query service is not for fuzzy text search. Respect query limits and retry guidance.

### Wikidata limitations

- `P915` is film-level. It cannot say which song, scene, shot, or timestamp used the location.
- Locations are often broad countries/cities. A coordinate may be the entity centroid, not the shooting spot.
- Coverage and references are inconsistent. Absence of `P915` does not mean a film has no known locations.
- Wikidata can establish canonical film identity and general geography, but it cannot populate the V2 song map by itself.

## Wikipedia / MediaWiki: tested request flow

Official Action API search documentation:

- https://www.mediawiki.org/wiki/API:Search_and_discovery
- https://www.mediawiki.org/wiki/API:Search

Prefer the `enwiki` sitelink from the validated Wikidata film entity. If none exists, use `action=query&list=search`, then manually disambiguate title/year.

### Canonical page, extract, and source metadata

```http
GET https://en.wikipedia.org/w/api.php?action=query&prop=extracts%7Cinfo&titles=Dilwale%20Dulhania%20Le%20Jayenge&explaintext=1&inprop=url&format=json&origin=*
```

For auditable extraction, also record the page ID, canonical URL, revision ID, and revision timestamp:

```http
GET https://en.wikipedia.org/w/api.php?action=query&prop=info%7Crevisions&titles=Dilwale%20Dulhania%20Le%20Jayenge&rvprop=ids%7Ctimestamp&rvlimit=1&format=json&origin=*
```

### Locate and parse relevant sections

```http
GET https://en.wikipedia.org/w/api.php?action=parse&page=Dilwale%20Dulhania%20Le%20Jayenge&prop=sections&format=json&origin=*
```

Then request only a selected `Soundtrack`, `Music`, `Production`, or `Filming` section:

```http
GET https://en.wikipedia.org/w/api.php?action=parse&page=Dilwale%20Dulhania%20Le%20Jayenge&section={INDEX}&prop=wikitext%7Clinks&format=json&origin=*
```

### What Wikipedia can and cannot supply

- It can often supply a soundtrack table (song title, singers, composer/lyricist, sometimes duration).
- It can often supply film-level filming locations and production dates in prose.
- It occasionally names a song and its location in one sentence. Treat this as a candidate assertion tied to the exact page revision and require review.
- It normally cannot provide coordinates, official YouTube IDs, video embed permission, or exact scene timestamps.
- Table/section names and formats differ by article. Extraction must be tolerant, source-versioned, and followed by title normalization plus review.

## Song catalog and media enrichment

Source responsibilities should stay separate:

- **Song list:** soundtrack tables on the validated film page, official label/film credits, Spotify album tracks, or MusicBrainz releases. Reconcile title variants instead of assuming string equality.
- **Movie metadata/poster:** TMDb is appropriate for film IDs, dates, cast, and poster paths. TMDb is not a filming-location or song-location source.
- **Spotify:** useful for canonical track IDs, duration, artists, album art, and ISRC where available. It does not identify filming locations. A client ID alone is not sufficient for a server-side client-credentials token; keep the client secret server-side and never ship it in Vite/browser code.
- **YouTube:** use the YouTube Data API to search official label/studio channels, then store the candidate video ID, channel ID, published date, duration, `status.embeddable`, region restrictions, retrieval time, and selection reason. Runtime IFrame `onError` handling is still required because embedding availability can change.
- **Exact timestamps:** none of Wikidata, Wikipedia, or the tested Filmapia response provides video timestamps. These must be manually annotated or generated as review candidates and visually verified against the selected official video.

Never infer that a soundtrack track has an on-location music-video sequence. Some songs are background score, studio choreography, montage, reused audio, or have no standalone official video.

## Production pipeline

1. Import the 200-row catalog and assign stable movie IDs.
2. Resolve each movie to Wikidata + Wikipedia + TMDb using title/year validation.
3. Build the soundtrack inventory from source-versioned soundtrack tables and/or official album APIs.
4. Import Filmapia exact matches as `source_asserted` song/location candidates.
5. Add Wikidata `P915` only as film-level context, never as a song hotspot.
6. Geocode only unresolved named venues; store provider, query, returned feature ID, match score, and raw response. Do not silently replace source coordinates.
7. Resolve official YouTube candidates and check embed metadata.
8. Review each song/location edge; visually verify landmarks and record timestamp ranges.
9. Publish only reviewed records. Keep unmatched and disputed records in the research queue.
10. Revalidate video embed availability periodically without changing historical evidence.

## Integration guidance for V2

- Load one `Song` object with an array of `moments`; each moment carries a location and optional timestamp range. This naturally supports a line through all hotspots and prevents ten duplicate markers for one song.
- The initial world view should use only `mappable` records, cluster by viewport/zoom, and expose source/confidence in the detail panel.
- Separate `source_asserted` from `verified` visually. A seed marker should never look equally authoritative to a timestamp-verified marker.
- The current 250-record seed can demonstrate global V2 immediately, but it should be labeled research data until review.

## Validation performed

- Parsed the workbook’s raw Open XML and verified ranks 1 through 200, with DDLJ first and *Stree 2* last.
- Verified the generated catalog count is 200 and all required normalized fields are populated.
- Tested Filmapia search, film-detail, and place-detail responses for DDLJ, including the Saanen coordinate record.
- Tested Wikidata entity search, entity claims, `P915`, and WDQS label/coordinate resolution for `Q849343`.
- Tested Wikipedia’s Action API extract and canonical URL response for DDLJ.
- Parsed `bulk-locations.json` after writing and verified its stated coverage totals and numeric coordinates.

## Important legal/operational note

Public accessibility is not the same as permission for bulk commercial reuse. Before making Filmapia an automated production dependency, confirm its terms, attribution requirements, image/text reuse rights, and acceptable request volume with Filmapia. The safest production approach is an approved data partnership or a human research workflow that stores short factual assertions and links back to the source.
