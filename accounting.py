import json
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple

from text_utils import fuzzy_matches_query


def r2(val: float) -> float:
    return round(float(val or 0.0), 2)


def compute_purchase_prices(
    price: float, gst_percent: float, price_is_inclusive: bool = False
) -> Tuple[float, float]:
    """Return (purchase_price_excl_tax, purchase_price_incl_tax)."""
    price = float(price)
    gst = float(gst_percent or 0.0)
    factor = 1.0 + gst / 100.0
    if price_is_inclusive:
        excl = price / factor if factor else price
        incl = price
    else:
        excl = price
        incl = price * factor
    return r2(excl), r2(incl)


def compute_selling_breakdown(
    unit_price: float, quantity: float, gst_percent: float, is_inclusive: bool
) -> Tuple[float, float, float]:
    """Return (line_total_incl_tax, line_total_excl_tax, line_output_gst)."""
    unit_price = float(unit_price)
    quantity = float(quantity)
    gst = float(gst_percent or 0.0)
    factor = 1.0 + gst / 100.0
    if is_inclusive:
        incl = unit_price * quantity
        excl = incl / factor if factor else incl
    else:
        excl = unit_price * quantity
        incl = excl * factor
    output_gst = incl - excl
    return r2(incl), r2(excl), r2(output_gst)


def next_customer_serial_number(conn) -> str:
    row = conn.execute(
        "SELECT serial_number FROM customers ORDER BY CAST(serial_number AS INTEGER) DESC, id DESC LIMIT 1"
    ).fetchone()
    if not row:
        return "001"
    try:
        nxt = int(row["serial_number"]) + 1
    except (TypeError, ValueError):
        cnt = conn.execute("SELECT COUNT(*) AS c FROM customers").fetchone()["c"]
        nxt = cnt + 1
    return f"{nxt:03d}"


def next_item_number(conn) -> str:
    row = conn.execute(
        "SELECT id FROM products ORDER BY id DESC LIMIT 1"
    ).fetchone()
    nxt = (row["id"] + 1) if row else 1
    while True:
        candidate = f"ITM-{nxt:03d}"
        exists = conn.execute(
            "SELECT 1 FROM products WHERE item_number = ?", (candidate,)
        ).fetchone()
        if not exists:
            return candidate
        nxt += 1


def create_product(
    conn,
    *,
    name: str,
    name_te: str = "",
    item_number: str = "",
    unit: str = "piece",
    gst_percent: float = 0.0,
    selling_price: float = 0.0,
    selling_price_is_inclusive: bool = True,
    low_stock_threshold: float = 5.0,
    initial_stock: float = 0.0,
    initial_purchase_price: float = 0.0,
    initial_purchase_is_inclusive: bool = False,
    purchase_date: Optional[str] = None,
    supplier_note: str = "",
    user_id: Optional[int] = None,
) -> int:
    name = name.strip()
    if not name:
        raise ValueError("Item name is required.")
    item_number = (item_number or "").strip() or next_item_number(conn)
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    cur = conn.execute(
        """
        INSERT INTO products (
            item_number, name, name_te, unit, gst_percent,
            selling_price, selling_price_is_inclusive, low_stock_threshold,
            created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            item_number,
            name,
            name_te.strip(),
            unit.strip() or "piece",
            float(gst_percent or 0.0),
            r2(selling_price),
            1 if selling_price_is_inclusive else 0,
            float(low_stock_threshold or 5.0),
            now,
            now,
        ),
    )
    product_id = cur.lastrowid

    if float(initial_stock or 0.0) > 0:
        add_stock_batch(
            conn,
            product_id=product_id,
            quantity=float(initial_stock),
            purchase_price=float(initial_purchase_price or 0.0),
            price_is_inclusive=initial_purchase_is_inclusive,
            gst_percent=float(gst_percent or 0.0),
            purchase_date=purchase_date,
            supplier_note=supplier_note,
            user_id=user_id,
        )
    return product_id


def add_stock_batch(
    conn,
    *,
    product_id: int,
    quantity: float,
    purchase_price: float,
    price_is_inclusive: bool = False,
    gst_percent: Optional[float] = None,
    purchase_date: Optional[str] = None,
    supplier_note: str = "",
    new_selling_price: Optional[float] = None,
    user_id: Optional[int] = None,
) -> int:
    product = conn.execute(
        "SELECT * FROM products WHERE id = ?", (product_id,)
    ).fetchone()
    if not product:
        raise ValueError("Product not found.")
    quantity = float(quantity)
    if quantity <= 0:
        raise ValueError("Stock quantity must be greater than zero.")

    gst = float(product["gst_percent"] if gst_percent is None else gst_percent)
    excl, incl = compute_purchase_prices(purchase_price, gst, price_is_inclusive)

    prev_batch = conn.execute(
        """
        SELECT purchase_price_excl_tax FROM stock_batches
        WHERE product_id = ?
        ORDER BY purchase_date DESC, id DESC LIMIT 1
        """,
        (product_id,),
    ).fetchone()
    prev_excl = prev_batch["purchase_price_excl_tax"] if prev_batch else None

    p_date = (purchase_date or "").strip() or date.today().isoformat()
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    cur = conn.execute(
        """
        INSERT INTO stock_batches (
            product_id, purchase_date, quantity_purchased, quantity_remaining,
            purchase_price_excl_tax, gst_percent, purchase_price_incl_tax,
            previous_price_excl_tax, supplier_note, created_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            product_id,
            p_date,
            quantity,
            quantity,
            excl,
            gst,
            incl,
            prev_excl,
            supplier_note.strip(),
            user_id,
            now,
        ),
    )

    if new_selling_price is not None and float(new_selling_price) > 0:
        conn.execute(
            "UPDATE products SET selling_price = ?, gst_percent = ?, updated_at = ? WHERE id = ?",
            (r2(new_selling_price), gst, now, product_id),
        )
    elif gst_percent is not None:
        conn.execute(
            "UPDATE products SET gst_percent = ?, updated_at = ? WHERE id = ?",
            (gst, now, product_id),
        )
    return cur.lastrowid


def update_stock_batch(
    conn,
    batch_id: int,
    *,
    purchase_date: str,
    quantity_purchased: float,
    quantity_remaining: float,
    purchase_price: float,
    price_is_inclusive: bool = False,
    gst_percent: float = 0.0,
    supplier_note: str = "",
) -> None:
    row = conn.execute("SELECT * FROM stock_batches WHERE id = ?", (batch_id,)).fetchone()
    if not row:
        raise ValueError("Stock batch not found.")
    qty_p = float(quantity_purchased)
    qty_r = float(quantity_remaining)
    if qty_p <= 0:
        raise ValueError("Purchased quantity must be greater than zero.")
    if qty_r < 0 or qty_r > qty_p + 1e-6:
        raise ValueError("Remaining quantity must be between 0 and purchased quantity.")
    gst = max(0.0, float(gst_percent or 0.0))
    excl, incl = compute_purchase_prices(float(purchase_price), gst, price_is_inclusive)
    p_date = (purchase_date or "").strip() or row["purchase_date"]
    conn.execute(
        """
        UPDATE stock_batches
        SET purchase_date = ?,
            quantity_purchased = ?,
            quantity_remaining = ?,
            purchase_price_excl_tax = ?,
            gst_percent = ?,
            purchase_price_incl_tax = ?,
            supplier_note = ?
        WHERE id = ?
        """,
        (
            p_date,
            qty_p,
            qty_r,
            excl,
            gst,
            incl,
            (supplier_note or "").strip(),
            batch_id,
        ),
    )


def get_products_overview(conn, search: str = "") -> List[Dict[str, Any]]:
    query = """
        SELECT p.*,
            COALESCE((SELECT SUM(b.quantity_purchased) FROM stock_batches b WHERE b.product_id = p.id), 0) AS total_purchased,
            COALESCE((SELECT SUM(b.quantity_remaining) FROM stock_batches b WHERE b.product_id = p.id), 0) AS remaining_stock,
            COALESCE((SELECT SUM(si.quantity) FROM sale_items si WHERE si.product_id = p.id), 0) AS total_sold
        FROM products p
        ORDER BY p.name ASC
    """
    rows = conn.execute(query).fetchall()
    q = (search or "").strip()
    if q:
        rows = [
            r for r in rows
            if fuzzy_matches_query(q, r["name"], r["name_te"], r["item_number"])
        ]
    result = []
    for row in rows:
        item = dict(row)
        batches = conn.execute(
            """
            SELECT * FROM stock_batches
            WHERE product_id = ?
            ORDER BY purchase_date ASC, id ASC
            """,
            (row["id"],),
        ).fetchall()

        latest_batch = batches[-1] if batches else None
        prev_batch = batches[-2] if len(batches) >= 2 else None
        active_fifo_batch = next((b for b in batches if b["quantity_remaining"] > 0), latest_batch)

        curr_excl = latest_batch["purchase_price_excl_tax"] if latest_batch else 0.0
        curr_incl = latest_batch["purchase_price_incl_tax"] if latest_batch else 0.0
        prev_excl = prev_batch["purchase_price_excl_tax"] if prev_batch else (
            latest_batch["previous_price_excl_tax"] if latest_batch else None
        )
        prev_incl = prev_batch["purchase_price_incl_tax"] if prev_batch else None

        fifo_cost_excl = active_fifo_batch["purchase_price_excl_tax"] if active_fifo_batch else curr_excl
        _, sell_excl, sell_gst = compute_selling_breakdown(
            row["selling_price"], 1.0, row["gst_percent"], bool(row["selling_price_is_inclusive"])
        )
        sell_incl = r2(sell_excl + sell_gst)
        profit_per_item = r2(sell_excl - fifo_cost_excl) if (latest_batch or row["selling_price"] > 0) else 0.0

        item.update(
            {
                "latest_purchase_excl": r2(curr_excl),
                "latest_purchase_incl": r2(curr_incl),
                "latest_purchase_date": latest_batch["purchase_date"] if latest_batch else None,
                "previous_purchase_excl": r2(prev_excl) if prev_excl is not None else None,
                "previous_purchase_incl": r2(prev_incl) if prev_incl is not None else None,
                "price_diff_excl": r2(curr_excl - prev_excl) if (latest_batch and prev_excl is not None) else None,
                "fifo_cost_excl": r2(fifo_cost_excl),
                "selling_excl": sell_excl,
                "selling_incl": sell_incl,
                "profit_per_item": profit_per_item,
                "is_low_stock": row["remaining_stock"] <= row["low_stock_threshold"],
            }
        )
        result.append(item)
    return result


def get_shop_settings(conn) -> Dict[str, Any]:
    row = conn.execute("SELECT * FROM shop_settings WHERE id = 1").fetchone()
    if row:
        d = dict(row)
        d.setdefault("show_header_shop_details", 0)
        return d
    return {
        "id": 1,
        "shop_name": "Mana Shop",
        "owner_name": "Shop Owner",
        "owner_phone": "",
        "shop_address": "",
        "gstin": "",
        "show_header_shop_details": 0,
        "updated_at": "",
    }


def update_shop_settings(
    conn,
    *,
    shop_name: str,
    owner_name: str,
    owner_phone: str = "",
    shop_address: str = "",
    gstin: str = "",
    show_header_shop_details: Optional[bool] = None,
) -> Dict[str, Any]:
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    if show_header_shop_details is None:
        current = get_shop_settings(conn)
        show_flag = 1 if current.get("show_header_shop_details") else 0
    else:
        show_flag = 1 if show_header_shop_details else 0
    conn.execute(
        """
        INSERT INTO shop_settings (id, shop_name, owner_name, owner_phone, shop_address, gstin, show_header_shop_details, updated_at)
        VALUES (1, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
            shop_name = excluded.shop_name,
            owner_name = excluded.owner_name,
            owner_phone = excluded.owner_phone,
            shop_address = excluded.shop_address,
            gstin = excluded.gstin,
            show_header_shop_details = excluded.show_header_shop_details,
            updated_at = excluded.updated_at
        """,
        (
            (shop_name or "Mana Shop").strip() or "Mana Shop",
            (owner_name or "").strip(),
            (owner_phone or "").strip(),
            (shop_address or "").strip(),
            (gstin or "").strip(),
            show_flag,
            now,
        ),
    )
    return get_shop_settings(conn)


def create_customer(
    conn,
    *,
    name: str,
    village: str,
    mobile: str = "",
    address: str = "",
    name_te: str = "",
    care_of: str = "",
    user_id: Optional[int] = None,
) -> Tuple[int, str]:
    name = name.strip()
    village = village.strip()
    if not name or not village:
        raise ValueError("Customer name and village are required.")
    serial = next_customer_serial_number(conn)
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    cur = conn.execute(
        """
        INSERT INTO customers (serial_number, name, name_te, care_of, mobile, village, address, created_by, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (serial, name, name_te.strip(), care_of.strip(), mobile.strip(), village, address.strip(), user_id, now),
    )
    return cur.lastrowid, serial


def get_customer_summary(conn, customer_id: int) -> Optional[Dict[str, Any]]:
    c = conn.execute("SELECT * FROM customers WHERE id = ?", (customer_id,)).fetchone()
    if not c:
        return None
    sales_agg = conn.execute(
        """
        SELECT
            COALESCE(SUM(total_amount), 0) AS total_purchases,
            COALESCE(SUM(credit_amount), 0) AS total_credit_given,
            COALESCE(SUM(paid_amount), 0) AS cash_paid_on_sales
        FROM sales WHERE customer_id = ?
        """,
        (customer_id,),
    ).fetchone()
    ledger_agg = conn.execute(
        """
        SELECT
            COALESCE(SUM(delta_balance), 0) AS pending_balance,
            COALESCE(SUM(CASE WHEN entry_type IN ('INITIAL_PAYMENT', 'PAYMENT') THEN ABS(delta_balance) ELSE 0 END), 0) AS ledger_paid,
            COALESCE(SUM(CASE WHEN entry_type = 'PAYMENT' THEN ABS(delta_balance) ELSE 0 END), 0) AS later_payments,
            COALESCE(SUM(CASE WHEN entry_type = 'CREDIT_SALE' THEN delta_balance ELSE 0 END), 0) AS total_credit_billed
        FROM credit_ledger WHERE customer_id = ?
        """,
        (customer_id,),
    ).fetchone()

    total_paid = r2(sales_agg["cash_paid_on_sales"] + ledger_agg["later_payments"])
    data = dict(c)
    data.update(
        {
            "total_purchases": r2(sales_agg["total_purchases"]),
            "total_credit_given": r2(sales_agg["total_credit_given"]),
            "total_credit_billed": r2(ledger_agg["total_credit_billed"]),
            "total_paid": total_paid,
            "pending_balance": r2(ledger_agg["pending_balance"]),
        }
    )
    return data


def list_customers(conn, search: str = "", village: str = "", include_deleted: bool = False) -> List[Dict[str, Any]]:
    sql = """
        SELECT c.*,
            COALESCE((SELECT SUM(s.total_amount) FROM sales s WHERE s.customer_id = c.id), 0) AS total_purchases,
            COALESCE((SELECT SUM(s.credit_amount) FROM sales s WHERE s.customer_id = c.id), 0) AS total_credit_given,
            COALESCE((SELECT SUM(s.paid_amount) FROM sales s WHERE s.customer_id = c.id), 0)
              + COALESCE((SELECT SUM(ABS(l.delta_balance)) FROM credit_ledger l WHERE l.customer_id = c.id AND l.entry_type = 'PAYMENT'), 0) AS total_paid,
            COALESCE((SELECT SUM(l.delta_balance) FROM credit_ledger l WHERE l.customer_id = c.id), 0) AS pending_balance
        FROM customers c
        WHERE 1=1
    """
    if not include_deleted:
        sql += " AND c.deleted_at IS NULL"
    params: List[Any] = []
    if village.strip():
        sql += " AND LOWER(c.village) = LOWER(?)"
        params.append(village.strip())
    sql += " ORDER BY CAST(c.serial_number AS INTEGER) ASC, c.id ASC"

    rows = conn.execute(sql, tuple(params)).fetchall()
    q = (search or "").strip()
    if q:
        rows = [
            r for r in rows
            if fuzzy_matches_query(q, r["name"], r["name_te"], r["serial_number"], r["village"], r["mobile"], r["care_of"])
        ]
    result = []
    for r in rows:
        d = dict(r)
        d["total_purchases"] = r2(d["total_purchases"])
        d["total_credit_given"] = r2(d["total_credit_given"])
        d["total_paid"] = r2(d["total_paid"])
        d["pending_balance"] = r2(d["pending_balance"])
        result.append(d)
    return result


def update_customer(
    conn,
    customer_id: int,
    *,
    name: str,
    village: str,
    mobile: str = "",
    address: str = "",
    name_te: str = "",
    care_of: str = "",
) -> Dict[str, Any]:
    cust = get_customer_summary(conn, customer_id)
    if not cust:
        raise ValueError("Customer not found.")
    name = (name or "").strip()
    village = (village or "").strip()
    if not name or not village:
        raise ValueError("Customer name and village are required.")
    conn.execute(
        """
        UPDATE customers
        SET name = ?, name_te = ?, care_of = ?, mobile = ?, village = ?, address = ?
        WHERE id = ?
        """,
        (
            name,
            (name_te or "").strip(),
            (care_of or "").strip(),
            (mobile or "").strip(),
            village,
            (address or "").strip(),
            customer_id,
        ),
    )
    return get_customer_summary(conn, customer_id)


def soft_delete_customer(conn, customer_id: int, reason: str = "") -> Dict[str, Any]:
    cust = get_customer_summary(conn, customer_id)
    if not cust:
        raise ValueError("Customer not found.")
    if cust.get("deleted_at"):
        raise ValueError("Customer is already deleted.")
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    conn.execute(
        "UPDATE customers SET deleted_at = ?, deleted_reason = ? WHERE id = ?",
        (now, (reason or "").strip(), customer_id),
    )
    return {"customer_id": customer_id, "name": cust["name"], "deleted_at": now}


def restore_customer(conn, customer_id: int) -> Dict[str, Any]:
    row = conn.execute("SELECT * FROM customers WHERE id = ?", (customer_id,)).fetchone()
    if not row:
        raise ValueError("Customer not found.")
    if not row["deleted_at"]:
        raise ValueError("Customer is already active.")
    deleted_dt = datetime.strptime(row["deleted_at"][:19], "%Y-%m-%d %H:%M:%S")
    if datetime.now() - deleted_dt > timedelta(days=30):
        raise ValueError("Restore window expired (more than 30 days since deletion).")
    conn.execute(
        "UPDATE customers SET deleted_at = NULL, deleted_reason = '' WHERE id = ?",
        (customer_id,),
    )
    return get_customer_summary(conn, customer_id)


def rename_village(conn, old_name: str, new_name: str) -> int:
    old_clean = (old_name or "").strip()
    new_clean = (new_name or "").strip()
    if not old_clean or not new_clean:
        raise ValueError("Both old and new village names are required.")
    cur = conn.execute(
        """
        UPDATE customers
        SET village = ?
        WHERE deleted_at IS NULL AND LOWER(TRIM(village)) = LOWER(?)
        """,
        (new_clean, old_clean),
    )
    if cur.rowcount == 0:
        raise ValueError("No active customers found in this village.")
    return cur.rowcount


def soft_delete_village(conn, village_name: str, user_id: Optional[int] = None) -> Dict[str, Any]:
    vname = (village_name or "").strip()
    if not vname:
        raise ValueError("Village name is required.")
    rows = conn.execute(
        "SELECT id FROM customers WHERE LOWER(village) = LOWER(?) AND deleted_at IS NULL",
        (vname,),
    ).fetchall()
    if not rows:
        raise ValueError("No active customers found in this village.")
    cids = [r["id"] for r in rows]
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    placeholders = ",".join("?" for _ in cids)
    conn.execute(
        f"UPDATE customers SET deleted_at = ?, deleted_reason = ? WHERE id IN ({placeholders})",
        (now, f"Village deleted: {vname}", *cids),
    )
    cur = conn.execute(
        """
        INSERT INTO deleted_villages (village_name, customer_ids_json, deleted_at, deleted_by)
        VALUES (?, ?, ?, ?)
        """,
        (vname, json.dumps(cids), now, user_id),
    )
    return {
        "deleted_village_id": cur.lastrowid,
        "village_name": vname,
        "customer_count": len(cids),
        "deleted_at": now,
    }


def restore_village(conn, deleted_village_id: int) -> Dict[str, Any]:
    dv = conn.execute(
        "SELECT * FROM deleted_villages WHERE id = ? AND restored_at IS NULL",
        (deleted_village_id,),
    ).fetchone()
    if not dv:
        raise ValueError("Deleted village record not found or already restored.")
    deleted_dt = datetime.strptime(dv["deleted_at"][:19], "%Y-%m-%d %H:%M:%S")
    if datetime.now() - deleted_dt > timedelta(days=30):
        raise ValueError("Restore window expired (more than 30 days since deletion).")
    cids = json.loads(dv["customer_ids_json"] or "[]")
    if cids:
        placeholders = ",".join("?" for _ in cids)
        conn.execute(
            f"UPDATE customers SET deleted_at = NULL, deleted_reason = '' WHERE id IN ({placeholders})",
            tuple(cids),
        )
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    conn.execute(
        "UPDATE deleted_villages SET restored_at = ? WHERE id = ?",
        (now, deleted_village_id),
    )
    return {"village_name": dv["village_name"], "restored_customers": len(cids)}


def list_deleted_records_for_restore(conn) -> Dict[str, List[Dict[str, Any]]]:
    cutoff = (datetime.now() - timedelta(days=30)).strftime("%Y-%m-%d %H:%M:%S")
    now = datetime.now()

    villages_rows = conn.execute(
        """
        SELECT dv.*, u.full_name AS deleted_by_name
        FROM deleted_villages dv
        LEFT JOIN users u ON u.id = dv.deleted_by
        WHERE dv.restored_at IS NULL AND dv.deleted_at >= ?
        ORDER BY dv.deleted_at DESC, dv.id DESC
        """,
        (cutoff,),
    ).fetchall()
    deleted_villages = []
    village_customer_ids = set()
    for vr in villages_rows:
        cids = json.loads(vr["customer_ids_json"] or "[]")
        village_customer_ids.update(cids)
        dt = datetime.strptime(vr["deleted_at"][:19], "%Y-%m-%d %H:%M:%S")
        days_left = max(0, 30 - (now - dt).days)
        d = dict(vr)
        d["customer_count"] = len(cids)
        d["days_left"] = days_left
        deleted_villages.append(d)

    cust_rows = conn.execute(
        """
        SELECT c.*,
            COALESCE((SELECT SUM(l.delta_balance) FROM credit_ledger l WHERE l.customer_id = c.id), 0) AS pending_balance
        FROM customers c
        WHERE c.deleted_at IS NOT NULL AND c.deleted_at >= ?
        ORDER BY c.deleted_at DESC, c.id DESC
        """,
        (cutoff,),
    ).fetchall()
    deleted_customers = []
    for cr in cust_rows:
        dt = datetime.strptime(cr["deleted_at"][:19], "%Y-%m-%d %H:%M:%S")
        days_left = max(0, 30 - (now - dt).days)
        d = dict(cr)
        d["pending_balance"] = r2(d["pending_balance"])
        d["days_left"] = days_left
        d["from_deleted_village"] = cr["id"] in village_customer_ids
        deleted_customers.append(d)

    return {
        "deleted_villages": deleted_villages,
        "deleted_customers": deleted_customers,
    }


def get_villages_summary(conn) -> List[Dict[str, Any]]:
    rows = conn.execute(
        """
        SELECT
            c.village,
            COUNT(c.id) AS customer_count,
            COALESCE(SUM(
                (SELECT COALESCE(SUM(l.delta_balance), 0) FROM credit_ledger l WHERE l.customer_id = c.id)
            ), 0) AS total_pending,
            SUM(CASE WHEN (SELECT COALESCE(SUM(l.delta_balance), 0) FROM credit_ledger l WHERE l.customer_id = c.id) > 0 THEN 1 ELSE 0 END) AS debtors_count
        FROM customers c
        WHERE c.deleted_at IS NULL
        GROUP BY c.village
        ORDER BY c.village COLLATE NOCASE ASC
        """
    ).fetchall()
    result = []
    for r in rows:
        d = dict(r)
        d["total_pending"] = r2(d["total_pending"])
        result.append(d)
    return result


def generate_bill_number(conn) -> str:
    today_tag = date.today().strftime("%Y%m%d")
    prefix = f"MS-{today_tag}-"
    rows = conn.execute(
        "SELECT bill_number FROM sales WHERE bill_number LIKE ?", (f"{prefix}%",)
    ).fetchall()
    max_seq = 0
    for row in rows:
        suffix = (row["bill_number"] or "")[len(prefix):]
        if suffix.isdigit():
            max_seq = max(max_seq, int(suffix))
    return f"{prefix}{max_seq + 1:03d}"


def record_sale(
    conn,
    *,
    items: Optional[List[Dict[str, Any]]] = None,
    custom_items: Optional[List[Dict[str, Any]]] = None,
    customer_id: Optional[int] = None,
    paid_amount: Optional[float] = None,
    cash_paid: Optional[float] = None,
    upi_paid: Optional[float] = None,
    quick_total_amount: Optional[float] = None,
    quick_cost_excl_tax: float = 0.0,
    sale_datetime: Optional[str] = None,
    payment_mode: str = "cash",
    notes: str = "",
    user_id: Optional[int] = None,
) -> Dict[str, Any]:
    """
    Record an itemized FIFO sale, custom written items, or quick lump-sum sale,
    deduct FIFO stock for inventory items, support split Cash + PhonePe/UPI + Credit,
    and append credit_ledger entries if credit is involved.
    """
    items = items or []
    custom_items = custom_items or []
    sale_dt = (sale_datetime or "").strip() or datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    prev_pending = 0.0
    if customer_id is not None:
        cust = get_customer_summary(conn, customer_id)
        if not cust:
            raise ValueError("Customer not found.")
        prev_pending = cust["pending_balance"]

    is_quick = len(items) == 0 and len(custom_items) == 0
    prepared_lines: List[Dict[str, Any]] = []
    prepared_custom_lines: List[Dict[str, Any]] = []
    total_incl = 0.0
    total_excl = 0.0
    total_output_gst = 0.0
    total_cost_excl = 0.0
    total_input_gst = 0.0

    if not is_quick:
        for line in items:
            pid = int(line["product_id"])
            qty = float(line["quantity"])
            if qty <= 0:
                raise ValueError("Quantity must be greater than zero.")
            product = conn.execute("SELECT * FROM products WHERE id = ?", (pid,)).fetchone()
            if not product:
                raise ValueError("Selected product not found.")

            unit_sell = float(
                line.get("unit_selling_price")
                if line.get("unit_selling_price") is not None
                else product["selling_price"]
            )
            is_incl = bool(
                line.get("selling_price_is_inclusive")
                if line.get("selling_price_is_inclusive") is not None
                else product["selling_price_is_inclusive"]
            )
            gst_pct = float(
                line.get("gst_percent")
                if line.get("gst_percent") is not None
                else product["gst_percent"]
            )

            # Check FIFO available stock
            batches = conn.execute(
                """
                SELECT * FROM stock_batches
                WHERE product_id = ? AND quantity_remaining > 0
                ORDER BY purchase_date ASC, id ASC
                """,
                (pid,),
            ).fetchall()
            available = sum(b["quantity_remaining"] for b in batches)
            if available + 1e-9 < qty:
                raise ValueError(
                    f"Insufficient stock for {product['name']} (Available: {available:g} {product['unit']}, Requested: {qty:g})."
                )

            remaining_to_take = qty
            line_cost_excl = 0.0
            line_input_gst = 0.0
            batch_consumptions = []

            for b in batches:
                if remaining_to_take <= 1e-9:
                    break
                take = min(b["quantity_remaining"], remaining_to_take)
                new_rem = round(b["quantity_remaining"] - take, 6)
                if new_rem < 1e-9:
                    new_rem = 0.0
                conn.execute(
                    "UPDATE stock_batches SET quantity_remaining = ? WHERE id = ?",
                    (new_rem, b["id"]),
                )
                c_excl = take * b["purchase_price_excl_tax"]
                c_incl = take * b["purchase_price_incl_tax"]
                line_cost_excl += c_excl
                line_input_gst += (c_incl - c_excl)
                batch_consumptions.append(
                    {
                        "batch_id": b["id"],
                        "quantity_taken": take,
                        "unit_cost_excl_tax": b["purchase_price_excl_tax"],
                        "unit_cost_incl_tax": b["purchase_price_incl_tax"],
                    }
                )
                remaining_to_take -= take

            line_incl, line_excl, line_out_gst = compute_selling_breakdown(
                unit_sell, qty, gst_pct, is_incl
            )
            line_cost_excl = r2(line_cost_excl)
            line_input_gst = r2(line_input_gst)
            line_profit = r2(line_excl - line_cost_excl)

            total_incl += line_incl
            total_excl += line_excl
            total_output_gst += line_out_gst
            total_cost_excl += line_cost_excl
            total_input_gst += line_input_gst

            prepared_lines.append(
                {
                    "product_id": pid,
                    "product_name_snapshot": product["name"],
                    "quantity": qty,
                    "unit_snapshot": product["unit"],
                    "unit_selling_price": r2(unit_sell),
                    "selling_price_is_inclusive": 1 if is_incl else 0,
                    "gst_percent": gst_pct,
                    "line_total_incl_tax": line_incl,
                    "line_total_excl_tax": line_excl,
                    "line_output_gst": line_out_gst,
                    "fifo_cost_excl_tax": line_cost_excl,
                    "fifo_input_gst": line_input_gst,
                    "line_profit": line_profit,
                    "batches": batch_consumptions,
                }
            )
        for cline in custom_items:
            cname = (cline.get("item_name") or "").strip()
            if not cname:
                raise ValueError("Item name is required for written items.")
            cqty = float(cline.get("quantity") or 0)
            cprice = float(cline.get("unit_price") or 0)
            if cqty <= 0 or cprice < 0:
                raise ValueError(f"Invalid quantity or price for '{cname}'.")
            cunit = (cline.get("unit") or "piece").strip() or "piece"
            cl_total = r2(cqty * cprice)
            total_incl += cl_total
            total_excl += cl_total
            prepared_custom_lines.append(
                {
                    "item_name": cname,
                    "quantity": cqty,
                    "unit": cunit,
                    "unit_price": r2(cprice),
                    "line_total": cl_total,
                }
            )
    else:
        if quick_total_amount is None or float(quick_total_amount) <= 0:
            raise ValueError("Please add at least one item or enter a valid total amount.")
        total_incl = r2(float(quick_total_amount))
        total_excl = total_incl
        total_output_gst = 0.0
        total_cost_excl = r2(float(quick_cost_excl_tax or 0.0))
        total_input_gst = 0.0

    total_incl = r2(total_incl)
    total_excl = r2(total_excl)
    total_output_gst = r2(total_output_gst)
    total_cost_excl = r2(total_cost_excl)
    total_input_gst = r2(total_input_gst)

    # Profit uses actual purchase cost when itemized (or cost explicitly supplied for quick entry).
    # For unitemized quick amount or custom-only entries without inventory cost, do not treat revenue as profit.
    if (is_quick or len(prepared_lines) == 0) and total_cost_excl <= 0:
        total_profit = 0.0
    else:
        # Exclude custom item revenue (unknown cost) from FIFO profit so profit isn't inflated
        fifo_sales_excl = sum(p["line_total_excl_tax"] for p in prepared_lines)
        total_profit = r2(fifo_sales_excl - total_cost_excl) if prepared_lines else r2(total_excl - total_cost_excl)

    if cash_paid is not None or upi_paid is not None:
        cash_val = r2(float(cash_paid or 0.0))
        upi_val = r2(float(upi_paid or 0.0))
        if cash_val < 0 or upi_val < 0:
            raise ValueError("Cash and PhonePe/UPI amounts cannot be negative.")
        paid = r2(cash_val + upi_val)
        if cash_val > 0 and upi_val > 0:
            resolved_mode = "cash+upi"
        elif upi_val > 0:
            resolved_mode = "upi"
        else:
            resolved_mode = "cash"
    elif paid_amount is None:
        paid = total_incl
        resolved_mode = payment_mode or "cash"
        cash_val = paid if resolved_mode != "upi" else 0.0
        upi_val = paid if resolved_mode == "upi" else 0.0
    else:
        paid = r2(float(paid_amount))
        resolved_mode = payment_mode or "cash"
        cash_val = paid if resolved_mode != "upi" else 0.0
        upi_val = paid if resolved_mode == "upi" else 0.0

    if paid < 0 or paid > total_incl + 0.01:
        raise ValueError(
            f"Paid amount (₹{paid:,.2f}) cannot be negative or exceed bill total (₹{total_incl:,.2f})."
        )
    if paid > total_incl:
        excess = r2(paid - total_incl)
        paid = total_incl
        if upi_val >= excess:
            upi_val = r2(upi_val - excess)
        else:
            cash_val = r2(max(0.0, cash_val - excess))
    credit = r2(total_incl - paid)

    if credit > 0 and customer_id is None:
        raise ValueError("Please select a customer for a credit (అప్పు) sale.")

    bill_no = generate_bill_number(conn)
    cur = conn.execute(
        """
        INSERT INTO sales (
            bill_number, sale_datetime, customer_id,
            total_amount, total_excl_tax, output_gst_amount,
            total_cost_excl_tax, total_input_gst, total_profit,
            paid_amount, cash_paid, upi_paid, credit_amount, previous_pending_snapshot,
            is_quick_amount_sale, notes, created_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            bill_no,
            sale_dt,
            customer_id,
            total_incl,
            total_excl,
            total_output_gst,
            total_cost_excl,
            total_input_gst,
            total_profit,
            paid,
            cash_val,
            upi_val,
            credit,
            prev_pending,
            1 if is_quick else 0,
            notes.strip(),
            user_id,
            now,
        ),
    )
    sale_id = cur.lastrowid

    for pl in prepared_lines:
        si_cur = conn.execute(
            """
            INSERT INTO sale_items (
                sale_id, product_id, product_name_snapshot, quantity, unit_snapshot,
                unit_selling_price, selling_price_is_inclusive, gst_percent,
                line_total_incl_tax, line_total_excl_tax, line_output_gst,
                fifo_cost_excl_tax, fifo_input_gst, line_profit
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                sale_id,
                pl["product_id"],
                pl["product_name_snapshot"],
                pl["quantity"],
                pl["unit_snapshot"],
                pl["unit_selling_price"],
                pl["selling_price_is_inclusive"],
                pl["gst_percent"],
                pl["line_total_incl_tax"],
                pl["line_total_excl_tax"],
                pl["line_output_gst"],
                pl["fifo_cost_excl_tax"],
                pl["fifo_input_gst"],
                pl["line_profit"],
            ),
        )
        si_id = si_cur.lastrowid
        for bc in pl["batches"]:
            conn.execute(
                """
                INSERT INTO sale_item_batches (
                    sale_item_id, batch_id, quantity_taken, unit_cost_excl_tax, unit_cost_incl_tax
                ) VALUES (?, ?, ?, ?, ?)
                """,
                (
                    si_id,
                    bc["batch_id"],
                    bc["quantity_taken"],
                    bc["unit_cost_excl_tax"],
                    bc["unit_cost_incl_tax"],
                ),
            )

    for cl in prepared_custom_lines:
        conn.execute(
            """
            INSERT INTO sale_custom_items (
                sale_id, item_name, quantity, unit, unit_price, line_total
            ) VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                sale_id,
                cl["item_name"],
                cl["quantity"],
                cl["unit"],
                cl["unit_price"],
                cl["line_total"],
            ),
        )

    if customer_id is not None and credit > 0:
        desc_parts = [f"{p['product_name_snapshot']} x {p['quantity']:g}" for p in prepared_lines]
        desc_parts.extend(f"{c['item_name']} x {c['quantity']:g}" for c in prepared_custom_lines)
        item_desc = ", ".join(desc_parts) if desc_parts else (notes.strip() or "Goods given on credit")
        conn.execute(
            """
            INSERT INTO credit_ledger (
                customer_id, sale_id, entry_date, entry_type,
                display_amount, delta_balance, cash_amount, upi_amount, payment_mode, note, created_by, created_at
            ) VALUES (?, ?, ?, 'CREDIT_SALE', ?, ?, 0.0, 0.0, ?, ?, ?, ?)
            """,
            (
                customer_id,
                sale_id,
                sale_dt,
                total_incl,
                total_incl,
                resolved_mode,
                f"Bill {bill_no}: {item_desc}",
                user_id,
                now,
            ),
        )
        if paid > 0:
            split_parts = []
            if cash_val > 0:
                split_parts.append(f"Cash ₹{cash_val:g}")
            if upi_val > 0:
                split_parts.append(f"PhonePe/UPI ₹{upi_val:g}")
            split_note = f" ({', '.join(split_parts)})" if split_parts else ""
            conn.execute(
                """
                INSERT INTO credit_ledger (
                    customer_id, sale_id, entry_date, entry_type,
                    display_amount, delta_balance, cash_amount, upi_amount, payment_mode, note, created_by, created_at
                ) VALUES (?, ?, ?, 'INITIAL_PAYMENT', ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    customer_id,
                    sale_id,
                    sale_dt,
                    paid,
                    -paid,
                    cash_val,
                    upi_val,
                    resolved_mode,
                    f"Initial payment on Bill {bill_no}{split_note}",
                    user_id,
                    now,
                ),
            )

    new_pending = r2(prev_pending + credit)
    return {
        "sale_id": sale_id,
        "bill_number": bill_no,
        "total_amount": total_incl,
        "paid_amount": paid,
        "cash_paid": cash_val,
        "upi_paid": upi_val,
        "credit_amount": credit,
        "previous_pending": prev_pending,
        "new_pending": new_pending,
        "total_profit": total_profit,
    }


def record_credit_payment(
    conn,
    *,
    customer_id: int,
    sale_id: Optional[int] = None,
    amount: Optional[float] = None,
    cash_amount: Optional[float] = None,
    upi_amount: Optional[float] = None,
    payment_date: Optional[str] = None,
    payment_mode: str = "cash",
    note: str = "",
    user_id: Optional[int] = None,
) -> Dict[str, Any]:
    cust = get_customer_summary(conn, customer_id)
    if not cust:
        raise ValueError("Customer not found.")

    bill_no = None
    if sale_id is not None:
        sale_row = conn.execute(
            "SELECT id, bill_number, customer_id FROM sales WHERE id = ?", (sale_id,)
        ).fetchone()
        if not sale_row or sale_row["customer_id"] != customer_id:
            raise ValueError("Bill not found for this customer.")
        bill_no = sale_row["bill_number"]

    if cash_amount is not None or upi_amount is not None:
        cash_val = r2(float(cash_amount or 0.0))
        upi_val = r2(float(upi_amount or 0.0))
        if cash_val < 0 or upi_val < 0:
            raise ValueError("Cash and PhonePe/UPI amounts cannot be negative.")
        total_paid = r2(cash_val + upi_val)
        if cash_val > 0 and upi_val > 0:
            resolved_mode = "cash+upi"
        elif upi_val > 0:
            resolved_mode = "upi"
        else:
            resolved_mode = "cash"
    else:
        total_paid = r2(float(amount or 0.0))
        resolved_mode = payment_mode or "cash"
        cash_val = total_paid if resolved_mode != "upi" else 0.0
        upi_val = total_paid if resolved_mode == "upi" else 0.0

    if total_paid <= 0:
        raise ValueError("Payment amount must be greater than zero.")

    p_date = (payment_date or "").strip() or datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    if len(p_date) == 10:
        p_date = f"{p_date} {datetime.now().strftime('%H:%M:%S')}"
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    split_parts = []
    if cash_val > 0:
        split_parts.append(f"Cash ₹{cash_val:g}")
    if upi_val > 0:
        split_parts.append(f"PhonePe/UPI ₹{upi_val:g}")
    default_note = f"Payment for Bill {bill_no}" if bill_no else "Credit payment received"
    base_note = note.strip() or default_note
    if bill_no and bill_no not in base_note:
        base_note = f"{base_note} [Bill {bill_no}]"
    full_note = f"{base_note} ({', '.join(split_parts)})" if split_parts else base_note

    conn.execute(
        """
        INSERT INTO credit_ledger (
            customer_id, sale_id, entry_date, entry_type,
            display_amount, delta_balance, cash_amount, upi_amount, payment_mode, note, created_by, created_at
        ) VALUES (?, ?, ?, 'PAYMENT', ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            customer_id,
            sale_id,
            p_date,
            total_paid,
            -total_paid,
            cash_val,
            upi_val,
            resolved_mode,
            full_note,
            user_id,
            now,
        ),
    )
    updated = get_customer_summary(conn, customer_id)
    return {
        "customer_id": customer_id,
        "sale_id": sale_id,
        "bill_number": bill_no,
        "customer_name": cust["name"],
        "previous_pending": cust["pending_balance"],
        "paid_amount": total_paid,
        "cash_amount": cash_val,
        "upi_amount": upi_val,
        "remaining_pending": updated["pending_balance"],
    }


def _build_sale_items_and_payments(conn, sale_row) -> Dict[str, Any]:
    d = dict(sale_row)
    inv_items = conn.execute(
        """
        SELECT product_id, product_name_snapshot AS name, quantity, unit_snapshot AS unit,
               unit_selling_price AS unit_price, selling_price_is_inclusive, gst_percent,
               line_total_incl_tax AS line_total
        FROM sale_items WHERE sale_id = ?
        ORDER BY id ASC
        """,
        (sale_row["id"],),
    ).fetchall()
    cust_items = conn.execute(
        """
        SELECT item_name AS name, quantity, unit, unit_price, line_total
        FROM sale_custom_items WHERE sale_id = ?
        ORDER BY id ASC
        """,
        (sale_row["id"],),
    ).fetchall()
    inv_list = [dict(r) for r in inv_items]
    cust_list = [dict(r) for r in cust_items]
    d["items_list"] = inv_list + cust_list
    d["inv_items_init"] = [
        {
            "product_id": r["product_id"],
            "name": r["name"],
            "unit": r["unit"],
            "quantity": r["quantity"],
            "unit_selling_price": r["unit_price"],
            "gst_percent": r["gst_percent"],
            "is_incl": bool(r["selling_price_is_inclusive"]),
            "isCustom": False,
        }
        for r in inv_list
    ]
    d["custom_items_init"] = [
        {
            "item_name": r["name"],
            "quantity": r["quantity"],
            "unit": r["unit"],
            "unit_price": r["unit_price"],
            "isCustom": True,
        }
        for r in cust_list
    ]

    # Build chronological payment history for this specific bill
    later_rows = conn.execute(
        """
        SELECT l.*, u.full_name AS recorded_by
        FROM credit_ledger l
        LEFT JOIN users u ON u.id = l.created_by
        WHERE l.sale_id = ? AND l.entry_type = 'PAYMENT'
        ORDER BY l.entry_date ASC, l.id ASC
        """,
        (sale_row["id"],),
    ).fetchall()

    timeline = []
    running = r2(d["total_amount"])
    timeline.append(
        {
            "entry_date": d["sale_datetime"],
            "entry_type": "BILL_CREATED",
            "label_te": "వస్తువులు తీసుకున్న తేదీ",
            "label_en": "Items Taken (Bill Total)",
            "amount": r2(d["total_amount"]),
            "cash_amount": 0.0,
            "upi_amount": 0.0,
            "remaining_after": running,
            "note": d.get("notes") or "",
            "recorded_by": d.get("recorded_by") or "",
        }
    )
    if d["paid_amount"] > 0:
        running = r2(max(0.0, running - d["paid_amount"]))
        timeline.append(
            {
                "entry_date": d["sale_datetime"],
                "entry_type": "INITIAL_PAYMENT",
                "label_te": "ఆ రోజు చెల్లించిన మొత్తం",
                "label_en": "Paid on Billing Day",
                "amount": r2(d["paid_amount"]),
                "cash_amount": r2(d.get("cash_paid", 0.0)),
                "upi_amount": r2(d.get("upi_paid", 0.0)),
                "remaining_after": running,
                "note": "Initial payment at billing",
                "recorded_by": d.get("recorded_by") or "",
            }
        )

    later_paid_sum = 0.0
    later_payments = []
    for lr in later_rows:
        amt = r2(lr["display_amount"])
        later_paid_sum = r2(later_paid_sum + amt)
        running = r2(max(0.0, running - amt))
        entry = {
            "id": lr["id"],
            "entry_date": lr["entry_date"],
            "entry_type": "PAYMENT",
            "label_te": "తరువాత కట్టిన మొత్తం",
            "label_en": "Later Payment",
            "amount": amt,
            "cash_amount": r2(lr["cash_amount"]),
            "upi_amount": r2(lr["upi_amount"]),
            "payment_mode": lr["payment_mode"],
            "remaining_after": running,
            "note": lr["note"],
            "recorded_by": lr["recorded_by"] or "",
        }
        timeline.append(entry)
        later_payments.append(entry)

    d["bill_later_paid"] = later_paid_sum
    d["bill_total_paid"] = r2(d["paid_amount"] + later_paid_sum)
    d["bill_remaining"] = r2(max(0.0, d["total_amount"] - d["bill_total_paid"]))
    d["bill_timeline"] = timeline
    d["bill_later_payments"] = later_payments
    return d


def get_bill_detail(conn, sale_id: int) -> Optional[Dict[str, Any]]:
    row = conn.execute(
        """
        SELECT s.*, u.full_name AS recorded_by
        FROM sales s
        LEFT JOIN users u ON u.id = s.created_by
        WHERE s.id = ?
        """,
        (sale_id,),
    ).fetchone()
    if not row:
        return None
    bill = _build_sale_items_and_payments(conn, row)
    bill["customer"] = get_customer_summary(conn, row["customer_id"]) if row["customer_id"] else None
    bill["shop"] = get_shop_settings(conn)
    return bill


def get_customer_sales_with_items(conn, customer_id: int) -> List[Dict[str, Any]]:
    sales_rows = conn.execute(
        """
        SELECT s.*, u.full_name AS recorded_by
        FROM sales s
        LEFT JOIN users u ON u.id = s.created_by
        WHERE s.customer_id = ?
        ORDER BY s.sale_datetime DESC, s.id DESC
        LIMIT 50
        """,
        (customer_id,),
    ).fetchall()
    return [_build_sale_items_and_payments(conn, s) for s in sales_rows]


def update_sale_bill(
    conn,
    sale_id: int,
    *,
    items: Optional[List[Dict[str, Any]]] = None,
    custom_items: Optional[List[Dict[str, Any]]] = None,
    cash_paid: Optional[float] = None,
    upi_paid: Optional[float] = None,
    paid_amount: Optional[float] = None,
    quick_total_amount: Optional[float] = None,
    sale_datetime: Optional[str] = None,
    notes: str = "",
    user_id: Optional[int] = None,
) -> Dict[str, Any]:
    """
    Update items taken and/or day payment on an existing bill:
    1. Restore prior FIFO stock deductions from sale_item_batches.
    2. Re-deduct updated inventory items and save updated written items.
    3. Recalculate totals, Cash/PhonePe split, credit_amount, and sync credit_ledger rows for this sale_id.
    """
    sale = conn.execute("SELECT * FROM sales WHERE id = ?", (sale_id,)).fetchone()
    if not sale:
        raise ValueError("Bill not found.")

    items = items or []
    custom_items = custom_items or []
    is_quick = len(items) == 0 and len(custom_items) == 0

    # Restore previously consumed FIFO batches for this bill
    old_batches = conn.execute(
        """
        SELECT sib.batch_id, sib.quantity_taken
        FROM sale_item_batches sib
        JOIN sale_items si ON si.id = sib.sale_item_id
        WHERE si.sale_id = ?
        """,
        (sale_id,),
    ).fetchall()
    for ob in old_batches:
        conn.execute(
            "UPDATE stock_batches SET quantity_remaining = ROUND(quantity_remaining + ?, 6) WHERE id = ?",
            (ob["quantity_taken"], ob["batch_id"]),
        )
    conn.execute("DELETE FROM sale_items WHERE sale_id = ?", (sale_id,))
    conn.execute("DELETE FROM sale_custom_items WHERE sale_id = ?", (sale_id,))

    prepared_lines: List[Dict[str, Any]] = []
    prepared_custom_lines: List[Dict[str, Any]] = []
    total_incl = 0.0
    total_excl = 0.0
    total_output_gst = 0.0
    total_cost_excl = 0.0
    total_input_gst = 0.0

    if not is_quick:
        for line in items:
            pid = int(line["product_id"])
            qty = float(line["quantity"])
            if qty <= 0:
                raise ValueError("Quantity must be greater than zero.")
            product = conn.execute("SELECT * FROM products WHERE id = ?", (pid,)).fetchone()
            if not product:
                raise ValueError("Selected product not found.")

            unit_sell = float(
                line.get("unit_selling_price")
                if line.get("unit_selling_price") is not None
                else product["selling_price"]
            )
            is_incl = bool(
                line.get("selling_price_is_inclusive")
                if line.get("selling_price_is_inclusive") is not None
                else product["selling_price_is_inclusive"]
            )
            gst_pct = float(
                line.get("gst_percent")
                if line.get("gst_percent") is not None
                else product["gst_percent"]
            )
            batches = conn.execute(
                """
                SELECT * FROM stock_batches
                WHERE product_id = ? AND quantity_remaining > 0
                ORDER BY purchase_date ASC, id ASC
                """,
                (pid,),
            ).fetchall()
            available = sum(b["quantity_remaining"] for b in batches)
            if available + 1e-9 < qty:
                raise ValueError(
                    f"Insufficient stock for {product['name']} (Available: {available:g} {product['unit']}, Requested: {qty:g})."
                )
            remaining_to_take = qty
            line_cost_excl = 0.0
            line_input_gst = 0.0
            batch_consumptions = []
            for b in batches:
                if remaining_to_take <= 1e-9:
                    break
                take = min(b["quantity_remaining"], remaining_to_take)
                new_rem = round(b["quantity_remaining"] - take, 6)
                if new_rem < 1e-9:
                    new_rem = 0.0
                conn.execute(
                    "UPDATE stock_batches SET quantity_remaining = ? WHERE id = ?",
                    (new_rem, b["id"]),
                )
                c_excl = take * b["purchase_price_excl_tax"]
                c_incl = take * b["purchase_price_incl_tax"]
                line_cost_excl += c_excl
                line_input_gst += (c_incl - c_excl)
                batch_consumptions.append(
                    {
                        "batch_id": b["id"],
                        "quantity_taken": take,
                        "unit_cost_excl_tax": b["purchase_price_excl_tax"],
                        "unit_cost_incl_tax": b["purchase_price_incl_tax"],
                    }
                )
                remaining_to_take -= take

            line_incl, line_excl, line_out_gst = compute_selling_breakdown(
                unit_sell, qty, gst_pct, is_incl
            )
            line_cost_excl = r2(line_cost_excl)
            line_input_gst = r2(line_input_gst)
            line_profit = r2(line_excl - line_cost_excl)
            total_incl += line_incl
            total_excl += line_excl
            total_output_gst += line_out_gst
            total_cost_excl += line_cost_excl
            total_input_gst += line_input_gst
            prepared_lines.append(
                {
                    "product_id": pid,
                    "product_name_snapshot": product["name"],
                    "quantity": qty,
                    "unit_snapshot": product["unit"],
                    "unit_selling_price": r2(unit_sell),
                    "selling_price_is_inclusive": 1 if is_incl else 0,
                    "gst_percent": gst_pct,
                    "line_total_incl_tax": line_incl,
                    "line_total_excl_tax": line_excl,
                    "line_output_gst": line_out_gst,
                    "fifo_cost_excl_tax": line_cost_excl,
                    "fifo_input_gst": line_input_gst,
                    "line_profit": line_profit,
                    "batches": batch_consumptions,
                }
            )
        for cline in custom_items:
            cname = (cline.get("item_name") or "").strip()
            if not cname:
                raise ValueError("Item name is required for written items.")
            cqty = float(cline.get("quantity") or 0)
            cprice = float(cline.get("unit_price") or 0)
            if cqty <= 0 or cprice < 0:
                raise ValueError(f"Invalid quantity or price for '{cname}'.")
            cunit = (cline.get("unit") or "piece").strip() or "piece"
            cl_total = r2(cqty * cprice)
            total_incl += cl_total
            total_excl += cl_total
            prepared_custom_lines.append(
                {
                    "item_name": cname,
                    "quantity": cqty,
                    "unit": cunit,
                    "unit_price": r2(cprice),
                    "line_total": cl_total,
                }
            )
    else:
        q_amt = float(quick_total_amount if quick_total_amount is not None else sale["total_amount"])
        if q_amt <= 0:
            raise ValueError("Bill total must be greater than zero.")
        total_incl = r2(q_amt)
        total_excl = total_incl
        total_cost_excl = r2(sale["total_cost_excl_tax"]) if sale["is_quick_amount_sale"] else 0.0

    total_incl = r2(total_incl)
    total_excl = r2(total_excl)
    total_output_gst = r2(total_output_gst)
    total_cost_excl = r2(total_cost_excl)
    total_input_gst = r2(total_input_gst)

    if (is_quick or len(prepared_lines) == 0) and total_cost_excl <= 0:
        total_profit = 0.0
    else:
        fifo_sales_excl = sum(p["line_total_excl_tax"] for p in prepared_lines)
        total_profit = r2(fifo_sales_excl - total_cost_excl) if prepared_lines else r2(total_excl - total_cost_excl)

    if cash_paid is not None or upi_paid is not None:
        cash_val = r2(float(cash_paid or 0.0))
        upi_val = r2(float(upi_paid or 0.0))
        if cash_val < 0 or upi_val < 0:
            raise ValueError("Cash and PhonePe/UPI amounts cannot be negative.")
        paid = r2(cash_val + upi_val)
        resolved_mode = "cash+upi" if (cash_val > 0 and upi_val > 0) else ("upi" if upi_val > 0 else "cash")
    elif paid_amount is not None:
        paid = r2(float(paid_amount))
        resolved_mode = "cash"
        cash_val = paid
        upi_val = 0.0
    else:
        paid = r2(sale["paid_amount"])
        cash_val = r2(sale["cash_paid"])
        upi_val = r2(sale["upi_paid"])
        resolved_mode = "cash+upi" if (cash_val > 0 and upi_val > 0) else ("upi" if upi_val > 0 else "cash")

    if paid < 0 or paid > total_incl + 0.01:
        raise ValueError(
            f"Paid amount (₹{paid:,.2f}) cannot exceed bill total (₹{total_incl:,.2f})."
        )
    paid = min(paid, total_incl)
    credit = r2(total_incl - paid)

    if credit > 0 and sale["customer_id"] is None:
        raise ValueError("Cannot keep pending Appu on a walk-in cash bill without a customer.")

    sale_dt = (sale_datetime or "").strip() or sale["sale_datetime"]
    if len(sale_dt) == 10:
        sale_dt = f"{sale_dt} {sale['sale_datetime'][11:] or '12:00:00'}"

    conn.execute(
        """
        UPDATE sales
        SET sale_datetime = ?, total_amount = ?, total_excl_tax = ?, output_gst_amount = ?,
            total_cost_excl_tax = ?, total_input_gst = ?, total_profit = ?,
            paid_amount = ?, cash_paid = ?, upi_paid = ?, credit_amount = ?,
            is_quick_amount_sale = ?, notes = ?
        WHERE id = ?
        """,
        (
            sale_dt,
            total_incl,
            total_excl,
            total_output_gst,
            total_cost_excl,
            total_input_gst,
            total_profit,
            paid,
            cash_val,
            upi_val,
            credit,
            1 if is_quick else 0,
            notes.strip(),
            sale_id,
        ),
    )

    for pl in prepared_lines:
        si_cur = conn.execute(
            """
            INSERT INTO sale_items (
                sale_id, product_id, product_name_snapshot, quantity, unit_snapshot,
                unit_selling_price, selling_price_is_inclusive, gst_percent,
                line_total_incl_tax, line_total_excl_tax, line_output_gst,
                fifo_cost_excl_tax, fifo_input_gst, line_profit
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                sale_id,
                pl["product_id"],
                pl["product_name_snapshot"],
                pl["quantity"],
                pl["unit_snapshot"],
                pl["unit_selling_price"],
                pl["selling_price_is_inclusive"],
                pl["gst_percent"],
                pl["line_total_incl_tax"],
                pl["line_total_excl_tax"],
                pl["line_output_gst"],
                pl["fifo_cost_excl_tax"],
                pl["fifo_input_gst"],
                pl["line_profit"],
            ),
        )
        si_id = si_cur.lastrowid
        for bc in pl["batches"]:
            conn.execute(
                """
                INSERT INTO sale_item_batches (
                    sale_item_id, batch_id, quantity_taken, unit_cost_excl_tax, unit_cost_incl_tax
                ) VALUES (?, ?, ?, ?, ?)
                """,
                (si_id, bc["batch_id"], bc["quantity_taken"], bc["unit_cost_excl_tax"], bc["unit_cost_incl_tax"]),
            )
    for cl in prepared_custom_lines:
        conn.execute(
            """
            INSERT INTO sale_custom_items (sale_id, item_name, quantity, unit, unit_price, line_total)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (sale_id, cl["item_name"], cl["quantity"], cl["unit"], cl["unit_price"], cl["line_total"]),
        )

    # Sync CREDIT_SALE and INITIAL_PAYMENT rows for this bill in credit_ledger
    if sale["customer_id"] is not None:
        has_later_payments = conn.execute(
            "SELECT 1 FROM credit_ledger WHERE sale_id = ? AND entry_type = 'PAYMENT'",
            (sale_id,),
        ).fetchone() is not None
        conn.execute(
            "DELETE FROM credit_ledger WHERE sale_id = ? AND entry_type IN ('CREDIT_SALE', 'INITIAL_PAYMENT')",
            (sale_id,),
        )
        if credit > 0 or has_later_payments:
            desc_parts = [f"{p['product_name_snapshot']} x {p['quantity']:g}" for p in prepared_lines]
            desc_parts.extend(f"{c['item_name']} x {c['quantity']:g}" for c in prepared_custom_lines)
            item_desc = ", ".join(desc_parts) if desc_parts else (notes.strip() or "Goods given on credit")
            now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            conn.execute(
                """
                INSERT INTO credit_ledger (
                    customer_id, sale_id, entry_date, entry_type,
                    display_amount, delta_balance, cash_amount, upi_amount, payment_mode, note, created_by, created_at
                ) VALUES (?, ?, ?, 'CREDIT_SALE', ?, ?, 0.0, 0.0, ?, ?, ?, ?)
                """,
                (
                    sale["customer_id"],
                    sale_id,
                    sale_dt,
                    total_incl,
                    total_incl,
                    resolved_mode,
                    f"Bill {sale['bill_number']}: {item_desc}",
                    user_id,
                    now,
                ),
            )
            if paid > 0:
                split_parts = []
                if cash_val > 0:
                    split_parts.append(f"Cash ₹{cash_val:g}")
                if upi_val > 0:
                    split_parts.append(f"PhonePe/UPI ₹{upi_val:g}")
                split_note = f" ({', '.join(split_parts)})" if split_parts else ""
                conn.execute(
                    """
                    INSERT INTO credit_ledger (
                        customer_id, sale_id, entry_date, entry_type,
                        display_amount, delta_balance, cash_amount, upi_amount, payment_mode, note, created_by, created_at
                    ) VALUES (?, ?, ?, 'INITIAL_PAYMENT', ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        sale["customer_id"],
                        sale_id,
                        sale_dt,
                        paid,
                        -paid,
                        cash_val,
                        upi_val,
                        resolved_mode,
                        f"Initial payment on Bill {sale['bill_number']}{split_note}",
                        user_id,
                        now,
                    ),
                )

    return get_bill_detail(conn, sale_id)


def update_credit_payment(
    conn,
    ledger_id: int,
    *,
    cash_amount: float,
    upi_amount: float,
    payment_date: Optional[str] = None,
    note: str = "",
) -> Dict[str, Any]:
    row = conn.execute("SELECT * FROM credit_ledger WHERE id = ?", (ledger_id,)).fetchone()
    if not row:
        raise ValueError("Payment entry not found.")
    if row["entry_type"] != "PAYMENT":
        raise ValueError("Only payment entries can be edited here.")

    cash_val = r2(float(cash_amount or 0.0))
    upi_val = r2(float(upi_amount or 0.0))
    if cash_val < 0 or upi_val < 0:
        raise ValueError("Cash and PhonePe/UPI amounts cannot be negative.")
    total_paid = r2(cash_val + upi_val)
    if total_paid <= 0:
        raise ValueError("Payment amount must be greater than zero.")
    resolved_mode = "cash+upi" if (cash_val > 0 and upi_val > 0) else ("upi" if upi_val > 0 else "cash")

    p_date = (payment_date or "").strip() or row["entry_date"]
    if len(p_date) == 10:
        p_date = f"{p_date} {row['entry_date'][11:] or '12:00:00'}"

    split_parts = []
    if cash_val > 0:
        split_parts.append(f"Cash ₹{cash_val:g}")
    if upi_val > 0:
        split_parts.append(f"PhonePe/UPI ₹{upi_val:g}")
    clean_note = (note or "").strip() or "Credit payment received"
    # Avoid duplicating trailing split parens if user left old note
    if "(" in clean_note and clean_note.endswith(")") and ("Cash ₹" in clean_note or "PhonePe/UPI ₹" in clean_note):
        clean_note = clean_note[: clean_note.rfind("(")].strip()
    full_note = f"{clean_note} ({', '.join(split_parts)})" if split_parts else clean_note

    conn.execute(
        """
        UPDATE credit_ledger
        SET entry_date = ?, display_amount = ?, delta_balance = ?,
            cash_amount = ?, upi_amount = ?, payment_mode = ?, note = ?
        WHERE id = ?
        """,
        (p_date, total_paid, -total_paid, cash_val, upi_val, resolved_mode, full_note, ledger_id),
    )
    updated_cust = get_customer_summary(conn, row["customer_id"])
    return {
        "ledger_id": ledger_id,
        "customer_id": row["customer_id"],
        "sale_id": row["sale_id"],
        "paid_amount": total_paid,
        "remaining_pending": updated_cust["pending_balance"],
    }


def record_credit_adjustment(
    conn,
    *,
    customer_id: int,
    delta_amount: float,
    reason: str,
    adjustment_date: Optional[str] = None,
    user_id: Optional[int] = None,
) -> Dict[str, Any]:
    """Append an auditable correction without deleting or altering prior history."""
    cust = get_customer_summary(conn, customer_id)
    if not cust:
        raise ValueError("Customer not found.")
    delta = r2(float(delta_amount))
    if delta == 0:
        raise ValueError("Adjustment amount cannot be zero.")
    reason = reason.strip()
    if not reason:
        raise ValueError("A reason note is required for any credit adjustment.")

    a_date = (adjustment_date or "").strip() or datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    if len(a_date) == 10:
        a_date = f"{a_date} {datetime.now().strftime('%H:%M:%S')}"
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    conn.execute(
        """
        INSERT INTO credit_ledger (
            customer_id, sale_id, entry_date, entry_type,
            display_amount, delta_balance, payment_mode, note, created_by, created_at
        ) VALUES (?, NULL, ?, 'ADJUSTMENT', ?, ?, 'adjustment', ?, ?, ?)
        """,
        (
            customer_id,
            a_date,
            abs(delta),
            delta,
            reason,
            user_id,
            now,
        ),
    )
    updated = get_customer_summary(conn, customer_id)
    return {
        "customer_id": customer_id,
        "previous_pending": cust["pending_balance"],
        "delta": delta,
        "remaining_pending": updated["pending_balance"],
    }


def get_daily_report(conn, target_date: Optional[str] = None) -> Dict[str, Any]:
    day = (target_date or "").strip() or date.today().isoformat()
    like_day = f"{day}%"

    sales_summary = conn.execute(
        """
        SELECT
            COUNT(*) AS bill_count,
            COALESCE(SUM(total_amount), 0) AS total_sales,
            COALESCE(SUM(paid_amount), 0) AS cash_from_sales,
            COALESCE(SUM(cash_paid), 0) AS sales_cash_only,
            COALESCE(SUM(upi_paid), 0) AS sales_upi_only,
            COALESCE(SUM(credit_amount), 0) AS new_credit,
            COALESCE(SUM(total_profit), 0) AS total_profit,
            COALESCE(SUM(output_gst_amount), 0) AS output_gst,
            COALESCE(SUM(total_input_gst), 0) AS input_gst
        FROM sales
        WHERE sale_datetime LIKE ?
        """,
        (like_day,),
    ).fetchone()

    old_credit_agg = conn.execute(
        """
        SELECT
            COALESCE(SUM(ABS(delta_balance)), 0) AS collected,
            COALESCE(SUM(cash_amount), 0) AS old_cash_only,
            COALESCE(SUM(upi_amount), 0) AS old_upi_only
        FROM credit_ledger
        WHERE entry_type = 'PAYMENT' AND entry_date LIKE ?
        """,
        (like_day,),
    ).fetchone()
    old_credit_collected = old_credit_agg["collected"]

    items_sold = conn.execute(
        """
        SELECT
            si.product_id,
            si.product_name_snapshot AS product_name,
            si.unit_snapshot AS unit,
            SUM(si.quantity) AS qty_sold,
            SUM(si.line_total_incl_tax) AS sales_incl_tax,
            SUM(si.line_total_excl_tax) AS sales_excl_tax,
            SUM(si.fifo_cost_excl_tax) AS cost_excl_tax,
            SUM(si.line_profit) AS profit
        FROM sale_items si
        JOIN sales s ON s.id = si.sale_id
        WHERE s.sale_datetime LIKE ?
        GROUP BY si.product_id, si.product_name_snapshot, si.unit_snapshot
        ORDER BY sales_incl_tax DESC
        """,
        (like_day,),
    ).fetchall()

    sales_today_rows = conn.execute(
        """
        SELECT s.id, s.bill_number, s.sale_datetime, s.total_amount, s.cash_paid, s.upi_paid,
               s.paid_amount, s.credit_amount, s.total_profit, s.notes,
               c.id AS customer_id, c.serial_number, c.name AS customer_name, c.village
        FROM sales s
        LEFT JOIN customers c ON c.id = s.customer_id
        WHERE s.sale_datetime LIKE ?
        ORDER BY s.sale_datetime DESC, s.id DESC
        """,
        (like_day,),
    ).fetchall()

    sales_today = []
    for sr in sales_today_rows:
        sd = dict(sr)
        si_rows = conn.execute(
            "SELECT product_name_snapshot AS name, quantity, unit_snapshot AS unit FROM sale_items WHERE sale_id = ?",
            (sr["id"],),
        ).fetchall()
        ci_rows = conn.execute(
            "SELECT item_name AS name, quantity, unit FROM sale_custom_items WHERE sale_id = ?",
            (sr["id"],),
        ).fetchall()
        all_parts = [f"{r['name']} × {r['quantity']:g} {r['unit']}" for r in list(si_rows) + list(ci_rows)]
        sd["items_summary"] = ", ".join(all_parts) if all_parts else (sr["notes"] or "Quick sale")
        sales_today.append(sd)

    custom_items_sold = conn.execute(
        """
        SELECT sci.item_name AS product_name, sci.unit,
               SUM(sci.quantity) AS qty_sold,
               SUM(sci.line_total) AS sales_incl_tax
        FROM sale_custom_items sci
        JOIN sales s ON s.id = sci.sale_id
        WHERE s.sale_datetime LIKE ?
        GROUP BY sci.item_name, sci.unit
        ORDER BY sales_incl_tax DESC
        """,
        (like_day,),
    ).fetchall()

    credit_sales_today = conn.execute(
        """
        SELECT s.id, s.bill_number, s.sale_datetime, s.total_amount, s.paid_amount,
               s.credit_amount, s.previous_pending_snapshot,
               c.id AS customer_id, c.serial_number, c.name AS customer_name, c.village
        FROM sales s
        JOIN customers c ON c.id = s.customer_id
        WHERE s.sale_datetime LIKE ? AND s.credit_amount > 0
        ORDER BY s.sale_datetime DESC, s.id DESC
        """,
        (like_day,),
    ).fetchall()

    payments_today = conn.execute(
        """
        SELECT l.id, l.entry_date, l.display_amount, l.payment_mode, l.note,
               c.id AS customer_id, c.serial_number, c.name AS customer_name, c.village
        FROM credit_ledger l
        JOIN customers c ON c.id = l.customer_id
        WHERE l.entry_type = 'PAYMENT' AND l.entry_date LIKE ?
        ORDER BY l.entry_date DESC, l.id DESC
        """,
        (like_day,),
    ).fetchall()

    cash_from_sales = r2(sales_summary["cash_from_sales"])
    old_collected = r2(old_credit_collected)
    total_cash_received = r2(cash_from_sales + old_collected)
    cash_only_received = r2(sales_summary["sales_cash_only"] + old_credit_agg["old_cash_only"])
    upi_only_received = r2(sales_summary["sales_upi_only"] + old_credit_agg["old_upi_only"])

    return {
        "date": day,
        "bill_count": sales_summary["bill_count"],
        "total_sales": r2(sales_summary["total_sales"]),
        "cash_from_sales": cash_from_sales,
        "old_credit_collected": old_collected,
        "cash_received": total_cash_received,
        "cash_only_received": cash_only_received,
        "upi_only_received": upi_only_received,
        "new_credit": r2(sales_summary["new_credit"]),
        "total_profit": r2(sales_summary["total_profit"]),
        "output_gst": r2(sales_summary["output_gst"]),
        "input_gst": r2(sales_summary["input_gst"]),
        "items_sold": [dict(r) for r in items_sold],
        "custom_items_sold": [dict(r) for r in custom_items_sold],
        "sales_today": sales_today,
        "credit_sales_today": [dict(r) for r in credit_sales_today],
        "payments_today": [dict(r) for r in payments_today],
    }


def _aggregate_sales_period(conn, where_clause: str = "1=1", params: Tuple[Any, ...] = ()) -> Dict[str, Any]:
    row = conn.execute(
        f"""
        SELECT
            COUNT(*) AS bill_count,
            COALESCE(SUM(total_amount), 0) AS sales_incl_tax,
            COALESCE(SUM(total_excl_tax), 0) AS sales_excl_tax,
            COALESCE(SUM(output_gst_amount), 0) AS output_gst,
            COALESCE(SUM(total_cost_excl_tax), 0) AS cost_excl_tax,
            COALESCE(SUM(total_input_gst), 0) AS input_gst,
            COALESCE(SUM(total_profit), 0) AS profit,
            COALESCE(SUM(paid_amount), 0) AS cash_on_sales,
            COALESCE(SUM(credit_amount), 0) AS credit_given
        FROM sales
        WHERE {where_clause}
        """,
        params,
    ).fetchone()
    return {
        "bill_count": row["bill_count"],
        "sales_incl_tax": r2(row["sales_incl_tax"]),
        "sales_excl_tax": r2(row["sales_excl_tax"]),
        "output_gst": r2(row["output_gst"]),
        "cost_excl_tax": r2(row["cost_excl_tax"]),
        "input_gst": r2(row["input_gst"]),
        "cost_incl_tax": r2(row["cost_excl_tax"] + row["input_gst"]),
        "net_gst": r2(row["output_gst"] - row["input_gst"]),
        "profit": r2(row["profit"]),
        "cash_on_sales": r2(row["cash_on_sales"]),
        "credit_given": r2(row["credit_given"]),
    }


def get_profit_reports(
    conn,
    *,
    target_date: Optional[str] = None,
    target_month: Optional[str] = None,
    target_year: Optional[str] = None,
) -> Dict[str, Any]:
    today_str = (target_date or "").strip() or date.today().isoformat()
    month_str = (target_month or "").strip() or today_str[:7]
    year_str = (target_year or "").strip() or today_str[:4]

    daily = _aggregate_sales_period(conn, "sale_datetime LIKE ?", (f"{today_str}%",))
    monthly = _aggregate_sales_period(conn, "sale_datetime LIKE ?", (f"{month_str}%",))
    yearly = _aggregate_sales_period(conn, "sale_datetime LIKE ?", (f"{year_str}%",))
    all_time = _aggregate_sales_period(conn)

    # Total eligible purchase GST across ALL stock purchased (not just sold)
    purchases_gst = conn.execute(
        """
        SELECT
            COALESCE(SUM(quantity_purchased * purchase_price_excl_tax), 0) AS total_purchased_excl,
            COALESCE(SUM(quantity_purchased * purchase_price_incl_tax), 0) AS total_purchased_incl,
            COALESCE(SUM(quantity_remaining * purchase_price_excl_tax), 0) AS unsold_cost_excl,
            COALESCE(SUM(quantity_remaining * purchase_price_incl_tax), 0) AS unsold_cost_incl
        FROM stock_batches
        """
    ).fetchone()

    unsold_retail_rows = conn.execute(
        """
        SELECT p.selling_price, p.gst_percent, p.selling_price_is_inclusive,
               COALESCE(SUM(b.quantity_remaining), 0) AS rem_qty
        FROM products p
        LEFT JOIN stock_batches b ON b.product_id = p.id
        GROUP BY p.id
        """
    ).fetchall()
    unsold_retail_incl = 0.0
    for ur in unsold_retail_rows:
        if ur["rem_qty"] > 0:
            incl, _, _ = compute_selling_breakdown(
                ur["selling_price"],
                ur["rem_qty"],
                ur["gst_percent"],
                bool(ur["selling_price_is_inclusive"]),
            )
            unsold_retail_incl += incl

    item_profits = conn.execute(
        """
        SELECT
            p.id,
            p.item_number,
            p.name,
            p.name_te,
            p.unit,
            COALESCE(SUM(si.quantity), 0) AS qty_sold,
            COALESCE(SUM(si.line_total_incl_tax), 0) AS sales_incl_tax,
            COALESCE(SUM(si.line_total_excl_tax), 0) AS sales_excl_tax,
            COALESCE(SUM(si.line_output_gst), 0) AS output_gst,
            COALESCE(SUM(si.fifo_cost_excl_tax), 0) AS cost_excl_tax,
            COALESCE(SUM(si.fifo_input_gst), 0) AS input_gst,
            COALESCE(SUM(si.line_profit), 0) AS profit
        FROM products p
        LEFT JOIN sale_items si ON si.product_id = p.id
        GROUP BY p.id
        ORDER BY profit DESC, p.name ASC
        """
    ).fetchall()

    total_outstanding_credit = conn.execute(
        """
        SELECT COALESCE(SUM(l.delta_balance), 0) AS bal
        FROM credit_ledger l
        JOIN customers c ON c.id = l.customer_id
        WHERE c.deleted_at IS NULL
        """
    ).fetchone()["bal"]

    products_overview = get_products_overview(conn)

    return {
        "filters": {"date": today_str, "month": month_str, "year": year_str},
        "daily": daily,
        "monthly": monthly,
        "yearly": yearly,
        "all_time": all_time,
        "purchases_summary": {
            "total_purchased_excl_tax": r2(purchases_gst["total_purchased_excl"]),
            "total_purchased_incl_tax": r2(purchases_gst["total_purchased_incl"]),
            "total_eligible_purchase_gst": r2(
                purchases_gst["total_purchased_incl"] - purchases_gst["total_purchased_excl"]
            ),
            "unsold_inventory_cost_excl": r2(purchases_gst["unsold_cost_excl"]),
            "unsold_inventory_cost_incl": r2(purchases_gst["unsold_cost_incl"]),
            "unsold_inventory_retail_value": r2(unsold_retail_incl),
        },
        "total_outstanding_credit": r2(total_outstanding_credit),
        "item_profits": [dict(r) for r in item_profits],
        "price_comparisons": [
            p for p in products_overview if p["latest_purchase_date"] is not None
        ],
    }
