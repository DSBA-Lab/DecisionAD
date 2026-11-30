"""Image-level and pixel-level anomaly detection metrics.

All metrics are computed per category and reported as fractions in [0, 1].

Image level (one score per image, higher = more anomalous)
    AUROC    probability that an anomalous image scores above a normal one, ties counted as one half.
    AP       average precision, the sum over the distinct scores of (recall step) x (precision at that score).
    F1-max   maximum F1 over the thresholds "score >= t", t ranging over the distinct scores.

Pixel level (one score per pixel)
    The stored patch-grid map is upsampled to the native resolution of the ground-truth mask (bilinear, half-pixel
    centers) and passed through a sigmoid. Ground-truth masks are never resized. All pixels of all images of a category,
    normal images included, are pooled, and every distinct float32 score is a threshold. Nothing is quantized.
    AUROC, AP, F1-max   as above, on pixels.
    AUPRO@0.30          area under the per-region-overlap curve for false positive rates up to 0.30, divided by 0.30.
                        The overlap at a threshold is the mean, over the 8-connected ground-truth regions, of the
                        fraction of the region that is detected. The false positive rate is taken over all background
                        pixels. The curve is integrated with the trapezoidal rule and cut exactly at 0.30.

The pixel metrics are exact without sorting the pixels. Scores in [0, 1] are positive float32 numbers, so their bit
patterns are ordered like the scores. A first pass counts the pixels in buckets of 4096 consecutive bit patterns. A
second pass fills, for the occupied buckets, a histogram with one bin per bit pattern (pixel count, foreground count,
sum of region weights), and the curves are integrated over the occupied bins from the highest score down. If the
histogram does not fit in the memory budget, the buckets are split into parts that are processed in descending order.
"""
from __future__ import annotations

import numpy as np
import torch
from scipy import ndimage
from torch.nn import functional as F

FPR_LIMIT = 0.30                                # integration limit of AUPRO
_SHIFT = 12                                     # a bucket holds 2**12 consecutive float32 bit patterns
_BUCKETS = (0x3F800000 >> _SHIFT) + 1           # buckets that cover the float32 numbers in [0, 1]
_CHUNK = 1 << 20                                # pixels, or bins, processed at once
_BIN_BYTES = 24                                 # int64 pixel count, int64 foreground count, float64 region weight


def image_metrics(labels, scores) -> dict:
    """AUROC, AP and F1-max of image scores. All three are None if only one class is present."""
    labels, scores = np.asarray(labels, dtype=np.int64), np.asarray(scores, dtype=np.float64)
    if not np.isfinite(scores).all():
        raise ValueError("image scores must be finite")
    positives = int(labels.sum())
    negatives = len(labels) - positives
    if not positives or not negatives:
        return {"auroc": None, "ap": None, "f1_max": None}
    values, group = np.unique(scores, return_inverse=True)
    pos = np.bincount(group, weights=labels, minlength=len(values))[::-1]          # distinct scores, descending
    neg = np.bincount(group, minlength=len(values))[::-1] - pos
    tp, fp = np.cumsum(pos), np.cumsum(neg)
    return {"auroc": float(np.sum(neg * (tp - 0.5 * pos)) / (positives * negatives)),
            "ap": float(np.sum(pos / positives * tp / (tp + fp))),
            "f1_max": float(np.max(2 * tp / (positives + tp + fp)))}


def native_scores(grid_map, shape) -> np.ndarray:
    """Upsample a float32 patch-grid map to (height, width) and apply a sigmoid. Returns float32 scores in [0, 1]."""
    grid = torch.from_numpy(np.array(grid_map, dtype=np.float32, order="C", copy=True))
    if grid.ndim != 2 or not torch.isfinite(grid).all():
        raise ValueError("an anomaly map must be a finite 2D array")
    with torch.inference_mode():
        native = F.interpolate(grid[None, None], size=tuple(shape), mode="bilinear", align_corners=False)
        return torch.sigmoid(native)[0, 0].numpy()


def region_weights(mask):
    """Flat indices of the foreground pixels, 1 / (area of their 8-connected region), and the number of regions."""
    regions, count = ndimage.label(mask, structure=np.ones((3, 3), dtype=np.uint8), output=np.int32)
    areas = np.zeros(count + 1, dtype=np.float64)
    areas[1:] = 1.0 / np.bincount(regions.ravel())[1:]
    index = np.flatnonzero(regions)
    return index, areas[regions.ravel()[index]], int(count)


class _Curves:
    """Integrates the ROC, precision-recall, F1 and per-region-overlap curves over score groups in descending order."""

    def __init__(self, total, positives, regions, device):
        self.positives, self.negatives, self.regions = positives, total - positives, regions
        zero = torch.zeros((), dtype=torch.float64, device=device)
        self.tp = torch.zeros((), dtype=torch.int64, device=device)
        self.fp = self.tp.clone()
        self.weight, self.auc, self.ap, self.area = zero.clone(), zero.clone(), zero.clone(), zero.clone()
        self.last_fpr, self.last_pro = zero.clone(), zero.clone()
        self.f1 = torch.full_like(zero, -1.0)

    def add(self, counts, foreground, weights):
        """One entry per distinct score, highest score first: pixels, foreground pixels and summed region weights."""
        background = counts - foreground
        tps = self.tp + foreground.cumsum(0)
        fps = self.fp + background.cumsum(0)
        tp, fp = tps.double(), fps.double()
        if self.positives and self.negatives:
            self.auc += (background.double() * (tp - foreground.double() * 0.5)).sum()
        if self.positives:
            self.ap += (foreground.double() / self.positives * tp / (tp + fp)).sum()
        self.f1 = torch.maximum(self.f1, (2 * tp / (self.positives + tp + fp)).max())
        if self.regions and self.negatives:
            fpr = torch.cat((self.last_fpr.reshape(1), fp / self.negatives))
            pro = torch.cat((self.last_pro.reshape(1), (self.weight + weights.cumsum(0)) / self.regions))
            step = fpr[1:] - fpr[:-1]
            width = (fpr[1:].clamp(max=FPR_LIMIT) - fpr[:-1]).clamp(min=0.0)       # part of the step below the limit
            share = torch.where(step > 0, width / step.clamp(min=torch.finfo(torch.float64).tiny), torch.zeros_like(width))
            cut = pro[:-1] + (pro[1:] - pro[:-1]) * share                           # overlap where the step is cut
            self.area += (width * (pro[:-1] + cut) * 0.5).sum()
            self.last_fpr, self.last_pro = fpr[-1], pro[-1]
        self.tp, self.fp = tps[-1], fps[-1]
        self.weight += weights.sum()

    def result(self):
        if int(self.tp) != self.positives or int(self.fp) != self.negatives:
            raise RuntimeError("the histogram does not account for every pixel")
        both = bool(self.positives and self.negatives)
        return {"auroc": float(self.auc) / (self.positives * self.negatives) if both else None,
                "ap": float(self.ap) if self.positives else None,
                "f1_max": float(self.f1) if self.positives else None,
                "aupro": min(1.0, max(0.0, float(self.area) / FPR_LIMIT)) if self.regions and self.negatives else None}


def _keys(scores, device):
    """Bit patterns of float32 scores in [0, 1] as int32. Their order is the order of the scores."""
    values = np.array(scores, dtype=np.float32, copy=True).reshape(-1)
    keys = values.view(np.int32)
    keys[values == 0] = 0                                                           # -0.0 and 0.0 are one score
    keys = torch.from_numpy(keys).to(device)
    if bool(((keys < 0) | (keys > 0x3F800000)).any()):
        raise ValueError("pixel scores must lie in [0, 1]")
    return keys


def _fill(histogram, slots, keys, index, weights):
    """Add the pixels of one image to the histogram of the buckets whose slot is not negative."""
    for begin in range(0, len(keys), _CHUNK):
        key = keys[begin:begin + _CHUNK].long()
        foreground = torch.zeros(len(key), dtype=torch.int64, device=key.device)
        weight = torch.zeros(len(key), dtype=torch.float64, device=key.device)
        left, right = np.searchsorted(index, [begin, begin + len(key)])
        if right > left:
            at = torch.from_numpy(index[left:right] - begin).to(key.device)
            foreground[at] = 1
            weight[at] = torch.from_numpy(weights[left:right]).to(key.device)
        slot = slots[key >> _SHIFT]
        keep = slot >= 0
        if not bool(keep.any()):
            continue
        bins, order = ((slot[keep] << _SHIFT) | (key[keep] & ((1 << _SHIFT) - 1))).sort()
        bins, counts = torch.unique_consecutive(bins, return_counts=True)           # every bin once per update
        ends = counts.cumsum(0)
        seen = torch.cat((foreground.new_zeros(1), foreground[keep][order].cumsum(0)))
        histogram[0][bins] += counts
        histogram[1][bins] += seen[ends] - seen[ends - counts]
        histogram[2][bins] += torch.segment_reduce(weight[keep][order], "sum", lengths=counts)


@torch.inference_mode()
def pixel_metrics(samples, device="cuda:0", max_gpu_bytes=8 * 1024**3, max_cache_bytes=8 * 1024**3) -> dict:
    """Exact pixel AUROC, AP, F1-max and AUPRO@0.30 of one category.

    samples   sequence of functions without arguments. Each returns (scores, mask) of one image: float32 scores in
              [0, 1] and a ground-truth mask (nonzero = anomalous) of the same native shape. A function is called once,
              or twice if its result does not fit in the cache.
    max_gpu_bytes     memory budget of the histogram on the device. A smaller budget only adds passes over the images.
    max_cache_bytes   host memory budget for the scores and foreground pixels kept between the two passes.
    A metric that is undefined (no foreground, no background) is None.
    """
    device = torch.device(device)

    def prepare(sample):
        scores, mask = sample()
        mask = np.asarray(mask) > 0
        if scores.shape != mask.shape:
            raise ValueError("scores and ground-truth mask must have the same shape")
        return (_keys(scores, device), *region_weights(mask))

    occupancy = torch.zeros(_BUCKETS, dtype=torch.int64, device=device)
    cache, cached_bytes = [], 0
    total = positives = regions = 0
    for sample in samples:                                                          # pass 1: which buckets are used
        keys, index, weights, count = prepare(sample)
        occupancy += torch.bincount(keys >> _SHIFT, minlength=_BUCKETS)
        total, positives, regions = total + len(keys), positives + len(index), regions + count
        size = keys.numel() * 4 + index.nbytes + weights.nbytes
        keep = cached_bytes + size <= max_cache_bytes
        cached_bytes += size if keep else 0
        cache.append((keys.cpu(), index, weights) if keep else None)
    buckets = torch.nonzero(occupancy).flatten()
    per_part = max(1, max_gpu_bytes // (_BIN_BYTES << _SHIFT))                      # buckets in one histogram
    curves = _Curves(total, positives, regions, device)
    for stop in range(len(buckets), 0, -per_part):                                  # pass 2: highest scores first
        part = buckets[max(0, stop - per_part):stop]
        slots = torch.full((_BUCKETS,), -1, dtype=torch.int64, device=device)
        slots[part] = torch.arange(len(part), device=device)
        histogram = (torch.zeros(len(part) << _SHIFT, dtype=torch.int64, device=device),
                     torch.zeros(len(part) << _SHIFT, dtype=torch.int64, device=device),
                     torch.zeros(len(part) << _SHIFT, dtype=torch.float64, device=device))
        for sample, entry in zip(samples, cache):
            keys, index, weights = entry if entry is not None else prepare(sample)[:3]
            _fill(histogram, slots, keys.to(device), index, weights)
        for end in range(len(histogram[0]), 0, -_CHUNK):
            begin = max(0, end - _CHUNK)
            used = torch.nonzero(histogram[0][begin:end]).flatten().flip(0) + begin
            if len(used):
                curves.add(*(column[used] for column in histogram))
        del histogram, slots
    return {**curves.result(), "num_pixels": total, "num_positive": positives, "num_regions": regions}


def macro(per_category, keys) -> dict:
    """Unweighted mean over the categories in which a metric is defined (None if it is defined in none)."""
    out = {}
    for key in keys:
        values = [row[key] for row in per_category.values() if row.get(key) is not None]
        out[key] = sum(values) / len(values) if values else None
    return out
