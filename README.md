# Mana Shop (మన షాప్)

Private family-run shop inventory, FIFO stock & profit accounting, GST tracking, customer credit (అప్పుల లెక్కలు), village-wise customer ledger, and Telugu voice-assisted billing web app.

## Features

- **Product & Stock Management (FIFO)**: Item numbers, Telugu & English names, purchase price (excl. tax), GST %, purchase price (incl. tax), selling price (incl./excl. tax), profit per item, total purchased, sold, remaining stock, and preserved old vs new purchase batch history.
- **Sales & Billing**: Multi-item billing with automatic FIFO stock deduction, actual cost & GST computation, and quick lump-sum credit sales.
- **Customer & Village Management**: Permanent serial numbers (`001`, `002`, ...), search by name/serial/mobile/village, and village-wise customer grouping.
- **Appu / Credit Ledger (అప్పుల లెక్కలు)**: Append-only ledger (never deletes history), partial payments with dates, previous pending vs new credit breakdown, and auditable adjustments with reasons.
- **Daily, Monthly, Yearly & All-Time Reports**: Item-wise profit, tax-inclusive vs tax-exclusive comparisons, output GST vs eligible input GST, old vs new stock price comparison, and unsold inventory value.
- **Telugu & English Voice Assistant**: Large microphone button (`te-IN` / `en-IN`), spoken/visual readback confirmation before saving any financial transaction, and natural Telugu or English query responses.
- **Per-User Language Preference**: Every family member can choose **Telugu + English**, **English Only**, or **Telugu Only** from the top bar or **Settings**, updating both UI labels and voice readback language.
- **Family Access & Backups**: Private login accounts (no public registration), admin user management, and downloadable consistent SQLite backups.

## Static HTML Version (GitHub Pages Ready)

This repository includes a standalone client-side HTML/CSS/JS version at [`index.html`](index.html) (`./static/css/style.css` + `./static/js/gh-app.js`) that runs directly in the browser using `localStorage` without needing Python or a server.

- Enable **GitHub Pages** on branch `main` (root `/`) in repository **Settings → Pages** to host it directly on GitHub (`https://sudharsanreddynelaturi469-source.github.io/mana_shop/`).
- Use **Settings → Export JSON Backup** in the browser version to save or move your data between devices, or run the full **Python Flask + SQLite** version below for shared multi-user family logins over your local network.

## Quick Launch (Windows)

Double-click `start_manashop.bat` to open Chrome and start the server automatically.

## How to Run Manually (Windows / VS Code)

1. Open this folder in VS Code and open the terminal.
2. Create and activate a virtual environment:
   ```powershell
   py -m venv .venv
   .venv\Scripts\activate
   ```
3. Install dependencies:
   ```powershell
   py -m pip install -r requirements.txt
   ```
4. Start the app:
   ```powershell
   py app.py
   ```
5. Open Chrome and visit `http://127.0.0.1:5000`.
   - For mobile phones on the same Wi-Fi, visit `http://<YOUR_LAPTOP_LOCAL_IP>:5000`.

## Initial Login

- **Username**: `admin`
- **Password**: `ChangeMe123!`

Change this password immediately in **Settings / Backup** before entering real shop data.

## Running Tests

```powershell
py -m unittest discover -s tests -v
```
