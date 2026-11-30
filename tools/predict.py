"""Zero-shot inference: evidence maps and answers for every image of a manifest.

    python tools/predict.py --manifest manifests/mvtec.jsonl --reference assets/reference_industrial.json --out runs/mvtec

Use assets/reference_medical.json for medical images. Evaluate the run with tools/evaluate.py.
"""
import argparse
import sys
import time
from pathlib import Path

import torch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from decisionad.data import read_manifest
from decisionad.method import DecisionAD
from decisionad.runs import Run, batches


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--manifest", required=True)
    p.add_argument("--reference", required=True, help="natural-image reference statistics (JSON)")
    p.add_argument("--out", required=True, help="run directory (must not exist)")
    p.add_argument("--batch-size", type=int, default=4)
    p.add_argument("--radio-code", help="local clone of NVlabs/RADIO (default: $DECISIONAD_RADIO or torch.hub)")
    p.add_argument("--checkpoint", help="local C-RADIOv4-SO400M checkpoint (default: Hugging Face download)")
    a = p.parse_args()
    rows = read_manifest(a.manifest)
    model = DecisionAD(a.reference, radio_code=a.radio_code, checkpoint=a.checkpoint)
    run = Run(a.out, manifest=str(a.manifest), reference=str(a.reference), setting="zero-shot")
    started = time.perf_counter()
    for chunk, images in batches(rows, a.batch_size):
        run.add(chunk, model(images))
    torch.cuda.synchronize()
    seconds = time.perf_counter() - started
    run.close(seconds=seconds, gpu=torch.cuda.get_device_name(0))
    print(f"{len(rows)} images, {1000 * seconds / len(rows):.1f} ms per image (with loading and writing) -> {a.out}")


if __name__ == "__main__":
    main()
