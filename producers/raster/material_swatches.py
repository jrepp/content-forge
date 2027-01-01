# Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
"""Move complete model face UVs between equal-sized tiles of a square atlas."""


def apply_swatches(model, atlas, columns, palette):
    if not palette:
        return
    if model["textures"]["0"] != atlas:
        raise ValueError(f"Expected material atlas {atlas}")
    size = 16 // columns if 16 % columns == 0 else 16 / columns
    for element in model["elements"]:
        for face in element["faces"].values():
            if face["texture"] != "#0":
                raise ValueError(f"Unexpected texture on {atlas} face")
            uv = face["uv"]
            # Midpoints work for reversed UVs and upper edges on tile boundaries.
            x, y = (int((a + b) * columns / 32) for a, b in zip(uv[:2], uv[2:]))
            if not all(0 <= value <= 16 and cell * 16 - 1e-5 <= value * columns <= (cell + 1) * 16 + 1e-5
                       for value, cell in zip(uv, (x, y, x, y))):
                raise ValueError(f"Face crosses a material boundary on {atlas}: {uv}")
            tile = y * columns + x
            if tile not in palette:
                continue
            row, col = divmod(palette[tile], columns)
            if not 0 <= row < columns:
                raise ValueError(f"Material outside {atlas}")
            delta = (col - x, row - y) * 2
            # Match the six-decimal precision of Blockbench's Java exporter.
            face["uv"] = [round(value + offset * size, 6)
                          for value, offset in zip(uv, delta)]
