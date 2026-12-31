# cut.py

Makes the clips of people, birds, weather and streets that the map plays when the speaker is on, out of recordings from Wikimedia Commons.

## Usage

```bash
python tools/sounds/cut.py <folder with the originals>            # every kind
python tools/sounds/cut.py <folder with the originals> laugh kids # only these
npx vitest run tests/sound.test.ts                                # files, licences and credits still agree
```

## What it reads and writes

- `web/src/sound/recordings.json`: `sources` (title, maker, page, licence, link to its terms) and `kinds` (length, loudness, and for every clip the layers it is made of).
- The originals, downloaded by hand or slowly from their Commons pages and saved as `<key>.ogg` and so on. They are not in the repository.
- `web/src/sound/rec/<kind><number>.mp3`: mono, 32 kHz, 64 kbit/s. MP3 because every browser decodes it, iPhones included. The page fetches a clip when it is first heard.

It is safe to run again: the same recipe gives the same clips.

## Adding a recording

1. Take only the public domain, CC0, CC BY or CC BY-SA. Not NC (the map has sponsors) and not ND (the clips are changed). Check the file's own page, not its category.
2. No music, no radio or announcements, nobody who can be recognised, no sentence that can be followed. Crowds are laid over each other for that reason.
3. Add the source and a take, run the script and the test. About lists the credit by itself. A source that no clip uses fails the test.
4. A clip with a CC BY-SA layer is under CC BY-SA itself.

## Needs

Python with numpy, and ffmpeg.
