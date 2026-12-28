# Caption faces

The preset and editorial caption faces. They are served from
`/fonts/*.woff2`, fetched as bytes by `src/lib/clips/captionFonts.ts`, and registered as
`FontFace`s on `document.fonts` (preview) and on the splicer worker's `self.fonts` (burn-in).

They must be real files, not family-name strings: the renderer draws on an `OffscreenCanvas`
inside a Web Worker, which never inherits `document.fonts`. Before these landed, `CaptionStyle`
`fontFamily` was inert everywhere and every caption silently fell back to Helvetica.

| file | family | axes | preset | upstream |
|---|---|---|---|---|
| `InterVariable.woff2` | `Inter` | `wght 100..900` | `glide`, `fusion` | `@fontsource-variable/inter` → `files/inter-latin-wght-normal.woff2` |
| `Anton-Regular.woff2` | `Anton` | `wght 400` (single) | `pop` | `@fontsource/anton` → `files/anton-latin-400-normal.woff2` |
| `MontserratVariable.woff2` | `Montserrat` | `wght 100..900` | `pulse` | `@fontsource-variable/montserrat` → `files/montserrat-latin-wght-normal.woff2` |
| `JetBrainsMonoVariable.woff2` | `JetBrains Mono` | `wght 100..800` | `boxed` | `@fontsource-variable/jetbrains-mono` → `files/jetbrains-mono-latin-wght-normal.woff2` |
| `CormorantGaramond-Bold.woff2` | `Cormorant Garamond` | `wght 700` | editorial split | `@fontsource/cormorant-garamond@5.2.7` → `files/cormorant-garamond-latin-700-normal.woff2` |
| `Allura-Regular.woff2` | `Allura` | `wght 400` | editorial script accents | `@fontsource/allura@5.2.7` → `files/allura-latin-400-normal.woff2` |

All six are **SIL Open Font License 1.1** — self-hostable and redistributable, no attribution
burden in the UI. `OFL.txt` is the licence text. `TheBoldFont`, the original "Hormozi" face, is
free-for-personal-use only and is excluded on licensing grounds; Anton is the face Submagic
itself names as its 2025 replacement.

Variable where available on purpose: the `glide` preset emphasises by `fontWeight` rather than
colour, which is a no-op against a static single-weight file.

Latin subset only. Pulled from the fontsource CDN rather than the Google Fonts CSS endpoint
because that endpoint returns UA-dependent per-unicode-range URLs with rotating hashes — not a
reproducible pin.

# Continuum Smart

`ContinuumSmart.woff2` is not a caption face. It draws the tokens inside an agent's answer: a hex
code's colour, a shortcut's keys, a `[trend: …]` as bars (`src/components/ui/smartText.tsx` decides
what is a token, `.smart-text` in `globals.css` sets it). Regular weight, Latin only.

It is a mix of Geist Hex, Geist Charts and Geist Shortcuts by Blake Cyze, on Geist Sans:
https://github.com/blakecyze/smart-fonts at `e411a337237bb3b5b87166998970bffef927ca0d` (v2.0.0).
Licence: SIL OFL 1.1. Copyright 2024 The Geist Project Authors
(https://github.com/vercel/geist-font), copyright 2026 Blake Cyze.

Rebuild it from that commit, with `fonttools==4.69.1` and `brotli==1.2.1`:

```sh
python source/build.py --mix hex charts shortcuts --sans --name "Continuum Smart"
```

The bars' colours are palette entries 4107 and 4108; a rebuild with other fonts in the mix moves them.
