"""Evaluate a run: image and pixel metrics per category and their category macro average.

    python tools/evaluate.py --run RUN_DIR --manifest MANIFEST.jsonl

RUN_DIR holds predictions.jsonl (one row per image: id, category, label, score, map) and the patch-grid maps it names.
Writes RUN_DIR/metrics.json (fractions in [0, 1]) and prints the same numbers in percent. The image metrics use the image
score P(yes). The pixel metrics use the map at the native resolution of the ground-truth masks. They are skipped if the
dataset has no masks or with --image-only. A metric that is undefined for a category (a single class) is left out of the
macro average and printed as "-". The definitions are in decisionad/metrics.py.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
import torch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from decisionad.data import load_mask, read_manifest
from decisionad.metrics import image_metrics, macro, native_scores, pixel_metrics

IMAGE, PIXEL = ("auroc", "ap", "f1_max"), ("auroc", "ap", "f1_max", "aupro")
HEADER = ("I-AUROC", "I-AP", "I-F1max", "P-AUROC", "P-AP", "P-F1max", "AUPRO")


def read_run(run, manifest):
    """Predictions grouped by category, each paired with its manifest row."""
    rows = {row["id"]: row for row in read_manifest(manifest)}
    predictions = [json.loads(line) for line in (run / "predictions.jsonl").open() if line.strip()]
    if len(predictions) != len(rows) or {p["id"] for p in predictions} != set(rows):
        raise ValueError("predictions.jsonl and the manifest must contain the same images")
    groups = {}
    for p in predictions:
        row = rows[p["id"]]
        if p["category"] != row["category"] or p["label"] != row["label"]:
            raise ValueError(f"{p['id']}: category or label differs from the manifest")
        groups.setdefault(p["category"], []).append((p, row))
    return dict(sorted(groups.items()))


def pixel_sample(run, prediction, row):
    def load():
        mask = np.asarray(load_mask(row)) > 0
        if bool(mask.any()) != bool(row["label"]):
            raise ValueError(f"{row['id']}: the ground-truth mask must be nonempty exactly for anomalous images")
        return native_scores(np.load(run / prediction["map"], allow_pickle=False), mask.shape), mask
    return load


def table(image, pixel):
    cell = lambda value: f"{'-' if value is None else format(100 * value, '.1f'):>8}"
    line = lambda name, i, p: f"{name:<20}" + "".join(cell(i.get(k)) for k in IMAGE) + "".join(cell(p.get(k)) for k in PIXEL)
    pixels = pixel["per_category"] if pixel else {}
    lines = [f"{'category':<20}" + "".join(f"{h:>8}" for h in HEADER)]
    lines += [line(c, image["per_category"][c], pixels.get(c, {})) for c in image["per_category"]]
    lines.append(line(f"mean ({len(image['per_category'])})", image["macro"], pixel["macro"] if pixel else {}))
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--run", type=Path, required=True, help="run directory with predictions.jsonl and maps/")
    parser.add_argument("--manifest", type=Path, required=True, help="manifest of the evaluated dataset")
    parser.add_argument("--device", default="cuda:0" if torch.cuda.is_available() else "cpu")
    parser.add_argument("--image-only", action="store_true", help="skip the pixel metrics")
    parser.add_argument("--max-gpu-gib", type=float, default=8, help="memory budget of the pixel histogram")
    parser.add_argument("--max-cache-gib", type=float, default=8, help="host memory budget between the two passes")
    args = parser.parse_args()

    groups = read_run(args.run, args.manifest)
    per_category = {}
    for category, items in groups.items():
        labels = [p["label"] for p, _ in items]
        per_category[category] = {**image_metrics(labels, [p["score"] for p, _ in items]),
                                  "num_images": len(items), "num_anomalous": int(sum(labels))}
    image = {"per_category": per_category, "macro": macro(per_category, IMAGE)}

    pixel = None
    if not args.image_only and any(row.get("mask_path") for items in groups.values() for _, row in items):
        per_category = {}
        for category, items in groups.items():
            per_category[category] = pixel_metrics(
                [pixel_sample(args.run, p, row) for p, row in items], device=args.device,
                max_gpu_bytes=int(args.max_gpu_gib * 1024**3), max_cache_bytes=int(args.max_cache_gib * 1024**3))
            print(f"pixel metrics: {category} ({len(items)} images)", file=sys.stderr, flush=True)
        pixel = {"per_category": per_category, "macro": macro(per_category, PIXEL)}

    report = {"manifest": str(args.manifest), "num_images": sum(len(items) for items in groups.values()),
              "unit": "fraction in [0, 1]; macro = unweighted mean over the categories in which the metric is defined",
              "image": image, "pixel": pixel}
    (args.run / "metrics.json").write_text(json.dumps(report, indent=1, allow_nan=False) + "\n")
    print(table(image, pixel))


if __name__ == "__main__":
    main()
