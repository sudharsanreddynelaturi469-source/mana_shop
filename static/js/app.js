(function () {
  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition || null;

  const userPref = window.MANA_LANG === "en" ? "en" : "te";
  let activeRecognition = null;
  let pendingVoicePayload = null;
  const currentLang = userPref === "en" ? "en-IN" : "te-IN";

  function speakText(text, langCode) {
    if (!("speechSynthesis" in window) || !text) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      const targetLang = langCode || currentLang || "te-IN";
      utter.lang = targetLang;
      const voices = window.speechSynthesis.getVoices();
      const prefix = targetLang.split("-")[0].toLowerCase();
      const matchedVoice = voices.find((v) =>
        (v.lang || "").toLowerCase().startsWith(prefix)
      );
      if (matchedVoice) utter.voice = matchedVoice;
      utter.rate = 0.95;
      window.speechSynthesis.speak(utter);
    } catch (e) {
      // Speech synthesis not critical
    }
  }

  function setMicListening(isListening) {
    document.querySelectorAll("[data-mic-btn]").forEach((btn) => {
      btn.classList.toggle("listening", isListening);
    });
    const statusEl = document.getElementById("voice-status");
    if (statusEl) {
      if (isListening) {
        statusEl.textContent =
          userPref === "en"
            ? "Listening... please speak now"
            : "వింటున్నాను... తెలుగులో మాట్లాడండి";
      } else {
        statusEl.textContent =
          userPref === "en"
            ? "Tap the mic and speak in English"
            : "మైక్ బటన్ నొక్కి తెలుగులో మాట్లాడండి";
      }
    }
  }

  function pickDisplayAndSpeech(teText, enText) {
    if (userPref === "en") {
      return { primary: enText || teText, secondary: "", speech: enText || teText, speechLang: "en-IN" };
    }
    return { primary: teText || enText, secondary: "", speech: teText || enText, speechLang: "te-IN" };
  }

  function openVoiceModal(title, bodyPrimary, bodySecondary, showConfirm, redirectUrl) {
    const modal = document.getElementById("voice-modal");
    if (!modal) return;
    document.getElementById("vm-title").textContent = title;
    document.getElementById("vm-te").textContent = bodyPrimary || "";
    const secEl = document.getElementById("vm-en");
    secEl.textContent = bodySecondary || "";
    secEl.style.display = bodySecondary ? "block" : "none";

    const confirmBtn = document.getElementById("vm-confirm");
    const goBtn = document.getElementById("vm-go");

    confirmBtn.style.display = showConfirm ? "inline-flex" : "none";
    if (redirectUrl) {
      goBtn.style.display = "inline-flex";
      goBtn.href = redirectUrl;
    } else {
      goBtn.style.display = "none";
    }
    modal.classList.add("open");
  }

  function closeVoiceModal() {
    const modal = document.getElementById("voice-modal");
    if (modal) modal.classList.remove("open");
    pendingVoicePayload = null;
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }

  async function processTranscript(transcript) {
    const clean = (transcript || "").trim();
    if (!clean) return;
    const input = document.getElementById("voice-text-input");
    if (input) input.value = clean;

    try {
      const resp = await fetch("/api/voice/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript: clean }),
      });
      const data = await resp.json();

      if (data.requires_confirmation && data.payload) {
        pendingVoicePayload = data.payload;
        const view = pickDisplayAndSpeech(data.confirm_text_te, data.confirm_text_en);
        const title = userPref === "en" ? "Confirm Before Saving" : "సేవ్ చేసే ముందు నిర్ధారించండి";
        openVoiceModal(title, view.primary, view.secondary, true, null);
        speakText(view.speech, view.speechLang);
      } else {
        pendingVoicePayload = null;
        const view = pickDisplayAndSpeech(data.speak_text_te, data.reply_text_en);
        const title = data.ok
          ? userPref === "en"
            ? "Voice Result"
            : "సమాచారం"
          : userPref === "en"
          ? "Not Understood"
          : "అర్థం కాలేదు";
        openVoiceModal(title, view.primary, view.secondary, false, data.redirect_url || null);
        if (view.speech) speakText(view.speech, view.speechLang);
      }
    } catch (err) {
      openVoiceModal(
        "Error",
        userPref === "en" ? "Could not connect to server." : "సర్వర్‌తో కనెక్ట్ కాలేదు.",
        "",
        false,
        null
      );
    }
  }

  async function confirmPendingVoice() {
    if (!pendingVoicePayload) return;
    const btn = document.getElementById("vm-confirm");
    btn.disabled = true;
    try {
      const resp = await fetch("/api/voice/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pendingVoicePayload),
      });
      const data = await resp.json();
      if (data.ok) {
        pendingVoicePayload = null;
        const view = pickDisplayAndSpeech(data.speak_text_te, data.speak_text_en || data.message);
        const title = userPref === "en" ? "Saved!" : "సేవ్ అయింది!";
        openVoiceModal(title, view.primary, view.secondary, false, data.redirect_url || null);
        speakText(view.speech, view.speechLang);
      } else {
        const view = pickDisplayAndSpeech(data.speak_text_te || data.error, data.speak_text_en || data.error);
        const title = userPref === "en" ? "Could Not Save" : "లోపం";
        openVoiceModal(title, view.primary, view.secondary, false, null);
        if (view.speech) speakText(view.speech, view.speechLang);
      }
    } finally {
      btn.disabled = false;
    }
  }

  function startListening() {
    if (!SpeechRecognition) {
      const view = pickDisplayAndSpeech(
        "ఈ బ్రౌజర్‌లో మైక్ సపోర్ట్ లేదు. దయచేసి Chrome ఉపయోగించండి లేదా క్రింది బాక్స్‌లో టైప్ చేయండి.",
        "Speech recognition works in Google Chrome / Edge. You can type commands in the box below."
      );
      openVoiceModal("Voice Unavailable", view.primary, view.secondary, false, null);
      return;
    }

    if (activeRecognition) {
      activeRecognition.stop();
      activeRecognition = null;
      setMicListening(false);
      return;
    }

    const rec = new SpeechRecognition();
    rec.lang = currentLang;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    activeRecognition = rec;
    setMicListening(true);

    rec.onresult = function (event) {
      const text = event.results[0][0].transcript;
      setMicListening(false);
      activeRecognition = null;
      processTranscript(text);
    };

    rec.onerror = function (event) {
      setMicListening(false);
      activeRecognition = null;
      if (event.error !== "aborted") {
        const view = pickDisplayAndSpeech(
          "మాట స్పష్టంగా వినిపించలేదు. మళ్ళీ ప్రయత్నించండి.",
          "Speech error: " + event.error + ". Please try again or type the command."
        );
        openVoiceModal(
          userPref === "en" ? "Mic Error" : "మైక్ సమస్య",
          view.primary,
          view.secondary,
          false,
          null
        );
      }
    };

    rec.onend = function () {
      setMicListening(false);
      activeRecognition = null;
    };

    rec.start();
  }

  function initDashboardVoiceControls() {
    document.querySelectorAll("[data-mic-btn]").forEach((btn) => {
      if (btn.dataset.micBound === "1") return;
      btn.dataset.micBound = "1";
      btn.addEventListener("click", startListening);
    });

    const voiceForm = document.getElementById("voice-text-form");
    if (voiceForm && voiceForm.dataset.voiceBound !== "1") {
      voiceForm.dataset.voiceBound = "1";
      voiceForm.addEventListener("submit", function (e) {
        e.preventDefault();
        const input = document.getElementById("voice-text-input");
        if (input) processTranscript(input.value);
      });
    }

    document.querySelectorAll("[data-voice-chip]").forEach((chip) => {
      if (chip.dataset.chipBound === "1") return;
      chip.dataset.chipBound = "1";
      chip.addEventListener("click", function () {
        processTranscript(this.getAttribute("data-voice-chip"));
      });
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    initDashboardVoiceControls();

    const vmConfirm = document.getElementById("vm-confirm");
    if (vmConfirm) vmConfirm.addEventListener("click", confirmPendingVoice);

    const vmCancel = document.getElementById("vm-cancel");
    if (vmCancel) vmCancel.addEventListener("click", closeVoiceModal);
  });

  function initBillWidget(cfg) {
    const root = document.getElementById(cfg.rootId);
    if (!root) return;

    const prodSel = root.querySelector("[data-bill-product]");
    const qtyInp = root.querySelector("[data-bill-qty]");
    const priceInp = root.querySelector("[data-bill-price]");
    const addInvBtn = root.querySelector("[data-bill-add-inv]");
    const addRowBtn = root.querySelector("[data-bill-add-row]");
    const addFiveBtn = root.querySelector("[data-bill-add-5]");

    const tbody = root.querySelector("[data-bill-tbody]");
    const itemsJson = root.querySelector('input[name="items_json"]');
    const customJson = root.querySelector('input[name="custom_items_json"]');
    const totalDisp = root.querySelector("[data-bill-total]");
    const cashInp = root.querySelector('input[name="cash_paid"]');
    const upiInp = root.querySelector('input[name="upi_paid"]');
    const previewEl = root.querySelector("[data-bill-preview]");
    const custSel = cfg.customerSelectId ? document.getElementById(cfg.customerSelectId) : null;

    const notesInp = root.querySelector('input[name="notes"]');

    const invItems = Array.isArray(cfg.initialInvItems) ? cfg.initialInvItems.map((x) => Object.assign({}, x)) : [];
    const customItems = Array.isArray(cfg.initialCustomItems) ? cfg.initialCustomItems.map((x) => Object.assign({}, x)) : [];

    // Pre-populate 5 ready-to-type rows when starting a blank bill so 5 items can be entered at once
    function pushBlankRows(count) {
      for (let i = 0; i < count; i++) {
        customItems.push({
          item_name: "",
          quantity: 1,
          unit: "piece",
          unit_price: "",
          isCustom: true,
        });
      }
    }
    if (invItems.length === 0 && customItems.length === 0) {
      pushBlankRows(5);
    }

    if (cashInp && typeof cfg.initialCashPaid === "number" && cfg.initialCashPaid > 0) cashInp.value = String(cfg.initialCashPaid);
    if (upiInp && typeof cfg.initialUpiPaid === "number" && cfg.initialUpiPaid > 0) upiInp.value = String(cfg.initialUpiPaid);
    if (notesInp && typeof cfg.initialNotes === "string") notesInp.value = cfg.initialNotes;

    function syncSelectedPrice() {
      if (!prodSel || !prodSel.options.length || !priceInp) return;
      const opt = prodSel.options[prodSel.selectedIndex];
      if (opt) priceInp.value = opt.dataset.price || "";
    }

    function lineTotal(it) {
      if (it.isCustom) {
        const nm = (it.item_name || "").trim();
        const pr = parseFloat(it.unit_price || "0") || 0;
        const qt = parseFloat(it.quantity || "0") || 0;
        if (!nm && pr <= 0) return 0;
        return Math.round(qt * pr * 100) / 100;
      }
      const factor = 1 + (it.gst_percent || 0) / 100;
      const raw = it.is_incl
        ? it.quantity * it.unit_selling_price
        : it.quantity * it.unit_selling_price * factor;
      return Math.round(raw * 100) / 100;
    }

    function activeCustomItems() {
      return customItems.filter((it) => {
        const nm = (it.item_name || "").trim();
        const qt = parseFloat(it.quantity || "0") || 0;
        const pr = parseFloat(it.unit_price || "0") || 0;
        return nm.length > 0 && qt > 0 && pr >= 0;
      }).map((it) => ({
        item_name: (it.item_name || "").trim(),
        quantity: parseFloat(it.quantity || "1") || 1,
        unit: it.unit || "piece",
        unit_price: parseFloat(it.unit_price || "0") || 0,
        isCustom: true,
      }));
    }

    function calcTotal() {
      let total = 0;
      invItems.forEach((it) => { total += lineTotal(it); });
      activeCustomItems().forEach((it) => { total += lineTotal(it); });
      return Math.round(total * 100) / 100;
    }

    function getPrevPending() {
      if (typeof cfg.fixedPrevPending === "number") return cfg.fixedPrevPending;
      if (custSel && custSel.selectedIndex >= 0) {
        const opt = custSel.options[custSel.selectedIndex];
        return opt && opt.value ? parseFloat(opt.dataset.pending || "0") : 0;
      }
      return 0;
    }

    function updatePreview() {
      const total = calcTotal();
      if (totalDisp) totalDisp.value = "₹" + total.toFixed(2);
      if (!previewEl) return;

      const cashVal = parseFloat((cashInp && cashInp.value) || "0") || 0;
      const upiVal = parseFloat((upiInp && upiInp.value) || "0") || 0;
      const paid = Math.round((cashVal + upiVal) * 100) / 100;
      const newCredit = Math.max(0, Math.round((total - paid) * 100) / 100);
      const prevPending = getPrevPending();

      if (total > 0 || prevPending > 0) {
        previewEl.style.display = "block";
        previewEl.textContent =
          "Bill: ₹" + total.toFixed(2) +
          " | Cash: ₹" + cashVal.toFixed(2) +
          " + PhonePe/UPI: ₹" + upiVal.toFixed(2) +
          " | Appu (Credit): ₹" + newCredit.toFixed(2) +
          (prevPending > 0
            ? " (Old Appu ₹" + prevPending.toFixed(2) + " → Total ₹" + (prevPending + newCredit).toFixed(2) + ")"
            : "");
      } else {
        previewEl.style.display = "none";
      }
    }

    const UNIT_OPTS = ["piece", "kg", "packet", "bag", "liter", "box"];

    function render() {
      if (tbody) {
        const rows = [];
        let rowNum = 0;
        invItems.forEach((it, idx) => {
          rowNum += 1;
          rows.push(`<tr>
            <td><strong>${rowNum}</strong></td>
            <td><strong>${it.name}</strong> <span class="badge badge-blue">Stock</span></td>
            <td class="num"><input type="number" step="0.01" min="0.01" value="${it.quantity}" data-edit-inv-qty="${idx}" data-no-voice="1" style="width:70px;min-height:36px;padding:4px 6px;"></td>
            <td>${it.unit}</td>
            <td class="num"><input type="number" step="0.01" min="0" value="${it.unit_selling_price}" data-edit-inv-price="${idx}" data-no-voice="1" style="width:82px;min-height:36px;padding:4px 6px;"></td>
            <td class="num"><strong data-inv-line="${idx}">₹${lineTotal(it).toFixed(2)}</strong></td>
            <td><button type="button" class="btn btn-danger btn-sm" data-rm-inv="${idx}">✖</button></td>
          </tr>`);
        });
        customItems.forEach((it, idx) => {
          rowNum += 1;
          const unitOpts = UNIT_OPTS.map((u) => `<option value="${u}" ${it.unit === u ? "selected" : ""}>${u}</option>`).join("");
          const priceAttr = (it.unit_price !== "" && it.unit_price !== null && it.unit_price !== undefined && parseFloat(it.unit_price) > 0)
            ? `value="${it.unit_price}"`
            : "";
          rows.push(`<tr>
            <td><strong>${rowNum}</strong></td>
            <td><input type="text" value="${(it.item_name || "").replace(/"/g, "&quot;")}" placeholder="Item ${rowNum} name..." data-edit-cust-name="${idx}" style="min-width:130px;min-height:36px;padding:4px 8px;"></td>
            <td class="num"><input type="number" step="0.01" min="0.01" value="${it.quantity || 1}" data-edit-cust-qty="${idx}" data-no-voice="1" style="width:70px;min-height:36px;padding:4px 6px;"></td>
            <td><select data-edit-cust-unit="${idx}" style="width:88px;min-height:36px;padding:4px 6px;">${unitOpts}</select></td>
            <td class="num"><input type="number" step="0.01" min="0" ${priceAttr} placeholder="0" data-edit-cust-price="${idx}" data-no-voice="1" style="width:84px;min-height:36px;padding:4px 6px;"></td>
            <td class="num"><strong data-cust-line="${idx}">₹${lineTotal(it).toFixed(2)}</strong></td>
            <td><button type="button" class="btn btn-danger btn-sm" data-rm-cust="${idx}">✖</button></td>
          </tr>`);
        });

        if (!rows.length) {
          tbody.innerHTML = '<tr><td colspan="7" class="subtitle">' +
            (cfg.emptyText || "Add one or more items above or click + 5 Rows.") +
            "</td></tr>";
        } else {
          tbody.innerHTML = rows.join("");
          function syncJsonAndTotals() {
            if (itemsJson) itemsJson.value = JSON.stringify(invItems);
            if (customJson) customJson.value = JSON.stringify(activeCustomItems());
            invItems.forEach((it, i) => {
              const el = tbody.querySelector(`[data-inv-line="${i}"]`);
              if (el) el.textContent = "₹" + lineTotal(it).toFixed(2);
            });
            customItems.forEach((it, i) => {
              const el = tbody.querySelector(`[data-cust-line="${i}"]`);
              if (el) el.textContent = "₹" + lineTotal(it).toFixed(2);
            });
            updatePreview();
          }
          tbody.querySelectorAll("[data-edit-inv-qty]").forEach((inp) => {
            inp.addEventListener("input", function () {
              const i = parseInt(this.dataset.editInvQty, 10);
              invItems[i].quantity = Math.max(0.01, parseFloat(this.value) || 0);
              syncJsonAndTotals();
            });
          });
          tbody.querySelectorAll("[data-edit-inv-price]").forEach((inp) => {
            inp.addEventListener("input", function () {
              const i = parseInt(this.dataset.editInvPrice, 10);
              invItems[i].unit_selling_price = Math.max(0, parseFloat(this.value) || 0);
              syncJsonAndTotals();
            });
          });
          tbody.querySelectorAll("[data-edit-cust-name]").forEach((inp) => {
            inp.addEventListener("input", function () {
              const i = parseInt(this.dataset.editCustName, 10);
              customItems[i].item_name = this.value;
              syncJsonAndTotals();
            });
          });
          tbody.querySelectorAll("[data-edit-cust-qty]").forEach((inp) => {
            inp.addEventListener("input", function () {
              const i = parseInt(this.dataset.editCustQty, 10);
              customItems[i].quantity = Math.max(0.01, parseFloat(this.value) || 0);
              syncJsonAndTotals();
            });
          });
          tbody.querySelectorAll("[data-edit-cust-unit]").forEach((sel) => {
            sel.addEventListener("change", function () {
              const i = parseInt(this.dataset.editCustUnit, 10);
              customItems[i].unit = this.value;
              syncJsonAndTotals();
            });
          });
          tbody.querySelectorAll("[data-edit-cust-price]").forEach((inp) => {
            inp.addEventListener("input", function () {
              const i = parseInt(this.dataset.editCustPrice, 10);
              customItems[i].unit_price = this.value === "" ? "" : Math.max(0, parseFloat(this.value) || 0);
              syncJsonAndTotals();
            });
          });
          tbody.querySelectorAll("[data-rm-inv]").forEach((b) => {
            b.addEventListener("click", function () {
              invItems.splice(parseInt(this.dataset.rmInv, 10), 1);
              render();
            });
          });
          tbody.querySelectorAll("[data-rm-cust]").forEach((b) => {
            b.addEventListener("click", function () {
              customItems.splice(parseInt(this.dataset.rmCust, 10), 1);
              render();
            });
          });
        }
      }
      if (itemsJson) itemsJson.value = JSON.stringify(invItems);
      if (customJson) customJson.value = JSON.stringify(activeCustomItems());
      updatePreview();
      attachVoiceFieldButtons();
    }

    if (prodSel) {
      prodSel.addEventListener("change", syncSelectedPrice);
      syncSelectedPrice();
    }

    if (addInvBtn) {
      addInvBtn.addEventListener("click", function () {
        if (!prodSel || !prodSel.options.length) return;
        const opt = prodSel.options[prodSel.selectedIndex];
        const qty = parseFloat((qtyInp && qtyInp.value) || "0") || 0;
        const price = parseFloat((priceInp && priceInp.value) || "0") || 0;
        if (!opt.value || qty <= 0) return;
        invItems.push({
          product_id: parseInt(opt.value, 10),
          name: opt.dataset.name,
          unit: opt.dataset.unit,
          quantity: qty,
          unit_selling_price: price,
          gst_percent: parseFloat(opt.dataset.gst || "0"),
          is_incl: opt.dataset.incl === "1",
          isCustom: false,
        });
        render();
      });
    }

    if (addRowBtn) {
      addRowBtn.addEventListener("click", function () {
        pushBlankRows(1);
        render();
      });
    }
    if (addFiveBtn) {
      addFiveBtn.addEventListener("click", function () {
        pushBlankRows(5);
        render();
      });
    }

    root.querySelectorAll("[data-pay-preset]").forEach((btn) => {
      btn.addEventListener("click", function () {
        const mode = this.getAttribute("data-pay-preset");
        const total = calcTotal();
        if (!cashInp || !upiInp) return;
        if (mode === "cash") {
          cashInp.value = total > 0 ? total.toFixed(2) : "";
          upiInp.value = "";
        } else if (mode === "upi") {
          cashInp.value = "";
          upiInp.value = total > 0 ? total.toFixed(2) : "";
        } else if (mode === "credit") {
          cashInp.value = "";
          upiInp.value = "";
        }
        updatePreview();
      });
    });

    if (cashInp) cashInp.addEventListener("input", updatePreview);
    if (upiInp) upiInp.addEventListener("input", updatePreview);
    if (custSel) custSel.addEventListener("change", updatePreview);
    render();
  }

  function dictateIntoTarget(btn, onText) {
    if (!SpeechRecognition) {
      const view = pickDisplayAndSpeech(
        "ఈ బ్రౌజర్‌లో మైక్ సపోర్ట్ లేదు. దయచేసి Chrome ఉపయోగించండి.",
        "Voice typing works in Google Chrome / Microsoft Edge."
      );
      openVoiceModal("Voice Unavailable", view.primary, view.secondary, false, null);
      return;
    }

    if (activeRecognition) {
      activeRecognition.stop();
      activeRecognition = null;
      document.querySelectorAll(".voice-field-btn.listening").forEach((b) => b.classList.remove("listening"));
      return;
    }

    const rec = new SpeechRecognition();
    rec.lang = currentLang;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    activeRecognition = rec;
    btn.classList.add("listening");

    rec.onresult = function (event) {
      const text = (event.results[0][0].transcript || "").trim();
      btn.classList.remove("listening");
      activeRecognition = null;
      if (text) onText(text);
    };

    rec.onerror = function () {
      btn.classList.remove("listening");
      activeRecognition = null;
    };

    rec.onend = function () {
      btn.classList.remove("listening");
      activeRecognition = null;
    };

    rec.start();
  }

  async function resolveSpokenNumber(rawText) {
    const cleaned = rawText.replace(/,/g, "").trim();
    const directMatch = cleaned.match(/\d+(?:\.\d+)?/);
    if (directMatch) return directMatch[0];
    try {
      const resp = await fetch("/api/voice/number", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript: rawText }),
      });
      const data = await resp.json();
      if (data.ok && data.value !== null && data.value !== undefined) {
        return String(data.value);
      }
    } catch (e) {
      // ignore
    }
    return "";
  }

  async function voicePickSelect(sel, spoken) {
    const kind = sel.getAttribute("data-voice-pick");
    const endpoint = kind === "products" ? "/api/products/search" : "/api/customers/search";
    try {
      const resp = await fetch(endpoint + "?q=" + encodeURIComponent(spoken));
      const rows = await resp.json();
      if (rows && rows.length) {
        const matchId = String(rows[0].id);
        for (let i = 0; i < sel.options.length; i++) {
          if (sel.options[i].value === matchId) {
            sel.selectedIndex = i;
            sel.dispatchEvent(new Event("change", { bubbles: true }));
            speakText(rows[0].name, currentLang);
            return;
          }
        }
      }
    } catch (e) {
      // fallback local text match
    }
    const low = spoken.toLowerCase();
    for (let i = 0; i < sel.options.length; i++) {
      if (sel.options[i].text.toLowerCase().includes(low)) {
        sel.selectedIndex = i;
        sel.dispatchEvent(new Event("change", { bubbles: true }));
        return;
      }
    }
  }

  function attachVoiceFieldButtons() {
    // Attach mic button to every visible text, search, tel, and number input (except password, readonly, voice hero input, or data-no-voice)
    const inputs = document.querySelectorAll(
      'input[type="text"], input[type="search"], input[type="number"], input[type="tel"], select[data-voice-pick]'
    );
    inputs.forEach((el) => {
      if (
        el.readOnly ||
        el.disabled ||
        el.id === "voice-text-input" ||
        el.hasAttribute("data-no-voice") ||
        el.closest(".voice-field-wrap") ||
        el.closest(".topbar")
      ) {
        return;
      }

      const wrap = document.createElement("div");
      wrap.className = "voice-field-wrap";
      if (el.style.width) {
        wrap.style.width = el.style.width;
        el.style.width = "";
      }
      if (el.style.maxWidth) {
        wrap.style.maxWidth = el.style.maxWidth;
        el.style.maxWidth = "";
      }
      if (el.closest(".search-bar") && el.tagName === "INPUT") {
        wrap.style.flex = "1 1 240px";
      }

      el.parentNode.insertBefore(wrap, el);
      wrap.appendChild(el);

      const micBtn = document.createElement("button");
      micBtn.type = "button";
      micBtn.className = "voice-field-btn";
      micBtn.setAttribute("data-voice-btn", "1");
      micBtn.title = userPref === "en" ? "Speak to fill" : "మాట్లాడి నమోదు చేయండి / Speak to fill";
      micBtn.textContent = "🎤";
      wrap.appendChild(micBtn);

      micBtn.addEventListener("click", function () {
        dictateIntoTarget(micBtn, async function (spoken) {
          if (el.tagName === "SELECT") {
            await voicePickSelect(el, spoken);
            return;
          }
          if (el.type === "number") {
            const numStr = await resolveSpokenNumber(spoken);
            if (numStr !== "") {
              el.value = numStr;
              el.dispatchEvent(new Event("input", { bubbles: true }));
              el.dispatchEvent(new Event("change", { bubbles: true }));
            }
            return;
          }
          if (el.type === "tel") {
            el.value = spoken.replace(/[^0-9+]/g, "");
          } else {
            el.value = spoken;
          }
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));

          if (el.hasAttribute("data-voice-submit") || el.closest(".search-bar")) {
            const form = el.closest("form");
            if (form) form.submit();
          }
        });
      });
    });
  }

  function initDotsMenus() {
    document.querySelectorAll("[data-dots-btn]").forEach((btn) => {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        const menu = this.closest(".dots-menu");
        const isOpen = menu.classList.contains("open");
        document.querySelectorAll(".dots-menu.open").forEach((m) => m.classList.remove("open"));
        if (!isOpen) menu.classList.add("open");
      });
    });
    document.addEventListener("click", function (e) {
      if (!e.target.closest(".dots-menu")) {
        document.querySelectorAll(".dots-menu.open").forEach((m) => m.classList.remove("open"));
      }
    });
  }

  function getNavKeyFromPath(pathname, hash) {
    if (pathname === "/admin" && hash === "#sec-backup-restore") return "backup";
    if (pathname === "/") return "dashboard";
    if (pathname.startsWith("/products")) return "products";
    if (pathname.startsWith("/sales") || pathname.startsWith("/bills")) return "sales";
    if (pathname.startsWith("/customers")) return "customers";
    if (pathname.startsWith("/villages")) return "villages";
    if (pathname.startsWith("/reports")) return "reports";
    if (pathname.startsWith("/admin")) return "settings";
    return "";
  }

  function syncActiveNavigation(pathname, hash) {
    const key = getNavKeyFromPath(pathname, hash);
    const isMore = key === "villages" || key === "reports" || key === "settings" || key === "backup";
    document.querySelectorAll("[data-nav-key]").forEach((el) => {
      const elKey = el.getAttribute("data-nav-key");
      if (elKey === "more") {
        el.classList.toggle("active", isMore);
      } else {
        el.classList.toggle("active", elKey === key || (key === "backup" && elKey === "settings"));
      }
    });
  }

  function runSwappedPageScripts(doc) {
    const scripts = Array.from(doc.querySelectorAll("script"));
    const readyFns = [];
    const origAdd = document.addEventListener.bind(document);
    document.addEventListener = function (type, listener, opts) {
      if (type === "DOMContentLoaded" && typeof listener === "function") {
        readyFns.push(listener);
        return;
      }
      return origAdd(type, listener, opts);
    };
    try {
      scripts.forEach((sc) => {
        if (sc.src) return;
        const code = (sc.textContent || "").trim();
        if (!code || code.includes("window.MANA_LANG")) return;
        try {
          new Function(code)();
        } catch (err) {
          // Ignore non-critical page script errors
        }
      });
    } finally {
      document.addEventListener = origAdd;
    }
    readyFns.forEach((fn) => {
      try {
        fn();
      } catch (err) {
        // Ignore handler error
      }
    });
  }

  function initQuickSearch() {
    const toggle = document.getElementById("quick-search-toggle");
    const modal = document.getElementById("quick-search-modal");
    const closeBtn = document.getElementById("qs-close");
    const input = document.getElementById("qs-input");
    const micBtn = document.getElementById("qs-mic");
    const resultsEl = document.getElementById("qs-results");
    if (!toggle || !modal || !input || !resultsEl) return;

    let debounceTimer = null;
    function setOpen(open) {
      modal.classList.toggle("open", open);
      if (open) {
        setTimeout(() => input.focus(), 40);
      }
    }

    async function runSearch(q) {
      const clean = (q || "").trim();
      if (!clean) {
        resultsEl.innerHTML = `<p class="subtitle" style="margin:0;">${
          userPref === "en" ? "Type or tap mic to search customers & products." : "వెతకడానికి టైప్ చేయండి లేదా మైక్ నొక్కండి."
        }</p>`;
        return;
      }
      try {
        const [custs, prods] = await Promise.all([
          fetch("/api/customers/search?q=" + encodeURIComponent(clean)).then((r) => r.json()),
          fetch("/api/products/search?q=" + encodeURIComponent(clean)).then((r) => r.json()),
        ]);
        const items = [];
        (custs || []).slice(0, 6).forEach((c) => {
          items.push(
            `<a href="/customers/${c.id}" class="qs-result-item" data-spa-nav>` +
              `<span>👥 <strong>#${c.serial_number} ${c.name}</strong> <small style="color:var(--text-muted);">(${c.village})</small></span>` +
              `<span class="badge ${c.pending_balance > 0 ? "badge-red" : "badge-green"}">₹${Math.round(c.pending_balance || 0)}</span>` +
              `</a>`
          );
        });
        (prods || []).slice(0, 6).forEach((p) => {
          items.push(
            `<a href="/products/${p.id}" class="qs-result-item" data-spa-nav>` +
              `<span>📦 <strong>${p.name}</strong> <small style="color:var(--text-muted);">#${p.item_number}</small></span>` +
              `<span class="badge badge-blue">₹${Math.round(p.selling_price || 0)}</span>` +
              `</a>`
          );
        });
        resultsEl.innerHTML = items.length
          ? items.join("")
          : `<p class="subtitle" style="margin:0;">${userPref === "en" ? "No matching customers or products." : "సరిపోలే ఫలితాలు లేవు."}</p>`;
      } catch (err) {
        resultsEl.innerHTML = "";
      }
    }

    toggle.addEventListener("click", () => setOpen(true));
    if (closeBtn) closeBtn.addEventListener("click", () => setOpen(false));
    modal.addEventListener("click", (e) => {
      if (e.target === modal) setOpen(false);
    });
    resultsEl.addEventListener("click", (e) => {
      if (e.target.closest("a")) setOpen(false);
    });
    input.addEventListener("input", () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => runSearch(input.value), 160);
    });
    if (micBtn) {
      micBtn.addEventListener("click", () => {
        dictateIntoTarget(micBtn, (spoken) => {
          input.value = spoken;
          runSearch(spoken);
        });
      });
    }
  }

  function initSpaNavigation() {
    const mainEl = document.getElementById("main-content");
    if (!mainEl) return;

    const scrollMap = {};
    try {
      const saved = JSON.parse(sessionStorage.getItem("manashop_scroll_v1") || "{}");
      Object.assign(scrollMap, saved);
    } catch (e) { /* ignore */ }

    function saveScroll() {
      const key = window.location.pathname + window.location.search;
      scrollMap[key] = mainEl.scrollTop;
      try {
        sessionStorage.setItem("manashop_scroll_v1", JSON.stringify(scrollMap));
      } catch (e) { /* ignore */ }
    }

    let navBusy = false;
    async function navigateTo(rawHref, pushState) {
      if (navBusy) return;
      let targetUrl;
      try {
        targetUrl = new URL(rawHref, window.location.origin);
      } catch (e) {
        window.location.href = rawHref;
        return;
      }
      if (targetUrl.origin !== window.location.origin) {
        window.location.href = rawHref;
        return;
      }

      const currentPathSearch = window.location.pathname + window.location.search;
      const targetPathSearch = targetUrl.pathname + targetUrl.search;
      if (currentPathSearch === targetPathSearch && targetUrl.hash) {
        const anchor = document.getElementById(targetUrl.hash.slice(1));
        if (anchor) anchor.scrollIntoView({ behavior: "smooth" });
        syncActiveNavigation(targetUrl.pathname, targetUrl.hash);
        if (pushState) history.pushState({}, "", targetUrl.pathname + targetUrl.search + targetUrl.hash);
        return;
      }

      saveScroll();
      navBusy = true;
      try {
        const resp = await fetch(targetUrl.pathname + targetUrl.search, {
          headers: { "X-Requested-With": "ManaShopSPA" },
        });
        if (!resp.ok || resp.url.includes("/login")) {
          window.location.href = rawHref;
          return;
        }
        const html = await resp.text();
        const doc = new DOMParser().parseFromString(html, "text/html");
        const nextMain = doc.getElementById("main-content");
        if (!nextMain) {
          window.location.href = rawHref;
          return;
        }

        mainEl.innerHTML = nextMain.innerHTML;
        if (doc.title) document.title = doc.title;
        if (pushState) {
          history.pushState({}, "", targetUrl.pathname + targetUrl.search + targetUrl.hash);
        }

        syncActiveNavigation(targetUrl.pathname, targetUrl.hash);
        runSwappedPageScripts(doc);
        initDashboardVoiceControls();
        attachVoiceFieldButtons();
        initDotsMenus();
        initHeaderToggleLabels();
        initSettingsSubnav();

        if (targetUrl.hash) {
          const anchor = document.getElementById(targetUrl.hash.slice(1));
          if (anchor) anchor.scrollIntoView({ behavior: "auto" });
          else mainEl.scrollTop = scrollMap[targetPathSearch] || 0;
        } else {
          mainEl.scrollTop = scrollMap[targetPathSearch] || 0;
        }
      } catch (err) {
        window.location.href = rawHref;
      } finally {
        navBusy = false;
      }
    }

    document.addEventListener("click", function (e) {
      const link = e.target.closest("a[data-spa-nav]");
      if (!link) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || link.target === "_blank") return;
      const href = link.getAttribute("href");
      if (!href) return;
      e.preventDefault();
      navigateTo(href, true);
    });

    window.addEventListener("popstate", function () {
      navigateTo(window.location.href, false);
    });
  }

  function initMobileAppShell() {
    const moreBtn = document.getElementById("mobile-more-btn");
    const moreSheet = document.getElementById("mobile-more-sheet");
    const moreClose = document.getElementById("mobile-more-close");
    if (moreBtn && moreSheet) {
      const setMore = (open) => {
        moreSheet.classList.toggle("open", open);
        moreBtn.setAttribute("aria-expanded", open ? "true" : "false");
      };
      moreBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        setMore(!moreSheet.classList.contains("open"));
      });
      if (moreClose) moreClose.addEventListener("click", () => setMore(false));
      moreSheet.addEventListener("click", function (e) {
        if (e.target === moreSheet) setMore(false);
      });
      moreSheet.querySelectorAll("a").forEach((a) => {
        a.addEventListener("click", () => setMore(false));
      });
    }

    const profBtn = document.getElementById("mobile-profile-toggle");
    const profPop = document.getElementById("mobile-profile-popover");
    if (profBtn && profPop) {
      profBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        const open = profPop.classList.toggle("open");
        profBtn.setAttribute("aria-expanded", open ? "true" : "false");
      });
      profPop.querySelectorAll("a").forEach((a) => {
        a.addEventListener("click", () => {
          profPop.classList.remove("open");
          profBtn.setAttribute("aria-expanded", "false");
        });
      });
      document.addEventListener("click", function (e) {
        if (!e.target.closest(".mobile-profile-wrap")) {
          profPop.classList.remove("open");
          profBtn.setAttribute("aria-expanded", "false");
        }
      });
    }
  }

  function initHeaderToggleLabels() {
    document.querySelectorAll(".switch-control input[type='checkbox']").forEach((cb) => {
      const stateEl = cb.closest(".switch-control").querySelector(".switch-state");
      if (!stateEl) return;
      cb.addEventListener("change", function () {
        stateEl.textContent = cb.checked
          ? (userPref === "en" ? "ON" : "ఆన్")
          : (userPref === "en" ? "OFF" : "ఆఫ్");
      });
    });
  }

  function initSettingsSubnav() {
    const pills = document.querySelectorAll("[data-settings-filter]");
    const sections = document.querySelectorAll("[data-settings-sec]");
    if (!pills.length || !sections.length) return;
    pills.forEach((pill) => {
      pill.addEventListener("click", function () {
        const target = pill.getAttribute("data-settings-filter");
        pills.forEach((p) => p.classList.remove("active"));
        pill.classList.add("active");
        sections.forEach((sec) => {
          sec.style.display =
            target === "all" || sec.getAttribute("data-settings-sec") === target
              ? ""
              : "none";
        });
      });
    });
  }

  function initSmartNumberInputs() {
    document.addEventListener("focusin", function (e) {
      const el = e.target;
      if (!el || el.tagName !== "INPUT" || el.type !== "number") return;
      const v = (el.value || "").trim();
      if (v === "0" || v === "0.0" || v === "0.00") {
        el.dataset.clearedZero = "1";
        if (!el.placeholder) el.placeholder = "0";
        el.value = "";
      }
    });
    document.addEventListener("input", function (e) {
      const el = e.target;
      if (!el || el.tagName !== "INPUT" || el.type !== "number") return;
      if (/^0+\d/.test(el.value)) {
        el.value = el.value.replace(/^0+(?=\d)/, "");
      }
    });
    document.addEventListener("focusout", function (e) {
      const el = e.target;
      if (!el || el.tagName !== "INPUT" || el.type !== "number") return;
      if (el.value === "" && el.dataset.clearedZero === "1" && el.hasAttribute("required")) {
        el.value = "0";
      }
      delete el.dataset.clearedZero;
    });
    // Prevent two-finger touchpad scroll / wheel from changing number inputs in 0.01 steps
    document.addEventListener(
      "wheel",
      function (e) {
        const el = e.target;
        if (!el || el.tagName !== "INPUT" || el.type !== "number") return;
        if (document.activeElement === el) {
          e.preventDefault();
          const scroller = el.closest("#main-content") || document.scrollingElement;
          if (scroller) scroller.scrollTop += e.deltaY;
        }
      },
      { passive: false }
    );
    document.addEventListener("keydown", function (e) {
      const el = e.target;
      if (!el || el.tagName !== "INPUT" || el.type !== "number") return;
      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
      }
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    initSmartNumberInputs();
    attachVoiceFieldButtons();
    initDotsMenus();
    initMobileAppShell();
    initQuickSearch();
    initSpaNavigation();
    initHeaderToggleLabels();
    initSettingsSubnav();
  });

  window.ManaShop = {
    processTranscript,
    speakText,
    initBillWidget,
    attachVoiceFieldButtons,
  };
})();
