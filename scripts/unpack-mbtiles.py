#!/usr/bin/env python3
"""Unpacks an .mbtiles file into a folder of z/x/y.pbf files, which a static
site can serve. mbtiles counts rows from the bottom (TMS), web maps from the
top, so the row is flipped: y = 2^z - 1 - row."""
import os
import sqlite3
import sys

source, target = sys.argv[1], sys.argv[2]
db = sqlite3.connect(source)
count = 0
for z, x, row, data in db.execute(
    "select zoom_level, tile_column, tile_row, tile_data from tiles"
):
    folder = f"{target}/{z}/{x}"
    os.makedirs(folder, exist_ok=True)
    with open(f"{folder}/{(1 << z) - 1 - row}.pbf", "wb") as out:
        out.write(data)
    count += 1
print(f"Unpacked {count} tiles into {target}")
