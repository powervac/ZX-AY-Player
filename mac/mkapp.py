import zipfile, plistlib, os, sys, glob
cache = glob.glob(os.path.expandvars(r'%LOCALAPPDATA%\electron\Cache\*\electron-v33.2.0-darwin-*.zip'))
NAME = 'ZX AY Player'
exts = 'ym vtx ay pt1 pt2 pt3 stc st1 st3 stp asc sqt psc psm ftc gtr psg ts tsd ayc txt mix'.split()
README = """ZX AY Player for macOS (ARCH)

1. Unzip, move "ZX AY Player.app" to Applications.
2. The app is not signed. On first launch run in Terminal:

   xattr -cr "/Applications/ZX AY Player.app"
   codesign --force --deep --sign - "/Applications/ZX AY Player.app"

   (or right-click the app -> Open).
3. Drag a file into the window, pick it with the button, or use Open With.
"""
os.makedirs('dist', exist_ok=True)
for arch in ('arm64', 'x64'):
    src = [c for c in cache if c.endswith('darwin-%s.zip' % arch)][0]
    out = 'dist/ZxAyPlayer-mac-%s.zip' % arch
    zin = zipfile.ZipFile(src); zout = zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED)
    for zi in zin.infolist():
        n = zi.filename
        if n == 'LICENSE' or n.startswith('Electron.app/Contents/Resources/default_app.asar'): pass
        data = zin.read(zi)
        if n == 'Electron.app/Contents/Info.plist':
            p = plistlib.loads(data)
            p['CFBundleName'] = NAME; p['CFBundleDisplayName'] = NAME; p['CFBundleIdentifier'] = 'local.zxayplayer'
            p['CFBundleDocumentTypes'] = [{'CFBundleTypeName': 'AY chiptune', 'CFBundleTypeRole': 'Viewer', 'CFBundleTypeExtensions': exts}]
            p.pop('ElectronAsarIntegrity', None)
            data = plistlib.dumps(p)
        zi.filename = n.replace('Electron.app', NAME + '.app', 1) if n.startswith('Electron.app') else n
        zout.writestr(zi, data)
    base = NAME + '.app/Contents/Resources/app/'
    for f in ('main.js', 'package.json', 'pt2player.html'):
        zi = zipfile.ZipInfo(base + f, (2026, 10, 30, 0, 0, 0)); zi.external_attr = 0o100644 << 16; zi.compress_type = zipfile.ZIP_DEFLATED
        zout.writestr(zi, open(f, 'rb').read())
    zi = zipfile.ZipInfo('README.txt', (2026, 10, 30, 0, 0, 0)); zi.external_attr = 0o100644 << 16
    readme = README.replace('ARCH', arch)
    zout.writestr(zi, readme.encode('utf-8'))
    zout.close(); print(out, os.path.getsize(out) // 1048576, 'MB')
