// Writes docs/feed.xml (Atom) from docs/data/events.json.
// Usage: pnpm feed
import { readFileSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

// Public page address; set the real GitHub Pages URL here or with the SITE env variable
const SITE = (process.env.SITE ?? "https://japan-under-pressure.github.io").replace(/\/$/, "")
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8")
const xml = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
/** Turns a date known to the year or month into a full UTC noon time. */
const stamp = (date: string) => `${date.padEnd(10, "-01-01")}T12:00:00Z`

type Event = {
    id: string
    date: string
    title: string
    kind: string
    text: string
    sources: string[]
}

/** Builds the Atom feed, newest event first; ids match the page's `#id` links. */
export function buildFeed(events: Event[], site: string) {
    const entries = events.toSorted((a, b) => b.date.localeCompare(a.date))
    const items = entries.map(
        (e) => `  <entry>
    <id>${xml(`${site}/#${e.id}`)}</id>
    <title>${xml(e.title)}</title>
    <link href="${xml(`${site}/#${e.id}`)}"/>
${e.sources.map((u) => `    <link rel="related" href="${xml(u)}"/>\n`).join("")}    <updated>${stamp(e.date)}</updated>
    <category term="${xml(e.kind)}"/>
    <summary>${xml(e.text)}</summary>
  </entry>
`,
    )

    return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>${xml(`${site}/`)}</id>
  <title>Japan Under Pressure</title>
  <subtitle>A sourced timeline of China's pressure on Japan.</subtitle>
  <link href="${xml(`${site}/`)}"/>
  <link rel="self" href="${xml(`${site}/feed.xml`)}"/>
  <author><name>Japan Under Pressure</name></author>
  <updated>${stamp(entries[0].date)}</updated>
${items.join("")}</feed>
`
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const events = JSON.parse(read("../docs/data/events.json"))
    writeFileSync(new URL("../docs/feed.xml", import.meta.url), buildFeed(events, SITE))
}

export { SITE }
