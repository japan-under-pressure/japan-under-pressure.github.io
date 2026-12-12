// Saves each event image as docs/images/<file>.webp, 800 px wide, no metadata.
// Usage: pnpm images
import { mkdirSync, readFileSync, existsSync } from "node:fs"
import { fileURLToPath } from "node:url"
import sharp from "sharp"

const COMMONS = "https://commons.wikimedia.org/wiki/Special:FilePath/"
const DIR = new URL("../docs/images/", import.meta.url)

const events: { image?: { file: string } }[] = JSON.parse(
    readFileSync(new URL("../docs/data/events.json", import.meta.url), "utf8"),
)
const files = new Set(events.flatMap((e) => (e.image ? [e.image.file] : [])))

mkdirSync(DIR, { recursive: true })

for (const file of files) {
    const out = fileURLToPath(new URL(`${encodeURIComponent(file)}.webp`, DIR))
    if (existsSync(out)) continue

    const res = await fetch(`${COMMONS}${encodeURIComponent(file)}?width=800`)
    if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`)

    // Shrink only when wider than 800 px; sharp drops EXIF and other metadata by default
    await sharp(Buffer.from(await res.arrayBuffer()))
        .resize({ width: 800, withoutEnlargement: true })
        .webp({ quality: 80 })
        .toFile(out)

    console.log(out)
}
