import re
from difflib import SequenceMatcher
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote_plus

from accounting import (
    compute_selling_breakdown,
    get_daily_report,
    get_products_overview,
    list_customers,
)
from text_utils import (
    COMMON_PRODUCT_ALIASES,
    TELUGU_DIGITS,
    extract_numbers,
    normalize_for_match,
    strip_telugu_suffixes as _strip_telugu_suffixes,
)


def _match_customer(text: str, customers: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    text_lower = text.lower()
    norm_text = normalize_for_match(text)
    norm_tokens = [t for t in norm_text.split() if len(t) >= 3]
    raw_tokens = [_strip_telugu_suffixes(t) for t in re.findall(r"[^\s.,?!₹]+", text_lower)]

    best = None
    best_score = 0
    for c in customers:
        score = 0
        c_name = (c["name"] or "").strip().lower()
        c_te = (c.get("name_te") or "").strip().lower()
        c_serial = (c["serial_number"] or "").strip()

        if c_serial:
            serial_esc = re.escape(c_serial)
            explicit_serial = re.search(
                rf"(?:#|serial|no\.?|number|నంబర్|సీరియల్)\s*{serial_esc}\b",
                text_lower,
            )
            padded_only = c_serial.startswith("0") and re.search(
                rf"(?<!\d){serial_esc}(?!\d)", text_lower
            )
            if explicit_serial or padded_only:
                score = max(score, 100)
        if c_name and c_name in text_lower:
            score = max(score, 95)
        if c_te and c_te in text_lower:
            score = max(score, 95)

        for rt in raw_tokens:
            if c_te and len(rt) >= 2 and (rt in c_te or c_te in rt):
                score = max(score, 85)

        c_norm = normalize_for_match(c["name"])
        if c_norm and c_norm in norm_text:
            score = max(score, 90)
        else:
            for nt in norm_tokens:
                if c_norm and (nt == c_norm or (len(nt) >= 4 and (nt in c_norm or c_norm.startswith(nt)))):
                    score = max(score, 75)

        if score > best_score:
            best_score = score
            best = c
    return best if best_score >= 70 else None


def _match_product(text: str, products: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    text_lower = text.lower()
    norm_text = normalize_for_match(text)
    best = None
    best_score = 0
    for p in products:
        score = 0
        p_name = (p["name"] or "").strip().lower()
        p_te = (p.get("name_te") or "").strip().lower()
        p_num = (p.get("item_number") or "").strip().lower()

        if p_num and p_num in text_lower:
            score = max(score, 100)
        if p_name and p_name in text_lower:
            score = max(score, 95)
        if p_te:
            for alias in re.split(r"[,;/|]+", p_te):
                alias = alias.strip()
                if alias and alias in text_lower:
                    score = max(score, 95)

        # Check common Telugu kirana aliases
        for te_word, en_aliases in COMMON_PRODUCT_ALIASES.items():
            if te_word in text_lower or any(a in text_lower for a in en_aliases):
                if any(a in p_name for a in en_aliases) or te_word in p_te:
                    score = max(score, 88)

        p_norm = normalize_for_match(p["name"])
        if p_norm and p_norm in norm_text:
            score = max(score, 85)

        if score > best_score:
            best_score = score
            best = p
    return best if best_score >= 75 else None


def _match_village(text: str, customers: List[Dict[str, Any]]) -> Optional[str]:
    text_lower = text.lower()
    norm_text = normalize_for_match(text)
    villages = sorted({(c["village"] or "").strip() for c in customers if c.get("village")})
    for v in villages:
        if v.lower() in text_lower:
            return v
        v_norm = normalize_for_match(v)
        if v_norm and v_norm in norm_text:
            return v
        for tok in norm_text.split():
            if len(tok) >= 4 and v_norm and (
                tok in v_norm
                or v_norm in tok
                or SequenceMatcher(None, tok, v_norm).ratio() >= 0.78
            ):
                return v
    return None


def fmt_inr(amount: float) -> str:
    val = float(amount or 0.0)
    if abs(val - round(val)) < 1e-6:
        return f"₹{int(round(val)):,}"
    return f"₹{val:,.2f}"


def parse_voice_command(conn, transcript: str) -> Dict[str, Any]:
    text = (transcript or "").strip()
    if not text:
        return {
            "ok": False,
            "intent": "unknown",
            "requires_confirmation": False,
            "speak_text_te": "దయచేసి మళ్ళీ స్పష్టంగా చెప్పండి.",
            "reply_text_en": "Please speak a command clearly.",
        }

    low = text.lower()
    customers = list_customers(conn)
    products = get_products_overview(conn)
    nums = extract_numbers(text)

    # 1. Today's profit query
    if any(k in low for k in ("లాభం", "profit", "labham")) and any(
        k in low for k in ("ఈరోజు", "today", "eroju", "ఈ రోజు", "మొత్తం", "ఎంత", "entha", "total", "how much")
    ):
        rep = get_daily_report(conn)
        profit_str = fmt_inr(rep["total_profit"])
        sales_str = fmt_inr(rep["total_sales"])
        return {
            "ok": True,
            "intent": "query_today_profit",
            "requires_confirmation": False,
            "speak_text_te": f"ఈరోజు మొత్తం లాభం {profit_str}. మొత్తం అమ్మకాలు {sales_str}.",
            "reply_text_en": f"Today's Profit: {profit_str} (Total Sales: {sales_str})",
            "data": rep,
            "redirect_url": "/reports",
        }

    # 2. Today's sales query
    if any(k in low for k in ("అమ్మకాలు", "అమ్మకం", "sales", "ammakalu")) and any(
        k in low for k in ("ఈరోజు", "today", "eroju", "ఈ రోజు", "ఎంత", "entha", "total", "how much")
    ):
        rep = get_daily_report(conn)
        sales_str = fmt_inr(rep["total_sales"])
        cash_str = fmt_inr(rep["cash_received"])
        credit_str = fmt_inr(rep["new_credit"])
        return {
            "ok": True,
            "intent": "query_today_sales",
            "requires_confirmation": False,
            "speak_text_te": f"ఈరోజు మొత్తం అమ్మకాలు {sales_str}. నగదు వసూలు {cash_str}. కొత్త అప్పు {credit_str}.",
            "reply_text_en": f"Today's Sales: {sales_str} | Cash Received: {cash_str} | New Credit: {credit_str}",
            "data": rep,
            "redirect_url": "/",
        }

    # 2b. Add new customer via voice ("కొత్త కస్టమర్ రాజు గ్రామం గురజాల" or "add customer Raju village Gurazala")
    if any(k in low for k in ("కస్టమర్", "customer")) and any(
        k in low for k in ("కొత్త", "చేర్చు", "జోడించు", "నమోదు", "add", "new", "register")
    ):
        phone_m = re.search(r"\b\d{10}\b", text.translate(TELUGU_DIGITS).replace(" ", ""))
        mobile = phone_m.group(0) if phone_m else ""
        # Extract name and village heuristically
        cleaned = re.sub(r"\b\d{10}\b", "", text)
        m_en = re.search(
            r"(?:add|new)\s+customer\s+(.+?)\s+(?:village|from|in)\s+([A-Za-z0-9\s\u0c00-\u0c7f]+)",
            cleaned,
            re.IGNORECASE,
        )
        m_te = re.search(
            r"(?:కొత్త\s+కస్టమర్|కస్టమర్)\s+(.+?)\s+(?:గ్రామం|ఊరు|village)\s+([^\s.,?!]+)",
            cleaned,
            re.IGNORECASE,
        )
        if m_en:
            cname = m_en.group(1).strip()
            cvillage = re.sub(r"\b(?:phone|mobile|number)\b.*$", "", m_en.group(2), flags=re.IGNORECASE).strip()
        elif m_te:
            cname = m_te.group(1).strip()
            cvillage = m_te.group(2).strip()
        else:
            cname = re.sub(r"(?:కొత్త|కస్టమర్|చేర్చు|జోడించు|నమోదు|add|new|register|customer)", "", cleaned, flags=re.IGNORECASE).strip()
            cvillage = ""

        if cname and cvillage:
            return {
                "ok": True,
                "intent": "add_customer",
                "requires_confirmation": True,
                "confirm_text_te": f"కొత్త కస్టమర్ {cname}, గ్రామం {cvillage}" + (f", ఫోన్ {mobile}" if mobile else "") + ". సేవ్ చేయాలా?",
                "confirm_text_en": f"Add new customer {cname} from village {cvillage}" + (f" (Phone: {mobile})" if mobile else "") + ". Save?",
                "payload": {
                    "intent": "add_customer",
                    "name": cname,
                    "village": cvillage,
                    "mobile": mobile,
                },
            }

    # 2c. Add new product via voice ("కొత్త వస్తువు చక్కెర ధర 45" or "add product Sugar price 45")
    if any(k in low for k in ("వస్తువు", "ఐటమ్", "product", "item")) and any(
        k in low for k in ("కొత్త", "చేర్చు", "జోడించు", "add", "new")
    ):
        price = nums[0] if nums else 0.0
        pname = re.sub(
            r"(?:కొత్త|వస్తువు|ఐటమ్|చేర్చు|జోడించు|ధర|రూపాయలు|add|new|product|item|price|rs|rupees|\d+(?:\.\d+)?)",
            "",
            text,
            flags=re.IGNORECASE,
        ).strip()
        if pname:
            return {
                "ok": True,
                "intent": "add_product",
                "requires_confirmation": True,
                "confirm_text_te": f"కొత్త వస్తువు {pname}, అమ్మకం ధర {fmt_inr(price)}. సేవ్ చేయాలా?",
                "confirm_text_en": f"Add new product {pname} at selling price {fmt_inr(price)}. Save?",
                "payload": {
                    "intent": "add_product",
                    "name": pname,
                    "selling_price": price,
                },
            }

    # 3. Stock entry navigation
    if any(k in low for k in ("స్టాక్", "stock")) and any(
        k in low for k in ("కొత్త", "ఎంటర్", "చేయి", "add", "enter", "new", "వచ్చింది", "వచ్చిన")
    ):
        return {
            "ok": True,
            "intent": "open_stock_entry",
            "requires_confirmation": False,
            "speak_text_te": "కొత్త స్టాక్ ఎంటర్ చేసే పేజీని తెరుస్తున్నాను.",
            "reply_text_en": "Opening Stock & Product Entry page.",
            "redirect_url": "/products#add-stock",
        }

    # 4. Village debtors query ("గురజాల గ్రామంలో అప్పులు ఉన్న వాళ్ళని చూపించు")
    matched_village = _match_village(text, customers)
    if matched_village or (
        any(k in low for k in ("గ్రామం", "గ్రామంలో", "village", "gramam"))
        and any(k in low for k in ("అప్పు", "అప్పులు", "చూపించు", "credit", "appu", "show", "debtors", "pending"))
    ):
        if matched_village:
            v_custs = [c for c in customers if c["village"].lower() == matched_village.lower() and c["pending_balance"] > 0]
            total_v = sum(c["pending_balance"] for c in v_custs)
            return {
                "ok": True,
                "intent": "query_village_debtors",
                "requires_confirmation": False,
                "speak_text_te": f"{matched_village} గ్రామంలో {len(v_custs)} మందికి మొత్తం {fmt_inr(total_v)} అప్పు ఉంది.",
                "reply_text_en": f"{matched_village}: {len(v_custs)} customers with pending credit totaling {fmt_inr(total_v)}.",
                "data": {"village": matched_village, "customers": v_custs, "total_pending": total_v},
                "redirect_url": f"/villages?village={quote_plus(matched_village)}",
            }
        return {
            "ok": True,
            "intent": "query_village_debtors",
            "requires_confirmation": False,
            "speak_text_te": "గ్రామాల వారీగా అప్పుల జాబితాను తెరుస్తున్నాను.",
            "reply_text_en": "Opening Village-wise Customer List.",
            "redirect_url": "/villages",
        }

    # 5. Customer pending balance query ("రమేష్ కి ఇంకా ఎంత అప్పు ఉంది?")
    matched_cust = _match_customer(text, customers)
    if matched_cust and any(
        k in low for k in ("ఎంత", "ఇంకా", "ఉంది", "pending", "balance", "entha", "undi", "ఖాతా", "credit", "appu", "owe", "dues", "how much")
    ) and not nums:
        bal = matched_cust["pending_balance"]
        return {
            "ok": True,
            "intent": "query_customer_credit",
            "requires_confirmation": False,
            "speak_text_te": f"{matched_cust['name']} ({matched_cust['village']}) గారికి ఇంకా {fmt_inr(bal)} అప్పు ఉంది.",
            "reply_text_en": f"{matched_cust['name']} (#{matched_cust['serial_number']}, {matched_cust['village']}) pending balance: {fmt_inr(bal)}.",
            "data": matched_cust,
            "redirect_url": f"/customers/{matched_cust['id']}",
        }

    # 6. Item sale ("ఒక కిలో బియ్యం అమ్మాను" / "2 kg rice అమ్మాను")
    matched_prod = _match_product(text, products)
    if matched_prod and (
        any(k in low for k in ("అమ్మాను", "అమ్మాము", "అమ్మకం", "sold", "sell", "ammanu", "కిలో", "kg", "ప్యాకెట్", "బ్యాగ్", "లీటర్"))
        or not matched_cust
    ):
        qty = nums[0] if nums else 1.0
        unit_price = matched_prod["selling_price"]
        total_est, _, _ = compute_selling_breakdown(
            unit_price,
            qty,
            matched_prod.get("gst_percent", 0.0),
            bool(matched_prod.get("selling_price_is_inclusive", 1)),
        )
        paid = total_est if not matched_cust else 0.0
        if len(nums) >= 2:
            paid = min(nums[1], total_est)

        if matched_cust:
            credit = max(0.0, round(total_est - paid, 2))
            confirm_te = (
                f"{matched_cust['name']} కి {qty:g} {matched_prod['unit']} {matched_prod['name']} "
                f"({fmt_inr(total_est)}) ఇచ్చారు. {fmt_inr(paid)} తీసుకున్నారు. {fmt_inr(credit)} అప్పు. సేవ్ చేయాలా?"
            )
        else:
            confirm_te = (
                f"{qty:g} {matched_prod['unit']} {matched_prod['name']} {fmt_inr(total_est)} కి అమ్మారు. సేవ్ చేయాలా?"
            )

        return {
            "ok": True,
            "intent": "item_sale",
            "requires_confirmation": True,
            "confirm_text_te": confirm_te,
            "confirm_text_en": f"Sell {qty:g} {matched_prod['unit']} of {matched_prod['name']} for {fmt_inr(total_est)}"
            + (f" to {matched_cust['name']} (Paid: {fmt_inr(paid)}, Credit: {fmt_inr(max(0.0, total_est - paid))})" if matched_cust else " (Cash sale)")
            + ". Save?",
            "payload": {
                "intent": "item_sale",
                "product_id": matched_prod["id"],
                "product_name": matched_prod["name"],
                "unit": matched_prod["unit"],
                "quantity": qty,
                "unit_selling_price": unit_price,
                "customer_id": matched_cust["id"] if matched_cust else None,
                "customer_name": matched_cust["name"] if matched_cust else None,
                "total_amount": total_est,
                "paid_amount": paid,
            },
        }

    # 7. Customer Credit Sale vs Credit Payment
    if matched_cust and nums:
        # Distinguish "రమేష్ కి 2000 వస్తువులు ఇచ్చాను" (given goods -> credit sale)
        # vs "రమేష్ 500 రూపాయలు ఇచ్చాడు" (customer gave money -> payment)
        is_sale_goods = any(
            k in low
            for k in ("వస్తువులు", "వస్తువు", "ఇచ్చాను", "ఇచ్చాము", "కొన్నాడు", "అమ్మాను", "goods", "items", "ichanu", "sale", "bill", "gave", "given", "sold")
        )
        is_payment_from_cust = any(
            k in low
            for k in ("ఇచ్చాడు", "ఇచ్చింది", "ఇచ్చారు", "కట్టాడు", "కట్టారు", "వసూలు", "చెల్లించారు", "ichadu", "paid", "payment", "received")
        ) and not is_sale_goods

        if is_payment_from_cust:
            amount = nums[0]
            rem = max(0.0, round(matched_cust["pending_balance"] - amount, 2))
            return {
                "ok": True,
                "intent": "credit_payment",
                "requires_confirmation": True,
                "confirm_text_te": (
                    f"{matched_cust['name']} దగ్గర నుండి {fmt_inr(amount)} అప్పు వసూలు. "
                    f"ఇంకా మిగిలే అప్పు {fmt_inr(rem)}. సేవ్ చేయాలా?"
                ),
                "confirm_text_en": (
                    f"Payment of {fmt_inr(amount)} received from {matched_cust['name']} "
                    f"(Remaining balance: {fmt_inr(rem)}). Save?"
                ),
                "payload": {
                    "intent": "credit_payment",
                    "customer_id": matched_cust["id"],
                    "customer_name": matched_cust["name"],
                    "amount": amount,
                    "previous_pending": matched_cust["pending_balance"],
                },
            }

        # Credit sale (e.g. "రమేష్ కి 2000 రూపాయల వస్తువులు ఇచ్చాను" or with partial cash "500")
        total_amt = nums[0]
        paid_amt = nums[1] if len(nums) >= 2 else 0.0
        paid_amt = min(paid_amt, total_amt)
        credit_amt = round(total_amt - paid_amt, 2)
        return {
            "ok": True,
            "intent": "credit_sale",
            "requires_confirmation": True,
            "confirm_text_te": (
                f"{matched_cust['name']} కి {fmt_inr(total_amt)} వస్తువులు ఇచ్చారు. "
                f"{fmt_inr(paid_amt)} తీసుకున్నారు. {fmt_inr(credit_amt)} అప్పు. సేవ్ చేయాలా?"
            ),
            "confirm_text_en": (
                f"Goods worth {fmt_inr(total_amt)} to {matched_cust['name']}. "
                f"Received: {fmt_inr(paid_amt)}, New Credit: {fmt_inr(credit_amt)}. Save?"
            ),
            "payload": {
                "intent": "credit_sale",
                "customer_id": matched_cust["id"],
                "customer_name": matched_cust["name"],
                "total_amount": total_amt,
                "paid_amount": paid_amt,
                "credit_amount": credit_amt,
                "previous_pending": matched_cust["pending_balance"],
            },
        }

    # Customer search fallback if only customer name was spoken
    if matched_cust:
        return {
            "ok": True,
            "intent": "open_customer",
            "requires_confirmation": False,
            "speak_text_te": f"{matched_cust['name']} ఖాతా తెరుస్తున్నాను. ప్రస్తుత అప్పు {fmt_inr(matched_cust['pending_balance'])}.",
            "reply_text_en": f"Opening {matched_cust['name']} (Pending: {fmt_inr(matched_cust['pending_balance'])}).",
            "redirect_url": f"/customers/{matched_cust['id']}",
            "data": matched_cust,
        }

    return {
        "ok": False,
        "intent": "unknown",
        "requires_confirmation": False,
        "speak_text_te": "క్షమించండి, కమాండ్ అర్థం కాలేదు. కస్టమర్ పేరు లేదా వస్తువు పేరు స్పష్టంగా చెప్పండి.",
        "reply_text_en": f"Could not match a customer, product, or report query from: \"{text}\". Please try one of the example commands.",
    }
