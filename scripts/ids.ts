// Gives each entry in docs/data/events.json without an id a random one. Usage: pnpm ids
import { randomBytes } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"

const FILE = new URL("../docs/data/events.json", import.meta.url)

const events: { id?: string }[] = JSON.parse(readFileSync(FILE, "utf8"))
const ids = new Set(events.map((e) => e.id))

let n = 0
const out = events.map((e) => {
    if (e.id) return e

    let id = ""
    do id = randomBytes(4).toString("hex")
    while (ids.has(id))
    ids.add(id)
    n++
    return { id, ...e }
})

if (n) writeFileSync(FILE, JSON.stringify(out, null, 4) + "\n")
console.log(`${n} new ids`)
