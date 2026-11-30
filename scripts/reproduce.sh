#!/usr/bin/env bash
# Reproduce the main results: zero-shot on the industrial and medical datasets, and few-shot with k = 1, 2, 4, 8.
#
#   bash scripts/reproduce.sh zero-shot            # every dataset whose manifest exists in $MANIFESTS
#   bash scripts/reproduce.sh zero-shot mvtec visa # chosen datasets
#   bash scripts/reproduce.sh few-shot mvtec       # needs manifests/fewshot/<dataset>.refs.json
#
# Manifests come from tools/prepare_data.py (see DATA.md). A finished step is skipped, so the script can be restarted.
set -euo pipefail
cd "$(dirname "$0")/.."
MANIFESTS=${MANIFESTS:-manifests}
RUNS=${RUNS:-runs}
INDUSTRIAL="mvtec visa mpdd btad realiad"
MEDICAL="headct brainmri br35h isic clinicdb colondb kvasir endo tn3k"

reference() { case " $MEDICAL " in *" $1 "*) echo assets/reference_medical.json ;; *) echo assets/reference_industrial.json ;; esac; }
evaluate() { [ -f "$1/metrics.json" ] || python tools/evaluate.py --run "$1" --manifest "$2" > "$1/evaluate.log"; }

setting=${1:?zero-shot or few-shot}; shift
case $setting in
  zero-shot)
    datasets=${*:-$INDUSTRIAL $MEDICAL}; done_runs=()
    for d in $datasets; do
      [ -f "$MANIFESTS/$d.jsonl" ] || { echo "skip $d (no manifest)"; continue; }
      [ -f "$RUNS/$d/run.json" ] || { rm -rf "$RUNS/$d"; python tools/predict.py --manifest "$MANIFESTS/$d.jsonl" --reference "$(reference "$d")" --out "$RUNS/$d"; }
      evaluate "$RUNS/$d" "$MANIFESTS/$d.jsonl"; done_runs+=("$RUNS/$d")
    done
    [ ${#done_runs[@]} -eq 0 ] || python tools/summarize.py "${done_runs[@]}" ;;
  few-shot)
    datasets=${*:-mvtec visa mpdd btad realiad headct brainmri br35h}; done_runs=()
    for d in $datasets; do
      shots=$MANIFESTS/fewshot/$d.refs.json
      [ -f "$shots" ] || { echo "skip $d (no few-shot references)"; continue; }
      # the image-level medical sets are evaluated on the test set without the reference images
      test=$MANIFESTS/fewshot/$d.jsonl; [ -f "$test" ] || test=$MANIFESTS/$d.jsonl
      out=$RUNS/fewshot/$d
      [ -f "$out/k8_seed2/run.json" ] || { rm -rf "$out"; python tools/fewshot.py --manifest "$test" --shots "$shots" --reference "$(reference "$d")" --out "$out"; }
      for run in "$out"/k*_seed*; do evaluate "$run" "$test"; done
      done_runs+=("$out")
    done
    [ ${#done_runs[@]} -eq 0 ] || python tools/summarize.py "${done_runs[@]}" ;;
  *) echo "unknown setting $setting"; exit 1 ;;
esac
