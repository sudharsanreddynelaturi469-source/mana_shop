import re
from difflib import SequenceMatcher
from typing import List

TELUGU_TRANSLIT = {
    "అ": "a", "ఆ": "aa", "ఇ": "i", "ఈ": "ee", "ఉ": "u", "ఊ": "oo", "ఋ": "ru",
    "ఎ": "e", "ఏ": "e", "ఐ": "ai", "ఒ": "o", "ఓ": "o", "ఔ": "au",
    "క": "k", "ఖ": "kh", "గ": "g", "ఘ": "gh",
    "చ": "ch", "ఛ": "ch", "జ": "j", "ఝ": "jh",
    "ట": "t", "ఠ": "th", "డ": "d", "ఢ": "dh", "ణ": "n",
    "త": "t", "థ": "th", "ద": "d", "ధ": "dh", "న": "n",
    "ప": "p", "ఫ": "ph", "బ": "b", "భ": "bh", "మ": "m",
    "య": "y", "ర": "r", "ల": "l", "వ": "v", "శ": "sh", "ష": "sh", "స": "s", "హ": "h",
    "ళ": "l", "క్ష": "ksh", "ఱ": "r",
    "ా": "a", "ి": "i", "ీ": "ee", "ు": "u", "ూ": "oo", "ృ": "ru",
    "ె": "e", "ే": "e", "ై": "ai", "ొ": "o", "ో": "o", "ౌ": "au",
    "ం": "m", "ః": "h", "్": "",
}

TELUGU_CONSONANTS = set("కఖగఘచఛజఝటఠడఢణతథదధనపఫబభమయరలవశషసహళఱ")
TELUGU_MATRAS = set("ాిీుూృెేైొోౌ్")

TELUGU_NUM_WORDS = {
    "అర": 0.5,
    "ఒక": 1, "ఒకటి": 1, "oka": 1, "one": 1,
    "రెండు": 2, "rendu": 2, "two": 2,
    "మూడు": 3, "moodu": 3, "three": 3,
    "నాలుగు": 4, "naalugu": 4, "four": 4,
    "ఐదు": 5, "aidu": 5, "five": 5,
    "ఆరు": 6, "aaru": 6, "six": 6,
    "ఏడు": 7, "edu": 7, "seven": 7,
    "ఎనిమిది": 8, "enimidi": 8, "eight": 8,
    "తొమ్మిది": 9, "tommidi": 9, "nine": 9,
    "పది": 10, "padi": 10, "ten": 10,
    "ఇరవై": 20, "iravai": 20, "twenty": 20,
    "ముప్పై": 30, "muppai": 30, "thirty": 30,
    "నలభై": 40, "nalabhai": 40, "forty": 40,
    "యాభై": 50, "yabhai": 50, "fifty": 50,
    "అరవై": 60, "aravai": 60, "sixty": 60,
    "డెబ్బై": 70, "debbai": 70, "seventy": 70,
    "ఎనభై": 80, "enabhai": 80, "eighty": 80,
    "తొంభై": 90, "tombhai": 90, "ninety": 90,
    "వంద": 100, "వందలు": 100, "వందల": 100, "vanda": 100, "hundred": 100,
    "వెయ్యి": 1000, "వేలు": 1000, "వేల": 1000, "veyyi": 1000, "thousand": 1000,
}

COMMON_PRODUCT_ALIASES = {
    "బియ్యం": ["rice", "biyyam"],
    "పప్పు": ["dal", "pappu", "toor"],
    "నూనె": ["oil", "noone"],
    "చక్కెర": ["sugar", "panchadara", "chekkera"],
    "పంచదార": ["sugar", "panchadara"],
    "ఉప్పు": ["salt", "uppu"],
    "కారం": ["chilli", "mirchi", "karam"],
    "పసుపు": ["turmeric", "pasupu"],
    "సబ్బు": ["soap", "sabbu"],
    "టీ": ["tea", "chai"],
    "పాలు": ["milk", "paalu"],
    "గోధుమ": ["wheat", "godhuma", "atta"],
}

TELUGU_DIGITS = str.maketrans("౦౧౨౩౪౫౬౭౮౯", "0123456789")


def transliterate_te_to_latin(text: str) -> str:
    if not text:
        return ""
    out = []
    chars = list(text)
    n = len(chars)
    for i, ch in enumerate(chars):
        if ch in TELUGU_TRANSLIT:
            out.append(TELUGU_TRANSLIT[ch])
            if ch in TELUGU_CONSONANTS:
                nxt = chars[i + 1] if i + 1 < n else ""
                if nxt not in TELUGU_MATRAS:
                    out.append("a")
        else:
            out.append(ch)
    return "".join(out).lower()


def normalize_for_match(text: str) -> str:
    latin = transliterate_te_to_latin(text or "")
    latin = re.sub(r"[^a-z0-9\s]", " ", latin)
    latin = latin.replace("z", "j").replace("w", "v")
    latin = latin.replace("aa", "a").replace("ee", "i").replace("oo", "u")
    latin = latin.replace("sh", "s").replace("kh", "k").replace("gh", "g")
    latin = latin.replace("th", "t").replace("dh", "d").replace("bh", "b").replace("ph", "p")
    return re.sub(r"\s+", " ", latin).strip()


def strip_telugu_suffixes(word: str) -> str:
    for suf in ("లో", "కి", "కు", "ని", "ను", "తో", "గా", "లు", "ల"):
        if len(word) > len(suf) + 1 and word.endswith(suf):
            return word[: -len(suf)]
    return word


def extract_numbers(text: str) -> List[float]:
    clean = text.translate(TELUGU_DIGITS).replace(",", "")
    nums: List[float] = []
    for m in re.finditer(r"\b\d+(?:\.\d+)?\b", clean):
        nums.append(float(m.group(0)))
    if nums:
        return nums

    tokens = re.findall(r"[^\s.,?!₹]+", clean.lower())
    total = 0.0
    current = 0.0
    found = False
    for tok in tokens:
        base = strip_telugu_suffixes(tok)
        val = TELUGU_NUM_WORDS.get(tok) or TELUGU_NUM_WORDS.get(base)
        if val is not None:
            found = True
            if val in (100, 1000):
                current = (current if current > 0 else 1) * val
                total += current
                current = 0.0
            else:
                current += val
    if found:
        return [total + current]
    return []


def fuzzy_matches_query(query: str, *fields: str) -> bool:
    """Return True if query matches any field literally, phonetically (Telugu->Latin), or via product aliases."""
    q = (query or "").strip()
    if not q:
        return True
    q_low = q.lower()
    joined_raw = " ".join(f or "" for f in fields).lower()
    if q_low in joined_raw:
        return True

    q_norm = normalize_for_match(q)
    f_norm = normalize_for_match(joined_raw)
    if q_norm and (q_norm in f_norm):
        return True

    for te_word, en_aliases in COMMON_PRODUCT_ALIASES.items():
        if te_word in q_low or any(a in q_low for a in en_aliases):
            if any(a in joined_raw for a in en_aliases) or te_word in joined_raw:
                return True

    if q_norm and len(q_norm) >= 3:
        for tok in f_norm.split():
            if len(tok) >= 3 and SequenceMatcher(None, q_norm, tok).ratio() >= 0.75:
                return True
    return False
