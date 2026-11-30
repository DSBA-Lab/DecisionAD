"""Compute the natural-image reference: the mean and standard deviation of every quantity the method standardizes.

    python tools/calibrate.py --manifest manifests/coco.jsonl --domain industrial --out reference_industrial.json

The reference images carry no labels. They need neither be normal nor come from the target domain, and the statistics
are used unchanged for every dataset. assets/reference_industrial.json and assets/reference_medical.json are the
outputs of this tool on the 480 COCO photos of assets/coco_reference.txt, so running it is only needed to check them or
to use other reference images. The two domains differ in the prompt pair.

Statistics of a map are taken over all patches of all images, statistics of an image-level quantity over the images.
The few-shot statistics come from a ring in which photo i takes the photos i+1 .. i+k as its references.
"""
import argparse
import json
import math
import sys
from pathlib import Path

import torch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from decisionad.data import read_manifest
from decisionad.encoder import ATTRIBUTION_LAYER, LAYERS, SIZE, Encoder
from decisionad.method import SHOTS, WINDOWS, affinity, nearest_reference, rarity_statistics, refine, window_maxima
from decisionad.runs import batches


def moments(x):
    """[mean, standard deviation] over all entries."""
    x = x.double()
    return [float(x.mean()), float(x.std(unbiased=False))]


def standardize(x, stat):
    return (x - stat[0]) / stat[1]


def window_reference(Z, neighbors, device, batch_size=16):
    """Mean and standard deviation over the images of the window maxima of the refined maps Z (n, N)."""
    maxima = []
    for i in range(0, len(Z), batch_size):
        beta, index = (torch.stack(t).to(device) for t in zip(*neighbors[i:i + batch_size]))
        maxima.append(window_maxima(refine(Z[i:i + batch_size].to(device), beta, index)).double().cpu())
    maxima = torch.cat(maxima)
    return {"mean": maxima.mean(0).tolist(), "std": maxima.std(0, unbiased=False).tolist()}


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--manifest", required=True, help="manifest of the natural reference images")
    p.add_argument("--domain", choices=("industrial", "medical"), default="industrial")
    p.add_argument("--out", required=True)
    p.add_argument("--batch-size", type=int, default=4)
    p.add_argument("--radio-code")
    p.add_argument("--checkpoint")
    a = p.parse_args()
    rows = read_manifest(a.manifest)
    n, kmax = len(rows), max(SHOTS)
    if n <= kmax:
        raise SystemExit(f"the reference needs more than {kmax} images")
    encoder = Encoder(domain=a.domain, radio_code=a.radio_code, checkpoint=a.checkpoint)

    stats, A, s, neighbors = [], [], [], []
    tokens, ring = {}, {k: [None] * n for k in SHOTS}     # tokens of the photos a ring still needs; reference rarity

    def close_ring(i):
        """Reference rarity of photo i, once the photos i+1 .. i+kmax (cyclic) are encoded."""
        nearest = nearest_reference(tokens[i][None], torch.stack([tokens[(i + d) % n] for d in range(1, kmax + 1)]))
        for k in SHOTS:
            ring[k][i] = (1 - nearest[:, :, :k].float().amax(2)).mean(1)[0].cpu()
        if i >= kmax:                                     # the first photos close the ring of the last ones
            del tokens[i]

    encoded = 0
    for chunk, images in batches(rows, a.batch_size):
        out = encoder(images)
        stats.append(rarity_statistics(out, encoder.near).cpu()); A.append(out["A"].cpu()); s.append(out["s"].cpu())
        neighbors += [(beta.cpu(), index.cpu()) for beta, index in zip(*affinity(out["f"]))]
        for t in out["tokens"].to(torch.bfloat16):
            tokens[encoded] = t
            if encoded >= kmax:
                close_ring(encoded - kmax)
            encoded += 1
    for i in range(n - kmax, n):
        close_ring(i)

    stats, A, s = torch.cat(stats), torch.cat(A), torch.cat(s)
    ref = {"domain": a.domain, "encoder": "C-RADIOv4-SO400M", "size": SIZE, "layers": list(LAYERS),
           "attribution_layer": ATTRIBUTION_LAYER, "images": n,
           "rarity_statistics": [moments(stats[:, m]) for m in range(stats.shape[1])]}
    mu, sd = torch.tensor(ref["rarity_statistics"]).T[:, None, :, None]
    R = ((stats - mu) / sd).mean(1)
    ref.update(R=moments(R), A=moments(A), s=moments(s))
    z_A = standardize(A, ref["A"])
    zero_shot = (standardize(R, ref["R"]) + z_A) / math.sqrt(2)
    ref["window"] = {"sizes": list(WINDOWS), **window_reference(zero_shot, neighbors, encoder.device)}
    ref["few_shot"] = {}
    for k in SHOTS:
        rarity = torch.stack(ring[k])
        stat = moments(rarity)
        few_shot = (standardize(rarity, stat) + z_A) / math.sqrt(2)
        ref["few_shot"][str(k)] = {"rarity": stat, "window": window_reference(few_shot, neighbors, encoder.device)}
    Path(a.out).write_text(json.dumps(ref, indent=1) + "\n")
    print(f"{n} images -> {a.out}")


if __name__ == "__main__":
    main()
