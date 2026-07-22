import fs from 'node:fs/promises'

const rows = JSON.parse(await fs.readFile(new URL('../output/tracker-inspection/tracker-movies.json', import.meta.url), 'utf8'))
const catalog = rows.slice(1).map((row) => ({
  rank: row[0],
  title: row[1],
  year: row[2],
  decade: row[3],
  tier: row[4],
  status: row[5],
  confidence: row[9],
  wikipediaSearch: row[10],
  wikidataSearch: row[11],
}))

await fs.mkdir(new URL('../src/data/', import.meta.url), { recursive: true })
await fs.writeFile(new URL('../src/data/movieCatalog.json', import.meta.url), `${JSON.stringify(catalog, null, 2)}\n`)
console.log(`Wrote ${catalog.length} movie records.`)
