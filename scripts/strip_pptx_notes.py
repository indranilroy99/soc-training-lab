#!/usr/bin/env python3
import sys
import zipfile
from pathlib import Path


import re


def remove_notes(path: Path) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    skip = re.compile(r"^ppt/notes(Slides|Masters)(/|$)")

    with zipfile.ZipFile(path, "r") as zin, zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as zout:
        for info in zin.infolist():
            name = info.filename
            if skip.match(name):
                continue

            data = zin.read(name)

            if name.endswith(".rels"):
                data = re.sub(
                    rb'<Relationship\b(?=[^>]*Type="[^"]*notes(?:Slide|Master)")'
                    rb'[^>]*/>',
                    b"",
                    data,
                )

            elif name == "[Content_Types].xml":
                data = re.sub(
                    rb'<Override\b(?=[^>]*PartName="/ppt/notes(?:Slides|Masters)/)'
                    rb'[^>]*/>',
                    b"",
                    data,
                )

            elif name == "ppt/presentation.xml":
                data = re.sub(rb"<p:notesMasterIdLst>.*?</p:notesMasterIdLst>", b"", data)

            zout.writestr(info, data)

    tmp.replace(path)


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: strip_pptx_notes.py deck.pptx")
    remove_notes(Path(sys.argv[1]))
