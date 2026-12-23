import os
import sqlite3
from datetime import datetime
from werkzeug.security import generate_password_hash

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DEFAULT_DB_PATH = os.path.join(BASE_DIR, "data", "manashop.db")


def get_db_path(app_config=None):
    if app_config and app_config.get("DATABASE"):
        return app_config["DATABASE"]
    return os.environ.get("MANASHOP_DB", DEFAULT_DB_PATH)


def get_connection(db_path=None):
    path = db_path or get_db_path()
    os.makedirs(os.path.dirname(path), exist_ok=True)
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('admin', 'family')) DEFAULT 'family',
    language_pref TEXT NOT NULL CHECK(language_pref IN ('both', 'en', 'te')) DEFAULT 'both',
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_number TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    name_te TEXT NOT NULL DEFAULT '',
    unit TEXT NOT NULL DEFAULT 'piece',
    gst_percent REAL NOT NULL DEFAULT 0.0,
    selling_price REAL NOT NULL DEFAULT 0.0,
    selling_price_is_inclusive INTEGER NOT NULL DEFAULT 1,
    low_stock_threshold REAL NOT NULL DEFAULT 5.0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stock_batches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    purchase_date TEXT NOT NULL,
    quantity_purchased REAL NOT NULL CHECK(quantity_purchased > 0),
    quantity_remaining REAL NOT NULL CHECK(quantity_remaining >= 0),
    purchase_price_excl_tax REAL NOT NULL CHECK(purchase_price_excl_tax >= 0),
    gst_percent REAL NOT NULL DEFAULT 0.0 CHECK(gst_percent >= 0),
    purchase_price_incl_tax REAL NOT NULL CHECK(purchase_price_incl_tax >= 0),
    previous_price_excl_tax REAL,
    supplier_note TEXT NOT NULL DEFAULT '',
    created_by INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    serial_number TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    name_te TEXT NOT NULL DEFAULT '',
    care_of TEXT NOT NULL DEFAULT '',
    mobile TEXT NOT NULL DEFAULT '',
    village TEXT NOT NULL,
    address TEXT NOT NULL DEFAULT '',
    deleted_at TEXT,
    deleted_reason TEXT NOT NULL DEFAULT '',
    created_by INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS deleted_villages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    village_name TEXT NOT NULL,
    customer_ids_json TEXT NOT NULL DEFAULT '[]',
    deleted_at TEXT NOT NULL,
    deleted_by INTEGER REFERENCES users(id),
    restored_at TEXT
);

CREATE TABLE IF NOT EXISTS shop_settings (
    id INTEGER PRIMARY KEY CHECK(id = 1),
    shop_name TEXT NOT NULL DEFAULT 'Mana Shop',
    owner_name TEXT NOT NULL DEFAULT '',
    owner_phone TEXT NOT NULL DEFAULT '',
    shop_address TEXT NOT NULL DEFAULT '',
    gstin TEXT NOT NULL DEFAULT '',
    show_header_shop_details INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sales (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bill_number TEXT NOT NULL UNIQUE,
    sale_datetime TEXT NOT NULL,
    customer_id INTEGER REFERENCES customers(id) ON DELETE RESTRICT,
    total_amount REAL NOT NULL CHECK(total_amount >= 0),
    total_excl_tax REAL NOT NULL DEFAULT 0.0,
    output_gst_amount REAL NOT NULL DEFAULT 0.0,
    total_cost_excl_tax REAL NOT NULL DEFAULT 0.0,
    total_input_gst REAL NOT NULL DEFAULT 0.0,
    total_profit REAL NOT NULL DEFAULT 0.0,
    paid_amount REAL NOT NULL DEFAULT 0.0 CHECK(paid_amount >= 0),
    cash_paid REAL NOT NULL DEFAULT 0.0 CHECK(cash_paid >= 0),
    upi_paid REAL NOT NULL DEFAULT 0.0 CHECK(upi_paid >= 0),
    credit_amount REAL NOT NULL DEFAULT 0.0 CHECK(credit_amount >= 0),
    previous_pending_snapshot REAL NOT NULL DEFAULT 0.0,
    is_quick_amount_sale INTEGER NOT NULL DEFAULT 0,
    notes TEXT NOT NULL DEFAULT '',
    created_by INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sale_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    product_name_snapshot TEXT NOT NULL,
    quantity REAL NOT NULL CHECK(quantity > 0),
    unit_snapshot TEXT NOT NULL,
    unit_selling_price REAL NOT NULL,
    selling_price_is_inclusive INTEGER NOT NULL DEFAULT 1,
    gst_percent REAL NOT NULL DEFAULT 0.0,
    line_total_incl_tax REAL NOT NULL,
    line_total_excl_tax REAL NOT NULL,
    line_output_gst REAL NOT NULL,
    fifo_cost_excl_tax REAL NOT NULL,
    fifo_input_gst REAL NOT NULL,
    line_profit REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS sale_item_batches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_item_id INTEGER NOT NULL REFERENCES sale_items(id) ON DELETE CASCADE,
    batch_id INTEGER NOT NULL REFERENCES stock_batches(id) ON DELETE RESTRICT,
    quantity_taken REAL NOT NULL CHECK(quantity_taken > 0),
    unit_cost_excl_tax REAL NOT NULL,
    unit_cost_incl_tax REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS sale_custom_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
    item_name TEXT NOT NULL,
    quantity REAL NOT NULL CHECK(quantity > 0),
    unit TEXT NOT NULL DEFAULT 'piece',
    unit_price REAL NOT NULL CHECK(unit_price >= 0),
    line_total REAL NOT NULL CHECK(line_total >= 0)
);

CREATE TABLE IF NOT EXISTS credit_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
    sale_id INTEGER REFERENCES sales(id) ON DELETE RESTRICT,
    entry_date TEXT NOT NULL,
    entry_type TEXT NOT NULL CHECK(entry_type IN ('CREDIT_SALE', 'INITIAL_PAYMENT', 'PAYMENT', 'ADJUSTMENT')),
    display_amount REAL NOT NULL,
    delta_balance REAL NOT NULL,
    cash_amount REAL NOT NULL DEFAULT 0.0,
    upi_amount REAL NOT NULL DEFAULT 0.0,
    payment_mode TEXT NOT NULL DEFAULT 'cash',
    note TEXT NOT NULL DEFAULT '',
    created_by INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_batches_product ON stock_batches(product_id, purchase_date, id);
CREATE INDEX IF NOT EXISTS idx_customers_village ON customers(village);
CREATE INDEX IF NOT EXISTS idx_sales_datetime ON sales(sale_datetime);
CREATE INDEX IF NOT EXISTS idx_ledger_customer ON credit_ledger(customer_id, entry_date, id);
"""


def init_db(db_path=None):
    """Initialize SQLite schema and ensure default admin user exists."""
    conn = get_connection(db_path)
    try:
        conn.executescript(SCHEMA_SQL)
        cols = {row["name"] for row in conn.execute("PRAGMA table_info(users)").fetchall()}
        if "language_pref" not in cols:
            conn.execute(
                "ALTER TABLE users ADD COLUMN language_pref TEXT NOT NULL DEFAULT 'both'"
            )
        conn.execute(
            "UPDATE users SET language_pref = 'both' WHERE language_pref IS NULL OR language_pref NOT IN ('both', 'en', 'te')"
        )

        sales_cols = {row["name"] for row in conn.execute("PRAGMA table_info(sales)").fetchall()}
        if "cash_paid" not in sales_cols:
            conn.execute("ALTER TABLE sales ADD COLUMN cash_paid REAL NOT NULL DEFAULT 0.0")
            conn.execute("UPDATE sales SET cash_paid = paid_amount WHERE cash_paid = 0.0 AND paid_amount > 0")
        if "upi_paid" not in sales_cols:
            conn.execute("ALTER TABLE sales ADD COLUMN upi_paid REAL NOT NULL DEFAULT 0.0")

        ledger_cols = {row["name"] for row in conn.execute("PRAGMA table_info(credit_ledger)").fetchall()}
        if "cash_amount" not in ledger_cols:
            conn.execute("ALTER TABLE credit_ledger ADD COLUMN cash_amount REAL NOT NULL DEFAULT 0.0")
            conn.execute(
                "UPDATE credit_ledger SET cash_amount = display_amount WHERE entry_type IN ('INITIAL_PAYMENT', 'PAYMENT') AND payment_mode = 'cash'"
            )
        if "upi_amount" not in ledger_cols:
            conn.execute("ALTER TABLE credit_ledger ADD COLUMN upi_amount REAL NOT NULL DEFAULT 0.0")
            conn.execute(
                "UPDATE credit_ledger SET upi_amount = display_amount WHERE entry_type IN ('INITIAL_PAYMENT', 'PAYMENT') AND payment_mode = 'upi'"
            )
        cust_cols = {row["name"] for row in conn.execute("PRAGMA table_info(customers)").fetchall()}
        if "care_of" not in cust_cols:
            conn.execute("ALTER TABLE customers ADD COLUMN care_of TEXT NOT NULL DEFAULT ''")
        if "deleted_at" not in cust_cols:
            conn.execute("ALTER TABLE customers ADD COLUMN deleted_at TEXT")
        if "deleted_reason" not in cust_cols:
            conn.execute("ALTER TABLE customers ADD COLUMN deleted_reason TEXT NOT NULL DEFAULT ''")

        shop_cols = {row["name"] for row in conn.execute("PRAGMA table_info(shop_settings)").fetchall()}
        if "show_header_shop_details" not in shop_cols:
            conn.execute(
                "ALTER TABLE shop_settings ADD COLUMN show_header_shop_details INTEGER NOT NULL DEFAULT 0"
            )

        existing_shop = conn.execute("SELECT id FROM shop_settings WHERE id = 1").fetchone()
        if not existing_shop:
            now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            conn.execute(
                """
                INSERT INTO shop_settings (id, shop_name, owner_name, owner_phone, shop_address, gstin, show_header_shop_details, updated_at)
                VALUES (1, 'Mana Shop', 'Shop Owner', '', '', '', 0, ?)
                """,
                (now,),
            )

        existing_admin = conn.execute(
            "SELECT id FROM users WHERE username = ?", ("admin",)
        ).fetchone()
        if not existing_admin:
            now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            conn.execute(
                """
                INSERT INTO users (username, full_name, password_hash, role, is_active, created_at)
                VALUES (?, ?, ?, 'admin', 1, ?)
                """,
                ("admin", "Shop Admin", generate_password_hash("ChangeMe123!"), now),
            )
        conn.commit()
    finally:
        conn.close()
