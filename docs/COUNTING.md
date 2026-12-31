# What the map counts

A city with Umami set in `city.json` (`analytics.umami`) counts which features are used. The list of everything that may be
counted, and of every word it may use, is `web/src/ui/counted.ts`. Anything that is not in that list is not sent, and a test
fails when the code and the list disagree.

It never counts an address or where on the map someone looks, and the name of a place or the words of a search only as said under
"Places and searches". Nothing is counted from a
browser that sends Global Privacy Control, or on `localhost`. Each event, and each control, is counted at most 100 times on one page; `enough` says
when that happened.

## The events

| Event | Says | Tells you |
| --- | --- | --- |
| `use` | `area`, `control`, `choice`, `on`, `card` | any button, box or slider: `area` is the part of the page, `control` which one, `choice` what was picked, such as `weather-fog` |
| `open` | `panel` | which panels are opened |
| `select` | `kind` | the kind of thing whose card was opened: a layer, or a word such as `building` |
| `nothing` | | a press on the map that found nothing, with no card open |
| `move` | `how` | how the view is moved, each way once a page: `drag`, `turn`, `wheel`, `pinch`, `keys`, `look` |
| `search`, `search-end` | `result`, `kind`, `rank` | a search began; how it ended: `picked` (what kind, how far down the list), `none` (no match), `left` (matches, none taken) |
| `link` | `to`, `area`, `card` | a link that leads out, by its kind; never its address |
| `layer`, `layers`, `highlight`, `highlights` | `layer` or `count`, `on` | layers switched, one or many at once; the Normal and Sim buttons are counted as controls, `mode:normal` and `mode:sim` |
| `share` | `how`, `of` | a link shared, of the `view`, an `item` or a set of `layers` |
| `ride`, `outing`, `tour`, `tour-end` | `kind`, `mode`, `tour`, `stop` | rides, walks and drives, tours and where they were left |
| `sound`, `freelook`, `underground`, `radio`, `explore`, `play-years`, `ambient`, `feedback` | `on`, `kind` | these features |

One press can give two events: `use` says which control, and `select`, `open`, `tour` or `explore` what came of it. So do not add
the events up.

To leave your own browser out of all of it, run `localStorage.setItem('umami.disabled', 1)` in its console on the site.

## How a visit went

With `"visits": true` beside Umami's settings, a city also counts `ready` (seconds until the city shows, quality, whether the visit
came by a shared link), `first` (seconds until the first action, and which), `stay` (minutes looked at: 1, 3, 5, 10, 20, 40),
`speed` (pictures a second, in bands) and `failed` (why the map could not open). It is off unless set. Say so on the city's
privacy page first.

## Places and searches

Two events carry words that are not in a list, each only where `city.json` says so beside Umami's settings, and only once the city's
privacy page says it too:

- `"places": true`: `popular` with `layer` and `place`, the name of a public place whose card was opened. A name of a school, a house of worship or homes is left out (`nameable`), and a court or field is named only where a park, a playground or a sports complex names it. `PUBLIC` in `counted.ts`
  lists the layers. It holds no homes, streets, schools or houses of worship, and nothing about crime, health or work.
- `"searches": true`: `missed` with `words`, a search that ended with nothing found. `missed()` drops whatever looks like an
  address, a number, a mail address, a link or a sentence. It cannot tell a person's name from a place's.

## Adding something

Put `'data-use': 'control'` or `'control:choice'` on the element, or call `track(event, facts)`, and add the words to
`counted.ts`.
