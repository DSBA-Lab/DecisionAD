# Data

The datasets are not redistributed here. Download each one from its source, keep its folder layout, and write a manifest
with `tools/prepare_data.py`. A manifest is a JSONL file that lists the test images, their labels and their masks
(`decisionad/data.py`). Every other tool reads the data through manifests.

```bash
python tools/prepare_data.py mvtec --root /data/mvtec_ad --out manifests      # -> manifests/mvtec.jsonl
python tools/prepare_data.py coco  --root /data/coco     --out manifests      # natural-image reference
python tools/prepare_data.py fewshot --dataset mvtec --root /data/mvtec_ad --out manifests   # few-shot references
```

The tool prints the number of images and categories and warns if they differ from the numbers below.

## Test sets

| Name | Dataset | Categories | Test images (normal / anomalous) | Metrics | `--root` contains |
| --- | --- | ---: | --- | --- | --- |
| `mvtec` | MVTec AD | 15 | 1,725 (467 / 1,258) | image, pixel | `<category>/test`, `<category>/ground_truth` |
| `visa` | VisA, 1-class split | 12 | 2,162 (962 / 1,200) | image, pixel | `split_csv/1cls.csv`, `<category>/Data` |
| `mpdd` | MPDD | 6 | 458 (176 / 282) | image, pixel | `meta.json`, `<category>/test`, `<category>/ground_truth` |
| `btad` | BTAD | 3 | 730 (451 / 279) | image, pixel | `meta.json`, `01`, `02`, `03` |
| `realiad` | Real-IAD, 512 px | 30 | 114,551 (63,256 / 51,295) | image, pixel | `realiad_jsons/<category>.json`, `realiad_512/<category>` |
| `headct` | HeadCT | 1 | 200 (100 / 100) | image | `meta.json`, `headct/test` |
| `brainmri` | BrainMRI | 1 | 253 (98 / 155) | image | `meta.json`, `brain_mri/test` |
| `br35h` | Br35H | 1 | 3,000 (1,500 / 1,500) | image | `meta.json`, `br35h/test` |
| `isic` | ISIC | 1 | 379 (0 / 379) | pixel | `meta.json`, `isic/test`, `isic/ground_truth` |
| `clinicdb` | CVC-ClinicDB | 1 | 612 (0 / 612) | pixel | `meta.json`, `ClinicDB/test`, `ClinicDB/ground_truth` |
| `colondb` | CVC-ColonDB | 1 | 380 (0 / 380) | pixel | `meta.json`, `ColonDB/test`, `ColonDB/ground_truth` |
| `kvasir` | Kvasir | 1 | 1,000 (0 / 1,000) | pixel | `meta.json`, `images`, `masks` |
| `endo` | Endo | 1 | 200 (0 / 200) | pixel | `meta.json`, `images`, `masks` |
| `tn3k` | TN3K | 1 | 614 (0 / 614) | pixel | `meta.json`, `tn3k/test`, `tn3k/ground_truth` |
| `coco` | COCO val2017 | - | 480 photos | reference | `val2017/*.jpg` |

- **MVTec AD** and **VisA** are read in their official layout. VisA uses the test rows of `split_csv/1cls.csv`.
- **MPDD**, **BTAD** and the nine medical datasets are read from the `test` entries of a `meta.json` file in the processed
  format of the AnomalyCLIP and AdaCLIP repositories. Each entry has `img_path`, `mask_path`, `cls_name`, `specie_name`
  and `anomaly`, with paths relative to `--root`. Both repositories describe how to obtain or generate this file.
- **Real-IAD** is read from the `test` entries of the official split files `realiad_jsons/<category>.json`. The images
  are those of the 512 px release.
- **COCO** provides the natural-image reference. `assets/coco_reference.txt` names the 480 photos of val2017.

Rules that the tool applies.

- An anomalous image of a dataset with pixel masks is dropped if its mask is missing, empty or not of the image size.
  This removes 11 images of BTAD and 34 images of Real-IAD, whose masks are empty. No other dataset loses an image.
- A mask pixel belongs to the defect if its value is above zero. Masks are kept at the native image size.
  The colour masks of Kvasir and Endo are converted to grey levels first.
- The CVC-ClinicDB images are TIFF files that Pillow cannot open. On the first run the tool writes lossless PNG copies
  of the images and masks to `<root>/png` and lists them in `<root>/meta_png.json`. `--root` must be writable for that.
- The medical datasets are one category each. HeadCT, BrainMRI and Br35H have image labels only, so only image metrics
  are reported. The other six contain only anomalous images, so only pixel metrics are reported.

## Few-shot references

`assets/fewshot_refs/<name>.json` fixes the normal reference images, eight per category for each of the seeds 0, 1 and 2.
The k-shot setting uses the first k of them. `fewshot` writes two files to `manifests/fewshot/`.

| File | Content |
| --- | --- |
| `<name>.refs.jsonl` | manifest of the reference images |
| `<name>.refs.json` | seed, then category, then the ordered ids of the eight references |

| Name | References from | Distinct reference images |
| --- | --- | ---: |
| `mvtec`, `mpdd` | `<category>/train/good` | 351, 138 |
| `btad` | `<category>/train/ok` | 72 |
| `visa` | normal training rows of `split_csv/1cls.csv` | 287 |
| `realiad` | normal training entries of `realiad_jsons` | 717 |
| `headct`, `brainmri`, `br35h` | normal test images | 22, 23, 24 |

HeadCT, BrainMRI and Br35H have no training images. Their references are test normals, and `fewshot` also writes
`manifests/fewshot/<name>.jsonl`, the test set without the references of any seed (178, 230 and 2,976 images).
Every shot and seed is evaluated on this set. The six pixel-level medical datasets contain no normal image and have no
few-shot setting.

## Sources

| Dataset | Source |
| --- | --- |
| MVTec AD | https://www.mvtec.com/company/research/datasets/mvtec-ad |
| VisA | https://github.com/amazon-science/spot-diff |
| MPDD | https://github.com/stepanje/MPDD |
| BTAD | http://avires.dimi.uniud.it/papers/btad/btad.zip |
| Real-IAD | https://realiad4ad.github.io/Real-IAD/ (access request on Hugging Face, `Real-IAD/Real-IAD`) |
| Br35H | https://www.kaggle.com/datasets/ahmedhamada0/brain-tumor-detection |
| BrainMRI | https://www.kaggle.com/datasets/navoneel/brain-mri-images-for-brain-tumor-detection |
| HeadCT, ISIC, CVC-ClinicDB, CVC-ColonDB, Kvasir, Endo, TN3K | links in the AnomalyCLIP repository |
| Processed versions with `meta.json` | https://github.com/zqhang/AnomalyCLIP (`generate_dataset_json`), https://github.com/caoyunkang/AdaCLIP (processed downloads) |
| COCO val2017 | https://cocodataset.org |

## Licenses

Each dataset keeps the license of its source. MVTec AD is released under CC BY-NC-SA 4.0 and VisA under CC BY 4.0.
Check the terms of the other datasets at their sources before use. The id lists under `assets/` contain file names only.
