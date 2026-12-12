// Draws the timeline from data/events.json: filters, search and rows that open in place

/**
 * A free image on Wikimedia Commons, by file name.
 * @typedef {{ file: string, alt: string, credit: string, license: string }} Image
 */

/**
 * Words quoted as first written, in their own language, with the author's accounts.
 * @typedef {{ text: string, lang: string, by: string, accounts?: string[] }} Quote
 */

/**
 * A later fact about the event, such as where a person is now, and maybe its own quote.
 * `date` (YYYY-MM-DD) puts China's position and the note in time order.
 * @typedef {{ text: string, source: string, date?: string, quote?: Quote }} Note
 */

/**
 * One event; `id` is a fixed random name used in links to the entry.
 * `map` links the place to a map; `context` is what led up to the event; `china` is
 * China's stated position on it; `people` counts Japanese killed, injured or detained;
 * `minor` entries stay out of the list until the reader shows them.
 * @typedef {{ id: string, date: string, title: string, kind: string, place: string,
 *     map?: string, text: string, sources: string[], posts?: string[], quote?: Quote,
 *     note?: Note, context?: Note, china?: Note, image?: Image, minor?: true,
 *     people?: Record<string, number> }} Entry
 */

// With ?dev in the address, images show as plain blocks and are never loaded
const DEV = new URLSearchParams(location.search).has("dev")
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches
const touch = matchMedia("(pointer: coarse)").matches
const TITLE = document.title
const PEOPLE = ["killed", "injured", "detained"]

// The search key as written on this system
const MOD_K = /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘K" : "Ctrl K"

// Where the browser supports it, its find can match text in closed entries and open them
const FIND = "onbeforematch" in document.body

/** @type {Record<string, string>} */
const THEME_COLORS = { light: "#f2f1ee", dark: "#0a0b0e" }

const COMMONS = "https://commons.wikimedia.org/wiki/"
const NO_ARCHIVE =
    /(^|\.)wiki(pedia|source|media)\.org$|^(web\.)?archive\.(org|today|ph)$|^ghostarchive\.org$|^megalodon\.jp$/
/** @type {Record<string, string>} */
const POST_LABELS = {
    "x.com": "X post",
    "instagram.com": "Instagram post",
    "web.archive.org": "Archived post",
    "ghostarchive.org": "Archived post",
}

// X counts a link as 23 characters, and a post holds 280
const POST_ROOM = 280 - 23 - 1

// Short and long dates for YYYY, YYYY-MM and YYYY-MM-DD
const shortDates = [
    new Intl.DateTimeFormat("en", { year: "numeric", timeZone: "UTC" }),
    new Intl.DateTimeFormat("en", { year: "numeric", month: "short", timeZone: "UTC" }),
    new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }),
]
const longDates = [
    shortDates[0],
    new Intl.DateTimeFormat("en", { year: "numeric", month: "long", timeZone: "UTC" }),
    new Intl.DateTimeFormat("en", { dateStyle: "full", timeZone: "UTC" }),
]
const monthShort = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" })
const monthLong = new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" })
const tokyoDay = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "Asia/Tokyo" })
const sentences = new Intl.Segmenter("en", { granularity: "sentence" })
const ABBREVIATION = /(\b[A-Z]|\b(Mr|Mrs|Ms|Dr|St|No|Gen|Lt|Col|Adm|Capt))\.\s*$/
const dayWords = new Intl.RelativeTimeFormat("en", { numeric: "auto" })
const timeAgo = new Intl.RelativeTimeFormat("en")

// Today in Japan as YYYY-MM-DD, the time zone of the entries
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(new Date())

/**
 * Reads a value kept in this browser, or writes one; does nothing where storage is blocked.
 * @param {string} key
 * @param {string} [value]
 * @returns {string | undefined}
 */
function store(key, value) {
    try {
        if (value === undefined) return localStorage[key]
        localStorage[key] = value
    } catch {}
}

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id))

/** @type {Entry[]} */
let events = []
let expanded = false
let oldest = false

// Filters besides the kind and minor buttons, which keep their state in aria-pressed
let who = ""
let query = ""
let fresh = false

/** Ids of the open entries, kept when the list is drawn again. */
const opened = new Set()

/** Id of the entry opened from a link or search; it shows even when minor. */
let pinned = ""

/** Ids of the entries added since the reader's last visit. */
let newIds = new Set()

/** Watches the rows of the list to fade them in; made again with each drawing. */
let seen = /** @type {IntersectionObserver | null} */ (null)

/**
 * Creates an element with the given properties and children.
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {Partial<HTMLElementTagNameMap[K]>} [props]
 * @param {(Node | string)[]} children
 * @returns {HTMLElementTagNameMap[K]}
 */
function h(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props)
    node.append(...children)
    return node
}

/**
 * Formats a date written as YYYY, YYYY-MM or YYYY-MM-DD, as precisely as it is known.
 * @param {string} date
 * @param {Intl.DateTimeFormat[]} [formats]
 */
const formatDate = (date, formats = shortDates) =>
    formats[(date.length - 4) / 3].format(new Date(date))

/**
 * Says how long ago a full date was, such as "yesterday" or "3 weeks ago".
 * @param {string} date
 */
function since(date) {
    const days = Math.round((Date.parse(today) - Date.parse(date)) / 864e5)
    if (days < 7) return dayWords.format(-days, "day")
    if (days < 30) return timeAgo.format(-Math.floor(days / 7), "week")
    if (days < 365) return timeAgo.format(-Math.max(1, Math.floor(days / 30.4)), "month")
    return timeAgo.format(-Math.max(1, Math.floor(days / 365.2)), "year")
}

/**
 * Names the month of a key like 2026-11, or says it is not known for a bare year.
 * @param {string} key
 * @param {Intl.DateTimeFormat} format
 */
const monthLabel = (key, format) =>
    key.length === 4 ? "Month not known" : format.format(new Date(key))

/**
 * Creates a link that opens in a new tab, with an icon when one is named.
 * @param {string} href
 * @param {string} text
 * @param {string} [icon]
 */
function link(href, text, icon) {
    const a = h("a", { href, target: "_blank", rel: "noopener", textContent: text })
    if (icon) a.className = `ico ${icon}`
    return a
}

/**
 * Creates a button with the given label, click handler and class.
 * @param {string} label
 * @param {() => void} onclick
 * @param {string} [className]
 */
const button = (label, onclick, className = "") =>
    h("button", { type: "button", className, textContent: label, onclick })

/**
 * Splits a text into plain parts and marked parts that match words of the query.
 * @param {string} text
 * @param {string} q
 */
function highlight(text, q) {
    const words = q.split(/\s+/).filter(Boolean)
    if (!words.length) return [text]

    const escaped = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    return text
        .split(new RegExp(`(${escaped.join("|")})`, "i"))
        .map((part, i) => (i % 2 ? h("mark", { textContent: part }) : part))
}

/**
 * Returns the text from a little before the first word of the query, so a match far into
 * a long text still shows.
 * @param {string} text
 * @param {string} q
 */
function excerpt(text, q) {
    const first = q.toLowerCase().split(/\s+/)[0]
    const at = first ? text.toLowerCase().indexOf(first) : -1
    return at > 80 ? `…${text.slice(text.lastIndexOf(" ", at - 50) + 1)}` : text
}

/**
 * Groups a link with its Wayback Machine copy after it; Wikipedia and archives have none.
 * @param {string} href
 * @param {string} text
 */
function linkWithArchive(href, text) {
    const host = new URL(href).hostname
    const site = link(href, text, host.endsWith("x.com") ? "x" : "site")
    const src = h("span", { className: "src" }, site)
    if (!NO_ARCHIVE.test(host)) {
        const copy = link(`https://web.archive.org/web/${href}`, "Archive", "archive")
        copy.title = "Wayback Machine copy"
        src.append(copy)
    }
    return src
}

/**
 * Names a source link by its site, such as "reuters.com" or "Wikipedia".
 * @param {string} href
 * @returns {string}
 */
function sourceName(href) {
    const saved = href.match(/^https:\/\/web\.archive\.org\/web\/\d+\/(https?:\/\/.+)/)
    if (saved) return `${sourceName(saved[1])} (archived)`
    const host = new URL(href).hostname.replace(/^www\./, "")
    return /(^|\.)wikipedia\.org$/.test(host) ? "Wikipedia" : host
}

/**
 * Returns the Creative Commons page for a license like "CC BY-SA 4.0", or null.
 * @param {string} license
 */
function licenseUrl(license) {
    if (license === "CC0") return "https://creativecommons.org/publicdomain/zero/1.0/"

    const m = license.match(/^CC (BY(?:-SA)?) (\d\.\d)$/)
    return m ? `https://creativecommons.org/licenses/${m[1].toLowerCase()}/${m[2]}/` : null
}

/**
 * Builds a short paragraph under a small label, with its own source and archive links.
 * @param {string} className
 * @param {Note} note
 * @param {string} label
 */
function remark(className, note, label) {
    const p = h("p", { className }, h("b", { className: "kicker", textContent: label }))
    p.append(`${note.text} `, linkWithArchive(note.source, "Source"))
    return note.quote ? [p, quoted(note.quote)] : [p]
}

/**
 * Builds a quote with its author and accounts.
 * @param {Quote} q
 */
function quoted({ text, lang, by, accounts = [] }) {
    const cite = h("cite", { textContent: by })
    for (const u of accounts) cite.append(" · ", link(u, u.replace(/^https:\/\/(www\.)?/, "")))
    return h("blockquote", { lang }, h("p", { textContent: text }), cite)
}

/**
 * Builds the words of an entry: full date, how long ago and place, what led up to it, the
 * event, a quote, China's side and a later note.
 * @param {Entry} e
 */
function body(e) {
    const when = h("time", { dateTime: e.date, textContent: formatDate(e.date, longDates) })
    const meta = h("p", { className: "meta" }, when, " · ")
    if (e.date.length === 10) meta.append(h("span", { textContent: since(e.date) }), " · ")
    meta.append(e.map ? link(e.map, e.place, "pin") : e.place)

    const div = h("div", { className: "body" }, meta)
    if (e.context) div.append(...remark("context", e.context, "Context"))
    div.append(h("p", { className: "text" }, ...highlight(e.text, query)))
    if (e.quote) div.append(quoted(e.quote))

    // China's position comes before the note unless both have dates in the other order
    const { china, note } = e
    const later = china && note && china.date && note.date && note.date < china.date
    if (note && later) div.append(...remark("note", note, "Since then"))
    if (china) div.append(...remark("china", china, "China's position"))
    if (note && !later) div.append(...remark("note", note, "Since then"))
    return div
}

/**
 * Builds the image with its credit, or a plain block in dev mode.
 * @param {Image} image
 */
function figure(image) {
    const name = encodeURIComponent(image.file)
    const deed = licenseUrl(image.license)

    const caption = h("figcaption", { textContent: `${image.alt} Photo: ` })
    caption.append(
        link(`${COMMONS}File:${name}`, image.credit),
        ", ",
        deed ? link(deed, image.license) : image.license,
    )
    const pic = DEV
        ? h("div", { className: "mask", role: "img", ariaLabel: image.alt })
        : h("img", { src: `images/${name}.webp`, alt: image.alt, loading: "lazy" })
    return h("figure", {}, pic, caption)
}

/**
 * Creates a button that copies the text, or what a function returns at the click, and
 * shows "Copied" with a check mark for a moment.
 * @param {string} label
 * @param {string | (() => string)} text
 * @param {string} icon
 */
function copyButton(label, text, icon) {
    const b = h("button", { type: "button", className: `ico ${icon}`, textContent: label })
    b.onclick = async () => {
        const ok = await navigator.clipboard
            .writeText(typeof text === "string" ? text : text())
            .then(
                () => true,
                () => false,
            )
        b.textContent = ok ? "Copied" : "Copy failed"
        b.classList.add(ok ? "done" : "failed")
        setTimeout(() => {
            b.textContent = label
            b.classList.remove("done", "failed")
        }, 1600)
    }
    return b
}

/**
 * Returns the first sentence of a text, not cut at an abbreviation like "U.S." or "Dr.".
 * @param {string} text
 */
function firstSentence(text) {
    let first = ""
    for (const { segment } of sentences.segment(text)) {
        first += segment
        if (!ABBREVIATION.test(first)) break
    }
    return first.trim()
}

/**
 * Builds the footer of an entry: sources and posts on one line, share links on the next.
 * @param {Entry} e
 */
function actions(e) {
    const date = formatDate(e.date)
    const url = `${location.origin}${location.pathname}#${e.id}`

    const links = h("p", { className: "links" })
    links.append(...e.sources.map((u) => linkWithArchive(u, sourceName(u))))
    for (const u of e.posts ?? []) {
        const host = new URL(u).hostname.replace(/^www\./, "")
        links.append(linkWithArchive(u, POST_LABELS[host] ?? "Notice"))
    }

    // The post is the date, place and first sentence, cut to fit with the link
    const first = firstSentence(e.text)
    const line = `${date}, ${e.place}: ${first}`
    const text =
        line.length > POST_ROOM ? `${line.slice(0, POST_ROOM).replace(/\s+\S*$/, "")}…` : line
    const intent = `https://x.com/intent/post?${new URLSearchParams({ text, url })}`

    const share = h("p", { className: "share" }, copyButton("Copy link", url, "link"))
    // Phones and some browsers offer their own share sheet
    if ("share" in navigator) {
        const data = { title: e.title, text: `${date}, ${e.place}: ${e.title}`, url }
        share.append(button("Share", () => navigator.share(data).catch(() => {}), "ico share"))
    }
    share.append(
        link(intent, "Post on X", "x"),
        copyButton(
            "Copy text",
            `${e.title}\n${date}, ${e.place}: ${e.text}\nSource: ${e.sources[0]}\n${url}`,
            "copy",
        ),
    )
    return h("div", { className: "actions" }, links, share)
}

/**
 * Builds the tags of a row: new, kind, people and place.
 * @param {Entry} e
 */
function tags(e) {
    const kind = h("span", { className: "kind", textContent: e.kind })
    kind.dataset.kind = e.kind
    const span = h("span", { className: "tags" }, kind)
    if (newIds.has(e.id)) span.prepend(h("span", { className: "new", textContent: "New" }))
    for (const [key, n] of Object.entries(e.people ?? {})) {
        span.append(h("span", { className: `toll ${key}`, textContent: `${n} ${key}` }))
    }
    if (e.minor) span.append(h("span", { className: "minor-tag", textContent: "minor" }))
    span.append(h("small", { className: "place", textContent: e.place }))
    return span
}

/** @param {Element} li */
const rowOf = (li) => /** @type {HTMLButtonElement} */ (li.querySelector(".row"))

/**
 * Hides the text of a closed entry from Tab and screen readers. Where the browser supports
 * it, its find can still match the text, and then opens the entry.
 * @param {HTMLElement} more
 * @param {boolean} on
 */
function fold(more, on) {
    if (!FIND) more.inert = on
    else if (on) more.setAttribute("hidden", "until-found")
    else more.removeAttribute("hidden")
}

/**
 * Opens or closes an entry. The text of an entry on the page folds away once it has
 * closed, in the handler set by `row`.
 * @param {HTMLElement} li
 * @param {boolean} open
 */
function setOpen(li, open) {
    li.classList.toggle("open", open)
    rowOf(li).ariaExpanded = String(open)
    if (open) opened.add(li.id)
    else opened.delete(li.id)

    if (open || !li.isConnected) fold(/** @type {HTMLElement} */ (li.lastElementChild), !open)
}

/**
 * Puts an entry in the address and the page title, or clears both with null.
 * @param {Entry | null} e
 */
function point(e) {
    history.replaceState(null, "", e ? `#${e.id}` : location.pathname + location.search)
    document.title = e ? `${e.title} · ${TITLE}` : TITLE
}

/**
 * Scrolls an entry that has just opened so its end shows, keeping its row below the
 * search bar where the bar sticks.
 * @param {HTMLElement} li
 */
function fit(li) {
    const { top, bottom } = li.getBoundingClientRect()
    const inner = /** @type {HTMLElement} */ (li.querySelector(".inner"))
    const bar = $("head-bar")
    const stuck = parseFloat(getComputedStyle(bar).top) + bar.offsetHeight

    const over = bottom + inner.scrollHeight - innerHeight + 16
    const room = top - stuck - 16
    if (over > 0) scrollBy({ top: Math.min(over, room), behavior: calm ? "auto" : "smooth" })
}

/**
 * Builds an entry as one line that opens in place to the full text, sources and links.
 * @param {Entry} e
 */
function row(e) {
    const day = e.date.length === 10
    const date = h("span", {
        className: day ? "date" : "date none",
        textContent: day ? String(Number(e.date.slice(8))) : "–",
    })
    if (!day) date.title = "Day not known"

    const toggle = h(
        "button",
        { type: "button", className: "row" },
        date,
        h("span", { className: "head" }, ...highlight(e.title, query)),
        tags(e),
        h("span", { className: "chev", ariaHidden: "true" }),
    )
    toggle.setAttribute("aria-controls", `more-${e.id}`)

    // When the search matches the text but not the title, show where it matches
    const inTitle = query.split(/\s+/).some((w) => e.title.toLowerCase().includes(w.toLowerCase()))
    if (query && !inTitle) {
        const snip = h("span", { className: "snip" }, ...highlight(excerpt(e.text, query), query))
        toggle.insertBefore(snip, toggle.querySelector(".chev"))
    }

    const inner = h("div", { className: "inner" }, body(e))
    if (e.image) inner.append(figure(e.image))
    inner.append(actions(e))

    const more = h("div", { className: "more", id: `more-${e.id}` }, inner)
    const li = h("li", { className: e.minor ? "item minor" : "item", id: e.id }, toggle, more)
    li.dataset.kind = e.kind
    setOpen(li, expanded || opened.has(e.id))

    more.ontransitionend = (ev) => {
        if (ev.target === more && !li.classList.contains("open")) fold(more, true)
    }
    // A match of the browser's find opens the entry at once, so the match shows
    more.addEventListener("beforematch", () => {
        li.classList.add("now")
        setOpen(li, true)
        void li.offsetHeight
        li.classList.remove("now")
        point(e)
    })
    toggle.onclick = () => {
        const open = !li.classList.contains("open")
        setOpen(li, open)
        if (open) {
            point(e)
            fit(li)
        } else if (location.hash === `#${e.id}`) point(null)
    }
    return li
}

/** Returns the kind buttons of the filters. */
const kindButtons = () =>
    /** @type {HTMLElement[]} */ ([...document.querySelectorAll("#filters [data-kind]")])

/** Returns the kinds chosen in the filters. */
const kinds = () =>
    kindButtons()
        .filter((b) => b.ariaPressed === "true")
        .map((b) => b.dataset.kind ?? "")

/**
 * Turns a kind filter on or off; unknown kinds are ignored.
 * @param {string} kind
 * @param {boolean} on
 */
function setKind(kind, on) {
    for (const b of kindButtons()) if (b.dataset.kind === kind) b.ariaPressed = String(on)
}

/**
 * True when the entry's words, place, kind or date contain every word of the query.
 * @param {Entry} e
 * @param {string} q
 */
function matches(e, q) {
    const hay = `${e.title} ${e.text} ${e.place} ${e.kind} ${e.date}`.toLowerCase()
    return q
        .toLowerCase()
        .split(/\s+/)
        .every((w) => hay.includes(w))
}

/** True when the minor entries show. */
const withMinor = () => $("minor").ariaPressed === "true"

/**
 * True when the entry passes the people, search and new filters.
 * @param {Entry} e
 */
const passes = (e) =>
    (!who || Boolean(e.people?.[who])) &&
    (!query || matches(e, query)) &&
    (!fresh || newIds.has(e.id))

/**
 * True when the entry shows with the minor button as set; a linked entry always shows.
 * @param {Entry} e
 */
const visible = (e) => withMinor() || !e.minor || e.id === pinned

/**
 * Returns the entries that match the filters, in the chosen order, and shows on each kind
 * button how many entries of its kind the other filters let through.
 */
function select() {
    const on = kinds()
    const hits = events.filter((e) => passes(e) && (!on.length || on.includes(e.kind)))
    const shown = hits.filter(visible)
    $("minor").textContent = withMinor()
        ? "Hide minor"
        : `Show minor (${hits.length - shown.length})`

    const base = events.filter((e) => passes(e) && visible(e))
    for (const b of kindButtons()) {
        b.dataset.n = String(base.filter((e) => e.kind === b.dataset.kind).length)
    }
    return oldest ? shown.toReversed() : shown
}

/** Turns off every filter and the search. */
function clearFilters() {
    for (const k of kinds()) setKind(k, false)
    who = ""
    query = ""
    fresh = false
}

/**
 * Shows how many entries match and a chip for each filter on, which turns it off.
 * @param {number} n
 */
function summary(n) {
    /** @type {[string, () => void][]} */
    const on = kinds().map((k) => [k, () => setKind(k, false)])
    if (who) on.push([`Japanese ${who}`, () => (who = "")])
    if (query) on.push([`“${query}”`, () => (query = "")])
    if (fresh) on.push(["New", () => (fresh = false)])

    const box = $("summary")
    box.hidden = !on.length
    box.replaceChildren(
        h("span", { textContent: `${n} ${n === 1 ? "event matches" : "events match"}` }),
        ...on.map(([label, off]) => {
            const chip = button(label, () => (off(), update()), "chip")
            chip.ariaLabel = `Remove filter: ${label}`
            return chip
        }),
        button("Clear all", () => (clearFilters(), update()), "clear"),
        copyButton("Copy link to this view", () => location.href.split("#")[0], "link"),
    )
}

/**
 * Builds the heading of a year or a month, with its number of events.
 * @param {"year" | "month"} level
 * @param {string} key YYYY, or YYYY-MM for a month
 * @param {string} label
 * @param {number} n
 */
function heading(level, key, label, n) {
    const title = h(level === "year" ? "h2" : "h3", { textContent: label })
    const count = h("span", { className: "count", textContent: `${n} event${n > 1 ? "s" : ""}` })
    return h("li", { className: level, id: `${level[0]}-${key}` }, title, count)
}

/** Draws the matching entries under a heading per year and per month, with counts. */
function render() {
    const list = select()
    const nodes = []
    for (const [year, inYear] of Map.groupBy(list, (e) => e.date.slice(0, 4))) {
        nodes.push(heading("year", year, year, inYear.length))
        for (const [month, group] of Map.groupBy(inYear, (e) => e.date.slice(0, 7))) {
            nodes.push(heading("month", month, monthLabel(month, monthLong), group.length))
            nodes.push(...group.map(row))
        }
    }
    if (!list.length) {
        const clear = button("Clear the filters", () => (clearFilters(), update()), "clear")
        nodes.push(h("li", { className: "empty" }, "No events match these filters. ", clear))
    }
    $("feed").replaceChildren(...nodes)
    summary(list.length)
    reveal(document.querySelectorAll("#feed > .item"))
    months()
}

/** Writes the filters and the order to the address, so a view can be shared. */
function saveFilters() {
    const p = new URLSearchParams()
    if (DEV) p.set("dev", "")
    for (const k of kinds()) p.append("kind", k)
    if (who) p.set("who", who)
    if (query) p.set("q", query)
    if (withMinor()) p.set("minor", "1")
    if (oldest) p.set("order", "old")

    const search = p.toString().replace(/^dev=(?=&|$)/, "dev")
    history.replaceState(null, "", `${location.pathname}${search && `?${search}`}${location.hash}`)
}

/** Reads the filters and the order from the address. */
function loadFilters() {
    const p = new URLSearchParams(location.search)
    for (const k of p.getAll("kind")) setKind(k, true)
    who = PEOPLE.find((key) => key === p.get("who")) ?? ""
    query = p.get("q")?.trim() ?? ""
    if (p.has("minor")) $("minor").ariaPressed = "true"
    oldest = p.get("order") === "old"
}

/** Shows the chosen order on its button; the tip says what a click does. */
function showOrder() {
    const label = oldest ? "Oldest first" : "Newest first"
    const b = $("order")
    const text = /** @type {HTMLElement} */ (b.firstElementChild)
    text.textContent = label
    b.ariaLabel = label
    b.title = `Show ${oldest ? "newest" : "oldest"} first`
    b.classList.toggle("old", oldest)
}

/** Draws the list after a filter change, saves the filters and brings the list into view. */
function update() {
    for (const x of document.querySelectorAll("[data-who]")) {
        x.ariaPressed = String(/** @type {HTMLElement} */ (x).dataset.who === who)
    }
    document.getElementById("fresh")?.setAttribute("aria-pressed", String(fresh))
    $("senkaku").ariaPressed = String(query.toLowerCase() === "senkaku")

    render()
    saveFilters()
    const top = $("summary").hidden ? $("feed") : $("summary")
    if (top.getBoundingClientRect().top < 0) {
        top.scrollIntoView({ behavior: calm ? "auto" : "smooth" })
    }
}

/**
 * Adds the class `in` to each node when it first scrolls into view; rows that come in
 * together follow one another.
 * @param {NodeListOf<Element>} nodes
 */
function reveal(nodes) {
    seen?.disconnect()
    seen = new IntersectionObserver(
        (hits, watch) => {
            let i = 0
            for (const hit of hits) {
                if (!hit.isIntersecting) continue
                const el = /** @type {HTMLElement} */ (hit.target)
                el.style.setProperty("--i", String(Math.min(i++, 8)))
                el.classList.add("in")
                watch.unobserve(el)
            }
        },
        { rootMargin: "0px 0px -8% 0px" },
    )
    for (const n of nodes) seen.observe(n)
}

/** Opens or closes every entry at once. */
function expandAll() {
    expanded = !expanded
    $("expand").textContent = expanded ? "Collapse all" : "Expand all"
    $("expand").ariaPressed = String(expanded)
    for (const li of document.querySelectorAll("#feed .item")) {
        setOpen(/** @type {HTMLElement} */ (li), expanded)
    }
}

/**
 * Shows an entry: clears filters that hide it, opens it, scrolls to it and focuses it.
 * @param {Entry} e
 */
function go(e) {
    pinned = e.id
    point(e)
    if (!select().includes(e)) clearFilters()
    update()

    const li = $(e.id)
    setOpen(li, true)
    li.scrollIntoView({ block: "start" })
    rowOf(li).focus({ preventScroll: true })
    li.classList.add("in", "flash")
}

/**
 * Counts a number up from zero in the given element.
 * @param {HTMLElement} el
 * @param {number} to
 */
function countUp(el, to) {
    const t0 = performance.now()
    /** @param {number} t */
    const tick = (t) => {
        const p = calm ? 1 : Math.min((t - t0) / 1400, 1)
        el.textContent = String(Math.round(to * (1 - (1 - p) ** 4)))
        if (p < 1) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
}

/**
 * Shows only the entries with people of one kind (killed, injured, detained), or all.
 * @param {string} key
 */
function pick(key) {
    who = who === key ? "" : key
    update()
}

/** Adds the people killed, injured or detained to the stats and the filters. */
function people() {
    for (const key of PEOPLE) {
        const n = events.reduce((sum, e) => sum + (e.people?.[key] ?? 0), 0)
        if (!n) continue

        const b = h("b", { textContent: "0" })
        const stat = h("button", { type: "button", className: "stat who" }, b, `Japanese ${key}`)
        const tag = button(key, () => pick(key), `toll ${key}`)
        stat.onclick = () => pick(key)
        for (const x of [stat, tag]) x.dataset.who = key
        $("stats").append(stat)
        $("minor").before(tag)
        countUp(b, n)
    }
}

/**
 * Finds the entries added since the last visit. A visit lasts 12 hours, so the marks stay
 * through reloads; the ids seen before are kept in this browser only.
 */
function findNew() {
    const ids = events.map((e) => e.id)
    try {
        /** @type {{ ids: string[], before: string[], at: number } | null} */
        const last = JSON.parse(localStorage.seen ?? "null")
        const visit =
            !last || Date.now() - last.at > 12 * 36e5
                ? { ids, before: last?.ids ?? ids, at: Date.now() }
                : { ...last, ids }
        localStorage.seen = JSON.stringify(visit)
        newIds = new Set(ids.filter((id) => !visit.before.includes(id)))
    } catch (err) {
        // Storage can be blocked or hold old data; the page works without the marks
        console.warn(err)
        return
    }
    if (!newIds.size) return

    const tag = button(`New (${newIds.size})`, () => ((fresh = !fresh), update()), "fresh")
    tag.id = "fresh"
    $("filters").prepend(tag)
}

/**
 * Builds a search result, with the words of the query marked and the text from near the
 * first match.
 * @param {Entry} e
 * @param {string} q
 */
function hit(e, q) {
    const li = h(
        "li",
        {},
        h("small", { textContent: `${formatDate(e.date)} · ${e.kind} · ${e.place}` }),
        h("b", {}, ...highlight(e.title, q)),
        h("span", {}, ...highlight(excerpt(e.text, q), q)),
    )
    li.dataset.kind = e.kind
    return li
}

/**
 * Adds a search box that opens with ⌘K, Ctrl+K or /, and returns its open function. While
 * the box is empty it offers the most common places and lists the latest entries.
 */
function searchBox() {
    const input = h("input", {
        type: "search",
        placeholder: "Search by word, place or date",
        ariaLabel: "Search",
        role: "combobox",
        ariaAutoComplete: "list",
        ariaExpanded: "true",
    })
    input.setAttribute("aria-controls", "search-hits")
    const close = button(touch ? "Cancel" : "Esc", () => box.close(), "close")
    close.ariaLabel = "Close the search"

    // The most common places, offered while the box is empty
    const places = [...Map.groupBy(events, (e) => e.place)]
        .sort((a, b) => b[1].length - a[1].length)
        .slice(0, 6)
        .map(([place]) => button(place, () => find(place), "pick"))
    const tries = h("p", { className: "try" }, h("span", { textContent: "Try" }), ...places)

    const label = h("p", { className: "label" })
    const list = h("ol", { id: "search-hits", role: "listbox", ariaLabel: "Results" })
    const count = h("span", { className: "count", role: "status" })
    const all = button("Show all in the list", () => filterBy(input.value), "all")
    all.append(h("kbd", { textContent: "⇧↵" }))
    const keys = h("span", { className: "keys", textContent: "↑↓ move · ↵ open · esc close" })
    const box = h(
        "dialog",
        { className: "search", ariaLabel: "Search" },
        h("div", { className: "field" }, input, close),
        tries,
        label,
        list,
        h("p", { className: "hint" }, count, keys, all),
    )
    document.body.append(box)

    /** @type {Entry[]} */
    let hits = []
    let at = 0
    /** @param {Entry} e */
    const choose = (e) => {
        box.close()
        go(e)
    }
    /** @param {string} q */
    const filterBy = (q) => {
        box.close()
        input.value = ""
        query = q.trim()
        update()
    }
    const draw = () => {
        const q = input.value.trim()
        const found = q ? events.filter((e) => matches(e, q)) : []
        hits = q ? found.slice(0, 8) : events.slice(0, 5)
        at = Math.min(at, Math.max(hits.length - 1, 0))

        tries.hidden = Boolean(q)
        label.textContent = q ? "" : "Latest"
        count.textContent = q ? `${found.length} ${found.length === 1 ? "match" : "matches"}` : ""
        all.hidden = !found.length
        list.replaceChildren(
            ...hits.map((e, i) => {
                const li = hit(e, q)
                li.className = i === at ? "on" : ""
                li.id = `hit-${i}`
                li.role = "option"
                li.ariaSelected = String(i === at)
                li.onclick = () => choose(e)
                return li
            }),
        )
        if (hits.length) input.setAttribute("aria-activedescendant", `hit-${at}`)
        else input.removeAttribute("aria-activedescendant")

        // The count already says it to screen readers
        if (q && !found.length) {
            const none = h("li", { className: "none", textContent: "No events match." })
            none.role = "presentation"
            list.append(none)
        }
        list.querySelector(".on")?.scrollIntoView({ block: "nearest" })
    }

    /** @param {string} q */
    const find = (q) => {
        input.value = q
        at = 0
        draw()
        input.focus()
    }

    input.oninput = () => {
        at = 0
        draw()
    }
    input.onkeydown = (ev) => {
        // A search field clears itself on Escape; close the box at once instead
        if (ev.key === "Escape") {
            ev.preventDefault()
            box.close()
        }
        if ((ev.key === "ArrowDown" || ev.key === "ArrowUp") && hits.length) {
            ev.preventDefault()
            at = (at + (ev.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length
            draw()
        }
        if (ev.key !== "Enter") return

        // Else the key also presses the button that gets the focus when the box closes
        ev.preventDefault()
        if (ev.shiftKey && input.value.trim()) filterBy(input.value)
        else if (hits[at]) choose(hits[at])
    }
    box.onclick = (ev) => ev.target === box && box.close()

    const open = () => {
        if (!input.value) input.value = query
        box.showModal()
        input.select()
        draw()
    }
    addEventListener("keydown", (ev) => {
        const typing = ev.target instanceof HTMLInputElement
        if ((ev.key === "k" && (ev.metaKey || ev.ctrlKey)) || (ev.key === "/" && !typing)) {
            ev.preventDefault()
            open()
        }
    })
    return open
}

/** Adds a box that lists the keyboard keys, and returns its open function. */
function keysBox() {
    /** @type {[string[], string][]} */
    const keys = [
        [["/", MOD_K], "Search the events"],
        [["j", "k"], "Next or previous entry"],
        [["Enter"], "Open or close the entry"],
        [["Esc"], "Close the entry or this box"],
        [["?"], "Show these keys"],
    ]
    const list = h(
        "dl",
        {},
        ...keys.flatMap(([names, what]) => [
            h("dt", {}, ...names.map((k) => h("kbd", { textContent: k }))),
            h("dd", { textContent: what }),
        ]),
    )
    const close = button("Close", () => box.close(), "close")
    const box = h(
        "dialog",
        { className: "keys", ariaLabel: "Keyboard keys" },
        h("h2", { textContent: "Keyboard" }),
        list,
        close,
    )
    box.onclick = (ev) => ev.target === box && box.close()
    document.body.append(box)
    return () => box.showModal()
}

/**
 * Moves the focus to the next (j) or previous (k) entry, or to the first entry on screen
 * when none has it; Escape closes the entry in focus, and ? lists the keys.
 * @param {KeyboardEvent} ev
 */
function step(ev) {
    const busy =
        ev.metaKey ||
        ev.ctrlKey ||
        ev.altKey ||
        ev.target instanceof HTMLInputElement ||
        ev.target instanceof HTMLSelectElement ||
        document.querySelector("dialog[open]")
    if (busy) return

    if (ev.key === "?") {
        ev.preventDefault()
        openKeys()
        return
    }

    // Escape closes the entry that holds the focus
    const li = document.activeElement?.closest(".item.open")
    if (ev.key === "Escape" && li) {
        rowOf(li).click()
        rowOf(li).focus()
        return
    }
    if (ev.key !== "j" && ev.key !== "k") return

    const rows = /** @type {HTMLElement[]} */ ([...document.querySelectorAll("#feed .row")])
    const at = rows.indexOf(/** @type {HTMLElement} */ (document.activeElement))
    const next =
        at < 0
            ? rows.find((r) => r.getBoundingClientRect().top > 100)
            : rows[at + (ev.key === "j" ? 1 : -1)]
    if (!next) return

    ev.preventDefault()
    next.focus({ preventScroll: true })
    next.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" })
}

/**
 * Sets the theme; "auto" follows the system setting. Picked with a button, the new theme
 * spreads out from it as a circle, where the browser can.
 * @param {string} name
 * @param {Element} [from]
 */
function setTheme(name, from) {
    const apply = () => {
        document.documentElement.style.colorScheme = name === "auto" ? "" : name
        store("theme", name)
        for (const b of $("theme").querySelectorAll("button")) {
            b.ariaPressed = String(b.dataset.theme === name)
        }
        // The browser's own bars follow the theme too
        for (const m of document.querySelectorAll('meta[name="theme-color"]')) {
            const meta = /** @type {HTMLMetaElement} */ (m)
            const system = meta.media.includes("dark") ? "dark" : "light"
            meta.content = THEME_COLORS[name] ?? THEME_COLORS[system]
        }
    }
    if (!from || calm || !("startViewTransition" in document)) return apply()

    const r = from.getBoundingClientRect()
    const root = document.documentElement.style
    root.setProperty("--x", `${r.left + r.width / 2}px`)
    root.setProperty("--y", `${r.top + r.height / 2}px`)
    document.startViewTransition(apply)
}

/** Loads the entries, newest first, and shows the day the site was last updated. */
async function loadEvents() {
    const res = await fetch("data/events.json")
    if (!res.ok) throw new Error(`events.json: HTTP ${res.status}`)
    /** @type {Entry[]} */
    const data = await res.json()

    // The file's time on the server tells when the site was last updated
    const changed = res.headers.get("last-modified")
    if (changed) {
        $("updated").textContent = `Updated ${tokyoDay.format(new Date(changed))}`
        $("updated").hidden = false
    }
    return data.sort((a, b) => b.date.localeCompare(a.date))
}

/** Shows the days this year with Chinese government ships next to the Senkakus. */
async function senkaku() {
    const res = await fetch("data/senkaku.json")
    if (!res.ok) throw new Error(`senkaku.json: HTTP ${res.status}`)
    /** @type {{ asOf: string, days: Record<string, (number | null)[]> }} */
    const { asOf, days } = await res.json()
    const year = Math.max(...Object.keys(days).map(Number))
    const total = (Date.parse(asOf) - Date.UTC(year, 0, 1)) / 864e5 + 1
    const sum = days[year].reduce((a, b) => (a ?? 0) + (b ?? 0), 0) ?? 0

    $("range").textContent = `Jan 1 – ${formatDate(asOf)}`
    $("of").textContent = `/${total}`
    $("senkaku").title = `Ships on ${Math.round((sum / total) * 100)}% of the days so far`
    countUp($("days"), sum)
    requestAnimationFrame(() => ($("meter").style.width = `${(sum / total) * 100}%`))
}

/** Fills the month picker with the months on the list, grouped by year. */
function months() {
    const jump = /** @type {HTMLSelectElement} */ ($("jump"))
    const byYear = Map.groupBy(document.querySelectorAll("#feed .month"), (m) => m.id.slice(2, 6))
    jump.replaceChildren(
        ...[...byYear].map(([year, list]) =>
            h(
                "optgroup",
                { label: year },
                ...list.map((m) => {
                    const key = m.id.slice(2)
                    const name = key.length === 4 ? `${year}, month not known` : ""
                    const text = name || `${monthLabel(key, monthShort)} ${year}`
                    return h("option", { value: m.id, textContent: text })
                }),
            ),
        ),
    )
    jump.hidden = !byYear.size
    track()
}

/** Shows the month being read in the picker, and the top button after the first screen. */
function track() {
    const line = $("head-bar").getBoundingClientRect().bottom + 24
    let at = document.querySelector("#feed .month")
    for (const m of document.querySelectorAll("#feed .month")) {
        if (m.getBoundingClientRect().top < line) at = m
    }
    if (at) /** @type {HTMLSelectElement} */ ($("jump")).value = at.id
    $("top").classList.toggle("on", scrollY > innerHeight)
}

/** Sets up the filters, stats and search once the entries are loaded. */
function start() {
    $("since").textContent = `events since ${events.at(-1)?.date.slice(0, 4)}`
    countUp($("n-events"), events.length)

    loadFilters()
    showOrder()
    findNew()
    people()
    $("open-search").onclick = searchBox()
    $("senkaku").onclick = () => {
        query = query.toLowerCase() === "senkaku" ? "" : "senkaku"
        update()
    }
    $("filters").onclick = (ev) => {
        const b = /** @type {Element} */ (ev.target).closest("button")
        if (!b || !(b instanceof HTMLElement) || !(b.dataset.kind || b.id === "minor")) return
        b.ariaPressed = String(b.ariaPressed !== "true")
        update()
    }
    $("order").onclick = () => {
        oldest = !oldest
        showOrder()
        update()
    }
    update()

    const linked = events.find((e) => `#${e.id}` === location.hash)
    if (linked) go(linked)
    addEventListener("hashchange", () => {
        const e = events.find((x) => `#${x.id}` === location.hash)
        if (e) go(e)
    })
}

/** Shows placeholder rows, then loads the entries; when that fails, offers to try again. */
async function boot() {
    const feed = $("feed")
    feed.ariaBusy = "true"
    feed.replaceChildren(...Array.from({ length: 8 }, () => h("li", { className: "skel" })))
    try {
        events = await loadEvents()
    } catch (err) {
        console.error(err)
        const note = "The events could not load. Check the connection, then "
        feed.replaceChildren(
            h("li", { className: "empty" }, note, button("try again", boot, "clear")),
        )
        return
    } finally {
        feed.ariaBusy = "false"
    }
    start()
}

setTheme(store("theme") ?? "auto")
$("theme").onclick = (ev) => {
    const b = /** @type {Element} */ (ev.target).closest("button")
    if (b) setTheme(/** @type {HTMLElement} */ (b).dataset.theme ?? "auto", b)
}

// The title leads home: the page without filters, keeping ?dev
const home = /** @type {HTMLAnchorElement} */ ($("home"))
home.href = location.pathname + (DEV ? "?dev" : "")
for (const k of document.querySelectorAll(".mod-k")) k.textContent = MOD_K

const openKeys = keysBox()
$("keys").onclick = openKeys
$("expand").onclick = expandAll
$("jump").onchange = (ev) => {
    const id = /** @type {HTMLSelectElement} */ (ev.target).value
    $(id).scrollIntoView({ behavior: calm ? "auto" : "smooth" })
}
$("top").onclick = () => scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" })
addEventListener("scroll", () => requestAnimationFrame(track), { passive: true })
addEventListener("transitionend", track)
addEventListener("keydown", step)

// Without the Coast Guard data the Senkaku stat is left out
senkaku().catch((err) => {
    console.error(err)
    $("senkaku").hidden = true
})
boot()
