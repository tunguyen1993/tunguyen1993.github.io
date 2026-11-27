/**
 * Antigravity Forge Store — Direct Base USDC Checkout & WebCrypto AES-256-GCM Decryptor
 *
 * Security invariants:
 * - Zero private keys or decryption keys shipped to the browser before on-chain proof.
 * - Exact BigInt integer ERC-20 calldata encoding for Base Mainnet USDC (no float drift).
 * - Client-side AES-256-GCM decryption + SHA-256 verification via native Web Crypto API.
 * - Safe DOM rendering via textContent (no raw HTML injection from catalog strings).
 */

const BASE_CHAIN_ID_HEX = "0x2105";
const BASE_USDC_CONTRACT = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const TREASURY_ADDRESS = "0xd16446a568F46bCa1504422062f23767d8fA58d9";
const DEFAULT_UNLOCK_API_BASE = "https://forge-store-unlock-api.onrender.com";
const ERC20_TRANSFER_SELECTOR = "0xa9059cbb";
const TX_HASH_REGEX = /^0x[a-fA-F0-9]{64}$/;

const BASE_CHAIN_PARAMS = {
  chainId: BASE_CHAIN_ID_HEX,
  chainName: "Base",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: ["https://mainnet.base.org", "https://base-rpc.publicnode.com"],
  blockExplorerUrls: ["https://basescan.org"],
};

const state = {
  catalog: null,
  activeCategory: "All",
  searchQuery: "",
  walletAddress: null,
  apiBase: DEFAULT_UNLOCK_API_BASE,
  currentInspectItem: null,
  currentCheckoutItem: null,
  lastDecryptedDownload: null,
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function formatMicroUsdc(microUsdc) {
  const big = BigInt(microUsdc);
  const whole = big / 1000000n;
  const frac = (big % 1000000n).toString().padStart(6, "0");
  return `${whole.toString()}.${frac}`;
}

function shortHex(hexStr, head = 6, tail = 4) {
  if (!hexStr || hexStr.length <= head + tail + 3) return hexStr || "";
  return `${hexStr.slice(0, head)}...${hexStr.slice(-tail)}`;
}

function sanitizeApiBase(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return DEFAULT_UNLOCK_API_BASE;
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  try {
    const parsed = new URL(trimmed);
    const isHttps = parsed.protocol === "https:";
    const isLocalHttp =
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
    if (!isHttps && !isLocalHttp) return DEFAULT_UNLOCK_API_BASE;
    return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, "");
  } catch {
    return DEFAULT_UNLOCK_API_BASE;
  }
}

/**
 * Encode exact ERC-20 `transfer(address to, uint256 value)` calldata using BigInt.
 */
export function encodeErc20TransferCalldata(recipientAddress, amountMicroUsdc) {
  const cleanAddr = String(recipientAddress || "").trim().toLowerCase().replace(/^0x/, "");
  if (!/^[a-f0-9]{40}$/.test(cleanAddr)) {
    throw new Error("Invalid EVM recipient address");
  }
  const amountBig = BigInt(amountMicroUsdc);
  if (amountBig <= 0n) {
    throw new Error("Transfer amount must be positive");
  }
  const paddedAddr = cleanAddr.padStart(64, "0");
  const paddedAmount = amountBig.toString(16).padStart(64, "0");
  return `${ERC20_TRANSFER_SELECTOR}${paddedAddr}${paddedAmount}`;
}

function base64ToBytes(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToHex(buffer) {
  const arr = new Uint8Array(buffer);
  let out = "";
  for (let i = 0; i < arr.length; i += 1) {
    out += arr[i].toString(16).padStart(2, "0");
  }
  return out;
}

async function copyText(text, triggerBtn) {
  try {
    await navigator.clipboard.writeText(text);
    if (triggerBtn) {
      const prev = triggerBtn.textContent;
      triggerBtn.textContent = "Copied";
      setTimeout(() => {
        triggerBtn.textContent = prev;
      }, 1400);
    }
  } catch {
    if (triggerBtn) triggerBtn.textContent = "Copy failed";
  }
}

function findItemBySku(sku) {
  if (!state.catalog) return null;
  if (state.catalog.bundle && state.catalog.bundle.sku === sku) {
    return state.catalog.bundle;
  }
  return (state.catalog.products || []).find((p) => p.sku === sku) || null;
}

function setCheckoutStep(stepName) {
  const steps = {
    send: document.getElementById("stepSend"),
    verify: document.getElementById("stepVerify"),
    decrypt: document.getElementById("stepDecrypt"),
  };
  const order = ["send", "verify", "decrypt"];
  const targetIdx = order.indexOf(stepName);
  order.forEach((name, idx) => {
    const node = steps[name];
    if (!node) return;
    node.classList.remove("active", "done");
    if (stepName === "done" || idx < targetIdx) {
      node.classList.add("done");
    } else if (idx === targetIdx) {
      node.classList.add("active");
    }
  });
}

function showCheckoutStatus(message, kind = "info") {
  const box = document.getElementById("checkoutStatus");
  if (!box) return;
  box.textContent = message;
  box.className = `checkout-status ${kind}`;
  box.classList.remove("hidden");
}

function clearCheckoutStatus() {
  const box = document.getElementById("checkoutStatus");
  if (box) box.classList.add("hidden");
}

function triggerBrowserDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/* ---------------- Rendering ---------------- */

function renderCategories() {
  const bar = document.getElementById("categoryFilterBar");
  if (!bar || !state.catalog) return;
  bar.textContent = "";

  const products = state.catalog.products || [];
  const categories = state.catalog.categories || ["All", "AI & MCP Agents", "Web3 & Security", "SaaS & Data"];

  categories.forEach((cat) => {
    const count = cat === "All" ? products.length : products.filter((p) => p.category === cat).length;
    const btn = el("button", `filter-pill${state.activeCategory === cat ? " active" : ""}`);
    btn.type = "button";
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", String(state.activeCategory === cat));
    btn.appendChild(el("span", "", cat));
    btn.appendChild(el("span", "filter-count", `(${count})`));
    btn.addEventListener("click", () => {
      state.activeCategory = cat;
      renderCategories();
      renderProducts();
    });
    bar.appendChild(btn);
  });
}

function renderProducts() {
  const grid = document.getElementById("productGrid");
  if (!grid || !state.catalog) return;
  grid.textContent = "";

  const q = state.searchQuery.trim().toLowerCase();
  const filtered = (state.catalog.products || []).filter((item) => {
    const catOk = state.activeCategory === "All" || item.category === state.activeCategory;
    if (!catOk) return false;
    if (!q) return true;
    const haystack = [
      item.title,
      item.tagline,
      item.category,
      item.sku,
      ...(item.stack || []),
      ...((item.files || []).map((f) => f.path)),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });

  if (filtered.length === 0) {
    grid.appendChild(el("div", "empty-state", "No kits matched your current filter or search query."));
    return;
  }

  filtered.forEach((item) => {
    const card = el("article", `product-card${item.featured ? " featured" : ""}`);

    const top = el("div", "card-top");
    top.appendChild(el("span", "cat-tag", item.category));
    if (item.badge) top.appendChild(el("span", "badge-tag", item.badge));
    card.appendChild(top);

    card.appendChild(el("h3", "", item.title));
    card.appendChild(el("p", "product-tagline", item.tagline));

    if (Array.isArray(item.stack) && item.stack.length > 0) {
      const stackRow = el("div", "stack-row");
      item.stack.slice(0, 5).forEach((tech) => {
        stackRow.appendChild(el("span", "stack-chip", tech));
      });
      card.appendChild(stackRow);
    }

    const stats = el("div", "card-stats");
    const cellFiles = el("div", "stat-cell");
    cellFiles.appendChild(el("strong", "", `${item.file_count} files`));
    cellFiles.appendChild(el("span", "", "Verified"));
    stats.appendChild(cellFiles);

    const cellKb = el("div", "stat-cell");
    cellKb.appendChild(el("strong", "", `${item.uncompressed_kb} KB`));
    cellKb.appendChild(el("span", "", "Source size"));
    stats.appendChild(cellKb);

    const cellSha = el("div", "stat-cell");
    cellSha.appendChild(el("strong", "", (item.sha256_zip || "").slice(0, 8)));
    cellSha.appendChild(el("span", "", "SHA-256"));
    stats.appendChild(cellSha);
    card.appendChild(stats);

    const footer = el("div", "card-footer");
    const priceRow = el("div", "price-row");
    const priceAmt = el("div", "price-amount", `$${item.price_usd}`);
    priceAmt.appendChild(el("small", "", "USDC"));
    priceRow.appendChild(priceAmt);
    priceRow.appendChild(el("span", "fee-note", "Base · 0% Fee"));
    footer.appendChild(priceRow);

    const actions = el("div", "card-actions");
    const inspectBtn = el("button", "btn btn-outline btn-sm", "Inspect Files & Code");
    inspectBtn.type = "button";
    inspectBtn.addEventListener("click", () => openInspectModal(item));

    const buyBtn = el("button", "btn btn-emerald btn-sm", "Buy with Base USDC");
    buyBtn.type = "button";
    buyBtn.addEventListener("click", () => openCheckoutModal(item));

    actions.appendChild(inspectBtn);
    actions.appendChild(buyBtn);
    footer.appendChild(actions);

    card.appendChild(footer);
    grid.appendChild(card);
  });
}

function renderBundle() {
  const bundle = state.catalog && state.catalog.bundle;
  const card = document.getElementById("bundleCard");
  if (!card || !bundle) return;

  card.classList.remove("hidden");
  document.getElementById("bundleBadge").textContent = bundle.badge || "Full Vault Bundle";
  document.getElementById("bundleTitle").textContent = bundle.title;
  document.getElementById("bundleTagline").textContent = bundle.tagline;
  document.getElementById("bundleStrikePrice").textContent = `$${bundle.standalone_total_usd}`;
  document.getElementById("bundleMainPrice").textContent = `$${bundle.price_usd}`;

  const metaRow = document.getElementById("bundleMetaRow");
  metaRow.textContent = "";
  [
    `${(bundle.included_skus || []).length} Complete Kits`,
    `${formatBytes(bundle.zip_bytes)} Bundle Archive`,
    `Save $${bundle.savings_usd} USDC (${bundle.savings_pct}% Off)`,
    `SHA-256: ${(bundle.sha256_zip || "").slice(0, 12)}...`,
  ].forEach((txt) => metaRow.appendChild(el("span", "", txt)));

  document.getElementById("bundleBuyBtn").onclick = () => openCheckoutModal(bundle);
  document.getElementById("bundleInspectBtn").onclick = () => openInspectModal(bundle);
}

/* ---------------- Modals ---------------- */

function openModal(id) {
  const modal = document.getElementById(id);
  if (modal) modal.classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closeModal(id) {
  const modal = document.getElementById(id);
  if (modal) modal.classList.add("hidden");
  const anyOpen = document.querySelector(".modal-backdrop:not(.hidden)");
  if (!anyOpen) document.body.style.overflow = "";
}

function openInspectModal(item) {
  state.currentInspectItem = item;
  document.getElementById("inspectCategoryPill").textContent = item.category || "Verified Kit";
  document.getElementById("inspectModalTitle").textContent = item.title;
  document.getElementById("inspectFilenameLabel").textContent = item.filename;
  document.getElementById("inspectPreviewSource").textContent = item.preview_file || "Preview";
  document.getElementById("inspectPreviewCode").textContent =
    item.preview_snippet || "# No text preview available for this archive.";
  document.getElementById("inspectShaLabel").textContent = `SHA-256 (.zip): ${item.sha256_zip}`;

  const summary = document.getElementById("inspectSummaryGrid");
  summary.textContent = "";
  const metrics = [
    ["Price (0% Fee)", `$${item.price_usd} USDC`],
    ["Files Inside", `${item.file_count} verified`],
    ["Source Size", `${item.uncompressed_kb} KB`],
    ["Vault Cipher", item.cipher || "AES-256-GCM"],
  ];
  metrics.forEach(([label, val]) => {
    const cell = el("div", "inspect-summary-cell");
    cell.appendChild(el("span", "", label));
    cell.appendChild(el("strong", "", val));
    summary.appendChild(cell);
  });

  const tree = document.getElementById("inspectFileTree");
  tree.textContent = "";
  (item.files || []).forEach((f) => {
    const li = el("li");
    li.appendChild(el("span", "", f.path));
    li.appendChild(el("span", "file-size", formatBytes(f.size_bytes)));
    tree.appendChild(li);
  });

  const buyBtn = document.getElementById("inspectBuyBtn");
  buyBtn.textContent = `Buy with Base USDC ($${item.price_usd} · 0% Fee)`;
  buyBtn.onclick = () => {
    closeModal("inspectModal");
    openCheckoutModal(item);
  };

  openModal("inspectModal");
}

function switchCheckoutTab(mode) {
  const isWallet = mode === "wallet";
  document.getElementById("tabWalletBtn").classList.toggle("active", isWallet);
  document.getElementById("tabWalletBtn").setAttribute("aria-selected", String(isWallet));
  document.getElementById("tabManualBtn").classList.toggle("active", !isWallet);
  document.getElementById("tabManualBtn").setAttribute("aria-selected", String(!isWallet));
  document.getElementById("panelWallet").classList.toggle("hidden", !isWallet);
  document.getElementById("panelManual").classList.toggle("hidden", isWallet);
}

function openCheckoutModal(item) {
  state.currentCheckoutItem = item;
  state.lastDecryptedDownload = null;

  document.getElementById("checkoutModalTitle").textContent = `Unlock ${item.sku}`;
  document.getElementById("checkoutProductTitle").textContent = item.title;
  document.getElementById("checkoutProductMeta").textContent =
    `${item.filename} · ${item.file_count} files · ${item.uncompressed_kb} KB`;
  document.getElementById("checkoutPriceUsd").textContent = `$${item.price_usd}`;

  const exactStr = `${formatMicroUsdc(item.price_micro_usdc)} USDC`;
  document.getElementById("walletExactAmount").textContent = exactStr;
  document.getElementById("manualExactAmount").textContent = exactStr;
  document.getElementById("manualAtomicAmount").textContent = String(item.price_micro_usdc);
  document.getElementById("txHashInput").value = "";
  document.getElementById("apiBaseInput").value = state.apiBase;

  document.getElementById("decryptSuccessBox").classList.add("hidden");
  clearCheckoutStatus();
  setCheckoutStep("send");
  switchCheckoutTab(window.ethereum ? "wallet" : "manual");

  openModal("checkoutModal");
}

/* ---------------- Wallet & WebCrypto Decryption ---------------- */

function updateHeaderWalletUI() {
  const dot = document.getElementById("walletStatusDot");
  const label = document.getElementById("walletHeaderLabel");
  if (!dot || !label) return;
  if (state.walletAddress) {
    dot.classList.add("connected");
    label.textContent = `${shortHex(state.walletAddress, 6, 4)} · Base`;
  } else {
    dot.classList.remove("connected");
    label.textContent = "Connect Base Wallet";
  }
}

async function ensureBaseWalletConnected() {
  if (!window.ethereum) {
    throw new Error("No EVM browser wallet detected. Install MetaMask or Coinbase Wallet, or use Manual Transfer mode.");
  }
  const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
  if (!Array.isArray(accounts) || !accounts[0]) {
    throw new Error("Wallet connection was rejected.");
  }
  state.walletAddress = accounts[0];

  const currentChain = await window.ethereum.request({ method: "eth_chainId" });
  if (String(currentChain || "").toLowerCase() !== BASE_CHAIN_ID_HEX) {
    try {
      await window.ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: BASE_CHAIN_ID_HEX }],
      });
    } catch (switchErr) {
      if (switchErr && (switchErr.code === 4902 || switchErr.code === -32603)) {
        await window.ethereum.request({
          method: "wallet_addEthereumChain",
          params: [BASE_CHAIN_PARAMS],
        });
      } else {
        throw new Error(`Please switch your wallet to Base Mainnet (Chain ID 8453): ${switchErr.message || switchErr}`);
      }
    }
  }
  updateHeaderWalletUI();
  return state.walletAddress;
}

async function payWithConnectedWallet() {
  const item = state.currentCheckoutItem;
  if (!item) return;

  const btn = document.getElementById("payWithWalletBtn");
  btn.disabled = true;
  try {
    showCheckoutStatus("Connecting wallet and verifying Base Mainnet (0x2105)...", "info");
    const from = await ensureBaseWalletConnected();
    const treasury = (state.catalog && state.catalog.payment && state.catalog.payment.treasury_address) || TREASURY_ADDRESS;
    const usdcContract = (state.catalog && state.catalog.payment && state.catalog.payment.usdc_contract) || BASE_USDC_CONTRACT;

    const calldata = encodeErc20TransferCalldata(treasury, item.price_micro_usdc);
    showCheckoutStatus(`Confirm ${formatMicroUsdc(item.price_micro_usdc)} USDC transfer in your wallet...`, "info");

    const txHash = await window.ethereum.request({
      method: "eth_sendTransaction",
      params: [
        {
          from,
          to: usdcContract,
          data: calldata,
          value: "0x0",
        },
      ],
    });

    if (!TX_HASH_REGEX.test(String(txHash || ""))) {
      throw new Error("Wallet did not return a valid transaction hash.");
    }

    document.getElementById("txHashInput").value = txHash;
    setCheckoutStep("verify");
    showCheckoutStatus(`Transaction submitted (${shortHex(txHash, 10, 8)}). Waiting for Base block confirmation...`, "info");

    // Base block time is ~2s; poll unlock API gently up to 5 attempts before handing control back
    await verifyAndDecryptWithRetry(item, txHash, 5);
  } catch (err) {
    showCheckoutStatus(err && err.message ? err.message : String(err), "error");
  } finally {
    btn.disabled = false;
  }
}

async function verifyAndDecryptWithRetry(item, txHash, maxAttempts = 1) {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (attempt > 1) {
      showCheckoutStatus(
        `Waiting for Base RPC indexing (attempt ${attempt}/${maxAttempts}) for ${shortHex(txHash, 10, 6)}...`,
        "info",
      );
      await new Promise((resolve) => setTimeout(resolve, 2500));
    }
    const result = await verifyAndDecrypt(item, txHash, attempt < maxAttempts);
    if (result === "ok" || result === "fatal") return;
  }
}

async function verifyAndDecrypt(item, rawTxHash, allowPendingRetry = false) {
  const txHash = String(rawTxHash || "").trim();
  if (!TX_HASH_REGEX.test(txHash)) {
    showCheckoutStatus("Enter a valid 66-character Base Mainnet transaction hash starting with 0x.", "error");
    return "fatal";
  }

  const verifyBtn = document.getElementById("verifyUnlockBtn");
  verifyBtn.disabled = true;
  setCheckoutStep("verify");

  try {
    showCheckoutStatus(`Verifying Base Mainnet USDC receipt via ${state.apiBase}/v1/store/unlock ...`, "info");

    const resp = await fetch(`${state.apiBase}/v1/store/unlock`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ sku: item.sku, tx_hash: txHash }),
    });

    let payload;
    try {
      payload = await resp.json();
    } catch {
      throw new Error(`Unlock API returned non-JSON response (HTTP ${resp.status}).`);
    }

    if (!resp.ok || !payload || !payload.ok) {
      if (allowPendingRetry && payload && payload.error === "tx_not_found_or_pending") {
        return "pending";
      }
      const detail = (payload && (payload.detail || payload.error)) || `Unlock rejected (HTTP ${resp.status}).`;
      showCheckoutStatus(detail, "error");
      return "fatal";
    }

    if (!window.crypto || !window.crypto.subtle) {
      throw new Error("Web Crypto API (crypto.subtle) requires HTTPS or localhost.");
    }

    setCheckoutStep("decrypt");
    showCheckoutStatus(`Receipt verified (${payload.verified_usdc} USDC). Downloading encrypted vault blob...`, "info");

    const encResp = await fetch(`./${item.vault_path}`, { cache: "no-store" });
    if (!encResp.ok) {
      throw new Error(`Failed to fetch encrypted archive ./${item.vault_path} (HTTP ${encResp.status}).`);
    }
    const encryptedBuffer = await encResp.arrayBuffer();

    const keyBytes = base64ToBytes(payload.key_b64);
    const ivBytes = base64ToBytes(payload.iv_b64);
    if (keyBytes.length !== 32 || ivBytes.length !== 12) {
      throw new Error("Received invalid AES-256-GCM key or IV dimensions.");
    }

    showCheckoutStatus("Decrypting AES-256-GCM archive natively in browser...", "info");
    const cryptoKey = await window.crypto.subtle.importKey(
      "raw",
      keyBytes,
      { name: "AES-GCM" },
      false,
      ["decrypt"],
    );

    const plainBuffer = await window.crypto.subtle.decrypt(
      { name: "AES-GCM", iv: ivBytes },
      cryptoKey,
      encryptedBuffer,
    );

    const digestBuffer = await window.crypto.subtle.digest("SHA-256", plainBuffer);
    const actualSha = bytesToHex(digestBuffer);
    const expectedSha = String(payload.sha256_zip || item.sha256_zip || "").toLowerCase();
    if (expectedSha && actualSha !== expectedSha) {
      throw new Error(`SHA-256 integrity mismatch! Expected ${expectedSha.slice(0, 16)}..., got ${actualSha.slice(0, 16)}...`);
    }

    const zipFilename = payload.filename || item.filename || `${item.sku}.zip`;
    const zipBlob = new Blob([plainBuffer], { type: "application/zip" });
    state.lastDecryptedDownload = { blob: zipBlob, filename: zipFilename };

    triggerBrowserDownload(zipBlob, zipFilename);

    setCheckoutStep("done");
    showCheckoutStatus(`Success! Decrypted ${zipFilename} (${formatBytes(plainBuffer.byteLength)}) and verified SHA-256.`, "success");

    document.getElementById("verifiedUsdcPill").textContent = `${payload.verified_usdc} USDC Verified`;
    document.getElementById("decryptedReceiptMeta").textContent =
      `File: ${zipFilename} · SHA-256: ${actualSha} · Tx: ${shortHex(txHash, 10, 8)}`;
    document.getElementById("decryptSuccessBox").classList.remove("hidden");
    return "ok";
  } catch (err) {
    showCheckoutStatus(err && err.message ? err.message : String(err), "error");
    return "fatal";
  } finally {
    verifyBtn.disabled = false;
  }
}

/* ---------------- Bootstrap ---------------- */

async function loadCatalog() {
  const statusBanner = document.getElementById("catalogStatusBanner");
  try {
    const resp = await fetch("./catalog.json", { cache: "no-cache" });
    if (!resp.ok) throw new Error(`HTTP ${resp.status} loading ./catalog.json`);
    const data = await resp.json();
    state.catalog = data;

    // Resolve API base: ?api=... query param > saved localStorage > catalog default > fallback
    const params = new URLSearchParams(window.location.search);
    const queryApi = params.get("api");
    const defaultFromCatalog = data.payment && data.payment.default_unlock_api;
    if (queryApi) {
      state.apiBase = sanitizeApiBase(queryApi);
    } else {
      const saved = window.localStorage ? window.localStorage.getItem("forge_store_api_base") : null;
      state.apiBase = sanitizeApiBase(saved || defaultFromCatalog || DEFAULT_UNLOCK_API_BASE);
    }

    const kitCountNode = document.getElementById("metricKitCount");
    if (kitCountNode) kitCountNode.textContent = String((data.products || []).length);

    renderCategories();
    renderProducts();
    renderBundle();
  } catch (err) {
    if (statusBanner) {
      statusBanner.textContent = `Could not load ./catalog.json (${err.message || err}). Serve this directory over HTTP/HTTPS (e.g. python3 -m http.server).`;
      statusBanner.classList.remove("hidden");
    }
    const grid = document.getElementById("productGrid");
    if (grid) grid.textContent = "";
  }
}

function bindEvents() {
  document.getElementById("catalogSearch")?.addEventListener("input", (evt) => {
    state.searchQuery = evt.target.value || "";
    renderProducts();
  });

  document.getElementById("walletHeaderBtn")?.addEventListener("click", async () => {
    try {
      await ensureBaseWalletConnected();
    } catch (err) {
      const banner = document.getElementById("catalogStatusBanner");
      if (banner) {
        banner.textContent = err.message || String(err);
        banner.classList.remove("hidden");
        setTimeout(() => banner.classList.add("hidden"), 5000);
      }
    }
  });

  document.getElementById("copyTreasuryBannerBtn")?.addEventListener("click", (e) => {
    copyText(TREASURY_ADDRESS, e.currentTarget);
  });

  document.getElementById("copyManualAddrBtn")?.addEventListener("click", (e) => {
    copyText(TREASURY_ADDRESS, e.currentTarget);
  });

  document.getElementById("copyManualAmtBtn")?.addEventListener("click", (e) => {
    if (state.currentCheckoutItem) {
      copyText(formatMicroUsdc(state.currentCheckoutItem.price_micro_usdc), e.currentTarget);
    }
  });

  document.getElementById("featuredBuyGameBtn")?.addEventListener("click", (e) => {
    const sku = e.currentTarget?.getAttribute("data-sku") || "mcp-autonomous-agent-starter-kit";
    const item = findItemBySku(sku);
    if (item) openCheckoutModal(item);
  });

  document.getElementById("featuredInspectGameBtn")?.addEventListener("click", (e) => {
    const sku = e.currentTarget?.getAttribute("data-sku") || "mcp-autonomous-agent-starter-kit";
    const item = findItemBySku(sku);
    if (item) openInspectModal(item);
  });

  document.getElementById("tabWalletBtn")?.addEventListener("click", () => switchCheckoutTab("wallet"));
  document.getElementById("tabManualBtn")?.addEventListener("click", () => switchCheckoutTab("manual"));
  document.getElementById("payWithWalletBtn")?.addEventListener("click", payWithConnectedWallet);

  document.getElementById("verifyUnlockBtn")?.addEventListener("click", () => {
    if (!state.currentCheckoutItem) return;
    const txHash = document.getElementById("txHashInput").value;
    verifyAndDecrypt(state.currentCheckoutItem, txHash, false);
  });

  document.getElementById("downloadAgainBtn")?.addEventListener("click", () => {
    if (state.lastDecryptedDownload) {
      triggerBrowserDownload(state.lastDecryptedDownload.blob, state.lastDecryptedDownload.filename);
    }
  });

  document.getElementById("saveApiBaseBtn")?.addEventListener("click", () => {
    const input = document.getElementById("apiBaseInput");
    state.apiBase = sanitizeApiBase(input.value);
    input.value = state.apiBase;
    try {
      window.localStorage?.setItem("forge_store_api_base", state.apiBase);
    } catch {
      // ignore storage quota / privacy mode errors
    }
    showCheckoutStatus(`Unlock verifier endpoint set to ${state.apiBase}`, "info");
  });

  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.getAttribute("data-close-modal")));
  });

  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (evt) => {
      if (evt.target === backdrop) closeModal(backdrop.id);
    });
  });

  document.addEventListener("keydown", (evt) => {
    if (evt.key === "Escape") {
      closeModal("inspectModal");
      closeModal("checkoutModal");
    }
  });
}

if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", () => {
    bindEvents();
    loadCatalog();
  });
}
