import fs from 'node:fs/promises'
import { FileBlob, SpreadsheetFile } from '@oai/artifact-tool'

const inputPath = '/Users/mayankkinger/Downloads/bollywood_top_200_filming_locations_tracker.xlsx'
const outputDir = new URL('../output/tracker-inspection/', import.meta.url)
await fs.mkdir(outputDir, { recursive: true })

const input = await FileBlob.load(inputPath)
const workbook = await SpreadsheetFile.importXlsx(input)

const overview = await workbook.inspect({
  kind: 'workbook,sheet,table',
  maxChars: 18000,
  tableMaxRows: 220,
  tableMaxCols: 24,
  tableMaxCellChars: 180,
})
console.log('WORKBOOK_OVERVIEW')
console.log(overview.ndjson)

const moviesSheet = workbook.worksheets.getItem('Movies')
const movieRows = moviesSheet.getRange('A1:N201').values
await fs.writeFile(new URL('tracker-movies.json', outputDir), JSON.stringify(movieRows, null, 2))
console.log('MOVIE_HEADERS', JSON.stringify(movieRows[0]))
console.log('MOVIE_SAMPLE', JSON.stringify(movieRows.slice(1, 9)))

for (let index = 0; index < 10; index += 1) {
  let sheet
  try {
    sheet = workbook.worksheets.getItemAt(index)
  } catch {
    break
  }
  if (!sheet) break
  const used = sheet.getUsedRange(true)
  console.log(`SHEET_${index + 1}`, sheet.name, used?.address ?? 'empty')
  if (!used) continue
  const preview = await workbook.render({
    sheetName: sheet.name,
    autoCrop: 'all',
    scale: 1,
    format: 'png',
  })
  const safeName = sheet.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()
  await fs.writeFile(new URL(`${index + 1}-${safeName}.png`, outputDir), new Uint8Array(await preview.arrayBuffer()))
}
