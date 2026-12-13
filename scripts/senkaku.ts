// Refreshes docs/data/senkaku.json from the Coast Guard monthly PDFs. Needs `pdftotext`.
// Usage: pnpm senkaku [YYYY-MM]  (default: the last saved month; 2012-09 reads everything)
import { execFileSync } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"

const FILE = new URL("../docs/data/senkaku.json", import.meta.url)
const BASE = "https://www.kaiho.mlit.go.jp/mission/senkaku/"

const data: { asOf: string; days: Record<string, (number | null)[]> } = JSON.parse(
    readFileSync(FILE, "utf8"),
)

/** Gives the PDF name of a month; the files follow the Japanese era years. */
function pdfName(year: number, month: number) {
    const mm = String(month).padStart(2, "0")
    if (year < 2019 || (year === 2019 && month < 5)) return `data_h${year - 1988}_${mm}`
    return year === 2019 ? `data_R_${mm}` : `data_R${year - 2018}_${month}`
}

/** Reads the days with ships and the "as of" day (month and day) from a PDF's text. */
function parse(text: string) {
    const t = text.normalize("NFKC")
    const days = t.match(/接続水域入域;\s*(\d+)\s*日/)?.[1]
    const asOf = t.match(/(\d+)\/(\d+)\s*現在/)
    if (!days) throw new Error("no day count found")
    return { days: Number(days), asOf: asOf ? [Number(asOf[1]), Number(asOf[2])] : null }
}

const lastYear = Math.max(...Object.keys(data.days).map(Number))
const saved = data.days[lastYear] ?? []
const [from = `${lastYear}-${saved.length}`] = process.argv.slice(2)
let [year = 0, month = 0] = from.split("-").map(Number)
const today = new Date()

while (
    year < today.getUTCFullYear() ||
    (year === today.getUTCFullYear() && month <= today.getUTCMonth() + 1)
) {
    const name = pdfName(year, month)
    const res = await fetch(`${BASE}${name}.pdf`)
    console.log(`${year}-${month} ${name} ${res.status}`)
    if (!res.ok) break

    const text = execFileSync("pdftotext", ["-layout", "-", "-"], {
        input: Buffer.from(await res.arrayBuffer()),
    }).toString()
    const { days, asOf } = parse(text)

    const months = (data.days[year] ??= [])
    while (months.length < month - 1) months.push(null)
    months[month - 1] = days

    // A finished month ends on its last day; the running month says its own day
    const last = asOf ?? [month, new Date(Date.UTC(year, month, 0)).getUTCDate()]
    data.asOf = `${year}-${String(last[0]).padStart(2, "0")}-${String(last[1]).padStart(2, "0")}`

    month++
    if (month > 12) [year, month] = [year + 1, 1]
}

// Keep each year's months on one line
const json = JSON.stringify(data, null, 4).replace(/\[[^[\]{}]*\]/g, (list) =>
    list.replace(/\s+/g, " ").replace("[ ", "[").replace(" ]", "]"),
)
writeFileSync(FILE, json)
