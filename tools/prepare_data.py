"""Write the manifests of the evaluation data (see DATA.md for the sources and the expected folders).

    python tools/prepare_data.py mvtec --root /data/mvtec_ad --out manifests       # -> manifests/mvtec.jsonl
    python tools/prepare_data.py coco --root /data/coco --out manifests            # natural-image reference photos
    python tools/prepare_data.py fewshot --dataset mvtec --root /data/mvtec_ad --out manifests
                                                    # -> manifests/fewshot/mvtec.refs.jsonl and mvtec.refs.json

Test sets. Every manifest is the official test set that the paper evaluates.
    mvtec     every image under <category>/test
    visa      test rows of split_csv/1cls.csv
    mpdd, btad and the nine medical sets     test entries of meta.json (format of the AnomalyCLIP and AdaCLIP repositories)
                                             CVC-ClinicDB comes as TIFF files that Pillow cannot open. Lossless PNG
                                             copies are written once to <root>/png and listed in <root>/meta_png.json.
    realiad   test entries of realiad_jsons/<category>.json, images of the 512 px release
An anomalous image of a dataset with pixel masks is dropped if its mask is missing, empty or not of the image size.
HeadCT, BrainMRI and Br35H have image labels only. The other six medical sets have only anomalous images with masks.

Natural-image reference. `coco` lists the 480 photos of COCO val2017 named in assets/coco_reference.txt.

Few-shot references. assets/fewshot_refs/<dataset>.json names eight normal reference images per category for the seeds
0, 1 and 2, and k-shot uses the first k of them. They come from the official training images. The three image-level
medical sets have no training images, so their references are test normals, and `fewshot` also writes the test set
without them (manifests/fewshot/<dataset>.jsonl), on which every shot and seed is evaluated.
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import struct
import sys
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, UnidentifiedImageError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from decisionad.data import load_mask, write_manifest

ASSETS = Path(__file__).resolve().parents[1] / "assets"
INDUSTRIAL = ("mvtec", "visa", "mpdd", "btad", "realiad")
MEDICAL_IMAGE = ("headct", "brainmri", "br35h")                        # image labels only
MEDICAL_PIXEL = ("isic", "clinicdb", "colondb", "kvasir", "endo", "tn3k")   # anomalous images with masks only
FEWSHOT = INDUSTRIAL + MEDICAL_IMAGE
# test images of the paper: (images, categories)
EXPECTED = {"mvtec": (1725, 15), "visa": (2162, 12), "mpdd": (458, 6), "btad": (730, 3), "realiad": (114551, 30),
            "headct": (200, 1), "brainmri": (253, 1), "br35h": (3000, 1), "isic": (379, 1), "clinicdb": (612, 1),
            "colondb": (380, 1), "kvasir": (1000, 1), "endo": (200, 1), "tn3k": (614, 1), "coco": (480, 12)}


def row(name, identifier, category, path, label, defect_type, mask=None):
    out = {"id": identifier, "dataset": name, "category": category, "path": str(path), "label": int(label),
           "defect_type": defect_type}
    if mask is not None:
        out["mask_path"] = str(mask)
    return out


def mvtec(root):
    for category in sorted(d.name for d in root.iterdir() if (d / "test").is_dir()):
        for folder in sorted(p for p in (root / category / "test").iterdir() if p.is_dir()):
            for image in sorted(folder.iterdir()):
                good = folder.name == "good"
                mask = None if good else root / category / "ground_truth" / folder.name / f"{image.stem}_mask.png"
                yield row("mvtec", f"mvtec_ad/{image.relative_to(root).as_posix()}", category, image, not good, folder.name, mask)


def visa(root):
    text = (root / "split_csv" / "1cls.csv").read_bytes().decode("utf-8-sig")
    for line in csv.DictReader(io.StringIO(text, newline="")):
        if line["split"] == "test":
            label = line["label"] == "anomaly"
            yield row("visa", f"visa/{line['image']}", line["object"], root / line["image"], label, line["label"],
                      root / line["mask"] if label and line["mask"] else None)


def tiff_samples(path):
    """Samples of an uncompressed 8-bit TIFF as (height, width, channels), read from its strips. The CVC-ClinicDB images
    declare their three colour samples as grey levels, which Pillow rejects."""
    data = Path(path).read_bytes()
    order = {b"II": "<", b"MM": ">"}[data[:2]]
    (ifd,) = struct.unpack_from(order + "I", data, 4)
    tags = {}
    for k in range(struct.unpack_from(order + "H", data, ifd)[0]):
        entry = ifd + 2 + 12 * k
        tag, kind, count = struct.unpack_from(order + "HHI", data, entry)
        if tag in (256, 257, 258, 259, 273, 277, 279):      # width, height, bits, compression, offsets, channels, lengths
            code, size = {1: ("B", 1), 3: ("H", 2), 4: ("I", 4)}[kind]
            start = entry + 8 if count * size <= 4 else struct.unpack_from(order + "I", data, entry + 8)[0]
            tags[tag] = struct.unpack_from(f"{order}{count}{code}", data, start)
    if tags[259] != (1,) or set(tags[258]) != {8}:
        raise ValueError(f"{path}: only uncompressed 8-bit TIFF files are supported")
    samples = b"".join(data[offset:offset + length] for offset, length in zip(tags[273], tags[279]))
    return np.frombuffer(samples, dtype=np.uint8).reshape(tags[257][0], tags[256][0], tags.get(277, (1,))[0])


def png_copies(root):
    """Write PNG copies of the TIFF images and masks listed in meta.json to <root>/png, and meta_png.json for them."""
    listing = json.loads((root / "meta.json").read_text())
    for entry in (e for entries in listing["test"].values() for e in entries):
        for key in ("img_path", "mask_path"):
            if entry[key]:
                copy = Path("png") / Path(entry[key]).with_suffix(".png")
                (root / copy).parent.mkdir(parents=True, exist_ok=True)
                try:
                    with Image.open(root / entry[key]) as image:
                        image.save(root / copy)
                except UnidentifiedImageError:
                    Image.fromarray(tiff_samples(root / entry[key]).squeeze()).save(root / copy)
                entry[key] = copy.as_posix()
    (root / "meta_png.json").write_text(json.dumps(listing))
    print(f"{root / 'png'}: wrote PNG copies of the TIFF files")


def meta(name, root):
    """Test entries of meta.json. The medical sets are one category each, named after the dataset."""
    if not (root / "meta_png.json").exists() and '.tif"' in (root / "meta.json").read_text():
        png_copies(root)
    file = root / ("meta_png.json" if (root / "meta_png.json").exists() else "meta.json")
    for category, entries in json.loads(file.read_text())["test"].items():
        for entry in entries:
            label = int(entry["anomaly"])
            yield row(name, f"{name}/{entry['img_path']}", category if name in INDUSTRIAL else name, root / entry["img_path"],
                      label, entry.get("specie_name") or ("defect" if label else "good"),
                      root / entry["mask_path"] if label and entry["mask_path"] else None)


def realiad(root):
    for file in sorted((root / "realiad_jsons").glob("*.json")):
        split = json.loads(file.read_text())
        folder = root / "realiad_512" / split["meta"]["prefix"]
        for entry in split["test"]:
            label = entry["anomaly_class"] != split["meta"]["normal_class"]
            mask = folder / entry["mask_path"] if label and entry.get("mask_path") else None
            image = folder / entry["image_path"]
            yield row("realiad", f"realiad/{image.relative_to(root / 'realiad_512').as_posix()}", entry["category"], image,
                      label, entry["anomaly_class"], mask)


def coco(root):
    for index, name in enumerate((ASSETS / "coco_reference.txt").read_text().split()):
        # twelve groups of forty photos, in the order in which the reference statistics were computed
        yield row("coco", f"coco/val2017/{name}", f"generic{index // 40:02d}", root / "val2017" / name, 0, "good")


def mask_problem(item):
    """Why an anomalous image cannot be evaluated at the pixel level, or None."""
    if not item["label"]:
        return None
    if "mask_path" not in item or not Path(item["mask_path"]).is_file():
        return "anomalous image without a mask"
    try:
        return None if load_mask(item).any() else "empty mask"
    except ValueError:
        return "mask not of the image size"


def test_set(name, root):
    """Rows of the test set in manifest order, and the number of dropped images by reason."""
    source = {"mvtec": mvtec, "visa": visa, "realiad": realiad, "coco": coco}.get(name)
    rows = list(source(root) if source else meta(name, root))
    dropped = Counter()
    if name in INDUSTRIAL + MEDICAL_PIXEL:
        with ThreadPoolExecutor(32) as pool:
            problems = list(pool.map(mask_problem, rows))
        dropped = Counter(p for p in problems if p)
        rows = [r for r, p in zip(rows, problems) if not p]
    if not rows:
        raise SystemExit(f"{name}: no test image found under {root}. Check the folder layout against DATA.md.")
    if name != "coco":                                         # the reference photos keep the order of the list
        rows.sort(key=lambda r: (r["category"], r["id"]))
    missing = [r["path"] for r in rows if not Path(r["path"]).is_file()]
    if missing:
        raise SystemExit(f"{name}: {len(missing)} images are missing under {root}, e.g. {missing[0]}")
    return rows, dropped


def references(name, root):
    """Reference rows (one per distinct image, sorted by id) and {seed: {category: [ids]}}."""
    refs = json.loads((ASSETS / "fewshot_refs" / f"{name}.json").read_text())
    category = {i: c for seed in refs.values() for c, ids in seed.items() for i in ids}
    rows = [row(name, i, category[i], root / i.split("/", 1)[1], 0, "good") for i in sorted(category)]
    missing = [r["path"] for r in rows if not Path(r["path"]).is_file()]
    if missing:
        raise SystemExit(f"{name}: {len(missing)} reference images are missing under {root}, e.g. {missing[0]}")
    return rows, refs


def report(name, rows, dropped, path):
    labels = Counter(r["label"] for r in rows)
    found = (len(rows), len({r["category"] for r in rows}))
    print(f"{path}: {found[0]} images ({labels[0]} normal, {labels[1]} anomalous), {found[1]} categories"
          + "".join(f", dropped {n} ({reason})" for reason, n in sorted(dropped.items())))
    if name in EXPECTED and found != EXPECTED[name]:
        print(f"WARNING: the paper uses {EXPECTED[name][0]} images in {EXPECTED[name][1]} categories for {name}. "
              "Check the dataset version and the folder layout against DATA.md.", file=sys.stderr)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("target", choices=(*EXPECTED, "fewshot"), help="dataset, or fewshot for the reference lists")
    parser.add_argument("--dataset", choices=FEWSHOT, help="dataset of the few-shot references (with fewshot)")
    parser.add_argument("--root", type=Path, required=True, help="folder of the dataset")
    parser.add_argument("--out", type=Path, default=Path("manifests"))
    args = parser.parse_args()
    root = args.root.expanduser().absolute()
    if args.target != "fewshot":
        rows, dropped = test_set(args.target, root)
        write_manifest(args.out / f"{args.target}.jsonl", rows)
        report(args.target, rows, dropped, args.out / f"{args.target}.jsonl")
        return
    if not args.dataset:
        parser.error("fewshot needs --dataset")
    name, out = args.dataset, args.out / "fewshot"
    rows, refs = references(name, root)
    write_manifest(out / f"{name}.refs.jsonl", rows)
    (out / f"{name}.refs.json").write_text(json.dumps(refs, indent=1) + "\n")
    print(f"{out / f'{name}.refs.jsonl'}: {len(rows)} reference images, {len(refs['0'])} categories, seeds {', '.join(refs)}")
    if name in MEDICAL_IMAGE:                                  # the references are test normals: evaluate on the rest
        used = {r["id"] for r in rows}
        test, dropped = test_set(name, root)
        rest = [r for r in test if r["id"] not in used]
        write_manifest(out / f"{name}.jsonl", rest)
        report("", rest, dropped, out / f"{name}.jsonl")


if __name__ == "__main__":
    main()
