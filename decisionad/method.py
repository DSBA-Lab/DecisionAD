"""DecisionAD: from the encoder outputs to the evidence map and the answer.

    z_R   self-rarity, the standardized mean of the standardized rarity statistics (text-free)
    z_A   standardized answer attribution
    Z     (z_R + z_A) / sqrt(2), refined with the affinity of the SAM3 patch features -> evidence map M
    z_L   mean over window sizes of the standardized maximum window mean of the map
    u     (z_L + z_s) / sqrt(2), with z_s the standardized answer score
    P(yes) = Phi(pi (u - tau)), pi = +1 for a presence question and -1 for an absence question

Every standardization z(q) = (q - mu_q) / sigma_q uses statistics of unlabeled natural images (the natural-image
reference, a JSON file computed once by tools/calibrate.py and used unchanged for every dataset).

With k normal reference images (few-shot), reference rarity replaces self-rarity and the answer score is centered on
the references. Reference rarity of a patch is its cosine distance to the nearest patch of the references, averaged
over the layers L.
"""
from __future__ import annotations

import json
import math
from dataclasses import dataclass
from pathlib import Path

import torch
from torch.nn import functional as F

from .encoder import Encoder, feature_rarity
from .question import PRESENCE, polarity

WINDOWS = (1, 2, 4, 8, 16)            # window sizes on the 37 x 37 patch grid
TAU = 1.6448536269514722              # Phi^-1(0.95): about 5% of natural images receive P(yes) > 0.5
NEIGHBORS, GAMMA = 16, 0.07           # affinity refinement: patches per neighborhood and temperature
SHOTS = (1, 2, 4, 8)


def rarity_statistics(out, near):
    """(B, 2|L|, N): attention locality and feature rarity of every layer of L, before standardization."""
    stats = []
    for i in range(out["tokens"].shape[1]):
        stats += [out["locality"][:, i], feature_rarity(out["tokens"][:, i], near)]
    return torch.stack(stats, 1)


def affinity(f):
    """Weights beta (B, N, K) and indices (B, N, K) of the K patches whose SAM3 features are most similar (Eq. 8)."""
    f = F.normalize(f.float(), dim=-1)
    value, index = (f @ f.transpose(1, 2)).topk(NEIGHBORS, dim=-1)
    return torch.softmax(value / GAMMA, dim=-1), index


def refine(Z, beta, index):
    """Each patch becomes the affinity-weighted mean over its neighborhood, so values spread evenly within a region."""
    return (beta * torch.gather(Z[:, None, :].expand(-1, Z.shape[1], -1), 2, index)).sum(-1)


def window_maxima(M):
    """(B, |W|): maximum window mean of the map for each window size. M (B, N) on the patch grid."""
    g = int(round(math.sqrt(M.shape[1])))
    x = M.view(-1, 1, g, g)
    return torch.stack([F.avg_pool2d(x, w, stride=1).amax((1, 2, 3)) for w in WINDOWS], 1)


@torch.no_grad()
def nearest_reference(tokens, shot_tokens):
    """(B, |L|, R, N): cosine similarity of every patch to its nearest patch in each of the R reference images."""
    tokens = tokens.to(shot_tokens.dtype)
    return torch.stack([torch.einsum("blnc,lmc->blnm", tokens, r).amax(-1) for r in shot_tokens], 2)


@dataclass
class Shots:
    """Normal reference images of one category: tokens (R, |L|, N, C) and answer scores (R,)."""
    tokens: torch.Tensor
    s: torch.Tensor


@dataclass
class Answer:
    map: torch.Tensor      # (B, g, g) evidence map on the patch grid; upsample bilinearly to the image size
    u: torch.Tensor        # (B,) answer statistic
    s: torch.Tensor        # (B,) answer score before standardization

    def p_yes(self, pi=PRESENCE):
        """P(yes | Q, x). For a presence and an absence question about the same image the two values sum to one."""
        return 0.5 * (1 + torch.erf(pi * (self.u.double() - TAU) / math.sqrt(2)))


class DecisionAD:
    def __init__(self, reference, encoder=None, **encoder_args):
        """reference: path of a natural-image reference JSON (assets/reference_<domain>.json)."""
        self.ref = reference if isinstance(reference, dict) else json.loads(Path(reference).read_text())
        self.encoder = encoder or Encoder(domain=self.ref["domain"], **encoder_args)
        if self.encoder.domain != self.ref["domain"]:
            raise ValueError("the reference statistics belong to another prompt pair")
        t = lambda v: torch.tensor(v, device=self.encoder.device)
        self.rarity_mu, self.rarity_sd = t(self.ref["rarity_statistics"]).T[:, None, :, None]

    def _answer(self, out, z_rarity, z_s, window):
        z_A = (out["A"] - self.ref["A"][0]) / self.ref["A"][1]
        M = refine((z_rarity + z_A) / math.sqrt(2), *affinity(out["f"]))
        mu, sd = (torch.tensor(window[k], device=M.device) for k in ("mean", "std"))
        z_L = ((window_maxima(M) - mu) / sd).mean(1)
        g = self.encoder.grid
        return Answer(M.view(-1, g, g).float().cpu(), ((z_L + z_s) / math.sqrt(2)).cpu(), out["s"].cpu())

    @torch.no_grad()
    def zero_shot(self, out):
        R = ((rarity_statistics(out, self.encoder.near) - self.rarity_mu) / self.rarity_sd).mean(1)
        z_R = (R - self.ref["R"][0]) / self.ref["R"][1]
        z_s = (out["s"] - self.ref["s"][0]) / self.ref["s"][1]
        return self._answer(out, z_R, z_s, self.ref["window"])

    @torch.no_grad()
    def few_shot(self, out, shots, k, nearest=None):
        """Answer with the first k reference images. nearest: nearest_reference(out["tokens"], shots.tokens), to share
        it between several k."""
        ref = self.ref["few_shot"][str(k)]
        nearest = nearest_reference(out["tokens"], shots.tokens) if nearest is None else nearest
        rarity = (1 - nearest[:, :, :k].float().amax(2)).mean(1)
        z_s = (out["s"] - shots.s[:k].mean()) / self.ref["s"][1]
        return self._answer(out, (rarity - ref["rarity"][0]) / ref["rarity"][1], z_s, ref["window"])

    def shots(self, images, batch_size=4):
        """Encode the normal reference images of one category (tokens and answer scores, no attribution)."""
        outs = [self.encoder(images[i:i + batch_size], attribution=False) for i in range(0, len(images), batch_size)]
        return Shots(torch.cat([o["tokens"] for o in outs]).to(torch.bfloat16), torch.cat([o["s"] for o in outs]))

    def __call__(self, images):
        return self.zero_shot(self.encoder(images))

    def ask(self, image, question, declared=None):
        """(P(yes), evidence map) for one image and a yes/no question about defects. declared: +1 (presence) or -1
        (absence), required when the question carries no cue."""
        pi = declared or polarity(question)
        if pi is None:
            raise ValueError("the question has no defect or quality cue; declare its polarity")
        answer = self([image])
        return float(answer.p_yes(pi)), answer.map[0]
