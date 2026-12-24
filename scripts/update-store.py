"""Builds the app store in the older zip format (dist/store/main.zip).

ZimaOS lists and installs apps from store.json, but looks for updates of installed apps only in stores of
the zip format. It downloads the zip again only when its size has changed, so the size has to differ with
every build: the file is filled up to 64 KiB plus the build number.

Usage: update-store.py <appstore folder> <target zip> <build number>
"""
import json, pathlib, sys, zipfile

BASE = 64 * 1024


def build(source, target, number):
    files = {
        "category-list.json": json.dumps([{"name": "Games", "icon": "", "description": "Games"}]).encode(),
        "recommend-list.json": json.dumps([{"appid": "tafelrunde"}]).encode(),
    }
    for f in sorted((source / "Apps").rglob("*")):
        if f.is_file():
            files[f.relative_to(source).as_posix()] = f.read_bytes()

    def write(padding):
        with zipfile.ZipFile(target, "w", zipfile.ZIP_STORED) as z:
            for name, data in files.items():
                z.writestr(zipfile.ZipInfo("tafelrunde/" + name), data)
            z.writestr(zipfile.ZipInfo("tafelrunde/padding"), b" " * padding)
        return target.stat().st_size

    target.parent.mkdir(parents=True, exist_ok=True)
    wanted = BASE + number
    empty = write(0)
    if empty > wanted:
        sys.exit(f"Store is larger than {BASE} bytes, raise BASE")
    assert write(wanted - empty) == wanted


build(pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), int(sys.argv[3]))
