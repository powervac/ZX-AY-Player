# ZX AY Player

Player and MP3 / WAV exporter for ZX Spectrum and Atari ST chip music (AY-3-8910 / 8912, YM2149).
One self-contained HTML page; the same page wrapped as a portable Windows program and a macOS app.

**Download:** https://altcom.cc/zx-ay-player.html (also in [Releases](https://github.com/powervac/ZX-AY-Player/releases))

![ZX AY Player](docs/screenshot.png)

The interface is currently in Russian.

## Formats

* Tracker modules: PT1, PT2, PT3 (incl. TurboSound), STC, ST1, ST3, STP, ASC, SQT, PSC, PSM, FTC, GTR, Vortex Tracker text
* Register dumps and containers: PSG, YM (YM2 - YM6, MIX1, YMT, with effects), VTX, AY (ZXAYEMUL), AYC, TS
* ZX Spectrum snapshots (`.sna`, 48K and 128K): see below

Extras: MP3 (128 - 320 kbit/s) and WAV export, repeats from the loop point, playback speed, chip clock (pitch),
white noise overlay. Speed, pitch and noise are applied to the exported file too.

## Music from snapshots

For a `.sna` file the player first searches the RAM banks for a known module (PT3, STC, SQT, PSM, FTC, AY).
A module that is found is played as such and can be saved in its own format. Otherwise the snapshot runs in the
built-in Z80 emulator, the AY register writes are recorded, the loop is looked for, and the result can be saved
as `.psg`. Details (in Russian): [docs/PSG_EXPORT.md](docs/PSG_EXPORT.md).

Limits: only the formats above are recognised as modules; the music is recorded from the moment the snapshot was
taken; there is no keyboard input; snapshots taken in a menu or in BASIC play nothing.

## Build

    node build.js                      # -> pt2player.html

Windows program (.NET 10 SDK; needs the WebView2 runtime to run):

    cd win
    dotnet publish -c Release -o ../dist

macOS app (Electron 33.2.0, built on Windows or any system with Python 3): put the official
`electron-v33.2.0-darwin-arm64.zip` and `-x64.zip` into the Electron download cache
(`%LOCALAPPDATA%\electron\Cache\<folder>\`, see `mac/mkapp.py`), then

    cp pt2player.html mac/
    cd mac
    python mkapp.py                    # -> mac/dist/*.zip

The macOS builds are not signed and have not been tried on a real Mac yet.

Command line render for testing: `node src/test.js <file> out.raw`.

## Credits and licence

GNU GPL v3 or later, see [LICENSE](LICENSE).

* Tracker format parsers and players are ported from [ZXTune](https://github.com/vitamin-caig/zxtune) by Vitamin/CAIG (LGPL-3.0).
* YM effects and the Mad Max drum samples follow [ST-Sound](https://github.com/arnaud-carre/StSound) by Arnaud Carre (MIT licence, Copyright (c) 2021 Arnaud Carré).
* MP3 encoding: [lamejs](https://github.com/zhuker/lamejs) 1.2.1 (LGPL), included as `lame.min.js`.
* ZX Spectrum ROM images (`src/fmt_00rom.js`, taken from Unreal Speccy Portable): Amstrad have kindly given their
  permission for the redistribution of their copyrighted material but retain that copyright. The ROMs are not
  covered by the GPL.
* The macOS packages contain [Electron](https://www.electronjs.org/) (MIT) with its licence files.

Music played with the program belongs to its authors.
