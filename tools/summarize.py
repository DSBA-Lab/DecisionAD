"""Print the category-macro metrics of evaluated runs in percent.

    python tools/summarize.py runs/mvtec runs/visa
    python tools/summarize.py runs/fewshot/mvtec          # k<k>_seed<seed> runs: mean and standard deviation over seeds
"""
import json
import re
import statistics
import sys
from pathlib import Path

COLUMNS = (("image", "auroc", "I-AUROC"), ("image", "ap", "I-AP"), ("image", "f1_max", "I-F1max"),
           ("pixel", "auroc", "P-AUROC"), ("pixel", "ap", "P-AP"), ("pixel", "f1_max", "P-F1max"), ("pixel", "aupro", "AUPRO"))


def macro(run):
    m = json.loads((run / "metrics.json").read_text())
    return [(m[part] or {}).get("macro", {}).get(key) if m.get(part) else None for part, key, _ in COLUMNS]


def main():
    lines = []
    for arg in sys.argv[1:]:
        root = Path(arg)
        if (root / "metrics.json").is_file():
            lines.append((arg, ["-" if v is None else f"{100 * v:.1f}" for v in macro(root)]))
            continue
        shots = {}
        for run in sorted(root.glob("k*_seed*")):
            if (run / "metrics.json").is_file():
                shots.setdefault(int(re.match(r"k(\d+)_seed", run.name).group(1)), []).append(macro(run))
        for k, seeds in sorted(shots.items()):
            cells = []
            for values in zip(*seeds):
                values = [100 * v for v in values if v is not None]
                spread = statistics.stdev(values) if len(values) > 1 else 0.0
                cells.append(f"{statistics.mean(values):.1f}±{spread:.1f}" if values else "-")
            lines.append((f"{arg} k={k} ({len(seeds)} seeds)", cells))
    width = max([len(name) for name, _ in lines] + [3]) + 2
    print(f"{'run':<{width}}" + "".join(f"{name:>11}" for _, _, name in COLUMNS))
    for name, cells in lines:
        print(f"{name:<{width}}" + "".join(f"{c:>11}" for c in cells))


if __name__ == "__main__":
    main()
