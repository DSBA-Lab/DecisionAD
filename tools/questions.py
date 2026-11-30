"""Evaluate the polarity rules on the 104 whole-image questions of the paper (assets/questions.json).

    python tools/questions.py            # questions read correctly / declined / misread, per type
    python tools/questions.py --list     # also print the declined and misread questions

Needs no GPU. The prompt pair is fixed, so a question read correctly receives the image AUROC of the presence question
and a misread question the inverted value.
"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from decisionad.question import polarity


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--list", action="store_true")
    a = p.parse_args()
    data = json.loads((Path(__file__).resolve().parents[1] / "assets" / "questions.json").read_text())
    counts, other = {t: [0, 0, 0] for t in data["types"]}, []
    for q in data["questions"]:
        read, intended = polarity(q["question"]), +1 if q["polarity"] == "presence" else -1
        outcome = 0 if read == intended else 1 if read is None else 2
        counts[q["type"]][outcome] += 1
        if outcome:
            other.append((("declined", "misread")[outcome - 1], q["question"]))
    print(f"{'type':<30}{'questions':>10}   read / declined / misread")
    for t, c in [*counts.items(), ("All", [sum(c[i] for c in counts.values()) for i in range(3)])]:
        print(f"{t:<30}{sum(c):>10}   {c[0]} / {c[1]} / {c[2]}")
    if a.list:
        print("\n" + "\n".join(f"{kind:<9}{text}" for kind, text in sorted(other)))


if __name__ == "__main__":
    main()
