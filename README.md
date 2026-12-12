# Japan Under Pressure

An English timeline of China's pressure on Japan: at sea, in the air, in diplomacy,
trade, culture and cyberspace. One short, sourced line per event.

**Site: https://japan-under-pressure.github.io/**

## What goes in

- Each entry includes an act of the Chinese state: police, courts, censors, officials,
  state media, the military or coast guard, or trade bodies.
- A few entries record serious attacks on Japanese people by private people. They say who
  did it and the state's response.
- Entries report what happened, as a news wire would. Where China has stated its
  position, the entry shows it, as reported by a third party.

## Sources

- Every entry links neutral news outlets, research bodies or international organizations
  first. Government pages are used only to check numbers, except where no other source
  exists.
- Links come with an archive copy wherever one could be saved.

## Data

- `docs/data/events.json`: every entry.
- `docs/feed.xml`: an Atom feed of the entries.
- `docs/data/senkaku.json`: days per month with Chinese government ships next to the
  Senkaku Islands, from the Japan Coast Guard (PDL1.0).

## The original

The only original is at https://japan-under-pressure.github.io/. Every change is in this
repository's history, and dated copies are kept by the
[Wayback Machine](https://web.archive.org/web/*/japan-under-pressure.github.io/*) and
[Software Heritage](https://archive.softwareheritage.org/browse/origin/?origin_url=https://github.com/japan-under-pressure/japan-under-pressure.github.io).

## Run it locally

The site is plain HTML, CSS and JavaScript in `docs/`, with no build step. `pnpm install`,
then `pnpm dev` serves it at http://localhost:8080 (images show as plain blocks; drop
`?dev` from the address to see them).

## License

See [LICENSE.md](LICENSE.md).
