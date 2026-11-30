"""Manifests, images and ground-truth masks.

A manifest is a JSONL file with one image per line. Every tool reads images through it, so the method never sees a
directory layout. tools/prepare_data.py writes the manifests.

    id           unique name of the image, "<dataset>/<path inside the dataset>"
    dataset      name of the dataset
    category     object category (the metrics are averaged over categories)
    path         absolute path of the image
    label        0 normal, 1 anomalous
    defect_type  defect name given by the dataset
    mask_path    absolute path of the pixel mask (only for anomalous images that have one)

The model must only receive the pixels. Never put a path, an id, a defect type or a label into a prompt.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from PIL import Image

KEYS = ("id", "dataset", "category", "path", "label", "defect_type")


def read_manifest(path: str | Path) -> list[dict]:
    """Rows of a manifest in file order. Malformed rows and repeated ids raise ValueError."""
    rows, seen = [], set()
    with Path(path).open(encoding="utf-8") as stream:
        for number, line in enumerate(stream, 1):
            if not line.strip():
                continue
            try:
                row = json.loads(line)
                if not isinstance(row, dict) or not set(KEYS) <= row.keys():
                    raise ValueError(f"a row needs the keys {', '.join(KEYS)}")
                for key in ("id", "dataset", "category", "path", "defect_type", *(["mask_path"] if "mask_path" in row else [])):
                    if not isinstance(row[key], str) or not row[key]:
                        raise ValueError(f"{key} must be a nonempty string")
                if type(row["label"]) is not int or row["label"] not in (0, 1):
                    raise ValueError("label must be the integer 0 or 1")
                if not Path(row["path"]).is_absolute() or not Path(row.get("mask_path", "/")).is_absolute():
                    raise ValueError("path and mask_path must be absolute")
                if row["id"] in seen:
                    raise ValueError(f"repeated id {row['id']}")
            except (ValueError, TypeError) as error:
                raise ValueError(f"{path}:{number}: {error}") from error
            seen.add(row["id"])
            rows.append(row)
    return rows


def write_manifest(path: str | Path, rows: list[dict]) -> None:
    order = (*KEYS, "mask_path")
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    with Path(path).open("w", encoding="utf-8") as stream:
        for row in rows:
            stream.write(json.dumps({key: row[key] for key in order if key in row}) + "\n")


def load_image(row: dict) -> Image.Image:
    """RGB pixels of the image, detached from the file (no file name, no metadata)."""
    with Image.open(row["path"]) as source:
        image = source.convert("RGB")
        image.load()
    image.info.clear()
    image.filename = ""
    return image


def load_mask(row: dict, size: tuple[int, int] | None = None) -> np.ndarray:
    """Binary ground-truth mask (uint8, 1 on the defect) of shape (height, width) at the native image resolution.

    A pixel belongs to the defect if its stored value is above zero. A mask with colour channels is first converted
    to grey levels. The mask is never resized, so it must have the size of the image. An image without mask_path gets
    an all-zero mask. `size` is the (width, height) of the image. If it is omitted, it is read from the image file.
    """
    if size is None:
        with Image.open(row["path"]) as image:
            size = image.size
    shape = (size[1], size[0])
    if "mask_path" not in row:
        return np.zeros(shape, dtype=np.uint8)
    with Image.open(row["mask_path"]) as image:
        raw = np.asarray(image)
        if raw.ndim != 2:
            raw = np.asarray(image.convert("L"))
    if raw.shape != shape:
        raise ValueError(f"{row['id']}: the mask is {raw.shape[1]}x{raw.shape[0]} and the image {size[0]}x{size[1]}")
    return (raw > 0).astype(np.uint8)
