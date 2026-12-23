<div align="center">

<img src="docs/assets/img/mark.svg" width="62" alt="DecisionAD">

<h1>DecisionAD: Training-Free Anomaly Detection<br>with Consistent Answers and Visual Evidence</h1>

<b>arXiv:2611.41111</b> &nbsp;·&nbsp; Official PyTorch implementation

<b><a href="https://woojunlee.me">Woojun Lee</a> &nbsp;&nbsp; <a href="https://orcid.org/0000-0002-0496-5518">Jungi Lee</a> &nbsp;&nbsp; <a href="https://orcid.org/0000-0001-7663-3937">Pilsung Kang</a><sup>†</sup></b>

<a href="https://dsba.snu.ac.kr/"><img src="docs/assets/img/dsba-logo.svg" width="22" height="22" alt="" align="absmiddle"> <b>DSBA Lab</b></a> &nbsp;·&nbsp; Seoul National University

<sub>Department of Industrial Engineering &nbsp;·&nbsp; † Corresponding author</sub>

<b><a href="https://arxiv.org/abs/2611.41111">Paper</a></b> &nbsp;·&nbsp;
<b><a href="https://dsba-lab.github.io/DecisionAD/">Project page</a></b> &nbsp;·&nbsp;
<b><a href="#citation">Citation</a></b>

</div>

**TL;DR** DecisionAD answers yes/no questions about defects and shows which image regions support the answer.
Reversing the question changes the probability of “yes” but **leaves the defect probability and evidence map unchanged**.
No defect training data or category names are needed.

<p align="center">
  <a href="https://dsba-lab.github.io/DecisionAD/#maps"><img src="docs/assets/img/evidence-strip.webp" width="100%" alt="Original images above DecisionAD evidence maps for a zipper, candles, tubes, a metal part and a pill"></a>
  <br>
  <sub>Images (top) and DecisionAD evidence maps (bottom) from MVTec AD, VisA, MPDD, BTAD and Real-IAD.
  <a href="https://dsba-lab.github.io/DecisionAD/#maps">Compare six methods</a></sub>
</p>

## One image, two questions

For the cracked hazelnut in the [demo](https://dsba-lab.github.io/DecisionAD/#demo), the two questions give opposite answers:

| Question | P(yes) | P(defect) |
| --- | ---: | ---: |
| Is there a defect? | 98.9% | 98.9% |
| Is it defect-free? | 1.1% | 98.9% |

Once DecisionAD identifies the question’s polarity, it uses the same image score for both questions.
[Explore consistency across models](https://dsba-lab.github.io/DecisionAD/#challenges) or
[compare accuracy and speed](https://dsba-lab.github.io/DecisionAD/#results).

<details>
<summary><b>How DecisionAD computes the answer</b></summary>

DecisionAD uses one forward pass and one short backward pass through a frozen C-RADIOv4-SO400M encoder.
It combines evidence from unusual patches with the regions that influence the answer score, then pools the map
and combines it with the image-level score. [Follow the steps](https://dsba-lab.github.io/DecisionAD/#method).

![DecisionAD overview](docs/assets/img/fig/overview.webp)

</details>

## Installation

Python 3.10 or later (tested with 3.11 and 3.12) and a CUDA GPU with 12 GB of memory. Run the commands below from the
repository root.

```bash
git clone https://github.com/dsba-lab/DecisionAD.git && cd DecisionAD
pip install -r requirements.txt
```

The encoder is [C-RADIOv4-SO400M](https://huggingface.co/nvidia/C-RADIOv4-SO400M). Its code
([NVlabs/RADIO](https://github.com/NVlabs/RADIO), commit `4ffaf15`) is fetched through `torch.hub` and its weights
through the Hugging Face hub on first use, together with the SigLIP2 text encoder of its SigLIP2 head.
To use local copies, pass `--radio-code <clone of NVlabs/RADIO>` and `--checkpoint <c-radio_v4-so400m_half.pth.tar>`.

## Ask a question

```bash
python tools/ask.py part.png "Is there a defect on this part?" --save evidence.png
python tools/ask.py part.png "Is this part free of defects?"
```

```python
from PIL import Image
from decisionad.method import DecisionAD

model = DecisionAD("assets/reference_industrial.json")
p_yes, evidence = model.ask(Image.open("part.png"), "Is there a defect on this part?")
```

The question sets only the sign of the answer (`decisionad/question.py`). A question that names neither a defect nor a
quality is declined, and its polarity is then declared with the question (`--polarity`). `python tools/questions.py`
evaluates the rules on the 104 questions of the paper without a GPU.

## Reproduce the main results

1. Download the datasets and write their manifests, as described in [DATA.md](DATA.md).

   ```bash
   python tools/prepare_data.py mvtec --root /data/mvtec_ad --out manifests
   python tools/prepare_data.py fewshot --dataset mvtec --root /data/mvtec_ad --out manifests
   ```

2. Run inference and evaluation.

   ```bash
   bash scripts/reproduce.sh zero-shot            # every dataset with a manifest
   bash scripts/reproduce.sh few-shot mvtec       # k = 1, 2, 4, 8 with three reference sets each
   ```

   The script calls three tools, which can also be used directly.

   ```bash
   python tools/predict.py  --manifest manifests/mvtec.jsonl --reference assets/reference_industrial.json --out runs/mvtec
   python tools/evaluate.py --run runs/mvtec --manifest manifests/mvtec.jsonl
   python tools/fewshot.py  --manifest manifests/mvtec.jsonl --shots manifests/fewshot/mvtec.refs.json \
       --reference assets/reference_industrial.json --out runs/fewshot/mvtec
   ```

Medical datasets use `assets/reference_medical.json`, which differs only in the prompt pair.

### Expected results

Category macro averages in percent. AUC is AUROC and PRO is AUPRO at a false positive rate of at most 0.30.

Zero-shot, industrial datasets.

| | MVTec AD | VisA | MPDD | BTAD | Real-IAD | Mean |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Image AUC | 96.0 | 87.5 | 80.5 | 96.0 | 81.3 | 88.2 |
| Image AP | 97.9 | 89.2 | 83.6 | 99.1 | 79.4 | 89.8 |
| Pixel AUC | 91.6 | 95.1 | 97.0 | 96.8 | 96.7 | 95.4 |
| Pixel PRO | 90.4 | 90.5 | 90.8 | 85.6 | 92.8 | 90.0 |

Zero-shot, medical datasets. The first three have image labels only, and the other six contain only anomalous images.

| | HeadCT | BrainMRI | Br35H | | ISIC | ClinicDB | ColonDB | Kvasir | Endo | TN3K |
| --- | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Image AUC | 96.3 | 90.5 | 92.7 | Pixel AUC | 90.0 | 89.6 | 83.3 | 83.9 | 85.8 | 76.9 |
| Image AP | 95.8 | 91.0 | 89.8 | Pixel PRO | 76.2 | 81.8 | 80.5 | 54.7 | 68.0 | 54.7 |

Few-shot, mean over three reference sets (image AUC / pixel PRO).

| k | MVTec AD | VisA | MPDD | BTAD | Real-IAD | Mean |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 96.2 / 92.6 | 93.7 / 92.9 | 84.2 / 94.2 | 97.0 / 89.2 | 77.4 / 91.6 | 89.7 / 92.1 |
| 2 | 96.8 / 93.0 | 94.4 / 93.5 | 86.0 / 94.9 | 96.9 / 88.9 | 79.4 / 92.8 | 90.7 / 92.6 |
| 4 | 97.7 / 93.4 | 95.7 / 94.1 | 88.0 / 95.5 | 97.0 / 88.9 | 82.6 / 94.4 | 92.2 / 93.3 |
| 8 | 98.1 / 93.7 | 96.4 / 94.4 | 90.8 / 96.1 | 97.0 / 88.6 | 85.4 / 95.5 | 93.6 / 93.7 |

The encoder runs in bfloat16, and its GPU kernels are not deterministic. Two runs of the same command differ by about
0.01 in the map values and by a few hundredths of a point in the metrics. The numbers above were computed with the
library versions noted in `requirements.txt`. With other versions of PyTorch the encoder outputs change at the level of
bfloat16 rounding, and the metrics move by up to about 0.1 points. F1-max on a small dataset can move more, by 0.35
points on the 200 images of HeadCT in our test.

## How it works

| File | Content |
| --- | --- |
| `decisionad/encoder.py` | The frozen encoder in a single pass: tokens and attention of the middle layers, SAM3 patch features, the answer score from the SigLIP2 summary vector, and its gradient at one middle layer |
| `decisionad/method.py` | Self-rarity, answer attribution, standardization on natural images, affinity refinement, multi-scale window pooling, and P(yes). Reference rarity for the few-shot setting |
| `decisionad/prompts.py` | The fixed prompt pair, without product names |
| `decisionad/question.py` | The rules that read the polarity of a question |
| `decisionad/metrics.py` | Image and pixel metrics, exact and at the native mask resolution |
| `decisionad/data.py`, `tools/prepare_data.py` | Manifests of the evaluation data |
| `tools/calibrate.py` | The natural-image reference. `assets/reference_*.json` are its outputs on 480 COCO photos |

The natural-image reference fixes the units in which different kinds of evidence are added. It holds the mean and
standard deviation of each quantity over unlabeled natural images. It is computed once and used unchanged for every
dataset, so no statistic comes from the target data. To recompute it,

```bash
python tools/prepare_data.py coco --root /data/coco --out manifests
python tools/calibrate.py --manifest manifests/coco.jsonl --domain industrial --out reference_industrial.json
```

and pass the new file with `--reference`.

The attention statistic is compiled with `torch.compile`, which needs a C compiler. Without one the plain function is
used, with the same values up to rounding and about 30% more time per image. `DECISIONAD_COMPILE=0` turns it off.

## Citation

```bibtex
@article{lee2026decisionad,
  title   = {DecisionAD: Training-Free Anomaly Detection with Consistent Answers and Visual Evidence},
  author  = {Lee, Woojun and Lee, Jungi and Kang, Pilsung},
  journal = {arXiv preprint arXiv:2611.41111},
  year    = {2026}
}
```

## License and acknowledgments

The code in this repository is released under the [MIT License](LICENSE). The C-RADIOv4 weights and the RADIO code
have their own licenses from NVIDIA. This repository does not include the weights or full datasets. The example
images in this README and on the project page come from the named test sets and remain under their original licenses.

DecisionAD builds on [RADIO](https://github.com/NVlabs/RADIO), [SigLIP 2](https://arxiv.org/abs/2502.14786) and
[SAM 3](https://arxiv.org/abs/2511.16719). The dataset layouts follow
[AnomalyCLIP](https://github.com/zqhang/AnomalyCLIP) and [AdaCLIP](https://github.com/caoyunkang/AdaCLIP).
