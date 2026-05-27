# -*- mode: python ; coding: utf-8 -*-


a = Analysis(
    ['C:\\Users\\Satis\\Documents\\Playground\\nanobot\\__main__.py'],
    pathex=[],
    binaries=[],
    datas=[('C:\\Users\\Satis\\Documents\\Playground\\webui\\dist', 'webui/dist'), ('C:\\Users\\Satis\\Documents\\Playground\\nanobot\\skills', 'nanobot/skills'), ('C:\\Users\\Satis\\Documents\\Playground\\bridge', 'bridge')],
    hiddenimports=[],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
    optimize=0,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.datas,
    [],
    name='nanobot',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    upx_exclude=[],
    runtime_tmpdir=None,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=['C:\\Users\\Satis\\Documents\\Playground\\nanobot.ico'],
)
