import json
import os
import sqlite3
import tempfile
import unittest
from datetime import datetime, timedelta

from accounting import (
    add_stock_batch,
    create_customer,
    create_product,
    get_customer_summary,
    get_daily_report,
    get_products_overview,
    get_profit_reports,
    get_villages_summary,
    list_customers,
    list_deleted_records_for_restore,
    record_credit_adjustment,
    record_credit_payment,
    record_sale,
    restore_customer,
)
from app import create_app
from db import get_connection, init_db
from voice_parser import parse_voice_command


class ManaShopTests(unittest.TestCase):
    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self.tmpdir.name, "test_manashop.db")
        init_db(self.db_path)
        self.conn = get_connection(self.db_path)
        self.app = create_app(
            {
                "TESTING": True,
                "DATABASE": self.db_path,
                "BACKUP_DIR": self.tmpdir.name,
                "SECRET_KEY": "test-key",
            }
        )
        self.client = self.app.test_client()

    def tearDown(self):
        self.conn.close()
        self.tmpdir.cleanup()

    def _login(self, username="admin", password="ChangeMe123!"):
        return self.client.post(
            "/login",
            data={"username": username, "password": password},
            follow_redirects=True,
        )

    def test_fifo_stock_batches_and_price_comparison(self):
        # Buy 10 bags at 900 excl tax (5% GST -> 945 incl)
        pid = create_product(
            self.conn,
            name="Rice",
            name_te="బియ్యం",
            unit="bag",
            gst_percent=5.0,
            selling_price=1260.0,  # 1200 excl + 5% GST
            selling_price_is_inclusive=True,
            initial_stock=10,
            initial_purchase_price=900.0,
            initial_purchase_is_inclusive=False,
            purchase_date="2026-12-01",
            user_id=1,
        )
        # Buy 10 more bags at 1000 excl tax (5% GST -> 1050 incl)
        add_stock_batch(
            self.conn,
            product_id=pid,
            quantity=10,
            purchase_price=1000.0,
            price_is_inclusive=False,
            purchase_date="2026-12-05",
            user_id=1,
        )
        self.conn.commit()

        overview = get_products_overview(self.conn)[0]
        self.assertEqual(overview["total_purchased"], 20)
        self.assertEqual(overview["remaining_stock"], 20)
        self.assertEqual(overview["previous_purchase_excl"], 900.0)
        self.assertEqual(overview["latest_purchase_excl"], 1000.0)
        self.assertEqual(overview["price_diff_excl"], 100.0)
        self.assertEqual(overview["fifo_cost_excl"], 900.0)

        # Sell 15 bags: 10 from batch 1 (900) + 5 from batch 2 (1000) => FIFO cost = 14000
        # Selling 15 * 1260 incl = 18900 incl => 18000 excl, 900 output GST
        # Profit = 18000 - 14000 = 4000
        sale = record_sale(
            self.conn,
            items=[{"product_id": pid, "quantity": 15}],
            sale_datetime="2026-12-06 10:00:00",
            user_id=1,
        )
        self.conn.commit()
        self.assertEqual(sale["total_amount"], 18900.0)
        self.assertEqual(sale["total_profit"], 4000.0)

        overview_after = get_products_overview(self.conn)[0]
        self.assertEqual(overview_after["total_sold"], 15)
        self.assertEqual(overview_after["remaining_stock"], 5)
        # Now active FIFO batch is batch 2 (cost 1000)
        self.assertEqual(overview_after["fifo_cost_excl"], 1000.0)

        reports = get_profit_reports(
            self.conn, target_date="2026-12-06", target_month="2026-12", target_year="2026"
        )
        self.assertEqual(reports["daily"]["profit"], 4000.0)
        self.assertEqual(reports["all_time"]["output_gst"], 900.0)
        # Remaining 5 bags from batch 2: excl 5000, incl 5250
        self.assertEqual(reports["purchases_summary"]["unsold_inventory_cost_excl"], 5000.0)
        self.assertEqual(reports["purchases_summary"]["unsold_inventory_cost_incl"], 5250.0)

    def test_customer_serial_numbers_villages_and_appu_ledger(self):
        c1, s1 = create_customer(self.conn, name="Ramesh", name_te="రమేష్", village="Gurazala", mobile="9999911111")
        c2, s2 = create_customer(self.conn, name="Suresh", village="Gurazala")
        c3, s3 = create_customer(self.conn, name="Ravi", village="Piduguralla")
        self.conn.commit()

        self.assertEqual((s1, s2, s3), ("001", "002", "003"))

        # Example from specification: ₹2,000 item value, ₹500 initial payment -> ₹1,500 pending
        sale_res = record_sale(
            self.conn,
            items=[],
            customer_id=c1,
            paid_amount=500.0,
            quick_total_amount=2000.0,
            sale_datetime="2026-12-06 11:00:00",
            notes="Monthly groceries",
            user_id=1,
        )
        self.assertEqual(sale_res["credit_amount"], 1500.0)
        self.assertEqual(sale_res["new_pending"], 1500.0)

        # Later payment on 10 Dec: ₹300 -> ₹1,200 remaining
        pay_res = record_credit_payment(
            self.conn,
            customer_id=c1,
            amount=300.0,
            payment_date="2026-12-10",
            user_id=1,
        )
        self.assertEqual(pay_res["remaining_pending"], 1200.0)

        # Auditable adjustment (-100 discount) -> ₹1,100 remaining, history intact
        adj_res = record_credit_adjustment(
            self.conn,
            customer_id=c1,
            delta_amount=-100.0,
            reason="Damaged bag adjustment",
            adjustment_date="2026-12-11",
            user_id=1,
        )
        self.conn.commit()
        self.assertEqual(adj_res["remaining_pending"], 1100.0)

        summary = get_customer_summary(self.conn, c1)
        self.assertEqual(summary["pending_balance"], 1100.0)
        self.assertEqual(summary["total_purchases"], 2000.0)
        self.assertEqual(summary["total_paid"], 800.0)

        ledger_count = self.conn.execute(
            "SELECT COUNT(*) AS c FROM credit_ledger WHERE customer_id = ?", (c1,)
        ).fetchone()["c"]
        self.assertEqual(ledger_count, 4)

        villages = {v["village"]: v for v in get_villages_summary(self.conn)}
        self.assertEqual(villages["Gurazala"]["customer_count"], 2)
        self.assertEqual(villages["Gurazala"]["total_pending"], 1100.0)

    def test_voice_parser_and_confirmation_safety(self):
        c1, _ = create_customer(self.conn, name="Ramesh", name_te="రమేష్", village="Gurazala")
        create_product(
            self.conn,
            name="Rice",
            name_te="బియ్యం",
            unit="kg",
            selling_price=60.0,
            initial_stock=50,
            initial_purchase_price=48.0,
        )
        self.conn.commit()

        # 1. Credit sale voice command must require confirmation and NOT write to DB on parse
        res1 = parse_voice_command(self.conn, "రమేష్ కి 2000 రూపాయల వస్తువులు ఇచ్చాను.")
        self.assertTrue(res1["ok"])
        self.assertEqual(res1["intent"], "credit_sale")
        self.assertTrue(res1["requires_confirmation"])
        self.assertIn("సేవ్ చేయాలా", res1["confirm_text_te"])
        self.assertEqual(get_customer_summary(self.conn, c1)["pending_balance"], 0.0)

        # 2. Item sale voice command
        res2 = parse_voice_command(self.conn, "ఒక కిలో బియ్యం అమ్మాను.")
        self.assertTrue(res2["ok"])
        self.assertEqual(res2["intent"], "item_sale")
        self.assertTrue(res2["requires_confirmation"])
        self.assertEqual(res2["payload"]["quantity"], 1)

        # 3. Payment voice command
        res3 = parse_voice_command(self.conn, "రమేష్ 500 రూపాయలు ఇచ్చాడు.")
        self.assertTrue(res3["ok"])
        self.assertEqual(res3["intent"], "credit_payment")
        self.assertTrue(res3["requires_confirmation"])

        # 4. Village debtors query
        res4 = parse_voice_command(self.conn, "గురజాల గ్రామంలో అప్పులు ఉన్న వాళ్ళని చూపించు.")
        self.assertTrue(res4["ok"])
        self.assertEqual(res4["intent"], "query_village_debtors")
        self.assertFalse(res4["requires_confirmation"])
        self.assertIn("Gurazala", res4["redirect_url"])

        # 5. Today's sales & profit queries
        self.assertEqual(parse_voice_command(self.conn, "ఈరోజు ఎంత అమ్మకాలు జరిగాయి?")["intent"], "query_today_sales")
        self.assertEqual(parse_voice_command(self.conn, "ఈరోజు మొత్తం లాభం ఎంత?")["intent"], "query_today_profit")

        # 6. Confirm via HTTP API saves transaction
        self._login()
        parse_resp = self.client.post("/api/voice/parse", json={"transcript": "రమేష్ కి 2000 రూపాయల వస్తువులు ఇచ్చాను."})
        parsed_json = parse_resp.get_json()
        self.assertTrue(parsed_json["requires_confirmation"])
        # Still 0 before confirm
        self.assertEqual(get_customer_summary(self.conn, c1)["pending_balance"], 0.0)

        confirm_resp = self.client.post("/api/voice/confirm", json=parsed_json["payload"])
        self.assertEqual(confirm_resp.status_code, 200)
        self.assertTrue(confirm_resp.get_json()["ok"])
        self.assertEqual(get_customer_summary(self.conn, c1)["pending_balance"], 2000.0)

    def test_auth_family_access_and_backup(self):
        # Unauthenticated requests are blocked
        self.assertEqual(self.client.get("/").status_code, 302)
        self.assertEqual(self.client.post("/api/voice/parse", json={"transcript": "hi"}).status_code, 401)

        # Login as admin and create a family member
        self._login()
        resp = self.client.post(
            "/admin/users/add",
            data={"username": "lakshmi", "full_name": "Lakshmi", "password": "FamilyPass123", "role": "family"},
            follow_redirects=True,
        )
        self.assertIn(b"lakshmi", resp.data)

        # Backup download returns valid SQLite DB bytes
        bkp = self.client.get("/admin/backup/download")
        self.assertEqual(bkp.status_code, 200)
        self.assertTrue(bkp.data.startswith(b"SQLite format 3\x00"))
        bkp.close()

        # Family member can log in and view dashboard, but cannot access admin user creation
        self.client.get("/logout")
        self._login("lakshmi", "FamilyPass123")
        dash = self.client.get("/")
        self.assertEqual(dash.status_code, 200)
        add_attempt = self.client.post(
            "/admin/users/add",
            data={"username": "hacker", "full_name": "X", "password": "Password123", "role": "admin"},
            follow_redirects=True,
        )
        self.assertIn(b"Only the shop admin", add_attempt.data)

    def test_language_preferences_and_english_voice(self):
        c1, _ = create_customer(self.conn, name="Ramesh", name_te="రమేష్", village="Gurazala")
        self.conn.commit()

        # Admin creates an English-only family user
        self._login()
        self.client.post(
            "/admin/users/add",
            data={
                "username": "kiran",
                "full_name": "Kiran",
                "password": "FamilyPass123",
                "role": "family",
                "language_pref": "en",
            },
            follow_redirects=True,
        )
        self.client.get("/logout")

        # English-only family member sees clean English UI and English voice readback
        self._login("kiran", "FamilyPass123")
        dash = self.client.get("/")
        html = dash.data.decode("utf-8")
        self.assertIn('window.MANA_LANG = "en";', html)
        self.assertIn("Today&#39;s Shop Report", html)
        self.assertNotIn("ఈరోజు షాప్ రిపోర్ట్", html)

        # Pure English voice command parsing & confirmation
        p_resp = self.client.post("/api/voice/parse", json={"transcript": "Given 2000 goods to Ramesh, received 500"})
        p_json = p_resp.get_json()
        self.assertTrue(p_json["ok"])
        self.assertEqual(p_json["user_lang"], "en")
        self.assertEqual(p_json["intent"], "credit_sale")
        self.assertEqual(p_json["payload"]["credit_amount"], 1500.0)

        c_resp = self.client.post("/api/voice/confirm", json=p_json["payload"])
        c_json = c_resp.get_json()
        self.assertTrue(c_json["ok"])
        self.assertEqual(c_json["user_lang"], "en")
        self.assertIn("₹1,500", c_json["speak_text_en"])

        # English voice queries
        q_sales = self.client.post("/api/voice/parse", json={"transcript": "How much sales today?"}).get_json()
        self.assertEqual(q_sales["intent"], "query_today_sales")
        q_profit = self.client.post("/api/voice/parse", json={"transcript": "How much profit today?"}).get_json()
        self.assertEqual(q_profit["intent"], "query_today_profit")
        q_pay = self.client.post("/api/voice/parse", json={"transcript": "Ramesh paid 500"}).get_json()
        self.assertEqual(q_pay["intent"], "credit_payment")

        # Family user can switch their own language preference to Telugu-only or Both
        self.client.post("/admin/language", data={"language_pref": "te"}, follow_redirects=True)
        dash_te = self.client.get("/").data.decode("utf-8")
        self.assertIn('window.MANA_LANG = "te";', dash_te)
        self.assertIn("ఈరోజు షాప్ రిపోర్ట్", dash_te)
        self.assertNotIn("Today&#39;s Shop Report", dash_te)

        # Verify reports page renders cleanly across languages
        rep_resp = self.client.get("/reports")
        self.assertEqual(rep_resp.status_code, 200)

    def test_legacy_db_migration_adds_language_pref(self):
        legacy_path = os.path.join(self.tmpdir.name, "legacy.db")
        conn = sqlite3.connect(legacy_path)
        conn.execute(
            """
            CREATE TABLE users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL UNIQUE,
                full_name TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'family',
                is_active INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.commit()
        conn.close()

        init_db(legacy_path)
        migrated = get_connection(legacy_path)
        cols = {r["name"] for r in migrated.execute("PRAGMA table_info(users)").fetchall()}
        migrated.close()
        self.assertIn("language_pref", cols)

    def test_customer_add_with_items_and_split_cash_upi_credit(self):
        # Create one stock product (Rice ₹60/kg, cost ₹45/kg)
        pid = create_product(
            self.conn,
            name="Rice",
            name_te="బియ్యం",
            unit="kg",
            selling_price=60.0,
            initial_stock=20,
            initial_purchase_price=45.0,
        )
        self.conn.commit()
        self._login()

        # 1. Add customer WITH 1 stock item (2 kg Rice = ₹120) + 1 written item (Sugar 2 kg @ ₹50 = ₹100)
        #    Total = ₹220. Paid Cash ₹50 + PhonePe/UPI ₹70 (= ₹120). Remaining Appu = ₹100.
        resp = self.client.post(
            "/customers/add",
            data={
                "name": "Srinivas",
                "village": "Rentachintala",
                "mobile": "9876543210",
                "sale_mode": "itemized",
                "items_json": json.dumps([{"product_id": pid, "quantity": 2}]),
                "custom_items_json": json.dumps(
                    [{"item_name": "Sugar", "quantity": 2, "unit": "kg", "unit_price": 50}]
                ),
                "cash_paid": "50",
                "upi_paid": "70",
                "notes": "Opening purchase",
            },
            follow_redirects=True,
        )
        self.assertEqual(resp.status_code, 200)
        html = resp.data.decode("utf-8")
        self.assertIn("Srinivas", html)
        cust_page = self.client.get("/customers").data.decode("utf-8")
        self.assertIn("data-bill-add-5", cust_page)
        self.assertIn("data-bill-add-row", cust_page)
        self.assertIn("Rice", html)
        self.assertIn("Sugar", html)

        # Verify DB state: stock reduced by 2 (18 left), pending = ₹100
        overview = get_products_overview(self.conn)[0]
        self.assertEqual(overview["remaining_stock"], 18)

        cust_row = self.conn.execute("SELECT id FROM customers WHERE name = 'Srinivas'").fetchone()
        cid = cust_row["id"]
        summary = get_customer_summary(self.conn, cid)
        self.assertEqual(summary["total_purchases"], 220.0)
        self.assertEqual(summary["total_paid"], 120.0)
        self.assertEqual(summary["pending_balance"], 100.0)

        # 2. Give more items directly on customer detail page:
        #    3 kg Rice (₹180) paid via PhonePe ₹180 (full PhonePe, ₹0 Appu)
        self.client.post(
            f"/customers/{cid}/sell",
            data={
                "sale_mode": "itemized",
                "items_json": json.dumps([{"product_id": pid, "quantity": 3}]),
                "custom_items_json": "[]",
                "cash_paid": "0",
                "upi_paid": "180",
            },
            follow_redirects=True,
        )
        self.assertEqual(get_customer_summary(self.conn, cid)["pending_balance"], 100.0)

        # 3. Record split credit payment (Cash ₹30 + PhonePe ₹40 = ₹70) -> Remaining Appu ₹30
        self.client.post(
            f"/customers/{cid}/pay",
            data={"cash_amount": "30", "upi_amount": "40", "note": "Split payback"},
            follow_redirects=True,
        )
        self.assertEqual(get_customer_summary(self.conn, cid)["pending_balance"], 30.0)

        # 4. Verify daily report separates Cash vs PhonePe/UPI
        daily = get_daily_report(self.conn)
        self.assertEqual(daily["cash_only_received"], 80.0)   # 50 + 30
        self.assertEqual(daily["upi_only_received"], 290.0)   # 70 + 180 + 40
        self.assertEqual(daily["cash_received"], 370.0)       # 80 + 290

    def test_bill_statement_partial_payments_and_owner_details(self):
        self._login()

        # 1. Configure Shop & Owner details
        self.client.post(
            "/admin/shop",
            data={
                "shop_name": "Lakshmi Kirana Store",
                "owner_name": "Subba Rao",
                "owner_phone": "9848012345",
                "shop_address": "Main Road, Gurazala",
                "gstin": "37ABCDE1234F1Z5",
            },
            follow_redirects=True,
        )

        # 2. Register customer with Care-of + ₹5,000 items taken on 2026-12-10, paid ₹2,000 (₹1,500 Cash + ₹500 PhonePe)
        cid, _ = create_customer(
            self.conn,
            name="Narasimha",
            care_of="S/o Ramaiah",
            village="Gurazala",
            mobile="9988776655",
        )
        sale = record_sale(
            self.conn,
            custom_items=[
                {"item_name": "Rice Bags", "quantity": 4, "unit": "bag", "unit_price": 1000.0},
                {"item_name": "Cooking Oil", "quantity": 10, "unit": "liter", "unit_price": 100.0},
            ],
            customer_id=cid,
            cash_paid=1500.0,
            upi_paid=500.0,
            sale_datetime="2026-12-10 10:30:00",
            notes="Festival groceries",
            user_id=1,
        )
        self.conn.commit()
        sale_id = sale["sale_id"]
        self.assertEqual(sale["total_amount"], 5000.0)
        self.assertEqual(sale["paid_amount"], 2000.0)
        self.assertEqual(sale["credit_amount"], 3000.0)

        # 3. Customer returns on 2026-12-15, asks to see the bill, and pays ₹1,200 (₹700 Cash + ₹500 PhonePe)
        bill_page = self.client.get(f"/bills/{sale_id}")
        self.assertEqual(bill_page.status_code, 200)
        bill_html = bill_page.data.decode("utf-8")
        self.assertIn("Lakshmi Kirana Store", bill_html)
        self.assertIn("Subba Rao", bill_html)
        self.assertIn("9848012345", bill_html)
        self.assertIn("S/o Ramaiah", bill_html)
        self.assertIn("Rice Bags", bill_html)
        self.assertIn("10/12/2026", bill_html)
        self.assertIn("₹3,000", bill_html)

        self.client.post(
            f"/customers/{cid}/pay",
            data={
                "sale_id": str(sale_id),
                "cash_amount": "700",
                "upi_amount": "500",
                "payment_date": "2026-12-15",
                "note": "Second visit partial payment",
                "next": f"/bills/{sale_id}",
            },
            follow_redirects=True,
        )
        self.assertEqual(get_customer_summary(self.conn, cid)["pending_balance"], 1800.0)

        # 4. Customer returns on 2026-12-22 and pays the remaining ₹1,800 via PhonePe
        final_resp = self.client.post(
            f"/customers/{cid}/pay",
            data={
                "sale_id": str(sale_id),
                "cash_amount": "0",
                "upi_amount": "1800",
                "payment_date": "2026-12-22",
                "note": "Final settlement",
                "next": f"/bills/{sale_id}",
            },
            follow_redirects=True,
        )
        final_html = final_resp.data.decode("utf-8")
        self.assertIn("15/12/2026", final_html)
        self.assertIn("22/12/2026", final_html)
        self.assertIn("Bill Settled", final_html)
        self.assertEqual(get_customer_summary(self.conn, cid)["pending_balance"], 0.0)

    def test_samples_removed_and_language_in_settings(self):
        self._login()
        self.assertEqual(self.client.get("/samples").status_code, 404)
        self.assertEqual(self.client.get("/samples/1").status_code, 404)
        admin_html = self.client.get("/admin").data.decode("utf-8")
        admin_header = admin_html.split('<header class="topbar">')[1].split("</header>")[0]
        self.assertNotIn("UI/UX Samples", admin_html)
        self.assertNotIn("language_pref", admin_header)
        self.assertIn('name="language_pref"', admin_html)
        for sec_id in ("sec-shop-profile", "sec-language", "sec-security", "sec-family", "sec-backup-restore"):
            self.assertIn(sec_id, admin_html)

    def test_voice_search_phonetic_and_voice_add_flows(self):
        # Create records with English-only names so we verify Telugu spoken search works phonetically
        create_customer(self.conn, name="Ramesh", village="Gurazala", mobile="9848011111")
        create_product(self.conn, name="Rice", unit="kg", selling_price=60.0, initial_stock=10, initial_purchase_price=48.0)
        self.conn.commit()
        self._login()

        # 1. Telugu voice search matches English customer & village & product
        cust_matches = self.client.get("/api/customers/search?q=రమేష్").get_json()
        self.assertEqual(len(cust_matches), 1)
        self.assertEqual(cust_matches[0]["name"], "Ramesh")

        village_matches = self.client.get("/api/customers/search?q=గురజాల").get_json()
        self.assertEqual(len(village_matches), 1)

        prod_matches = self.client.get("/api/products/search?q=బియ్యం").get_json()
        self.assertEqual(len(prod_matches), 1)
        self.assertEqual(prod_matches[0]["name"], "Rice")

        # 2. Spoken Telugu number resolution for numeric fields
        num_resp = self.client.post("/api/voice/number", json={"transcript": "రెండు వేలు"}).get_json()
        self.assertTrue(num_resp["ok"])
        self.assertEqual(num_resp["value"], 2000.0)

        # 3. Voice-to-Add Customer with confirmation
        p_cust = self.client.post(
            "/api/voice/parse",
            json={"transcript": "కొత్త కస్టమర్ రాజు గ్రామం గురజాల 9848012345"},
        ).get_json()
        self.assertTrue(p_cust["ok"])
        self.assertEqual(p_cust["intent"], "add_customer")
        self.assertTrue(p_cust["requires_confirmation"])
        self.assertEqual(p_cust["payload"]["name"], "రాజు")
        self.assertEqual(p_cust["payload"]["village"], "గురజాల")

        c_cust = self.client.post("/api/voice/confirm", json=p_cust["payload"]).get_json()
        self.assertTrue(c_cust["ok"])
        self.assertTrue(
            any(c["name"] == "రాజు" and c["village"] == "గురజాల" for c in self.client.get("/api/customers/search?q=రాజు").get_json())
        )

        # 4. Voice-to-Add Product with confirmation
        p_prod = self.client.post(
            "/api/voice/parse",
            json={"transcript": "add product Sugar price 48"},
        ).get_json()
        self.assertTrue(p_prod["ok"])
        self.assertEqual(p_prod["intent"], "add_product")
        self.assertEqual(p_prod["payload"]["selling_price"], 48.0)

        c_prod = self.client.post("/api/voice/confirm", json=p_prod["payload"]).get_json()
        self.assertTrue(c_prod["ok"])
        self.assertTrue(
            any(p["name"] == "Sugar" and p["selling_price"] == 48.0 for p in self.client.get("/api/products/search?q=Sugar").get_json())
        )

        # 5. Selected village customers card renders ABOVE all-villages grid
        v_html = self.client.get("/villages?village=Gurazala").data.decode("utf-8")
        self.assertIn('id="selected-village-card"', v_html)
        self.assertLess(v_html.index('id="selected-village-card"'), v_html.index('id="all-villages-card"'))

    def test_delete_restore_30_days_and_edit_customer_bill_payments(self):
        pid = create_product(
            self.conn,
            name="Rice",
            unit="kg",
            selling_price=60.0,
            initial_stock=10,
            initial_purchase_price=45.0,
        )
        c1, _ = create_customer(self.conn, name="Murali", village="Badvel", mobile="9000011111")
        c2, _ = create_customer(self.conn, name="Kishore", village="Badvel", mobile="9000022222")
        sale = record_sale(
            self.conn,
            items=[{"product_id": pid, "quantity": 2}],
            custom_items=[{"item_name": "Sugar", "quantity": 2, "unit": "kg", "unit_price": 50.0}],
            customer_id=c1,
            cash_paid=100.0,
            upi_paid=0.0,
            sale_datetime="2026-12-10 09:00:00",
            user_id=1,
        )
        self.conn.commit()
        sale_id = sale["sale_id"]
        self.assertEqual(get_products_overview(self.conn)[0]["remaining_stock"], 8)
        self.assertEqual(get_customer_summary(self.conn, c1)["pending_balance"], 120.0)

        self._login()

        # 1. Edit customer details
        self.client.post(
            f"/customers/{c1}/edit",
            data={
                "name": "Murali Krishna",
                "name_te": "మురళి",
                "care_of": "S/o Subbaiah",
                "village": "Badvel",
                "mobile": "9999988888",
                "address": "Temple Street",
            },
            follow_redirects=True,
        )
        updated_c1 = get_customer_summary(self.conn, c1)
        self.assertEqual(updated_c1["name"], "Murali Krishna")
        self.assertEqual(updated_c1["care_of"], "S/o Subbaiah")
        self.assertEqual(updated_c1["mobile"], "9999988888")

        # 2. Edit bill items taken & billing-day payment (change Rice 2 -> 5 kg = ₹300, add Oil ₹150, remove Sugar -> Total ₹450; Paid Cash ₹150 + UPI ₹50 = ₹200 -> Appu ₹250)
        self.client.post(
            f"/bills/{sale_id}/edit",
            data={
                "sale_datetime": "2026-12-11",
                "items_json": json.dumps([{"product_id": pid, "quantity": 5, "unit_selling_price": 60.0}]),
                "custom_items_json": json.dumps([{"item_name": "Oil", "quantity": 1, "unit": "liter", "unit_price": 150.0}]),
                "cash_paid": "150",
                "upi_paid": "50",
                "notes": "Updated items",
            },
            follow_redirects=True,
        )
        self.assertEqual(get_products_overview(self.conn)[0]["remaining_stock"], 5)
        self.assertEqual(get_customer_summary(self.conn, c1)["pending_balance"], 250.0)

        # 3. Record a later payment of ₹100, then EDIT that payment to ₹150 (₹100 Cash + ₹50 PhonePe)
        self.client.post(
            f"/customers/{c1}/pay",
            data={"sale_id": str(sale_id), "cash_amount": "100", "upi_amount": "0", "payment_date": "2026-12-15"},
            follow_redirects=True,
        )
        self.assertEqual(get_customer_summary(self.conn, c1)["pending_balance"], 150.0)
        pay_row = self.conn.execute(
            "SELECT id FROM credit_ledger WHERE customer_id = ? AND entry_type = 'PAYMENT'", (c1,)
        ).fetchone()
        self.client.post(
            f"/ledger/{pay_row['id']}/edit",
            data={
                "cash_amount": "100",
                "upi_amount": "50",
                "payment_date": "2026-12-16",
                "note": "Corrected split payment",
                "next": f"/bills/{sale_id}",
            },
            follow_redirects=True,
        )
        self.assertEqual(get_customer_summary(self.conn, c1)["pending_balance"], 100.0)

        # 4. Soft-delete customer c2 and verify hidden from active list + present in Settings 30-day restore bin
        self.client.post(f"/customers/{c2}/delete", data={"next": "/customers"}, follow_redirects=True)
        self.assertFalse(any(c["id"] == c2 for c in list_customers(self.conn)))
        admin_html = self.client.get("/admin").data.decode("utf-8")
        self.assertIn("Kishore", admin_html)

        # Restore c2
        self.client.post(f"/admin/restore/customer/{c2}", follow_redirects=True)
        self.assertTrue(any(c["id"] == c2 for c in list_customers(self.conn)))

        # 5. Soft-delete village 'Badvel', verify hidden, then restore village within 30 days
        self.client.post("/villages/delete", data={"village_name": "Badvel"}, follow_redirects=True)
        self.assertEqual(len(get_villages_summary(self.conn)), 0)
        self.assertEqual(len(list_customers(self.conn)), 0)

        dv = list_deleted_records_for_restore(self.conn)["deleted_villages"][0]
        self.client.post(f"/admin/restore/village/{dv['id']}", follow_redirects=True)
        self.assertEqual(len(get_villages_summary(self.conn)), 1)
        self.assertEqual(len(list_customers(self.conn)), 2)

        # 6. Verify 30-day expiry enforcement: customer deleted 31 days ago cannot be restored
        old_ts = (datetime.now() - timedelta(days=31)).strftime("%Y-%m-%d %H:%M:%S")
        self.conn.execute("UPDATE customers SET deleted_at = ? WHERE id = ?", (old_ts, c2))
        self.conn.commit()
        self.assertEqual(len(list_deleted_records_for_restore(self.conn)["deleted_customers"]), 0)
        with self.assertRaises(ValueError):
            restore_customer(self.conn, c2)

    def test_dmy_date_formatting(self):
        self._login()
        dmy = self.app.jinja_env.filters["dmy"]
        dmy_dt = self.app.jinja_env.filters["dmy_dt"]
        self.assertEqual(dmy("2026-12-22"), "22/12/2026")
        self.assertEqual(dmy("2026-12-22 14:35:00"), "22/12/2026")
        self.assertEqual(dmy_dt("2026-12-22 14:35:00"), "22/12/2026 14:35")
        self.assertEqual(dmy_dt("2026-12-22 00:00:00"), "22/12/2026")
        dash = self.client.get("/?date=2026-12-22").data.decode("utf-8")
        self.assertIn("(22/12/2026)", dash)
        self.assertIn('value="2026-12-22"', dash)

    def test_header_shop_details_toggle_and_clear_single_navigation(self):
        self._login()
        # 1. Store name and phone number are hidden in top-left header by default (OFF),
        #    and navigation has only the single topbar drawer (no duplicate mobile-bottom-nav)
        self.client.post(
            "/admin/shop",
            data={
                "shop_name": "Sri Balaji Kirana",
                "owner_name": "Venkat",
                "owner_phone": "9900112233",
                "shop_address": "Main Bazar",
                "gstin": "",
            },
        )
        home_off = self.client.get("/").data.decode("utf-8")
        header_off = home_off.split('<header class="topbar">')[1].split("</header>")[0]
        self.assertNotIn("Sri Balaji Kirana", header_off)
        self.assertNotIn("9900112233", header_off)
        self.assertIn('id="main-nav-drawer"', home_off)
        self.assertIn('id="quick-search-toggle"', home_off)
        self.assertIn('id="mobile-profile-toggle"', home_off)
        self.assertIn('id="mobile-more-btn"', home_off)
        self.assertIn('id="mobile-more-sheet"', home_off)
        self.assertIn("#sec-backup-restore", home_off)
        self.assertEqual(home_off.count("data-mic-btn"), 1)

    def test_edit_product_fields_stock_batch_and_rename_village(self):
        pid = create_product(
            self.conn,
            name="Toor Dal",
            item_number="111",
            unit="kg",
            gst_percent=5.0,
            selling_price=140.0,
            initial_stock=20.0,
            initial_purchase_price=110.0,
            purchase_date="2026-12-10",
        )
        cid, _ = create_customer(self.conn, name="Kiran", village="siddugari palli")
        self.conn.commit()
        self._login()

        # 1. Edit product item_number, name, selling price
        self.client.post(
            f"/products/{pid}/update",
            data={
                "item_number": "211",
                "name": "Premium Toor Dal",
                "name_te": "కంది పప్పు",
                "unit": "kg",
                "gst_percent": "5",
                "selling_price": "155",
                "selling_price_is_inclusive": "1",
                "low_stock_threshold": "5",
            },
            follow_redirects=True,
        )
        prod_row = self.conn.execute("SELECT * FROM products WHERE id = ?", (pid,)).fetchone()
        self.assertEqual(prod_row["item_number"], "211")
        self.assertEqual(prod_row["name"], "Premium Toor Dal")
        self.assertEqual(prod_row["selling_price"], 155.0)

        # 2. Edit stock batch fields (date, qty, cost)
        bid = self.conn.execute("SELECT id FROM stock_batches WHERE product_id = ?", (pid,)).fetchone()["id"]
        self.client.post(
            f"/products/{pid}/batches/{bid}/edit",
            data={
                "purchase_date": "2026-12-12",
                "quantity_purchased": "25",
                "quantity_remaining": "22",
                "purchase_price": "115",
                "price_is_inclusive": "0",
                "gst_percent": "5",
                "supplier_note": "Corrected invoice",
            },
            follow_redirects=True,
        )
        b_row = self.conn.execute("SELECT * FROM stock_batches WHERE id = ?", (bid,)).fetchone()
        self.assertEqual(b_row["purchase_date"], "2026-12-12")
        self.assertEqual(b_row["quantity_purchased"], 25.0)
        self.assertEqual(b_row["quantity_remaining"], 22.0)
        self.assertEqual(b_row["purchase_price_excl_tax"], 115.0)

        # 3. Rename village field cleanly across customers
        self.client.post(
            "/villages/rename",
            data={"old_village_name": "siddugari palli", "new_village_name": "Siddugaripalli"},
            follow_redirects=True,
        )
        self.assertEqual(get_customer_summary(self.conn, cid)["village"], "Siddugaripalli")

    def test_dashboard_total_sales_card_shows_all_todays_bills(self):
        cid, _ = create_customer(self.conn, name="Rama Rao", village="Prabhalaveedu")
        record_sale(
            self.conn,
            custom_items=[{"item_name": "Rice Taaadu", "quantity": 1, "unit": "piece", "unit_price": 2250.0}],
            customer_id=cid,
            cash_paid=0.0,
            sale_datetime="2026-12-28 10:00:00",
        )
        record_sale(
            self.conn,
            custom_items=[{"item_name": "Sugar", "quantity": 2, "unit": "kg", "unit_price": 600.0}],
            customer_id=None,
            cash_paid=1200.0,
            sale_datetime="2026-12-28 11:00:00",
        )
        self.conn.commit()
        self._login()

        dash = self.client.get("/?date=2026-12-28").data.decode("utf-8")
        self.assertIn('id="kpi-total-sales"', dash)
        self.assertIn('id="todays-sales-card"', dash)
        self.assertIn("₹3,450", dash)
        self.assertIn("Rama Rao", dash)
        self.assertIn("Walk-in Cash", dash)
        self.assertIn("Rice Taaadu", dash)
        self.assertNotIn("Add Stock", dash)
        self.assertNotIn("Remaining Stock Overview", dash)

        # 2. Turn ON top-left shop details toggle in Settings & edit phone/name
        self.client.post(
            "/admin/shop",
            data={
                "shop_name": "Sri Balaji Kirana",
                "owner_name": "Venkat",
                "owner_phone": "9900112244",
                "shop_address": "Main Bazar",
                "gstin": "",
                "show_header_shop_details": "1",
            },
        )
        home_on = self.client.get("/").data.decode("utf-8")
        header_on = home_on.split('<header class="topbar">')[1].split("</header>")[0]
        self.assertIn("Sri Balaji Kirana", header_on)
        self.assertIn("9900112244", header_on)


if __name__ == "__main__":
    unittest.main()
