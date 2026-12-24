import json
import os
import secrets
import sqlite3
from datetime import date, datetime
from functools import wraps

from flask import (
    Flask,
    flash,
    g,
    jsonify,
    redirect,
    render_template,
    request,
    send_file,
    session,
    url_for,
)
from werkzeug.security import check_password_hash, generate_password_hash

from accounting import (
    add_stock_batch,
    create_customer,
    create_product,
    get_bill_detail,
    get_customer_sales_with_items,
    get_customer_summary,
    get_daily_report,
    get_products_overview,
    get_profit_reports,
    get_shop_settings,
    get_villages_summary,
    list_customers,
    list_deleted_records_for_restore,
    r2,
    record_credit_adjustment,
    record_credit_payment,
    record_sale,
    rename_village,
    restore_customer,
    restore_village,
    soft_delete_customer,
    soft_delete_village,
    update_credit_payment,
    update_customer,
    update_sale_bill,
    update_shop_settings,
    update_stock_batch,
)
from db import BASE_DIR, get_connection, get_db_path, init_db
from text_utils import extract_numbers, fuzzy_matches_query
from voice_parser import fmt_inr, parse_voice_command


def create_app(test_config=None):
    app = Flask(__name__)
    app.config["TEMPLATES_AUTO_RELOAD"] = True
    secret_file = os.path.join(BASE_DIR, "data", ".secret_key")
    if test_config and test_config.get("SECRET_KEY"):
        app.config["SECRET_KEY"] = test_config["SECRET_KEY"]
    elif os.environ.get("MANASHOP_SECRET_KEY"):
        app.config["SECRET_KEY"] = os.environ["MANASHOP_SECRET_KEY"]
    else:
        os.makedirs(os.path.dirname(secret_file), exist_ok=True)
        if os.path.exists(secret_file):
            with open(secret_file, "r", encoding="utf-8") as f:
                app.config["SECRET_KEY"] = f.read().strip()
        else:
            key = secrets.token_hex(32)
            with open(secret_file, "w", encoding="utf-8") as f:
                f.write(key)
            app.config["SECRET_KEY"] = key

    if test_config:
        app.config.update(test_config)

    init_db(get_db_path(app.config))

    def get_db():
        if "db" not in g:
            g.db = get_connection(get_db_path(app.config))
        return g.db

    @app.teardown_appcontext
    def close_db(exception=None):
        db = g.pop("db", None)
        if db is not None:
            db.close()

    @app.template_filter("inr")
    def inr_filter(value):
        return fmt_inr(value)

    @app.template_filter("qty")
    def qty_filter(value):
        val = float(value or 0.0)
        if abs(val - round(val)) < 1e-6:
            return f"{int(round(val))}"
        return f"{val:.2f}".rstrip("0").rstrip(".")

    @app.template_filter("dmy")
    def dmy_filter(value):
        if not value:
            return ""
        text = str(value).strip()
        date_part = text[:10]
        try:
            return datetime.strptime(date_part, "%Y-%m-%d").strftime("%d/%m/%Y")
        except ValueError:
            return text

    @app.template_filter("dmy_dt")
    def dmy_dt_filter(value):
        if not value:
            return ""
        text = str(value).strip()
        date_part = text[:10]
        try:
            formatted = datetime.strptime(date_part, "%Y-%m-%d").strftime("%d/%m/%Y")
        except ValueError:
            return text
        rest = text[10:].strip(" T")
        if rest and not rest.startswith("00:00"):
            return f"{formatted} {rest[:5]}"
        return formatted

    @app.before_request
    def load_logged_in_user():
        user_id = session.get("user_id")
        if user_id is None:
            g.user = None
        else:
            g.user = get_db().execute(
                "SELECT id, username, full_name, role, language_pref, is_active FROM users WHERE id = ?",
                (user_id,),
            ).fetchone()
            if g.user and not g.user["is_active"]:
                session.clear()
                g.user = None

    def active_lang() -> str:
        raw = g.user["language_pref"] if g.user else session.get("lang", "both")
        return raw if raw in ("both", "en", "te") else "both"

    def tr(te_text: str, en_text: str) -> str:
        pref = active_lang()
        if pref == "en":
            return en_text
        if pref == "te":
            return te_text
        if te_text and en_text and te_text != en_text:
            return f"{te_text} / {en_text}"
        return en_text or te_text

    @app.context_processor
    def inject_language_helpers():
        pref = active_lang()

        def display_name(name, name_te=""):
            te = (name_te or "").strip()
            en = (name or "").strip()
            if pref == "te" and te:
                return te
            return en or te

        shop = get_shop_settings(get_db())
        return {"lang": pref, "t": tr, "dn": display_name, "shop": shop}

    def login_required(view):
        @wraps(view)
        def wrapped(*args, **kwargs):
            if g.user is None:
                if request.path.startswith("/api/"):
                    return jsonify({"ok": False, "error": "Authentication required"}), 401
                return redirect(url_for("login"))
            return view(*args, **kwargs)

        return wrapped

    def admin_required(view):
        @wraps(view)
        def wrapped(*args, **kwargs):
            if g.user is None:
                return redirect(url_for("login"))
            if g.user["role"] != "admin":
                flash(tr("యూజర్ నిర్వహణ షాప్ అడ్మిన్‌కు మాత్రమే.", "Only the shop admin can access user management."), "error")
                return redirect(url_for("dashboard"))
            return view(*args, **kwargs)

        return wrapped

    # ---------------- Authentication ----------------

    @app.route("/login", methods=["GET", "POST"])
    def login():
        if g.user is not None:
            return redirect(url_for("dashboard"))
        if request.method == "POST":
            username = (request.form.get("username") or "").strip()
            password = request.form.get("password") or ""
            db = get_db()
            user = db.execute(
                "SELECT * FROM users WHERE username = ?", (username,)
            ).fetchone()
            if user is None or not user["is_active"] or not check_password_hash(user["password_hash"], password):
                flash(tr("యూజర్ పేరు లేదా పాస్‌వర్డ్ తప్పు.", "Invalid username or password."), "error")
            else:
                session.clear()
                session["user_id"] = user["id"]
                return redirect(url_for("dashboard"))
        return render_template("login.html")

    def _safe_next_url(raw_url: str, fallback: str) -> str:
        url = (raw_url or "").strip()
        if url.startswith("/") and not url.startswith("//"):
            return url
        return fallback

    @app.route("/language", methods=["POST"])
    def set_language():
        raw = request.form.get("language_pref", "both")
        pref = raw if raw in ("both", "en", "te") else "both"
        if g.user is not None:
            db = get_db()
            db.execute(
                "UPDATE users SET language_pref = ? WHERE id = ?",
                (pref, g.user["id"]),
            )
            db.commit()
        else:
            session["lang"] = pref
        fallback = url_for("dashboard" if g.user else "login")
        return redirect(_safe_next_url(request.form.get("next", ""), fallback))

    @app.route("/logout")
    def logout():
        session.clear()
        return redirect(url_for("login"))

    # ---------------- Dashboard ----------------

    @app.route("/")
    @login_required
    def dashboard():
        db = get_db()
        today_str = request.args.get("date") or date.today().isoformat()
        daily = get_daily_report(db, today_str)
        products = get_products_overview(db)
        low_stock = [p for p in products if p["is_low_stock"]]
        customers = list_customers(db)
        total_pending_all = r2(sum(c["pending_balance"] for c in customers))
        return render_template(
            "dashboard.html",
            daily=daily,
            products=products,
            low_stock=low_stock,
            customers=customers,
            total_pending_all=total_pending_all,
        )

    # ---------------- Products & Stock ----------------

    @app.route("/products")
    @login_required
    def products_page():
        db = get_db()
        search = request.args.get("q", "")
        products = get_products_overview(db, search=search)
        return render_template(
            "products.html",
            products=products,
            search=search,
            today=date.today().isoformat(),
        )

    @app.route("/products/add", methods=["POST"])
    @login_required
    def add_product_route():
        db = get_db()
        try:
            create_product(
                db,
                name=request.form.get("name", ""),
                name_te=request.form.get("name_te", ""),
                item_number=request.form.get("item_number", ""),
                unit=request.form.get("unit", "piece"),
                gst_percent=float(request.form.get("gst_percent") or 0),
                selling_price=float(request.form.get("selling_price") or 0),
                selling_price_is_inclusive=request.form.get("selling_price_is_inclusive", "1") == "1",
                low_stock_threshold=float(request.form.get("low_stock_threshold") or 5),
                initial_stock=float(request.form.get("initial_stock") or 0),
                initial_purchase_price=float(request.form.get("initial_purchase_price") or 0),
                initial_purchase_is_inclusive=request.form.get("initial_purchase_is_inclusive", "0") == "1",
                purchase_date=request.form.get("purchase_date") or date.today().isoformat(),
                supplier_note=request.form.get("supplier_note", ""),
                user_id=g.user["id"],
            )
            db.commit()
            flash(tr("వస్తువు విజయవంతంగా జోడించబడింది!", "Product added successfully!"), "success")
        except Exception as exc:
            db.rollback()
            flash(tr(f"వస్తువును జోడించలేకపోయాము: {exc}", f"Could not add product: {exc}"), "error")
        return redirect(url_for("products_page"))

    @app.route("/products/<int:product_id>/stock", methods=["POST"])
    @login_required
    def add_stock_route(product_id):
        db = get_db()
        try:
            new_sell_raw = request.form.get("new_selling_price", "").strip()
            new_sell = float(new_sell_raw) if new_sell_raw else None
            gst_raw = request.form.get("gst_percent", "").strip()
            gst_val = float(gst_raw) if gst_raw else None
            add_stock_batch(
                db,
                product_id=product_id,
                quantity=float(request.form.get("quantity") or 0),
                purchase_price=float(request.form.get("purchase_price") or 0),
                price_is_inclusive=request.form.get("price_is_inclusive", "0") == "1",
                gst_percent=gst_val,
                purchase_date=request.form.get("purchase_date") or date.today().isoformat(),
                supplier_note=request.form.get("supplier_note", ""),
                new_selling_price=new_sell,
                user_id=g.user["id"],
            )
            db.commit()
            flash(tr("కొత్త స్టాక్ బ్యాచ్ జోడించబడింది!", "New stock batch added and FIFO history preserved!"), "success")
        except Exception as exc:
            db.rollback()
            flash(tr(f"స్టాక్ జోడించడం విఫలమైంది: {exc}", f"Could not add stock: {exc}"), "error")
        fallback = url_for("product_detail", product_id=product_id)
        return redirect(_safe_next_url(request.form.get("next", ""), fallback))

    @app.route("/products/<int:product_id>/update", methods=["POST"])
    @login_required
    def update_product_route(product_id):
        db = get_db()
        try:
            name = request.form.get("name", "").strip()
            if not name:
                raise ValueError("Item name is required.")
            item_number = request.form.get("item_number", "").strip()
            now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            if item_number:
                db.execute(
                    """
                    UPDATE products
                    SET item_number = ?, name = ?, name_te = ?, unit = ?, gst_percent = ?,
                        selling_price = ?, selling_price_is_inclusive = ?,
                        low_stock_threshold = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        item_number,
                        name,
                        request.form.get("name_te", "").strip(),
                        request.form.get("unit", "piece").strip() or "piece",
                        float(request.form.get("gst_percent") or 0),
                        r2(float(request.form.get("selling_price") or 0)),
                        1 if request.form.get("selling_price_is_inclusive", "1") == "1" else 0,
                        float(request.form.get("low_stock_threshold") or 5),
                        now,
                        product_id,
                    ),
                )
            else:
                db.execute(
                    """
                    UPDATE products
                    SET name = ?, name_te = ?, unit = ?, gst_percent = ?,
                        selling_price = ?, selling_price_is_inclusive = ?,
                        low_stock_threshold = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        name,
                        request.form.get("name_te", "").strip(),
                        request.form.get("unit", "piece").strip() or "piece",
                        float(request.form.get("gst_percent") or 0),
                        r2(float(request.form.get("selling_price") or 0)),
                        1 if request.form.get("selling_price_is_inclusive", "1") == "1" else 0,
                        float(request.form.get("low_stock_threshold") or 5),
                        now,
                        product_id,
                    ),
                )
            db.commit()
            flash(tr("వస్తువు వివరాలు అప్‌డేట్ చేయబడ్డాయి.", "Product details updated."), "success")
        except Exception as exc:
            db.rollback()
            flash(tr(f"అప్‌డేట్ విఫలమైంది: {exc}", f"Update failed: {exc}"), "error")
        return redirect(url_for("product_detail", product_id=product_id))

    @app.route("/products/<int:product_id>/batches/<int:batch_id>/edit", methods=["POST"])
    @login_required
    def update_batch_route(product_id, batch_id):
        db = get_db()
        try:
            update_stock_batch(
                db,
                batch_id,
                purchase_date=request.form.get("purchase_date", "").strip(),
                quantity_purchased=float(request.form.get("quantity_purchased") or 0),
                quantity_remaining=float(request.form.get("quantity_remaining") or 0),
                purchase_price=float(request.form.get("purchase_price") or 0),
                price_is_inclusive=(request.form.get("price_is_inclusive", "0") == "1"),
                gst_percent=float(request.form.get("gst_percent") or 0),
                supplier_note=request.form.get("supplier_note", ""),
            )
            db.commit()
            flash(tr("స్టాక్ బ్యాచ్ వివరాలు మార్చబడ్డాయి.", "Stock batch updated."), "success")
        except Exception as exc:
            db.rollback()
            flash(tr(f"బ్యాచ్ మార్పు విఫలమైంది: {exc}", f"Could not update batch: {exc}"), "error")
        return redirect(url_for("product_detail", product_id=product_id))

    @app.route("/products/<int:product_id>")
    @login_required
    def product_detail(product_id):
        db = get_db()
        items = get_products_overview(db)
        product = next((p for p in items if p["id"] == product_id), None)
        if not product:
            flash(tr("వస్తువు కనబడలేదు.", "Product not found."), "error")
            return redirect(url_for("products_page"))

        batches = db.execute(
            """
            SELECT b.*, u.full_name AS added_by_name
            FROM stock_batches b
            LEFT JOIN users u ON u.id = b.created_by
            WHERE b.product_id = ?
            ORDER BY b.purchase_date DESC, b.id DESC
            """,
            (product_id,),
        ).fetchall()

        sales_history = db.execute(
            """
            SELECT si.*, s.bill_number, s.sale_datetime, c.name AS customer_name
            FROM sale_items si
            JOIN sales s ON s.id = si.sale_id
            LEFT JOIN customers c ON c.id = s.customer_id
            WHERE si.product_id = ?
            ORDER BY s.sale_datetime DESC, si.id DESC
            LIMIT 50
            """,
            (product_id,),
        ).fetchall()

        return render_template(
            "product_detail.html",
            product=product,
            batches=batches,
            sales_history=sales_history,
            today=date.today().isoformat(),
        )

    # ---------------- Sales & Billing ----------------

    def _parse_split_payments(form):
        cash_raw = (form.get("cash_paid") or "").strip()
        upi_raw = (form.get("upi_paid") or "").strip()
        paid_raw = (form.get("paid_amount") or "").strip()
        if cash_raw != "" or upi_raw != "":
            return (
                float(cash_raw or 0),
                float(upi_raw or 0),
                None,
            )
        return (
            None,
            None,
            float(paid_raw) if paid_raw != "" else None,
        )

    def _record_bill_from_form(db, form, customer_id):
        mode = form.get("sale_mode", "itemized")
        cash_paid, upi_paid, paid_amount = _parse_split_payments(form)
        payment_mode = form.get("payment_mode", "cash")
        notes = form.get("notes", "")

        if mode == "quick":
            quick_total = float(form.get("quick_total_amount") or 0)
            quick_cost = float(form.get("quick_cost_excl_tax") or 0)
            return record_sale(
                db,
                items=[],
                custom_items=[],
                customer_id=customer_id,
                paid_amount=paid_amount,
                cash_paid=cash_paid,
                upi_paid=upi_paid,
                quick_total_amount=quick_total,
                quick_cost_excl_tax=quick_cost,
                payment_mode=payment_mode,
                notes=notes,
                user_id=g.user["id"],
            )

        items = json.loads(form.get("items_json") or "[]")
        custom_items = json.loads(form.get("custom_items_json") or "[]")
        if not items and not custom_items:
            pid = (form.get("single_product_id") or "").strip()
            qty = (form.get("single_quantity") or "").strip()
            if pid and qty:
                items = [{"product_id": int(pid), "quantity": float(qty)}]
        return record_sale(
            db,
            items=items,
            custom_items=custom_items,
            customer_id=customer_id,
            paid_amount=paid_amount,
            cash_paid=cash_paid,
            upi_paid=upi_paid,
            payment_mode=payment_mode,
            notes=notes,
            user_id=g.user["id"],
        )

    @app.route("/sales", methods=["GET", "POST"])
    @login_required
    def sales_page():
        db = get_db()
        if request.method == "POST":
            try:
                cust_raw = request.form.get("customer_id", "").strip()
                customer_id = int(cust_raw) if cust_raw else None
                res = _record_bill_from_form(db, request.form, customer_id)
                db.commit()
                msg_en = f"Bill {res['bill_number']} saved! Total: {fmt_inr(res['total_amount'])}, Paid: {fmt_inr(res['paid_amount'])}"
                msg_te = f"బిల్ {res['bill_number']} సేవ్ అయింది! మొత్తం: {fmt_inr(res['total_amount'])}, చెల్లించినది: {fmt_inr(res['paid_amount'])}"
                if res["credit_amount"] > 0:
                    msg_en += f", New Credit: {fmt_inr(res['credit_amount'])} (Total Pending: {fmt_inr(res['new_pending'])})"
                    msg_te += f", కొత్త అప్పు: {fmt_inr(res['credit_amount'])} (మొత్తం బాకీ: {fmt_inr(res['new_pending'])})"
                flash(tr(msg_te, msg_en), "success")
                return redirect(url_for("sales_page"))
            except Exception as exc:
                db.rollback()
                flash(tr(f"అమ్మకం సేవ్ చేయలేకపోయాము: {exc}", f"Could not save sale: {exc}"), "error")

        products = get_products_overview(db)
        customers = list_customers(db)
        recent_sales = db.execute(
            """
            SELECT s.*, c.name AS customer_name, c.serial_number, c.village, u.full_name AS recorded_by
            FROM sales s
            LEFT JOIN customers c ON c.id = s.customer_id
            LEFT JOIN users u ON u.id = s.created_by
            ORDER BY s.sale_datetime DESC, s.id DESC
            LIMIT 30
            """
        ).fetchall()
        return render_template(
            "sales.html",
            products=products,
            customers=customers,
            recent_sales=recent_sales,
        )

    # ---------------- Customers & Villages & Appu Ledger ----------------

    @app.route("/customers")
    @login_required
    def customers_page():
        db = get_db()
        search = request.args.get("q", "")
        village = request.args.get("village", "")
        customers = list_customers(db, search=search, village=village)
        villages = get_villages_summary(db)
        products = get_products_overview(db)
        return render_template(
            "customers.html",
            customers=customers,
            villages=villages,
            products=products,
            search=search,
            selected_village=village,
        )

    @app.route("/customers/add", methods=["POST"])
    @login_required
    def add_customer_route():
        db = get_db()
        try:
            cid, serial = create_customer(
                db,
                name=request.form.get("name", ""),
                name_te=request.form.get("name_te", ""),
                care_of=request.form.get("care_of", ""),
                village=request.form.get("village", ""),
                mobile=request.form.get("mobile", ""),
                address=request.form.get("address", ""),
                user_id=g.user["id"],
            )
            items = json.loads(request.form.get("items_json") or "[]")
            custom_items = json.loads(request.form.get("custom_items_json") or "[]")
            quick_raw = (request.form.get("quick_total_amount") or "").strip()
            has_initial_purchase = bool(items or custom_items or (quick_raw and float(quick_raw) > 0))
            bill_msg = ""
            if has_initial_purchase:
                if not items and not custom_items and quick_raw and float(quick_raw) > 0:
                    cash_paid, upi_paid, paid_amount = _parse_split_payments(request.form)
                    res = record_sale(
                        db,
                        items=[],
                        custom_items=[],
                        customer_id=cid,
                        paid_amount=paid_amount,
                        cash_paid=cash_paid,
                        upi_paid=upi_paid,
                        quick_total_amount=float(quick_raw),
                        notes=request.form.get("notes", ""),
                        user_id=g.user["id"],
                    )
                else:
                    res = _record_bill_from_form(db, request.form, cid)
                bill_msg_en = (
                    f" Bill {res['bill_number']} saved (Total: {fmt_inr(res['total_amount'])}, "
                    f"Paid: {fmt_inr(res['paid_amount'])}, Appu: {fmt_inr(res['credit_amount'])})."
                )
                bill_msg_te = (
                    f" బిల్ {res['bill_number']} సేవ్ అయింది (మొత్తం: {fmt_inr(res['total_amount'])}, "
                    f"చెల్లించినది: {fmt_inr(res['paid_amount'])}, అప్పు: {fmt_inr(res['credit_amount'])})."
                )
            else:
                bill_msg_en = ""
                bill_msg_te = ""
            db.commit()
            flash(
                tr(
                    f"కస్టమర్ #{serial} నంబర్‌తో నమోదు చేయబడ్డారు!{bill_msg_te}",
                    f"Customer registered with permanent serial #{serial}!{bill_msg_en}",
                ),
                "success",
            )
            return redirect(url_for("customer_detail", customer_id=cid))
        except Exception as exc:
            db.rollback()
            flash(tr(f"కస్టమర్‌ను జోడించలేకపోయాము: {exc}", f"Could not add customer: {exc}"), "error")
            return redirect(url_for("customers_page"))

    @app.route("/villages")
    @login_required
    def villages_page():
        db = get_db()
        search = request.args.get("q", "").strip()
        villages = get_villages_summary(db)
        if search:
            villages = [v for v in villages if fuzzy_matches_query(search, v["village"])]
        selected = request.args.get("village", "").strip()
        only_debtors = request.args.get("debtors", "") == "1"
        customers = []
        if selected:
            customers = list_customers(db, search=search, village=selected)
            if only_debtors:
                customers = [c for c in customers if c["pending_balance"] > 0]
        return render_template(
            "villages.html",
            villages=villages,
            selected_village=selected,
            customers=customers,
            only_debtors=only_debtors,
            search=search,
        )

    @app.route("/villages/rename", methods=["POST"])
    @login_required
    def rename_village_route():
        db = get_db()
        old_name = (request.form.get("old_village_name") or "").strip()
        new_name = (request.form.get("new_village_name") or "").strip()
        try:
            cnt = rename_village(db, old_name, new_name)
            db.commit()
            flash(
                tr(
                    f"గ్రామం పేరు '{old_name}' నుండి '{new_name}' కు మార్చబడింది ({cnt} కస్టమర్లు).",
                    f"Village renamed from '{old_name}' to '{new_name}' ({cnt} customers).",
                ),
                "success",
            )
            return redirect(url_for("villages_page", village=new_name))
        except Exception as exc:
            db.rollback()
            flash(tr(f"గ్రామం పేరు మార్చలేకపోయాము: {exc}", f"Could not rename village: {exc}"), "error")
            return redirect(url_for("villages_page", village=old_name))

    @app.route("/villages/delete", methods=["POST"])
    @login_required
    def delete_village_route():
        db = get_db()
        village_name = (request.form.get("village_name") or "").strip()
        try:
            res = soft_delete_village(db, village_name, user_id=g.user["id"])
            db.commit()
            flash(
                tr(
                    f"గ్రామం '{res['village_name']}' ({res['customer_count']} కస్టమర్లు) తొలగించబడింది. సెట్టింగ్స్‌లో 30 రోజుల్లోపు తిరిగి పొందవచ్చు.",
                    f"Village '{res['village_name']}' ({res['customer_count']} customers) deleted. You can restore it within 30 days in Settings.",
                ),
                "success",
            )
        except Exception as exc:
            db.rollback()
            flash(tr(f"గ్రామం తొలగించలేకపోయాము: {exc}", f"Could not delete village: {exc}"), "error")
        return redirect(url_for("villages_page"))

    @app.route("/customers/<int:customer_id>")
    @login_required
    def customer_detail(customer_id):
        db = get_db()
        customer = get_customer_summary(db, customer_id)
        if not customer or customer.get("deleted_at"):
            flash(tr("కస్టమర్ కనబడలేదు.", "Customer not found."), "error")
            return redirect(url_for("customers_page"))

        ledger_rows = db.execute(
            """
            SELECT l.*, u.full_name AS recorded_by
            FROM credit_ledger l
            LEFT JOIN users u ON u.id = l.created_by
            WHERE l.customer_id = ?
            ORDER BY l.entry_date ASC, l.id ASC
            """,
            (customer_id,),
        ).fetchall()

        # Compute running balance chronologically
        running = 0.0
        ledger_with_balance = []
        for row in ledger_rows:
            running = r2(running + row["delta_balance"])
            d = dict(row)
            d["running_balance"] = running
            ledger_with_balance.append(d)
        ledger_with_balance.reverse()  # Show latest at top for readability while preserving order

        customer_sales = get_customer_sales_with_items(db, customer_id)
        products = get_products_overview(db)

        return render_template(
            "customer_detail.html",
            customer=customer,
            ledger=ledger_with_balance,
            customer_sales=customer_sales,
            products=products,
            today=date.today().isoformat(),
        )

    @app.route("/customers/<int:customer_id>/sell", methods=["POST"])
    @login_required
    def customer_sell_route(customer_id):
        db = get_db()
        try:
            res = _record_bill_from_form(db, request.form, customer_id)
            db.commit()
            msg_en = f"Bill {res['bill_number']} saved! Total: {fmt_inr(res['total_amount'])}, Paid: {fmt_inr(res['paid_amount'])}"
            msg_te = f"బిల్ {res['bill_number']} సేవ్ అయింది! మొత్తం: {fmt_inr(res['total_amount'])}, చెల్లించినది: {fmt_inr(res['paid_amount'])}"
            if res["credit_amount"] > 0:
                msg_en += f", New Appu: {fmt_inr(res['credit_amount'])} (Total Pending: {fmt_inr(res['new_pending'])})"
                msg_te += f", కొత్త అప్పు: {fmt_inr(res['credit_amount'])} (మొత్తం బాకీ: {fmt_inr(res['new_pending'])})"
            flash(tr(msg_te, msg_en), "success")
        except Exception as exc:
            db.rollback()
            flash(tr(f"వస్తువులను నమోదు చేయలేకపోయాము: {exc}", f"Could not record items: {exc}"), "error")
        return redirect(url_for("customer_detail", customer_id=customer_id))

    @app.route("/customers/<int:customer_id>/edit", methods=["POST"])
    @login_required
    def edit_customer_route(customer_id):
        db = get_db()
        try:
            update_customer(
                db,
                customer_id,
                name=request.form.get("name", ""),
                name_te=request.form.get("name_te", ""),
                care_of=request.form.get("care_of", ""),
                village=request.form.get("village", ""),
                mobile=request.form.get("mobile", ""),
                address=request.form.get("address", ""),
            )
            db.commit()
            flash(tr("కస్టమర్ వివరాలు అప్‌డేట్ అయ్యాయి.", "Customer details updated."), "success")
        except Exception as exc:
            db.rollback()
            flash(tr(f"అప్‌డేట్ చేయలేకపోయాము: {exc}", f"Could not update customer: {exc}"), "error")
        return redirect(url_for("customer_detail", customer_id=customer_id))

    @app.route("/customers/<int:customer_id>/delete", methods=["POST"])
    @login_required
    def delete_customer_route(customer_id):
        db = get_db()
        try:
            res = soft_delete_customer(db, customer_id, reason=request.form.get("reason", ""))
            db.commit()
            flash(
                tr(
                    f"కస్టమర్ '{res['name']}' తొలగించబడ్డారు. సెట్టింగ్స్‌లో 30 రోజుల్లోపు తిరిగి పొందవచ్చు.",
                    f"Customer '{res['name']}' deleted. You can restore within 30 days in Settings.",
                ),
                "success",
            )
        except Exception as exc:
            db.rollback()
            flash(tr(f"తొలగించలేకపోయాము: {exc}", f"Could not delete customer: {exc}"), "error")
        return redirect(_safe_next_url(request.form.get("next", ""), url_for("customers_page")))

    @app.route("/bills/<int:sale_id>")
    @login_required
    def bill_detail(sale_id):
        db = get_db()
        bill = get_bill_detail(db, sale_id)
        if not bill:
            flash(tr("బిల్లు కనబడలేదు.", "Bill not found."), "error")
            return redirect(url_for("sales_page"))
        products = get_products_overview(db)
        return render_template(
            "bill_detail.html",
            bill=bill,
            products=products,
            today=date.today().isoformat(),
        )

    @app.route("/bills/<int:sale_id>/edit", methods=["POST"])
    @login_required
    def edit_bill_route(sale_id):
        db = get_db()
        try:
            items = json.loads(request.form.get("items_json") or "[]")
            custom_items = json.loads(request.form.get("custom_items_json") or "[]")
            cash_paid, upi_paid, paid_amount = _parse_split_payments(request.form)
            quick_raw = (request.form.get("quick_total_amount") or "").strip()
            quick_total = float(quick_raw) if quick_raw else None
            update_sale_bill(
                db,
                sale_id,
                items=items,
                custom_items=custom_items,
                cash_paid=cash_paid,
                upi_paid=upi_paid,
                paid_amount=paid_amount,
                quick_total_amount=quick_total,
                sale_datetime=request.form.get("sale_datetime", ""),
                notes=request.form.get("notes", ""),
                user_id=g.user["id"],
            )
            db.commit()
            flash(tr("బిల్లు వస్తువులు మరియు చెల్లింపు అప్‌డేట్ అయ్యాయి.", "Bill items and payment updated."), "success")
        except Exception as exc:
            db.rollback()
            flash(tr(f"బిల్లు మార్చలేకపోయాము: {exc}", f"Could not update bill: {exc}"), "error")
        return redirect(url_for("bill_detail", sale_id=sale_id))

    @app.route("/ledger/<int:ledger_id>/edit", methods=["POST"])
    @login_required
    def edit_ledger_payment_route(ledger_id):
        db = get_db()
        try:
            res = update_credit_payment(
                db,
                ledger_id,
                cash_amount=float(request.form.get("cash_amount") or 0),
                upi_amount=float(request.form.get("upi_amount") or 0),
                payment_date=request.form.get("payment_date") or "",
                note=request.form.get("note", ""),
            )
            db.commit()
            flash(
                tr(
                    f"చెల్లింపు ₹{res['paid_amount']:g} కు అప్‌డేట్ అయింది! మిగిలిన బాకీ: {fmt_inr(res['remaining_pending'])}.",
                    f"Payment updated to {fmt_inr(res['paid_amount'])}! Remaining balance: {fmt_inr(res['remaining_pending'])}.",
                ),
                "success",
            )
            default_dest = url_for("customer_detail", customer_id=res["customer_id"])
        except Exception as exc:
            db.rollback()
            flash(tr(f"చెల్లింపును మార్చలేకపోయాము: {exc}", f"Could not update payment: {exc}"), "error")
            default_dest = url_for("customers_page")
        return redirect(_safe_next_url(request.form.get("next", ""), default_dest))

    @app.route("/customers/<int:customer_id>/pay", methods=["POST"])
    @login_required
    def customer_pay_route(customer_id):
        db = get_db()
        sale_id_raw = (request.form.get("sale_id") or "").strip()
        sale_id = int(sale_id_raw) if sale_id_raw else None
        try:
            cash_raw = (request.form.get("cash_amount") or "").strip()
            upi_raw = (request.form.get("upi_amount") or "").strip()
            amt_raw = (request.form.get("amount") or "").strip()
            if cash_raw != "" or upi_raw != "":
                res = record_credit_payment(
                    db,
                    customer_id=customer_id,
                    sale_id=sale_id,
                    cash_amount=float(cash_raw or 0),
                    upi_amount=float(upi_raw or 0),
                    payment_date=request.form.get("payment_date") or date.today().isoformat(),
                    note=request.form.get("note", ""),
                    user_id=g.user["id"],
                )
            else:
                res = record_credit_payment(
                    db,
                    customer_id=customer_id,
                    sale_id=sale_id,
                    amount=float(amt_raw or 0),
                    payment_date=request.form.get("payment_date") or date.today().isoformat(),
                    payment_mode=request.form.get("payment_mode", "cash"),
                    note=request.form.get("note", ""),
                    user_id=g.user["id"],
                )
            db.commit()
            flash(
                tr(
                    f"{fmt_inr(res['paid_amount'])} చెల్లింపు నమోదైంది! మిగిలిన బాకీ: {fmt_inr(res['remaining_pending'])}.",
                    f"Payment of {fmt_inr(res['paid_amount'])} recorded! Remaining balance: {fmt_inr(res['remaining_pending'])}.",
                ),
                "success",
            )
        except Exception as exc:
            db.rollback()
            flash(tr(f"చెల్లింపు విఫలమైంది: {exc}", f"Payment failed: {exc}"), "error")
        next_url = request.form.get("next") or ""
        if next_url.startswith("/") and not next_url.startswith("//"):
            return redirect(next_url)
        return redirect(url_for("customer_detail", customer_id=customer_id))

    @app.route("/customers/<int:customer_id>/adjust", methods=["POST"])
    @login_required
    def customer_adjust_route(customer_id):
        db = get_db()
        try:
            direction = request.form.get("direction", "reduce")
            raw_amt = abs(float(request.form.get("amount") or 0))
            delta = -raw_amt if direction == "reduce" else raw_amt
            res = record_credit_adjustment(
                db,
                customer_id=customer_id,
                delta_amount=delta,
                reason=request.form.get("reason", ""),
                adjustment_date=request.form.get("adjustment_date") or date.today().isoformat(),
                user_id=g.user["id"],
            )
            db.commit()
            flash(
                tr(
                    f"{fmt_inr(delta)} సర్దుబాటు నమోదైంది. మిగిలిన బాకీ: {fmt_inr(res['remaining_pending'])}.",
                    f"Recorded adjustment of {fmt_inr(delta)}. Remaining balance: {fmt_inr(res['remaining_pending'])}.",
                ),
                "success",
            )
        except Exception as exc:
            db.rollback()
            flash(tr(f"సర్దుబాటు విఫలమైంది: {exc}", f"Adjustment failed: {exc}"), "error")
        return redirect(url_for("customer_detail", customer_id=customer_id))

    # ---------------- Reports ----------------

    @app.route("/reports")
    @login_required
    def reports_page():
        db = get_db()
        today_str = request.args.get("date") or date.today().isoformat()
        month_str = request.args.get("month") or today_str[:7]
        year_str = request.args.get("year") or today_str[:4]
        reports = get_profit_reports(
            db,
            target_date=today_str,
            target_month=month_str,
            target_year=year_str,
        )
        return render_template("reports.html", reports=reports)

    # ---------------- Admin & Backups ----------------

    @app.route("/admin")
    @login_required
    def admin_page():
        db = get_db()
        users = []
        if g.user["role"] == "admin":
            users = db.execute(
                "SELECT id, username, full_name, role, language_pref, is_active, created_at FROM users ORDER BY id ASC"
            ).fetchall()
        backup_dir = app.config.get("BACKUP_DIR") or os.path.join(BASE_DIR, "backups")
        backups = []
        if os.path.exists(backup_dir):
            backups = sorted(
                [f for f in os.listdir(backup_dir) if f.endswith(".db")],
                reverse=True,
            )[:15]
        deleted_records = list_deleted_records_for_restore(db)
        return render_template("admin.html", users=users, backups=backups, deleted_records=deleted_records)

    @app.route("/admin/restore/customer/<int:customer_id>", methods=["POST"])
    @login_required
    def restore_customer_route(customer_id):
        db = get_db()
        try:
            cust = restore_customer(db, customer_id)
            db.commit()
            flash(
                tr(
                    f"కస్టమర్ '{cust['name']}' (#{cust['serial_number']}) తిరిగి పునరుద్ధరించబడ్డారు.",
                    f"Customer '{cust['name']}' (#{cust['serial_number']}) restored.",
                ),
                "success",
            )
        except Exception as exc:
            db.rollback()
            flash(tr(f"పునరుద్ధరించలేకపోయాము: {exc}", f"Could not restore customer: {exc}"), "error")
        return redirect(url_for("admin_page") + "#restore-bin")

    @app.route("/admin/restore/village/<int:deleted_village_id>", methods=["POST"])
    @login_required
    def restore_village_route(deleted_village_id):
        db = get_db()
        try:
            res = restore_village(db, deleted_village_id)
            db.commit()
            flash(
                tr(
                    f"గ్రామం '{res['village_name']}' ({res['restored_customers']} కస్టమర్లు) తిరిగి పునరుద్ధరించబడింది.",
                    f"Village '{res['village_name']}' ({res['restored_customers']} customers) restored.",
                ),
                "success",
            )
        except Exception as exc:
            db.rollback()
            flash(tr(f"గ్రామాన్ని పునరుద్ధరించలేకపోయాము: {exc}", f"Could not restore village: {exc}"), "error")
        return redirect(url_for("admin_page") + "#restore-bin")

    @app.route("/admin/shop", methods=["POST"])
    @login_required
    def admin_update_shop():
        db = get_db()
        update_shop_settings(
            db,
            shop_name=request.form.get("shop_name", "Mana Shop"),
            owner_name=request.form.get("owner_name", ""),
            owner_phone=request.form.get("owner_phone", ""),
            shop_address=request.form.get("shop_address", ""),
            gstin=request.form.get("gstin", ""),
            show_header_shop_details=(request.form.get("show_header_shop_details") == "1"),
        )
        db.commit()
        flash(tr("షాప్ మరియు యజమాని వివరాలు సేవ్ అయ్యాయి.", "Shop & owner details updated."), "success")
        return redirect(url_for("admin_page"))

    @app.route("/admin/language", methods=["POST"])
    @login_required
    def change_own_language():
        raw = request.form.get("language_pref", "both")
        pref = raw if raw in ("both", "en", "te") else "both"
        db = get_db()
        db.execute(
            "UPDATE users SET language_pref = ? WHERE id = ?",
            (pref, g.user["id"]),
        )
        db.commit()
        labels = {
            "both": "Telugu + English (తెలుగు + English)",
            "en": "Language set to English.",
            "te": "భాష తెలుగుకు మార్చబడింది.",
        }
        flash(labels[pref], "success")
        return redirect(_safe_next_url(request.form.get("next", ""), url_for("admin_page")))

    @app.route("/admin/users/add", methods=["POST"])
    @admin_required
    def admin_add_user():
        db = get_db()
        username = (request.form.get("username") or "").strip()
        full_name = (request.form.get("full_name") or "").strip()
        password = request.form.get("password") or ""
        role = request.form.get("role", "family")
        raw_pref = request.form.get("language_pref", "both")
        language_pref = raw_pref if raw_pref in ("both", "en", "te") else "both"
        if role not in ("admin", "family"):
            role = "family"
        if not username or not full_name or len(password) < 6:
            flash(tr("యూజర్ పేరు, పూర్తి పేరు, మరియు కనీసం 6 అక్షరాల పాస్‌వర్డ్ అవసరం.", "Username, full name, and password (min 6 chars) are required."), "error")
            return redirect(url_for("admin_page"))
        try:
            now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            db.execute(
                """
                INSERT INTO users (username, full_name, password_hash, role, language_pref, is_active, created_at)
                VALUES (?, ?, ?, ?, ?, 1, ?)
                """,
                (username, full_name, generate_password_hash(password), role, language_pref, now),
            )
            db.commit()
            flash(tr(f"కుటుంబ యూజర్ '{username}' సృష్టించబడింది.", f"Family user '{username}' created."), "success")
        except sqlite3.IntegrityError:
            db.rollback()
            flash(tr(f"యూజర్ పేరు '{username}' ఇప్పటికే ఉంది.", f"Username '{username}' already exists."), "error")
        return redirect(url_for("admin_page"))

    @app.route("/admin/users/<int:user_id>/language", methods=["POST"])
    @admin_required
    def admin_user_language(user_id):
        raw = request.form.get("language_pref", "both")
        pref = raw if raw in ("both", "en", "te") else "both"
        db = get_db()
        db.execute(
            "UPDATE users SET language_pref = ? WHERE id = ?",
            (pref, user_id),
        )
        db.commit()
        flash(tr("యూజర్ భాష ప్రాధాన్యత అప్‌డేట్ చేయబడింది.", "User language preference updated."), "success")
        return redirect(url_for("admin_page"))

    @app.route("/admin/users/<int:user_id>/toggle", methods=["POST"])
    @admin_required
    def admin_toggle_user(user_id):
        if user_id == g.user["id"]:
            flash(tr("మీ స్వంత యాక్టివ్ అడ్మిన్ ఖాతాను నిలిపివేయలేరు.", "You cannot deactivate your own active admin account."), "error")
            return redirect(url_for("admin_page"))
        db = get_db()
        db.execute(
            "UPDATE users SET is_active = CASE WHEN is_active = 1 THEN 0 ELSE 1 END WHERE id = ?",
            (user_id,),
        )
        db.commit()
        flash(tr("యూజర్ స్థితి అప్‌డేట్ చేయబడింది.", "User status updated."), "success")
        return redirect(url_for("admin_page"))

    @app.route("/admin/users/<int:user_id>/reset_password", methods=["POST"])
    @admin_required
    def admin_reset_password(user_id):
        new_pw = request.form.get("new_password") or ""
        if len(new_pw) < 6:
            flash(tr("కొత్త పాస్‌వర్డ్ కనీసం 6 అక్షరాలు ఉండాలి.", "New password must be at least 6 characters."), "error")
            return redirect(url_for("admin_page"))
        db = get_db()
        db.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?",
            (generate_password_hash(new_pw), user_id),
        )
        db.commit()
        flash(tr("పాస్‌వర్డ్ అప్‌డేట్ చేయబడింది.", "Password updated."), "success")
        return redirect(url_for("admin_page"))

    @app.route("/admin/change_password", methods=["POST"])
    @login_required
    def change_own_password():
        curr_pw = request.form.get("current_password") or ""
        new_pw = request.form.get("new_password") or ""
        if len(new_pw) < 6:
            flash(tr("కొత్త పాస్‌వర్డ్ కనీసం 6 అక్షరాలు ఉండాలి.", "New password must be at least 6 characters."), "error")
            return redirect(url_for("admin_page"))
        db = get_db()
        user = db.execute("SELECT * FROM users WHERE id = ?", (g.user["id"],)).fetchone()
        if not check_password_hash(user["password_hash"], curr_pw):
            flash(tr("ప్రస్తుత పాస్‌వర్డ్ తప్పు.", "Current password is incorrect."), "error")
            return redirect(url_for("admin_page"))
        db.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?",
            (generate_password_hash(new_pw), g.user["id"]),
        )
        db.commit()
        flash(tr("మీ పాస్‌వర్డ్ అప్‌డేట్ చేయబడింది!", "Your password has been updated!"), "success")
        return redirect(url_for("admin_page"))

    def _create_consistent_backup() -> str:
        backup_dir = app.config.get("BACKUP_DIR") or os.path.join(BASE_DIR, "backups")
        os.makedirs(backup_dir, exist_ok=True)
        stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        backup_path = os.path.join(backup_dir, f"manashop_backup_{stamp}.db")
        src = get_connection(get_db_path(app.config))
        dst = sqlite3.connect(backup_path)
        try:
            src.backup(dst)
        finally:
            dst.close()
            src.close()
        return backup_path

    @app.route("/admin/backup/download")
    @admin_required
    def download_backup():
        backup_path = _create_consistent_backup()
        return send_file(
            backup_path,
            as_attachment=True,
            download_name=os.path.basename(backup_path),
        )

    @app.route("/admin/backup/local", methods=["POST"])
    @admin_required
    def create_local_backup():
        backup_path = _create_consistent_backup()
        flash(tr(f"లోకల్ బ్యాకప్ సృష్టించబడింది: {os.path.basename(backup_path)}", f"Local backup created: {os.path.basename(backup_path)}"), "success")
        return redirect(url_for("admin_page"))

    # ---------------- Voice Assistant & JSON APIs ----------------

    @app.route("/api/voice/parse", methods=["POST"])
    @login_required
    def api_voice_parse():
        data = request.get_json(silent=True) or {}
        transcript = data.get("transcript", "")
        db = get_db()
        result = parse_voice_command(db, transcript)
        result["user_lang"] = g.user["language_pref"]
        return jsonify(result)

    @app.route("/api/voice/confirm", methods=["POST"])
    @login_required
    def api_voice_confirm():
        data = request.get_json(silent=True) or {}
        intent = data.get("intent")
        db = get_db()
        try:
            if intent == "credit_sale":
                res = record_sale(
                    db,
                    items=[],
                    customer_id=int(data["customer_id"]),
                    paid_amount=float(data.get("paid_amount") or 0),
                    quick_total_amount=float(data["total_amount"]),
                    quick_cost_excl_tax=float(data.get("cost_excl_tax") or 0),
                    notes=data.get("notes") or "Voice credit sale",
                    user_id=g.user["id"],
                )
                db.commit()
                msg_en = f"Saved Bill {res['bill_number']}. {data.get('customer_name', '')} new pending balance is {fmt_inr(res['new_pending'])}."
                return jsonify(
                    {
                        "ok": True,
                        "user_lang": g.user["language_pref"],
                        "speak_text_te": f"సేవ్ అయింది. {data.get('customer_name', '')} మొత్తం బ్యాలెన్స్ {fmt_inr(res['new_pending'])}.",
                        "speak_text_en": msg_en,
                        "message": msg_en,
                        "redirect_url": f"/customers/{data['customer_id']}",
                        "result": res,
                    }
                )
            if intent == "credit_payment":
                res = record_credit_payment(
                    db,
                    customer_id=int(data["customer_id"]),
                    amount=float(data["amount"]),
                    note="Voice credit payment",
                    user_id=g.user["id"],
                )
                db.commit()
                msg_en = f"Saved payment of {fmt_inr(res['paid_amount'])} from {res['customer_name']}. Remaining balance is {fmt_inr(res['remaining_pending'])}."
                return jsonify(
                    {
                        "ok": True,
                        "user_lang": g.user["language_pref"],
                        "speak_text_te": f"సేవ్ అయింది. {res['customer_name']} ఇంకా బాకీ {fmt_inr(res['remaining_pending'])}.",
                        "speak_text_en": msg_en,
                        "message": msg_en,
                        "redirect_url": f"/customers/{data['customer_id']}",
                        "result": res,
                    }
                )
            if intent == "item_sale":
                cust_id = int(data["customer_id"]) if data.get("customer_id") else None
                res = record_sale(
                    db,
                    items=[
                        {
                            "product_id": int(data["product_id"]),
                            "quantity": float(data["quantity"]),
                            "unit_selling_price": float(data["unit_selling_price"]),
                        }
                    ],
                    customer_id=cust_id,
                    paid_amount=float(data.get("paid_amount") or 0) if data.get("paid_amount") is not None else None,
                    notes="Voice item sale",
                    user_id=g.user["id"],
                )
                db.commit()
                msg_en = f"Saved Bill {res['bill_number']}. Total {fmt_inr(res['total_amount'])}, Profit {fmt_inr(res['total_profit'])}."
                return jsonify(
                    {
                        "ok": True,
                        "user_lang": g.user["language_pref"],
                        "speak_text_te": f"సేవ్ అయింది. బిల్ మొత్తం {fmt_inr(res['total_amount'])}. లాభం {fmt_inr(res['total_profit'])}.",
                        "speak_text_en": msg_en,
                        "message": msg_en,
                        "redirect_url": "/sales",
                        "result": res,
                    }
                )
            if intent == "add_customer":
                cid, serial = create_customer(
                    db,
                    name=data.get("name", ""),
                    village=data.get("village", ""),
                    mobile=data.get("mobile", ""),
                    user_id=g.user["id"],
                )
                db.commit()
                msg_en = f"Registered customer {data.get('name', '')} (#{serial}) in {data.get('village', '')}."
                return jsonify(
                    {
                        "ok": True,
                        "user_lang": g.user["language_pref"],
                        "speak_text_te": f"సేవ్ అయింది. కస్టమర్ {data.get('name', '')} సీరియల్ నంబర్ {serial}.",
                        "speak_text_en": msg_en,
                        "message": msg_en,
                        "redirect_url": f"/customers/{cid}",
                    }
                )
            if intent == "add_product":
                pid = create_product(
                    db,
                    name=data.get("name", ""),
                    selling_price=float(data.get("selling_price") or 0),
                    user_id=g.user["id"],
                )
                db.commit()
                msg_en = f"Added product {data.get('name', '')} at {fmt_inr(float(data.get('selling_price') or 0))}."
                return jsonify(
                    {
                        "ok": True,
                        "user_lang": g.user["language_pref"],
                        "speak_text_te": f"సేవ్ అయింది. వస్తువు {data.get('name', '')} జోడించబడింది.",
                        "speak_text_en": msg_en,
                        "message": msg_en,
                        "redirect_url": f"/products/{pid}",
                    }
                )
            return jsonify({"ok": False, "error": "Unsupported confirmation intent."}), 400
        except Exception as exc:
            db.rollback()
            return jsonify(
                {
                    "ok": False,
                    "error": str(exc),
                    "user_lang": g.user["language_pref"],
                    "speak_text_te": f"సేవ్ చేయలేకపోయాము: {exc}",
                    "speak_text_en": f"Could not save: {exc}",
                }
            ), 400

    @app.route("/api/voice/number", methods=["POST"])
    @login_required
    def api_voice_number():
        data = request.get_json(silent=True) or {}
        transcript = data.get("transcript", "")
        nums = extract_numbers(transcript)
        return jsonify({"ok": bool(nums), "value": nums[0] if nums else None})

    @app.route("/api/customers/search")
    @login_required
    def api_customers_search():
        q = request.args.get("q", "")
        return jsonify(list_customers(get_db(), search=q))

    @app.route("/api/products/search")
    @login_required
    def api_products_search():
        q = request.args.get("q", "")
        return jsonify(get_products_overview(get_db(), search=q))

    return app


app = create_app()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=False)
