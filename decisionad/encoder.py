"""The frozen encoder: C-RADIOv4-SO400M with its SigLIP2 and SAM3 heads, read in a single pass.

One forward pass and one short backward pass give everything the method uses:

  tokens      normalized tokens of the layers L (middle third of the depth)                      -> feature rarity
  locality    attention locality of the same layers                                               -> attention locality
  f           patch features of the SAM3 head                                                     -> affinity refinement
  s           answer score, from the SigLIP2 summary vector and the fixed prompt pair
  A           log gradient norm of s at the output tokens of layer l_A                            -> answer attribution

The computation graph is cut at the output of layer l_A, so the backward pass only traverses the layers above it and
the SigLIP2 head. Nothing is trained.
"""
from __future__ import annotations

import os
import sys
import warnings
from pathlib import Path

import numpy as np
import torch
from torch.nn import functional as F

from .prompts import prompt_pair

RADIO_REPO, RADIO_COMMIT = "NVlabs/RADIO", "4ffaf15"
WEIGHTS = ("nvidia/C-RADIOv4-SO400M", "c-radio_v4-so400m_half.pth.tar", "c0457f5dc26ca145f954cd4fc5bb6114e5705ad8")
LAYERS = tuple(range(10, 19))     # L: layers 10-18 of 27 (1-based)
ATTRIBUTION_LAYER = 14            # l_A
SIZE = 592                        # 37 x 37 patches of 16 px
SCORE_SCALE = 100.0               # s = 100 (cos(v, t_a) - cos(v, t_n)); the standardization removes the scale


def _radio(checkpoint, radio_code):
    """Load RADIO from a local clone (radio_code or $DECISIONAD_RADIO) or through torch.hub, at the pinned commit."""
    if checkpoint is None:
        from huggingface_hub import hf_hub_download
        checkpoint = hf_hub_download(WEIGHTS[0], WEIGHTS[1], revision=WEIGHTS[2])
    radio_code = radio_code or os.environ.get("DECISIONAD_RADIO")
    kwargs = dict(version=str(checkpoint), adaptor_names=["siglip2-g", "sam3"])
    if radio_code:
        if not (Path(radio_code) / "hubconf.py").is_file():
            raise FileNotFoundError(f"{radio_code} is not a clone of {RADIO_REPO}")
        sys.path.insert(0, str(radio_code))
        import hubconf
        return hubconf.radio_model(**kwargs)
    return torch.hub.load(f"{RADIO_REPO}:{RADIO_COMMIT}", "radio_model", skip_validation=True, trust_repo=True, **kwargs)


class Encoder:
    def __init__(self, domain="industrial", device="cuda", checkpoint=None, radio_code=None, size=SIZE):
        self.device, self.size, self.grid, self.domain = torch.device(device), size, size // 16, domain
        self.model = _radio(checkpoint, radio_code).to(self.device).eval().requires_grad_(False)
        self.blocks = list(self.model.model.blocks)
        self.prefix = int(self.model.model.patch_generator.num_skip)        # class and register tokens
        # prompt pair: t_n and t_a are the re-normalized means of the normalized sentence embeddings
        head = self.model.adaptors["siglip2-g"]
        with torch.no_grad():
            self.text = torch.stack([F.normalize(head.encode_text(head.tokenizer(side).to(self.device), normalize=True)
                                                 .float().mean(0), dim=-1) for side in prompt_pair(domain)])
        # patch-grid geometry: immediate neighbors (excluded from the kNN candidates) and distances between patches
        c = torch.stack(torch.meshgrid(torch.arange(self.grid), torch.arange(self.grid), indexing="ij"), -1)
        c = c.view(-1, 2).to(self.device).float()
        self.near = (c[:, None] - c[None]).abs().amax(-1) <= 1
        self.distance = (c[:, None] - c[None]).norm(dim=-1)
        self._locality, self._leaf, self._attribute = {}, None, False
        self._attention_locality = _compiled(attention_locality)
        for layer in LAYERS:
            self.blocks[layer - 1].attn.register_forward_pre_hook(self._attention_hook(layer))
        self.blocks[ATTRIBUTION_LAYER - 1].register_forward_hook(self._cut_hook)

    # ------------------------------------------------------------------ hooks
    def _attention_hook(self, layer):
        def hook(module, args):
            with torch.no_grad():
                x = args[0]
                b, t, _ = x.shape
                qkv = module.qkv(x).reshape(b, t, 3, module.num_heads, module.head_dim).permute(2, 0, 3, 1, 4)
                q, k = module.q_norm(qkv[0]), module.k_norm(qkv[1])
                logits = (q @ k.transpose(-2, -1)).float() * q.shape[-1] ** -0.5
                self._locality[layer] = self._attention_locality(logits, self.distance, self.prefix)
        return hook

    def _cut_hook(self, module, args, output):
        """Cut the graph at the output of layer l_A and keep the tokens as the leaf the answer score is differentiated to."""
        if not self._attribute:
            return None
        self._leaf = output.detach().requires_grad_(True)
        return self._leaf

    # ------------------------------------------------------------------ forward
    def preprocess(self, images):
        """PIL images -> (B, 3, size, size) in [0, 1]; each image is resized to a square with antialiased bicubic."""
        out = []
        for image in images:
            x = torch.from_numpy(np.asarray(image.convert("RGB"), dtype=np.uint8).copy()).to(self.device)
            x = x.permute(2, 0, 1)[None].float()
            out.append(F.interpolate(x, size=(self.size, self.size), mode="bicubic", align_corners=False,
                                     antialias=True).clamp(0, 255))
        return torch.cat(out) / 255.0

    def __call__(self, images, attribution=True):
        """dict with tokens (B, |L|, N, C), locality (B, |L|, N), f (B, N, C'), s (B,) and, with attribution, A (B, N)."""
        pixels = self.preprocess(images)
        self._locality.clear()
        self._attribute = attribution
        with torch.set_grad_enabled(attribution), torch.autocast("cuda", dtype=torch.bfloat16):
            final, inter = self.model.forward_intermediates(pixels, indices=[l - 1 for l in LAYERS], output_fmt="NLC",
                                                            intermediates_only=False, norm=False)
            v = F.normalize(final["siglip2-g"].summary.float(), dim=-1)
            s = SCORE_SCALE * (v @ self.text[1] - v @ self.text[0])
        out = {"s": s.detach().float(), "f": final["sam3"].features.detach(),
               "locality": torch.stack([self._locality[l] for l in LAYERS], 1),
               "tokens": torch.stack([F.normalize(F.layer_norm(h.detach().float(), h.shape[-1:]), dim=-1) for h in inter], 1)}
        if attribution:
            (grad,) = torch.autograd.grad(s.sum(), [self._leaf])
            out["A"] = grad[:, self.prefix:].float().norm(dim=-1).clamp_min(1e-12).log()      # Eq. 3
        self._attribute, self._leaf = False, None
        return out


def _compiled(function):
    """torch.compile with a fallback. The attention statistic reads a (B, heads, T, T) tensor in every layer of L, and
    compiled it is one fused kernel (about 20% of the time per image). Compilation needs a C compiler; without one, or
    with DECISIONAD_COMPILE=0, the plain function is used and gives the same values up to rounding."""
    if os.environ.get("DECISIONAD_COMPILE", "1") == "0":
        return function
    state = {"f": torch.compile(function, dynamic=False)}

    def call(*args):
        try:
            return state["f"](*args)
        except Exception as error:
            if state["f"] is function:
                raise
            warnings.warn(f"torch.compile is unavailable ({type(error).__name__}); using the uncompiled attention statistic")
            state["f"] = function
            return function(*args)
    return call


def attention_locality(logits, distance, prefix: int):
    """Eq. 5: minus the attention-weighted mean distance from a patch to the patches it attends to. The attention of
    one head is normalized over all tokens, the sums run over patch tokens only, and the result is averaged over the
    heads. logits (B, H, T, T) with `prefix` class and register tokens first -> (B, N)."""
    rows = logits[:, :, prefix:]
    alpha = torch.exp(rows - torch.logsumexp(rows, dim=-1, keepdim=True))[..., prefix:]
    return -((alpha * distance).sum(-1) / alpha.sum(-1).clamp_min(1e-12)).mean(1)


def feature_rarity(tokens, near, k=10):
    """Eq. 4: mean cosine distance of each patch to its K most similar patches in the same image, the patch itself and
    its immediate neighbors excluded. tokens (B, N, C) normalized -> (B, N)."""
    sim = (tokens @ tokens.transpose(1, 2)).masked_fill(near[None], -2.0)
    return (1 - sim.topk(k, dim=-1).values).mean(-1)
