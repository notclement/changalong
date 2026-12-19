<p align="center"><img src="docs/banner.png" alt="ChàngAlong" width="100%"></p>

# ChàngAlong · 唱 Along

Sing Chinese songs at karaoke without reading Chinese. Lyrics show pinyin under every character and highlight in time with the music.

**[Open the app →](https://sing.clement.sg/)**

| Search | Sing | Song info |
| :---: | :---: | :---: |
| <img src="docs/home.png" width="220"> | <img src="docs/sing.png" width="220"> | <img src="docs/info.png" width="220"> |

## Features

- Pinyin with tone marks under each character; Cantonese (jyutping) per song; Korean and Thai romanisation
- Lyrics in time with the music: tap the line being sung once, then it scrolls by itself
- Duet colours (Him / Her / Both) and a 3-2-1 countdown after instrumentals
- Search by title, artist, full pinyin for catalogue and recent songs (qing tian), or initials (`nnmat` → 你那么爱她)
- Short AI summary of what a song is about, and optional in-app English translation
- Works offline for songs you've opened

## Set up Listen (once)

Listen uses the iPhone's built-in Shazam through a Shortcut.

**Easiest:** [Get the shortcut](https://www.icloud.com/shortcuts/d2e2fa551e4b414f8edf7d8d2bc5f65e) → **Add Shortcut**. Done.

Or build it yourself:

1. Open the app in your browser (Safari or Chrome) and tap **First time? Set up the Shortcut → Copy prompt** (or copy it below).
2. Open the **Shortcuts** app and create a new shortcut with its AI builder, then paste the prompt.
3. Check the shortcut is named exactly **ChangAlong**.

Optional: Settings → Accessibility → Touch → **Back Tap** → Double Tap → ChangAlong.

```text
Create a shortcut named "ChangAlong" that does this:
1. Use the Recognize Music (Shazam) action to identify the song playing around me.
2. If no song is recognised, show the alert "No song found. Try again closer to the speaker." and stop.
3. Get the Title of the Shazam Media and URL-encode it.
4. Get the Artist of the same Shazam Media and URL-encode it.
5. URL-encode Apple Music URL from the same result if available. Leave the value empty otherwise.
6. Build https://sing.clement.sg/?title=[encoded title]&artist=[encoded artist]&music=[encoded Apple Music URL]
7. Open that URL (in the default browser).
```

No AI builder? Add these actions by hand: Recognize Music → URL Encode (Shazam Media → Title) → Text `https://sing.clement.sg/?title=` + URL Encoded Text → Open URLs.

## How to use

1. Tap **Listen** (or double-tap the back of the phone). Shazam finds the song and the lyrics open.
2. Tap the line being sung right now (or the **Tap** pad, bottom right). The lyrics then scroll in time.
3. Lyrics late or early? Tap **Behind** / **Ahead**, or tap the current line again.
4. No Shazam? Search by title or pinyin initials instead.

## Built with

[LRCLIB](https://lrclib.net), [AMLL](https://github.com/amll-dev/amll-ttml-db) and [LyricPinyin](https://www.lyricpinyin.com/) and [StreetVoice](https://streetvoice.com/) (lyrics) · iTunes Search API (album art) · [pinyin-pro](https://github.com/zh-lx/pinyin-pro) · [to-jyutping](https://github.com/CanCLID/to-jyutping) · [OpenCC](https://github.com/BYVoid/OpenCC) dictionaries · [DeepSeek](https://api-docs.deepseek.com/) (AI) · GitHub Pages

Free, no account. Your fixes and recent songs stay on your phone.

## Development

Static files, no build step: `python3 -m http.server`, then open `localhost:8000`.
Run the offline search checks with `node search.test.cjs`. Compare the same fixtures against v1.3.1 with `node search.test.cjs 2a112bb`. The checks use the bundled catalogue and simulated responses, so live coverage can differ.

On each release, bump `VERSION` in `app.js`, the `?v=` numbers in `index.html` and `CACHE` in `sw.js`.
Add songs to `vendor/catalog.js` as `['Title', 'Singer']`, or `['Title', 'Singer', 'y']` for Cantonese.

### Thai pronunciation

Run `node thai.test.cjs` for the offline Thai checks. Thai songs load `thai.js` and the compact dictionary on demand. Thai script, English phrases and provider timing stay in the original order. The toggle under Show also works for Thai. The app keeps unfamiliar words in Thai if a reading is missing. If the module is unavailable, lyrics still open.

The dictionary is a singing aid. Spellings and tones reflect ordinary spoken Thai and may differ from dialects, slang or the melody. It uses `Intl.Segmenter` where available, with a local compound splitter. There is no translation or pronunciation API call. The service worker caches the two modules after first use. To regenerate the dictionary, run `node scripts/build-thai.cjs` with Node 22 or later. See [source credits and licenses](vendor/thai-NOTICE.txt).

## Notes

Tested on iPhone 17 Pro Max only, in Safari and Chrome. Listen opens songs in your default browser. Found a problem or have an idea? [Open an issue](https://github.com/notclement/changalong/issues).

Made by [Clement](https://www.linkedin.com/in/clementsg).

## Changelog

**1.3.21**

- Match movie and series credits across different punctuation while retaining the production title and song role.

**1.3.20**

- Match K-pop titles and artists in either order, including bilingual credits. Refresh chart suggestions with node scripts/refresh-pop.cjs before release.
- Enable optional northern Vietnamese pronunciation in Settings. These cues approximate spoken sounds for singing.
- Keep title and artist callbacks working. A Shortcut can optionally send an encoded Apple Music URL in the music parameter to resolve the recording length. Display the source badge without linking to LRCLIB JSON.

**1.3.19**

- Enable Show translations in Settings to load English captions automatically for each song. The setting starts off and is saved on this device. Song Info keeps the song meaning.

**1.3.18**

- Use small, muted English captions while singing. Keep the full translation in Song Info.

**1.3.17**

- Search StreetVoice when the other providers miss a recording. Use artist and title checks before opening. For untimed lyrics choose estimated scrolling or Manual.
- Song Info restores saved English translations automatically. Overlay and Hide overlay control the English lines on the singing screen independently for each song.

**1.3.16**

- Check for updates while the app is visible. Apply a new version on the idle home screen or when opening the next recording, preserving the current song.
- Tap Translate lyrics to English in Song Info to read a line-by-line translation. Hide it any time. Translations use DeepSeek and share the song meaning quota.

**1.3.15**

- Return a Shortcut result only to the tab that requested it on the same app version. Keep the current search in the updated tab when releases differ.

**1.3.14**

- Recognize English and Chinese artist credits across Shazam, song search and lyric results. Common aliases load locally. New catalog links require the same recording and artist across Apple storefronts. Unverified suggestions remain manual.
- Share successful lyric searches at the Cloudflare edge and keep song meanings for a year. Use DeepSeek for AI suggestions and meanings.
- Keep the playing song bar below the results on small screens.

**1.3.13**

- Show optional Thai pronunciation alongside lyrics. Load the dictionary on the first Thai song.
- Retry Thai and Korean titles with alternate spacing, subtitles and featured credits. Require the listener to choose recovered alternatives. Keep the Shortcut and timing controls unchanged.
- Run `node regional.test.cjs` for offline search checks.

**1.3.10**

- Use DeepSeek for unresolved Latin titles and initials on sing.clement.sg. Check pronunciation or bilingual credits against provider results and let the listener choose. Check short Chinese titles with a bracketed lyric before suggesting alternatives.

**1.3.7**
- Show the lyric provider on the singing screen and in Song Info, including cached songs.
- Match international titles with the same Apple track in Taiwan. Prefer Chinese titles and pinyin on stage, keep English titles in Song Info and check the recording length when selecting lyrics.
- Flag missing live versions before offering alternate recordings.

**1.3.6**
- Prefer matching Chinese recordings over English adaptations. A language switch appears when the app finds a corresponding version. Unrelated artists sharing a title remain separate.
- Check AMLL for synced lyrics when LRCLIB has no suitable synced match. The Worker refreshes the catalogue hourly and converts timing to enhanced LRC. Song Info links to the source. LyricPinyin retains estimated and manual timing.

**1.3.5**
- LyricPinyin auto-scroll estimates line timing from the lyrics and the recording length when available. Tap the line being sung to start or correct drift. Choose Manual in Settings to use Next again. The choice is saved per song.

**1.3.4**
- When LRCLIB has no matching Chinese title, ChàngAlong checks [LyricPinyin](https://www.lyricpinyin.com/) for an exact match. Tap Next to advance through untimed lyrics. Song Info links to the original page.
- Recognise the bilingual title and Shazam artist names for 飛蛾與蝴蝶 (Chasing the Light).

**1.3.3**
- Opening Song Info requests a shared lyric explanation from DeepSeek through a Cloudflare Worker. Existing AI providers remain available as fallbacks. Listen and Shazam still use the same Shortcut.

**1.3.2**
- Search by full pinyin, artist aliases and either Chinese script. Short English queries also search LRCLIB.
- Check singers and recording versions before opening lyrics. Group similar uploads and discard outdated results.

**1.3.1**
- Search works with extra words: a Chinese title typed with the singer in English (or anything else) also searches the Chinese part on its own
- Typed search flips Traditional ↔ Simplified both ways when nothing is found

**1.3.0**
- Album art on search results, recent songs and Song info (from Apple's iTunes catalogue, when available)
- Listen understands English singer names better: Apple's Taiwan catalogue gives the Chinese name (A Han → 周思涵) before asking the AI

**1.2.2**
- Singer-name check never waits more than 8 seconds
- Single letters in a search (e.g. "A Han") no longer match everything

**1.2.1**
- Nothing found in Traditional? Search quietly retries in Simplified
- Listen only opens a song by itself when the title and singer both match what Shazam heard (Traditional/Simplified and English/Chinese names count as the same); otherwise you pick from the results

**1.2.0**
- Search ignores album names: results must match the title or singer

**1.1.9**
- One-tap **Get the shortcut** link (iCloud) in Shortcut setup and the README

**1.1.8**
- Shortcut opens songs in your default browser (Safari or Chrome)
- Wording updated: tag guide, Shortcut setup, README

**1.1.7**
- Korean songs show romanisation under each word and the title, spelled as sung (사랑해 → saranghae)

**1.1.6**
- Removed the ⓘ button (tap the title for Song info); title centred
- Sync tags coloured: green = scrolls by itself, amber = Lyrics only, tap along

**1.1.5**
- Line being sung is white, turning orange as it's sung; all other lines grey

**1.1.4**
- Tags back in the header as a small row under the singer

**1.1.3**
- Tap button is a big round button bottom-right until you're in sync, then shrinks out of the way
- Singer shown in Chinese when Shazam gives an English name (Vae Xu → 许嵩)
- Tags moved from the header to Song info
- Not-yet-sung part of the current line is dimmer
- Spotify button on recent songs

**1.1.2**
- Listen reuses the open ChàngAlong tab instead of piling up new Safari tabs (where Safari allows it)

**1.1.1**
- Built-in song list grown to ~1,700 songs (more classics, Cantopop and recent hits), singers checked

**1.1.0**
- Lyrics not found? Retries with the Chinese-only title, Traditional/Simplified spellings, AI-suggested titles and other singers' versions, then shows closest results
- Version number and author in Settings
- Bigger mic button and text-size slider; tap the small/big A to step the size
- Header and dock alignment fixes; no double-tap zoom
- Settings ordered by use, Highlight first
- Removed: favourites, tap-to-start prompt
- Gemini key is checked before saving
- Mandarin songs listed before Cantonese
- Built-in song list checked for correct singers, ~1,300 songs

**1.0.0**
- Backup AIs (Gemini with your own key, Puter) for song summaries and initials search
- Built-in list of ~1,260 popular KTV songs
- Removed paste lyrics

**0.9**
- Song info: AI write-up of what the song is about, plus translate
- Search any Chinese song by pinyin initials (e.g. `nnmat`), with AI help
- Current line sits higher on screen; songs open at the first line
- Swipe down to close sheets

**0.8**
- Search by pinyin initials and part of a title
- Smarter line timing; 3-2-1 dots before lines after a pause; "next line in Ns"
- Offline support restored

**0.7**
- Cantonese mode with jyutping
- Layout for all phones, landscape and tablets

**0.6**
- English and other languages shown as plain text

**0.5**
- Word-level timing, sync tags (Word synced / Synced / Lyrics only) and a tag guide
- Long titles scroll so you can read them

**0.4**
- Duets colour-coded: him blue, her pink, both green
- Pause button

**0.3**
- Pinyin for song titles and singers
- Traditional converted to Simplified; larger characters

**0.2**
- Pinyin under every character
- Shortcut setup with a copyable AI prompt

**0.1**
- First release: Listen via Shazam Shortcut, lyrics from LRCLIB, pinyin, line sync
