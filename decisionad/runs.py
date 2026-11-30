"""Reading images in batches and writing a run directory.

A run directory holds predictions.jsonl (one line per image: id, category, label, score = P(yes) for the presence
question, u, s, map) and maps/<sha256 of the id>.npy, the evidence map on the patch grid as float32.
"""
from __future__ import annotations

import hashlib
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

from .data import load_image


def batches(rows, batch_size=4):
    """Yield (rows, images) in order; the next batch is decoded while the current one is on the GPU."""
    chunks = [rows[i:i + batch_size] for i in range(0, len(rows), batch_size)]
    with ThreadPoolExecutor(max_workers=2) as pool:
        load = lambda chunk: pool.submit(lambda: [load_image(r) for r in chunk])
        pending = load(chunks[0]) if chunks else None
        for i, chunk in enumerate(chunks):
            images = pending.result()
            if i + 1 < len(chunks):
                pending = load(chunks[i + 1])
            yield chunk, images


class Run:
    def __init__(self, directory, **info):
        self.dir = Path(directory)
        (self.dir / "maps").mkdir(parents=True, exist_ok=False)
        self.stream = (self.dir / "predictions.jsonl").open("x")
        self.info, self.n = info, 0

    def add(self, rows, answer):
        for row, m, p, u, s in zip(rows, answer.map, answer.p_yes().tolist(), answer.u.tolist(), answer.s.tolist()):
            rel = f"maps/{hashlib.sha256(row['id'].encode()).hexdigest()}.npy"
            np.save(self.dir / rel, m.numpy().astype(np.float32), allow_pickle=False)
            self.stream.write(json.dumps({"id": row["id"], "category": row["category"], "label": row["label"],
                                          "score": p, "u": u, "s": s, "map": rel}) + "\n")
            self.n += 1

    def close(self, **info):
        self.stream.close()
        (self.dir / "run.json").write_text(json.dumps({**self.info, **info, "images": self.n}, indent=1) + "\n")
