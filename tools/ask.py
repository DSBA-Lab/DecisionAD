"""Ask a yes/no question about one image.

    python tools/ask.py part.png "Is there a defect on this part?"
    python tools/ask.py part.png "Is this part free of defects?" --save evidence.png

Prints P(yes) and, with --save, writes the evidence map over the image. The question sets only the sign of the answer,
so a presence question and an absence question about the same image receive probabilities that sum to one.
A question without a defect or quality cue is declined unless its polarity is declared with --polarity.
"""
import argparse
import sys
from pathlib import Path

import numpy as np
import torch
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from decisionad.method import DecisionAD
from decisionad.question import polarity

REFERENCES = Path(__file__).resolve().parents[1] / "assets"


def overlay(image, evidence, low=0.5, high=4.0):
    """Paint the bilinearly upsampled map over the image, from transparent (ordinary) through yellow to red (rare).
    The map is in standard deviations of natural images."""
    m = torch.nn.functional.interpolate(evidence[None, None], size=image.size[::-1], mode="bilinear", align_corners=False)
    a = ((m[0, 0] - low) / (high - low)).clamp(0, 1).numpy()[..., None]
    heat = np.concatenate([np.full_like(a, 255.0), 255 * (1 - a), np.zeros_like(a)], -1)
    return Image.fromarray(((1 - 0.75 * a) * np.asarray(image, dtype=np.float32) + 0.75 * a * heat).astype(np.uint8))


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("image")
    p.add_argument("question")
    p.add_argument("--domain", choices=("industrial", "medical"), default="industrial")
    p.add_argument("--polarity", choices=("presence", "absence"), help="declare the polarity of the question")
    p.add_argument("--save", help="write the evidence map over the image to this file")
    p.add_argument("--radio-code")
    p.add_argument("--checkpoint")
    a = p.parse_args()
    declared = {"presence": +1, "absence": -1, None: None}[a.polarity]
    if declared is None and polarity(a.question) is None:
        raise SystemExit("declined: the question names neither a defect nor a quality; add --polarity presence|absence")
    model = DecisionAD(REFERENCES / f"reference_{a.domain}.json", radio_code=a.radio_code, checkpoint=a.checkpoint)
    image = Image.open(a.image).convert("RGB")
    p_yes, evidence = model.ask(image, a.question, declared)
    kind = "presence" if (declared or polarity(a.question)) > 0 else "absence"
    print(f"{a.question}\n  read as {'a' if kind == 'presence' else 'an'} {kind} question, P(yes) = {p_yes:.3f}")
    if a.save:
        overlay(image, evidence).save(a.save)


if __name__ == "__main__":
    main()
