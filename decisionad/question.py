"""Question polarity.

DecisionAD takes from the question only its polarity, which sets the sign of the answer. A presence question asks
whether a defect is present ("Is there a defect?"), an absence question whether the item is normal ("Is this part free
of defects?"). The rules read three kinds of cues on the lowercased question:

  defect cue   indicates a presence question
  quality cue  indicates an absence question (a defect cue takes precedence)
  negator      every occurrence flips the reading

A question without a defect or quality cue is declined (polarity None). Its polarity is then declared with the
question.
"""
from __future__ import annotations

import re

PRESENCE, ABSENCE = +1, -1

_DEFECT = [
    r"\bdefect\w*", r"\banomal(y|ies|ous)\b", r"\bdamag\w*", r"\bflaw(s|ed)?\b", r"\bscratch(es|ed)?\b",
    r"\bcrack(s|ed)?\b", r"\bdent(s|ed)?\b", r"\bholes?\b", r"\bcontaminat(ion|ions|ed)\b", r"\bstain(s|ed)?\b",
    r"\b(broken|breaks?|breakage)\b", r"\bfault(s|y)?\b", r"\babnormal\w*", r"\birregular(ity|ities)?\b",
    r"\bimperfect(ion|ions)?\b", r"\bdeform(ation|ations|ed)\b", r"\bwrong\b", r"\bproblems?\b", r"\bissues?\b",
    r"\bbad\b", r"\bdiffer(s|ent|ence|ences)?\b", r"\bdeviat\w*", r"\breject(s|ed|ion)?\b", r"\brepair(s|ed)?\b",
    r"\brework(ed)?\b", r"\bscrap(ped)?\b", r"\bflag(s|ged)?\b", r"\bfail(s|ed|ure|ures)?\b", r"\bblemish(es|ed)?\b",
    r"\bworn\b", r"\bwear\b", r"\bmissing\b", r"\bunacceptable\b", r"\bimpurit(y|ies)\b", r"\bmarks?\b", r"\bspots?\b",
    r"\b(something|anything)\s+off\b", r"\bcorro(sion|ded)\b", r"\brust(y|ed)?\b", r"\bchip(s|ped)?\b", r"\btear(s)?\b",
    r"\btorn\b", r"\bbent\b",
]
_QUALITY = [
    r"\bflawless\b", r"\bintact\b", r"\bundamaged\b", r"\bnormal\b", r"\bgood\b", r"\bok\b", r"\bokay\b",
    r"\bacceptable\b", r"\bpass(es|ed)?\b", r"\bclean\b", r"\bperfect\b", r"\bunblemished\b", r"\bhealthy\b",
    r"\ball\s+right\b", r"\balright\b", r"\bfine\b", r"\bspotless\b", r"\bpristine\b", r"\bimmaculate\b",
    r"\bright\s+with\b", r"\bas\s+it\s+should\b", r"\bstandards?\b", r"\bspecifications?\b", r"\bspecs?\b",
    r"\bconform(s|ing)?\b", r"\bcompliant\b", r"\bsound\b", r"\bin\s+order\b", r"\bproper(ly)?\b", r"\bcorrect(ly)?\b",
]
_NEGATOR = [
    r"\bno\b", r"\bnot\b", r"n't\b", r"\bwithout\b", r"free\s+(of|from)", r"-free\b", r"\bnothing\b", r"\bnone\b",
    r"\bnever\b", r"\babsent\b", r"\babsence\b", r"\bdevoid\b", r"\black(s|ing)?\b",
]
_LEADING_NEGATIVE = r"^\s*\w+n't\b"   # "Isn't there a defect?" is a negative question, not a negated statement


def polarity(question: str) -> int | None:
    """+1 for a presence question, -1 for an absence question, None when the question has no cue (declined)."""
    q = re.sub(_LEADING_NEGATIVE, " ", question.lower().replace("’", "'"))
    if any(re.search(p, q) for p in _DEFECT):
        base = PRESENCE
    elif any(re.search(p, q) for p in _QUALITY):
        base = ABSENCE
    else:
        return None
    flips = sum(len(re.findall(p, q)) for p in _NEGATOR)
    return base * (-1) ** flips
