"""The fixed prompt pair.

Each sentence combines a template with an object-agnostic state phrase. The normal side and the anomalous side are the
averages of the text embeddings of their sentences. The prompts contain no product name, so the model receives no
category label, and the question of the user is never fed to the text encoder.
"""

TEMPLATES = (
    "a bright photo of a {}.", "a bright photo of the {}.", "a dark photo of the {}.", "a dark photo of a {}.",
    "a jpeg corrupted photo of a {}.", "a jpeg corrupted photo of the {}.", "a blurry photo of the {}.",
    "a blurry photo of a {}.", "a photo of a {}.", "a photo of the {}.", "a photo of the {} for visual inspection.",
    "a photo of a {} for visual inspection.", "a photo of the {} for anomaly detection.",
    "a photo of a {} for anomaly detection.",
)

# domain -> (object word, normal states, anomalous states, word that replaces "photo" in the templates)
DOMAINS = {
    "industrial": (
        "object",
        ("{}", "flawless {}", "perfect {}", "unblemished {}", "{} without flaw", "{} without defect", "{} without damage"),
        ("damaged {}", "broken {}", "{} with flaw", "{} with defect", "{} with damage"),
        "photo",
    ),
    "medical": (
        "tissue",
        ("{}", "healthy {}", "normal {}", "unremarkable {}", "{} without abnormality", "{} without lesion",
         "{} without disease"),
        ("abnormal {}", "diseased {}", "{} with abnormality", "{} with lesion", "{} with disease"),
        "medical image",
    ),
}


def prompt_pair(domain: str = "industrial") -> tuple[list[str], list[str]]:
    """(normal sentences, anomalous sentences): 14 templates x 7 normal states = 98 and 14 x 5 = 70 sentences."""
    word, normal, anomalous, medium = DOMAINS[domain]
    templates = [t.replace("photo", medium) for t in TEMPLATES]
    return tuple([t.format(s.format(word)) for s in states for t in templates] for states in (normal, anomalous))
