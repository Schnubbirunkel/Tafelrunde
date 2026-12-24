// Copies the fonts and decoders the PDF view needs into the client.
import fs from 'node:fs'
const from = 'node_modules/pdfjs-dist/', to = 'client/public/pdf/'
fs.rmSync(to, { recursive: true, force: true })
for (const d of ['cmaps', 'standard_fonts', 'wasm']) fs.cpSync(from + d, to + d, { recursive: true, filter: (f) => !/quickjs/i.test(f) })
