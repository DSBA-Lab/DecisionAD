"""Few-shot inference: k normal reference images per category replace self-rarity by reference rarity.

    python tools/fewshot.py --manifest manifests/mvtec.jsonl --shots manifests/fewshot/mvtec.refs.json \
        --reference assets/reference_industrial.json --out runs/fewshot/mvtec

Writes one run per shot count and seed, runs/fewshot/mvtec/k<k>_seed<seed>, each evaluated with tools/evaluate.py.
The shots file names eight reference images per category and seed, and k-shot uses the first k. Every test image is
encoded once and shared by all shot counts and seeds.
"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from decisionad.data import load_image, read_manifest
from decisionad.method import SHOTS, DecisionAD, nearest_reference
from decisionad.runs import Run, batches


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--manifest", required=True)
    p.add_argument("--shots", required=True, help="<dataset>.refs.json; the reference images are in <dataset>.refs.jsonl")
    p.add_argument("--reference", required=True, help="natural-image reference statistics (JSON)")
    p.add_argument("--out", required=True)
    p.add_argument("--k", type=int, nargs="+", default=list(SHOTS), choices=SHOTS)
    p.add_argument("--seeds", nargs="+", default=["0", "1", "2"])
    p.add_argument("--batch-size", type=int, default=4)
    p.add_argument("--radio-code")
    p.add_argument("--checkpoint")
    a = p.parse_args()
    rows = read_manifest(a.manifest)
    chosen = json.loads(Path(a.shots).read_text())
    shot_rows = {r["id"]: r for r in read_manifest(Path(a.shots).with_suffix(".jsonl"))}
    model = DecisionAD(a.reference, radio_code=a.radio_code, checkpoint=a.checkpoint)
    runs = {(k, seed): Run(Path(a.out) / f"k{k}_seed{seed}", manifest=str(a.manifest), reference=str(a.reference),
                           setting="few-shot", k=k, seed=seed) for k in a.k for seed in a.seeds}
    for category in sorted({r["category"] for r in rows}):
        shots = {seed: model.shots([load_image(shot_rows[i]) for i in chosen[seed][category]]) for seed in a.seeds}
        for chunk, images in batches([r for r in rows if r["category"] == category], a.batch_size):
            out = model.encoder(images)
            for seed in a.seeds:
                nearest = nearest_reference(out["tokens"], shots[seed].tokens)
                for k in a.k:
                    runs[k, seed].add(chunk, model.few_shot(out, shots[seed], k, nearest))
        print("category", category, flush=True)
    for run in runs.values():
        run.close()


if __name__ == "__main__":
    main()
