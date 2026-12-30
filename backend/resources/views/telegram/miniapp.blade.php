<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <title>KC Shop — Telegram Portal</title>
    <script src="https://telegram.org/js/telegram-web-app.js"></script>
    <script src="https://cdn.tailwindcss.com"></script>
    <style>
        :root {
            --bg: #0b1215;
            --surface: #121c20;
            --surface-2: #19262b;
            --border: rgba(148, 163, 184, 0.16);
            --text: #f1f5f9;
            --muted: #94a3b8;
            --brand: #14b8a6;
            --brand-strong: #0d9488;
            --brand-soft: rgba(20, 184, 166, 0.14);
        }
        body.light {
            --bg: #f4f7f7;
            --surface: #ffffff;
            --surface-2: #eef3f3;
            --border: rgba(15, 23, 42, 0.10);
            --text: #0f172a;
            --muted: #64748b;
            --brand: #0d9488;
            --brand-strong: #0f766e;
            --brand-soft: rgba(13, 148, 136, 0.12);
        }
        * { -webkit-tap-highlight-color: transparent; }
        body {
            background: var(--bg);
            color: var(--text);
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            min-height: 100vh;
        }
        .card { background: var(--surface); border: 1px solid var(--border); }
        .subcard { background: var(--surface-2); border: 1px solid var(--border); }
        .muted { color: var(--muted); }
        .brand-text { color: var(--brand); }
        .brand-bg { background: var(--brand); color: #042f2e; }
        .brand-soft { background: var(--brand-soft); color: var(--brand); border: 1px solid rgba(20, 184, 166, 0.30); }
        .input-box {
            background: var(--surface-2);
            border: 1px solid var(--border);
            color: var(--text);
        }
        .input-box:focus { outline: none; border-color: var(--brand); }
        .input-box::placeholder { color: var(--muted); opacity: 0.75; }
        .nav-active { color: var(--brand) !important; }
        .sheet-backdrop { background: rgba(2, 6, 23, 0.65); }
        ::-webkit-scrollbar { display: none; }
        .tabular { font-variant-numeric: tabular-nums; }
    </style>
</head>
<body class="pb-20 select-none">

    <!-- Toast -->
    <div id="toast" class="hidden fixed top-3 left-1/2 -translate-x-1/2 z-[100] px-4 py-2 rounded-full text-xs font-bold shadow-xl border transition-all max-w-[90vw] truncate"></div>

    <!-- Header -->
    <header class="sticky top-0 z-20 px-4 py-3 flex items-center justify-between border-b" style="background: var(--surface); border-color: var(--border);">
        <div class="flex items-center gap-2.5 min-w-0">
            <div class="w-8 h-8 rounded-xl brand-soft flex items-center justify-center shrink-0">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z"/>
                </svg>
            </div>
            <div class="min-w-0">
                <h1 class="text-sm font-bold leading-tight truncate">KC Shop</h1>
                <p id="header-sub" class="text-[10px] muted leading-tight truncate">Pocket Companion</p>
            </div>
        </div>
        <div class="flex items-center gap-1.5">
            <button onclick="refreshCurrentTab()" class="p-2 rounded-xl subcard active:scale-95 transition" title="Refresh">
                <svg id="refresh-icon" class="w-4 h-4 muted" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/>
                </svg>
            </button>
            <button id="btn-header-account" onclick="openAccountModal()" class="hidden p-2 rounded-xl subcard active:scale-95 transition" title="Account">
                <svg class="w-4 h-4 muted" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/>
                </svg>
            </button>
            <button onclick="closeApp()" class="px-2.5 py-1.5 rounded-xl subcard text-[11px] font-semibold muted active:scale-95 transition">
                Close
            </button>
        </div>
    </header>

    <main class="max-w-lg mx-auto p-3.5 space-y-3.5">

        <!-- Loading -->
        <div id="view-loading" class="py-24 text-center space-y-3">
            <div class="inline-block animate-spin rounded-full h-8 w-8 border-2 border-teal-500 border-t-transparent"></div>
            <p class="text-xs muted">Loading KC Shop portal...</p>
        </div>

        <!-- Login -->
        <div id="view-login" class="hidden space-y-4 py-6">
            <div class="text-center space-y-1.5">
                <div class="inline-flex w-14 h-14 rounded-2xl brand-soft items-center justify-center">
                    <svg class="w-7 h-7" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/>
                    </svg>
                </div>
                <h2 class="text-lg font-bold">Connect Staff Account</h2>
                <p class="text-xs muted">Sign in with your KC Shop account to link Telegram.</p>
            </div>
            <div id="login-error" class="hidden p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 text-xs"></div>
            <form onsubmit="handleLogin(event)" class="card rounded-2xl p-4 space-y-3">
                <div>
                    <label class="text-[11px] font-semibold muted block mb-1">Email or Username</label>
                    <input type="text" id="login-input" required autocomplete="username" placeholder="name@inventory.local" class="w-full px-3 py-2.5 rounded-xl input-box text-sm">
                </div>
                <div>
                    <label class="text-[11px] font-semibold muted block mb-1">Password</label>
                    <input type="password" id="password-input" required autocomplete="current-password" placeholder="••••••••" class="w-full px-3 py-2.5 rounded-xl input-box text-sm">
                </div>
                <button type="submit" id="btn-login-submit" class="w-full py-3 rounded-xl brand-bg font-bold text-sm active:scale-[0.98] transition">
                    Connect to KC Shop
                </button>
            </form>
        </div>

        <!-- TAB 1: HOME (DASHBOARD) -->
        <section id="tab-home" class="hidden space-y-3">
            <!-- Period Toggle -->
            <div class="flex items-center gap-1.5 subcard p-1 rounded-xl">
                <button onclick="setDashPeriod('today')" id="dash-p-today" class="flex-1 py-1.5 rounded-lg text-xs font-bold transition brand-bg">Today</button>
                <button onclick="setDashPeriod('yesterday')" id="dash-p-yesterday" class="flex-1 py-1.5 rounded-lg text-xs font-semibold muted transition">Yesterday</button>
                <button onclick="setDashPeriod('7d')" id="dash-p-7d" class="flex-1 py-1.5 rounded-lg text-xs font-semibold muted transition">7 Days</button>
            </div>

            <!-- Hero KPI Card -->
            <div class="card rounded-2xl p-4 space-y-3">
                <div class="flex items-center justify-between gap-2">
                    <span class="text-[11px] font-bold uppercase tracking-wider muted">Whole Store Revenue</span>
                    <span id="dash-role-badge" class="text-[10px] px-2 py-0.5 rounded-full font-bold uppercase brand-soft"></span>
                </div>
                <div class="flex items-baseline justify-between gap-2">
                    <h2 id="dash-revenue" class="text-3xl font-black tracking-tight tabular">$0.00</h2>
                    <span id="dash-updated" class="text-[10px] muted tabular"></span>
                </div>
                <div id="dash-kpi-grid" class="grid grid-cols-3 gap-2 pt-2 border-t" style="border-color: var(--border);">
                    <div class="subcard rounded-xl p-2 text-center">
                        <p class="text-[10px] muted font-medium">Orders</p>
                        <p id="dash-orders-count" class="text-sm font-black tabular mt-0.5">0</p>
                    </div>
                    <div class="subcard rounded-xl p-2 text-center">
                        <p class="text-[10px] muted font-medium">Avg Basket</p>
                        <p id="dash-avg-basket" class="text-sm font-black tabular mt-0.5">$0.00</p>
                    </div>
                    <div id="dash-tile-3" onclick="switchTab('stock')" class="subcard rounded-xl p-2 text-center cursor-pointer active:scale-95">
                        <p id="dash-tile-3-label" class="text-[10px] text-amber-400 font-medium">Low Stock</p>
                        <p id="dash-tile-3-val" class="text-sm font-black text-amber-400 tabular mt-0.5">0</p>
                    </div>
                </div>
                <div id="dash-admin-row" class="hidden grid grid-cols-2 gap-2">
                    <div id="dash-profit-box" class="hidden rounded-xl p-2.5 bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between">
                        <span class="text-[11px] font-semibold text-emerald-400">Est. Profit</span>
                        <span id="dash-est-profit" class="text-sm font-black text-emerald-400 tabular">$0.00</span>
                    </div>
                    <div id="dash-returns-box" class="hidden rounded-xl p-2.5 bg-amber-500/10 border border-amber-500/25 flex items-center justify-between">
                        <span class="text-[11px] font-semibold text-amber-400">Returns / Swaps</span>
                        <span id="dash-returns-count" class="text-sm font-black text-amber-400 tabular">0</span>
                    </div>
                </div>
            </div>

            <!-- Payment Totals Card (Expandable to ALL Banks) -->
            <div id="dash-payment-card" class="card rounded-2xl p-3.5"></div>

            <!-- Urgent Low Stock -->
            <div class="card rounded-2xl p-3.5 space-y-2.5">
                <div class="flex items-center justify-between">
                    <h3 class="text-[11px] font-bold uppercase tracking-wider muted">Urgent Low Stock</h3>
                    <button id="dash-restock-link" onclick="switchTab('restock')" class="hidden text-[11px] font-bold brand-text">Restock Planner →</button>
                </div>
                <div id="dash-urgent-list" class="space-y-1.5">
                    <p class="text-xs muted text-center py-2">All caught up.</p>
                </div>
            </div>

            <!-- Top Sellers -->
            <div class="card rounded-2xl p-3.5 space-y-2.5">
                <h3 class="text-[11px] font-bold uppercase tracking-wider muted">Top Sellers</h3>
                <div id="dash-top-list" class="space-y-1.5">
                    <p class="text-xs muted text-center py-2">No sales in this period.</p>
                </div>
            </div>
        </section>

        <!-- TAB 2: STOCK CHECKER & COPY AVAILABILITY -->
        <section id="tab-stock" class="hidden space-y-3">
            <div class="grid grid-cols-5 gap-2">
                <form onsubmit="handleStockSearch(event)" class="col-span-4 flex gap-1.5">
                    <input type="text" id="stock-search-input" placeholder="Search BX620, C203, D17 or name..." class="flex-1 px-3 py-2.5 rounded-xl input-box text-xs">
                    <button type="submit" class="px-3 py-2.5 rounded-xl subcard text-xs font-bold brand-text active:scale-95">Go</button>
                </form>
                <button onclick="openTelegramScanner()" class="col-span-1 rounded-xl brand-bg flex items-center justify-center active:scale-95 transition" title="Scan Barcode">
                    <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M4 7V5a1 1 0 011-1h2m10 0h2a1 1 0 011 1v2M4 17v2a1 1 0 001 1h2m10 0h2a1 1 0 001-1v-2M7 12h10"/>
                    </svg>
                </button>
            </div>

            <div id="stock-loading" class="hidden py-10 text-center">
                <div class="inline-block animate-spin rounded-full h-6 w-6 border-2 border-teal-500 border-t-transparent"></div>
            </div>

            <div id="stock-error" class="hidden p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 text-xs"></div>

            <!-- Multiple Suggestions -->
            <div id="stock-suggestions" class="hidden space-y-2"></div>

            <!-- Full Product Size Matrix -->
            <div id="stock-product-card" class="hidden card rounded-2xl p-4 space-y-3"></div>

            <!-- Browsable Product List (In Stock First, Load on Scroll) -->
            <div id="stock-browse-section" class="space-y-2.5">
                <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                        <button onclick="setStockFilter('all')" id="stock-f-all" class="px-3 py-1 rounded-full text-[11px] font-bold brand-soft shrink-0">All</button>
                        <button onclick="setStockFilter('in_stock')" id="stock-f-in_stock" class="px-3 py-1 rounded-full text-[11px] font-semibold subcard muted shrink-0">In Stock</button>
                        <button onclick="setStockFilter('low')" id="stock-f-low" class="px-3 py-1 rounded-full text-[11px] font-semibold subcard muted shrink-0">Low</button>
                        <button onclick="setStockFilter('out')" id="stock-f-out" class="px-3 py-1 rounded-full text-[11px] font-semibold subcard muted shrink-0">Out</button>
                    </div>
                    <span id="stock-count-label" class="text-[10px] muted tabular shrink-0"></span>
                </div>
                <div id="stock-product-list" class="space-y-2"></div>
                <div id="stock-pager" class="pt-1"></div>
                <div id="stock-sentinel" class="h-2"></div>
            </div>
        </section>

        <!-- TAB 3: ORDERS & MONEY -->
        <section id="tab-orders" class="hidden space-y-3">
            <div class="flex items-center gap-1.5 subcard p-1 rounded-xl">
                <button onclick="setOrdersPeriod('today')" id="ord-p-today" class="flex-1 py-1.5 rounded-lg text-xs font-bold transition brand-bg">Today</button>
                <button onclick="setOrdersPeriod('yesterday')" id="ord-p-yesterday" class="flex-1 py-1.5 rounded-lg text-xs font-semibold muted transition">Yesterday</button>
                <button onclick="setOrdersPeriod('7d')" id="ord-p-7d" class="flex-1 py-1.5 rounded-lg text-xs font-semibold muted transition">7 Days</button>
            </div>

            <div id="orders-payment-card" class="card rounded-2xl p-3.5"></div>

            <div class="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                <button onclick="setOrdersStatus('ALL')" id="ord-s-ALL" class="px-3 py-1 rounded-full text-[11px] font-bold brand-soft shrink-0">All</button>
                <button onclick="setOrdersStatus('COMPLETED')" id="ord-s-COMPLETED" class="px-3 py-1 rounded-full text-[11px] font-semibold subcard muted shrink-0">Completed</button>
                <button onclick="setOrdersStatus('PENDING')" id="ord-s-PENDING" class="px-3 py-1 rounded-full text-[11px] font-semibold subcard muted shrink-0">Pending</button>
                <button onclick="setOrdersStatus('CANCELLED')" id="ord-s-CANCELLED" class="px-3 py-1 rounded-full text-[11px] font-semibold subcard muted shrink-0">Cancelled</button>
            </div>

            <form onsubmit="handleOrdersSearch(event)" class="flex gap-1.5">
                <input type="text" id="orders-search-input" placeholder="Search order #, customer, phone..." class="flex-1 px-3 py-2 rounded-xl input-box text-xs">
                <button type="submit" class="px-3 py-2 rounded-xl subcard text-xs font-bold brand-text">Filter</button>
            </form>

            <div id="orders-loading" class="hidden py-8 text-center">
                <div class="inline-block animate-spin rounded-full h-6 w-6 border-2 border-teal-500 border-t-transparent"></div>
            </div>
            <div id="orders-list" class="space-y-2"></div>
            <div id="orders-pager" class="pt-1"></div>
            <div id="orders-sentinel" class="h-2"></div>
        </section>

        <!-- TAB 4: RESTOCK PLANNER (Admin / Super Admin) -->
        <section id="tab-restock" class="hidden space-y-3">
            <div class="card rounded-2xl p-3.5 space-y-2.5">
                <div class="flex items-center justify-between gap-2">
                    <div>
                        <h3 class="text-xs font-bold uppercase tracking-wider muted">Restock Planner</h3>
                        <p id="restock-budget" class="text-[11px] muted mt-0.5">30d velocity • 7d lead • 30d cover</p>
                    </div>
                    <button onclick="copyReorderList()" class="px-3 py-1.5 rounded-xl brand-bg text-[11px] font-bold active:scale-95 shrink-0">
                        Copy Reorder List
                    </button>
                </div>
                <div class="flex items-center gap-1.5 subcard p-1 rounded-xl">
                    <button onclick="setRestockFilter('restock_now')" id="rst-f-restock_now" class="flex-1 py-1.5 rounded-lg text-[11px] font-bold transition bg-rose-500/20 text-rose-400">Restock Now (<span id="rst-cnt-now">0</span>)</button>
                    <button onclick="setRestockFilter('plan_ahead')" id="rst-f-plan_ahead" class="flex-1 py-1.5 rounded-lg text-[11px] font-semibold muted transition">Plan Ahead (<span id="rst-cnt-plan">0</span>)</button>
                    <button onclick="setRestockFilter('slow_overstock')" id="rst-f-slow_overstock" class="flex-1 py-1.5 rounded-lg text-[11px] font-semibold muted transition">Slow (<span id="rst-cnt-slow">0</span>)</button>
                </div>
            </div>
            <div id="restock-loading" class="hidden py-8 text-center">
                <div class="inline-block animate-spin rounded-full h-6 w-6 border-2 border-teal-500 border-t-transparent"></div>
            </div>
            <div id="restock-list" class="space-y-2"></div>
        </section>

        <!-- TAB 5: CUSTOMER LOOKUP (CRM) -->
        <section id="tab-customers" class="hidden space-y-3">
            <form onsubmit="handleCustomerSearch(event)" class="flex gap-1.5">
                <input type="text" id="crm-search-input" placeholder="Search phone (e.g. 012...) or name..." class="flex-1 px-3 py-2.5 rounded-xl input-box text-xs">
                <button type="submit" class="px-3.5 py-2.5 rounded-xl brand-bg text-xs font-bold active:scale-95">Find</button>
            </form>
            <div id="crm-loading" class="hidden py-8 text-center">
                <div class="inline-block animate-spin rounded-full h-6 w-6 border-2 border-teal-500 border-t-transparent"></div>
            </div>
            <div id="crm-list" class="space-y-2"></div>
            <div id="crm-pager" class="pt-1"></div>
            <div id="crm-sentinel" class="h-2"></div>
        </section>
    </main>

    <!-- Bottom Nav -->
    <nav id="bottom-nav" class="hidden fixed bottom-0 left-0 right-0 max-w-lg mx-auto z-30 border-t px-2 py-1.5 flex items-center justify-around" style="background: var(--surface); border-color: var(--border);">
        <button onclick="switchTab('home')" id="nav-home" class="flex-1 flex flex-col items-center py-1 gap-0.5 text-[10px] font-semibold muted nav-active">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0h6"/></svg>
            <span>Home</span>
        </button>
        <button onclick="switchTab('stock')" id="nav-stock" class="flex-1 flex flex-col items-center py-1 gap-0.5 text-[10px] font-semibold muted">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 7V5a1 1 0 011-1h2m10 0h2a1 1 0 011 1v2M4 17v2a1 1 0 001 1h2m10 0h2a1 1 0 001-1v-2M7 12h10"/></svg>
            <span>Stock</span>
        </button>
        <button onclick="switchTab('orders')" id="nav-orders" class="flex-1 flex flex-col items-center py-1 gap-0.5 text-[10px] font-semibold muted">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"/></svg>
            <span>Orders</span>
        </button>
        <button onclick="switchTab('restock')" id="nav-restock" class="hidden flex-1 flex flex-col items-center py-1 gap-0.5 text-[10px] font-semibold muted">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"/></svg>
            <span>Restock</span>
        </button>
        <button onclick="switchTab('customers')" id="nav-customers" class="flex-1 flex flex-col items-center py-1 gap-0.5 text-[10px] font-semibold muted">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
            <span>CRM</span>
        </button>
    </nav>

    <!-- Order Detail / Action Sheet Modal -->
    <div id="order-modal" class="hidden fixed inset-0 z-50 sheet-backdrop flex items-end justify-center">
        <div class="w-full max-w-lg rounded-t-3xl p-4 max-h-[88vh] overflow-y-auto space-y-3" style="background: var(--surface); border-top: 1px solid var(--border);">
            <div class="flex items-center justify-between pb-2 border-b" style="border-color: var(--border);">
                <div>
                    <h3 id="ord-modal-title" class="text-sm font-black font-mono brand-text">#ORD</h3>
                    <p id="ord-modal-sub" class="text-[11px] muted"></p>
                </div>
                <button onclick="closeOrderModal()" class="w-8 h-8 rounded-full subcard flex items-center justify-center text-sm muted">✕</button>
            </div>
            <div id="ord-modal-body" class="space-y-3"></div>
        </div>
    </div>

    <!-- Account Modal -->
    <div id="account-modal" class="hidden fixed inset-0 z-50 sheet-backdrop flex items-end justify-center">
        <div class="w-full max-w-lg rounded-t-3xl p-5 space-y-4" style="background: var(--surface); border-top: 1px solid var(--border);">
            <div class="flex items-center justify-between">
                <h3 class="text-sm font-bold">Linked Staff Account</h3>
                <button onclick="closeAccountModal()" class="w-8 h-8 rounded-full subcard flex items-center justify-center text-sm muted">✕</button>
            </div>
            <div class="subcard rounded-2xl p-4 space-y-1">
                <div class="flex items-center justify-between">
                    <span id="acc-name" class="text-base font-bold"></span>
                    <span id="acc-role" class="text-[10px] px-2 py-0.5 rounded-full font-bold brand-soft uppercase"></span>
                </div>
                <p id="acc-email" class="text-xs muted font-mono"></p>
                <p id="acc-tg" class="text-xs brand-text pt-1"></p>
            </div>
            <button onclick="unlinkAccount()" id="btn-unlink" class="w-full py-2.5 rounded-xl text-xs font-bold text-rose-400 bg-rose-500/10 border border-rose-500/30">
                Disconnect Telegram Account
            </button>
        </div>
    </div>

    <script>
        const tg = window.Telegram?.WebApp;
        if (tg) {
            tg.ready();
            tg.expand();
            if (tg.colorScheme === 'light') document.body.classList.add('light');
            tg.onEvent?.('themeChanged', () => {
                document.body.classList.toggle('light', tg.colorScheme === 'light');
            });
        }

        const initData = tg?.initData || '';
        const tgUser = tg?.initDataUnsafe?.user;
        const BASE_METHODS = ['Cash', 'ABA QR', 'ACLEDA', 'Wing', 'Card'];

        let currentTab = 'home';
        let accountData = null;
        let dashPeriod = 'today';
        let stockFilter = 'all';
        let stockPage = 1;
        let stockMeta = null;
        let stockItems = [];
        let stockLoadingMore = false;
        let stockReqSeq = 0;
        let ordersPeriod = 'today';
        let ordersStatus = 'ALL';
        let ordersPage = 1;
        let ordersMeta = null;
        let ordersCache = [];
        let ordersLoadingMore = false;
        let ordersReqSeq = 0;
        let crmPage = 1;
        let crmMeta = null;
        let crmCache = [];
        let crmLoadingMore = false;
        let crmReqSeq = 0;
        let activeOrder = null;
        let currentProduct = null;
        let selectedAdjustVariantId = null;
        let restockData = null;
        let restockFilter = 'restock_now';
        let dashPayExpanded = false;
        let ordersPayExpanded = false;
        let lastDashPay = { methods: [], total: 0 };
        let lastOrdersPay = { methods: [], total: 0 };
        const observersAttached = new Set();

        function attachInfiniteObserver(sentinelId, tabId, onHit) {
            if (observersAttached.has(sentinelId) || typeof IntersectionObserver === 'undefined') return;
            const el = document.getElementById(sentinelId);
            if (!el) return;
            observersAttached.add(sentinelId);
            const io = new IntersectionObserver((entries) => {
                const tabEl = document.getElementById(tabId);
                if (!tabEl || tabEl.classList.contains('hidden')) return;
                if (entries.some(e => e.isIntersecting)) onHit();
            }, { rootMargin: '160px' });
            io.observe(el);
        }

        function initScrollObservers() {
            attachInfiniteObserver('stock-sentinel', 'tab-stock', () => {
                if (!currentProduct && document.getElementById('stock-suggestions').classList.contains('hidden')) {
                    loadMoreStockProducts();
                }
            });
            attachInfiniteObserver('orders-sentinel', 'tab-orders', () => loadMoreOrders());
            attachInfiniteObserver('crm-sentinel', 'tab-customers', () => loadMoreCustomers());
        }

        function renderPagerHtml(loaded, meta, loadingMore, fnName) {
            if (!meta || !meta.total) return '';
            const hasMore = meta.current_page < meta.last_page;
            if (hasMore) {
                return `
                    <div class="text-center space-y-2 py-2">
                        <p class="text-[10px] muted tabular">Showing ${loaded} of ${meta.total}</p>
                        <button onclick="${fnName}()" ${loadingMore ? 'disabled' : ''} class="px-4 py-2 rounded-xl subcard text-xs font-bold brand-text active:scale-95 disabled:opacity-60">
                            ${loadingMore ? 'Loading more...' : 'Load More'}
                        </button>
                    </div>`;
            }
            return `<p class="text-[10px] muted text-center py-2 tabular">Showing all ${loaded} of ${meta.total}</p>`;
        }

        function esc(str) {
            return String(str ?? '')
                .replace(/&/g, '&amp;').replace(/</g, '&lt;')
                .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
        }
        function money(n) { return '$' + (Number(n) || 0).toFixed(2); }
        function haptic(kind = 'light') {
            try {
                if (kind === 'success' || kind === 'error' || kind === 'warning') tg?.HapticFeedback?.notificationOccurred(kind);
                else tg?.HapticFeedback?.selectionChanged();
            } catch {}
        }
        let toastTimer = null;
        function showToast(msg, type = 'ok') {
            const el = document.getElementById('toast');
            el.textContent = msg;
            el.className = `fixed top-3 left-1/2 -translate-x-1/2 z-[100] px-4 py-2 rounded-full text-xs font-bold shadow-xl border max-w-[90vw] truncate ${
                type === 'err' ? 'bg-rose-600 text-white border-rose-400' : 'bg-teal-600 text-white border-teal-300'
            }`;
            el.classList.remove('hidden');
            clearTimeout(toastTimer);
            toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
        }
        async function copyText(text, successMsg = 'Copied!') {
            try {
                if (navigator.clipboard?.writeText) {
                    await navigator.clipboard.writeText(text);
                } else {
                    throw new Error('fallback');
                }
            } catch {
                const ta = document.createElement('textarea');
                ta.value = text;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
            }
            haptic('success');
            showToast(successMsg);
        }

        async function apiPost(path, body = {}) {
            const res = await fetch(`/api/v1/telegram/miniapp${path}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ init_data: initData, ...body }),
            });
            const json = await res.json().catch(() => ({ success: false, message: 'Network error' }));
            if (!res.ok || json.success === false) {
                throw new Error(json.message || 'Request failed');
            }
            return json;
        }

        function closeApp() { tg?.close?.(); }
        function openAccountModal() { document.getElementById('account-modal').classList.remove('hidden'); }
        function closeAccountModal() { document.getElementById('account-modal').classList.add('hidden'); }

        function switchTab(tab) {
            currentTab = tab;
            haptic();
            ['home', 'stock', 'orders', 'restock', 'customers'].forEach(t => {
                document.getElementById(`tab-${t}`).classList.toggle('hidden', t !== tab);
                const btn = document.getElementById(`nav-${t}`);
                btn.classList.toggle('nav-active', t === tab);
                btn.classList.toggle('muted', t !== tab);
            });
            if (tab === 'home') loadDashboard();
            if (tab === 'stock' && !currentProduct && stockItems.length === 0) loadStockProducts(false);
            if (tab === 'orders') loadOrders(false);
            if (tab === 'restock') loadRestock();
            if (tab === 'customers' && crmCache.length === 0) loadCustomers(false);
        }

        function refreshCurrentTab() {
            const icon = document.getElementById('refresh-icon');
            icon.classList.add('animate-spin');
            setTimeout(() => icon.classList.remove('animate-spin'), 700);
            if (currentTab === 'home') loadDashboard();
            else if (currentTab === 'orders') loadOrders(false);
            else if (currentTab === 'restock') loadRestock(true);
            else if (currentTab === 'customers') loadCustomers(false);
            else if (currentTab === 'stock') {
                if (currentProduct) openProductById(currentProduct.product_id);
                else loadStockProducts(false);
            }
        }

        // Auth check
        async function checkStatus() {
            try {
                const json = await apiPost('/status');
                document.getElementById('view-loading').classList.add('hidden');
                if (json.linked && json.data) {
                    accountData = json.data;
                    const role = String(accountData.role || '').toUpperCase();
                    document.getElementById('acc-name').textContent = accountData.name || '';
                    document.getElementById('acc-email').textContent = accountData.email || '';
                    document.getElementById('acc-role').textContent = role.replace('_', ' ');
                    document.getElementById('acc-tg').textContent = tgUser?.username ? `@${tgUser.username}` : (tgUser?.first_name || '');
                    document.getElementById('header-sub').textContent = `${accountData.name} • ${role.replace('_', ' ')}`;

                    const canRestock = ['SUPER_ADMIN', 'ADMIN'].includes(role);
                    document.getElementById('nav-restock').classList.toggle('hidden', !canRestock);
                    document.getElementById('dash-restock-link').classList.toggle('hidden', !canRestock);
                    document.getElementById('btn-header-account').classList.remove('hidden');
                    document.getElementById('view-login').classList.add('hidden');
                    document.getElementById('bottom-nav').classList.remove('hidden');
                    initScrollObservers();
                    switchTab('home');
                } else {
                    document.getElementById('view-login').classList.remove('hidden');
                    document.getElementById('bottom-nav').classList.add('hidden');
                }
            } catch {
                document.getElementById('view-loading').classList.add('hidden');
                document.getElementById('view-login').classList.remove('hidden');
            }
        }

        async function handleLogin(e) {
            e.preventDefault();
            const btn = document.getElementById('btn-login-submit');
            const err = document.getElementById('login-error');
            err.classList.add('hidden');
            btn.disabled = true;
            btn.textContent = 'Connecting...';
            try {
                await apiPost('/login', {
                    login: document.getElementById('login-input').value,
                    password: document.getElementById('password-input').value,
                });
                haptic('success');
                checkStatus();
            } catch (ex) {
                err.textContent = ex.message || 'Login failed';
                err.classList.remove('hidden');
                haptic('error');
            } finally {
                btn.disabled = false;
                btn.textContent = 'Connect to KC Shop';
            }
        }

        async function unlinkAccount() {
            if (!confirm('Disconnect your Telegram from KC Shop?')) return;
            try {
                await apiPost('/unlink');
                closeAccountModal();
                showToast('Telegram disconnected');
                checkStatus();
            } catch (ex) {
                showToast(ex.message, 'err');
            }
        }

        // Reusable Payment Breakdown HTML (Cash, ABA, Other Banks + expand to ALL banks)
        function renderPaymentCardHtml(methods, total, expanded, toggleFnName) {
            const map = new Map();
            BASE_METHODS.forEach(m => map.set(m.toLowerCase(), { method: m, count: 0, total: 0, percentage: 0 }));
            (methods || []).forEach(m => { if (m?.method) map.set(m.method.toLowerCase(), m); });
            const list = Array.from(map.values());
            const cashSum = list.filter(m => m.method.toLowerCase().includes('cash')).reduce((s, m) => s + Number(m.total || 0), 0);
            const abaSum = list.filter(m => { const k = m.method.toLowerCase(); return k.includes('aba') || k.includes('khqr'); }).reduce((s, m) => s + Number(m.total || 0), 0);
            const otherList = list.filter(m => { const k = m.method.toLowerCase(); return !k.includes('cash') && !k.includes('aba') && !k.includes('khqr'); });
            const otherSum = otherList.reduce((s, m) => s + Number(m.total || 0), 0);

            const rowHtml = (m) => {
                const amt = Number(m.total || 0);
                const pct = total > 0 ? Math.min(100, (amt / total) * 100) : 0;
                return `
                    <div class="space-y-1 ${amt <= 0 && !m.count ? 'opacity-60' : ''}">
                        <div class="flex items-center justify-between text-xs">
                            <span class="font-semibold">${esc(m.method)} <span class="text-[10px] muted font-normal">(${m.count})</span></span>
                            <span class="font-bold tabular">${money(amt)}</span>
                        </div>
                        <div class="w-full h-1.5 rounded-full overflow-hidden" style="background: var(--surface-2);">
                            <div class="h-full rounded-full" style="width:${pct.toFixed(1)}%; background: var(--brand);"></div>
                        </div>
                    </div>`;
            };

            return `
                <button onclick="${toggleFnName}()" class="w-full flex items-center justify-between text-left">
                    <div>
                        <p class="text-[11px] font-bold uppercase tracking-wider muted">Cash, ABA &amp; Bank Totals</p>
                        <p class="text-[10px] muted">Tap to ${expanded ? 'hide' : 'view all banks'}</p>
                    </div>
                    <div class="flex items-center gap-1.5">
                        <span class="text-sm font-black brand-text tabular">${money(total)}</span>
                        <span class="text-xs muted">${expanded ? '▲' : '▼'}</span>
                    </div>
                </button>
                <div class="grid grid-cols-3 gap-1.5 mt-2.5">
                    <div class="rounded-lg px-2 py-1.5 bg-emerald-500/12 border border-emerald-500/25">
                        <p class="text-[9px] font-bold uppercase text-emerald-400">Cash</p>
                        <p class="text-xs font-black text-emerald-300 tabular">${money(cashSum)}</p>
                    </div>
                    <div class="rounded-lg px-2 py-1.5 bg-sky-500/12 border border-sky-500/25">
                        <p class="text-[9px] font-bold uppercase text-sky-400">ABA</p>
                        <p class="text-xs font-black text-sky-300 tabular">${money(abaSum)}</p>
                    </div>
                    <div class="rounded-lg px-2 py-1.5 subcard">
                        <p class="text-[9px] font-bold uppercase muted">Other Banks</p>
                        <p class="text-xs font-black tabular">${money(otherSum)}</p>
                    </div>
                </div>
                ${expanded ? `
                    <div class="mt-3 pt-2.5 border-t space-y-2" style="border-color: var(--border);">
                        ${list.filter(m => m.method.toLowerCase().includes('cash') || m.method.toLowerCase().includes('aba') || m.method.toLowerCase().includes('khqr')).map(rowHtml).join('')}
                        <p class="text-[10px] font-bold uppercase tracking-wider muted pt-1">Other Banks &amp; Methods</p>
                        ${otherList.map(rowHtml).join('')}
                    </div>` : ''}`;
        }
        function toggleDashPay() {
            dashPayExpanded = !dashPayExpanded;
            document.getElementById('dash-payment-card').innerHTML = renderPaymentCardHtml(lastDashPay.methods, lastDashPay.total, dashPayExpanded, 'toggleDashPay');
        }
        function toggleOrdersPay() {
            ordersPayExpanded = !ordersPayExpanded;
            document.getElementById('orders-payment-card').innerHTML = renderPaymentCardHtml(lastOrdersPay.methods, lastOrdersPay.total, ordersPayExpanded, 'toggleOrdersPay');
        }

        // TAB 1: DASHBOARD
        function setDashPeriod(p) {
            dashPeriod = p;
            ['today', 'yesterday', '7d'].forEach(k => {
                const el = document.getElementById(`dash-p-${k}`);
                el.className = k === p
                    ? 'flex-1 py-1.5 rounded-lg text-xs font-bold transition brand-bg'
                    : 'flex-1 py-1.5 rounded-lg text-xs font-semibold muted transition';
            });
            loadDashboard();
        }
        async function loadDashboard() {
            try {
                const json = await apiPost('/dashboard', { period: dashPeriod });
                const d = json.data;
                document.getElementById('dash-revenue').textContent = money(d.net_revenue);
                document.getElementById('dash-updated').textContent = d.updated_at ? `Updated ${d.updated_at}` : '';
                document.getElementById('dash-orders-count').textContent = d.orders_count;
                document.getElementById('dash-avg-basket').textContent = money(d.avg_basket);
                document.getElementById('dash-tile-3-val').textContent = d.low_stock_count;
                document.getElementById('dash-role-badge').textContent = (d.user_role || '').replace('_', ' ');

                if (d.can_see_restock) {
                    document.getElementById('nav-restock').classList.remove('hidden');
                    document.getElementById('dash-restock-link').classList.remove('hidden');
                }

                const showProfit = d.est_profit !== null && d.est_profit !== undefined;
                const showReturns = d.returns_count !== null && d.returns_count !== undefined;
                document.getElementById('dash-admin-row').classList.toggle('hidden', !showProfit && !showReturns);
                document.getElementById('dash-profit-box').classList.toggle('hidden', !showProfit);
                document.getElementById('dash-returns-box').classList.toggle('hidden', !showReturns);
                if (showProfit) document.getElementById('dash-est-profit').textContent = money(d.est_profit);
                if (showReturns) document.getElementById('dash-returns-count').textContent = d.returns_count;

                lastDashPay = { methods: d.payment_breakdown || [], total: Number(d.total_payments_amount || 0) };
                document.getElementById('dash-payment-card').innerHTML = renderPaymentCardHtml(lastDashPay.methods, lastDashPay.total, dashPayExpanded, 'toggleDashPay');

                const urgent = d.urgent_items || [];
                document.getElementById('dash-urgent-list').innerHTML = urgent.length
                    ? urgent.map(it => `
                        <button onclick="jumpToProduct('${esc(it.product_id)}')" class="w-full subcard rounded-xl p-2 flex items-center gap-2.5 text-left active:scale-[0.98]">
                            ${it.image_url ? `<img src="${esc(it.image_url)}" class="w-9 h-9 rounded-lg object-cover shrink-0 bg-slate-800">` : `<div class="w-9 h-9 rounded-lg brand-soft flex items-center justify-center text-[10px] font-bold shrink-0">IMG</div>`}
                            <div class="flex-1 min-w-0">
                                <p class="text-xs font-bold truncate">${esc(it.name)}</p>
                                <p class="text-[10px] muted font-mono truncate">${esc(it.label || it.sku)}</p>
                            </div>
                            <div class="text-right shrink-0">
                                <span class="text-xs font-black text-rose-400 tabular">${it.quantity_on_hand}</span>
                                <span class="text-[10px] muted">/${it.reorder_level}</span>
                            </div>
                        </button>`).join('')
                    : `<p class="text-xs muted text-center py-2">No low-stock alerts.</p>`;

                const top = d.top_items || [];
                document.getElementById('dash-top-list').innerHTML = top.length
                    ? top.map((it, i) => `
                        <button onclick="jumpToProduct('${esc(it.product_id)}')" class="w-full subcard rounded-xl p-2 flex items-center gap-2.5 text-left active:scale-[0.98]">
                            <span class="text-xs font-black brand-text w-5 text-center">#${i + 1}</span>
                            ${it.image_url ? `<img src="${esc(it.image_url)}" class="w-8 h-8 rounded-lg object-cover shrink-0">` : ''}
                            <div class="flex-1 min-w-0">
                                <p class="text-xs font-bold truncate">${esc(it.name)}</p>
                                <p class="text-[10px] muted">${it.total_sold} sold</p>
                            </div>
                            <span class="text-xs font-black tabular">${money(it.total_sales)}</span>
                        </button>`).join('')
                    : `<p class="text-xs muted text-center py-2">No sales in this period.</p>`;
            } catch (ex) {
                showToast(ex.message, 'err');
            }
        }

        // TAB 2: STOCK CHECKER & COPY AVAILABILITY
        function openTelegramScanner() {
            if (tg?.showScanQrPopup) {
                tg.showScanQrPopup({ text: 'Scan product barcode or QR' }, (text) => {
                    tg.closeScanQrPopup();
                    if (text) {
                        document.getElementById('stock-search-input').value = text;
                        searchStock(text);
                    }
                    return true;
                });
            } else {
                const code = prompt('Enter barcode, SKU, or product code:');
                if (code) searchStock(code);
            }
        }
        function handleStockSearch(e) {
            e.preventDefault();
            const q = document.getElementById('stock-search-input').value.trim();
            if (!q) {
                backToStockList();
                loadStockProducts(false);
                return;
            }
            searchStock(q);
        }
        function setStockFilter(f) {
            stockFilter = f;
            ['all', 'in_stock', 'low', 'out'].forEach(k => {
                document.getElementById(`stock-f-${k}`).className = k === f
                    ? 'px-3 py-1 rounded-full text-[11px] font-bold brand-soft shrink-0'
                    : 'px-3 py-1 rounded-full text-[11px] font-semibold subcard muted shrink-0';
            });
            backToStockList(false);
            loadStockProducts(false);
        }
        function backToStockList(keepExisting = true) {
            currentProduct = null;
            document.getElementById('stock-product-card').classList.add('hidden');
            document.getElementById('stock-suggestions').classList.add('hidden');
            document.getElementById('stock-error').classList.add('hidden');
            document.getElementById('stock-browse-section').classList.remove('hidden');
            if (keepExisting && stockItems.length === 0) loadStockProducts(false);
        }
        function renderStockProductList() {
            const listEl = document.getElementById('stock-product-list');
            const countEl = document.getElementById('stock-count-label');
            countEl.textContent = stockMeta ? `${stockMeta.total} items` : '';
            if (!stockItems.length) {
                listEl.innerHTML = `<p class="text-xs muted text-center py-8">No products match this filter.</p>`;
            } else {
                listEl.innerHTML = stockItems.map(p => {
                    const out = p.total_stock <= 0;
                    return `
                        <button onclick="openProductById('${esc(p.product_id)}')" class="w-full card rounded-2xl p-2.5 flex items-center gap-3 text-left active:scale-[0.98] ${out ? 'opacity-65' : ''}">
                            ${p.image_url ? `<img src="${esc(p.image_url)}" loading="lazy" class="w-12 h-12 rounded-xl object-cover shrink-0 bg-slate-800">` : `<div class="w-12 h-12 rounded-xl brand-soft flex items-center justify-center text-[10px] font-bold shrink-0">IMG</div>`}
                            <div class="flex-1 min-w-0">
                                <p class="text-xs font-bold truncate">${esc(p.name)}</p>
                                <p class="text-[10px] muted font-mono truncate">${esc(p.barcode || p.sku || '—')}</p>
                                <div class="flex items-center gap-2 mt-0.5">
                                    <span class="text-[11px] font-black brand-text tabular">${money(p.retail_price)}</span>
                                    <span class="text-[10px] muted">${p.variant_count} ${p.variant_count === 1 ? 'variant' : 'variants'}</span>
                                </div>
                            </div>
                            <div class="text-right shrink-0">
                                <span class="text-xs font-black tabular ${out ? 'text-rose-400' : 'text-emerald-400'}">${out ? 'Out' : p.total_stock}</span>
                                <p class="text-[9px] muted">${out ? '0 pcs' : 'in stock'}</p>
                            </div>
                        </button>`;
                }).join('');
            }
            document.getElementById('stock-pager').innerHTML = renderPagerHtml(stockItems.length, stockMeta, stockLoadingMore, 'loadMoreStockProducts');
        }
        async function loadStockProducts(append = false) {
            if (append && (stockLoadingMore || !stockMeta || stockMeta.current_page >= stockMeta.last_page)) return;
            const reqId = ++stockReqSeq;
            const nextPage = append ? stockPage + 1 : 1;
            if (append) {
                stockLoadingMore = true;
                renderStockProductList();
            } else {
                stockItems = [];
                stockMeta = null;
                document.getElementById('stock-loading').classList.remove('hidden');
                document.getElementById('stock-error').classList.add('hidden');
                document.getElementById('stock-product-list').innerHTML = '';
                document.getElementById('stock-pager').innerHTML = '';
            }
            try {
                const json = await apiPost('/products', {
                    stock: stockFilter,
                    search: document.getElementById('stock-search-input').value.trim(),
                    page: nextPage,
                    per_page: 20,
                });
                if (reqId !== stockReqSeq) return;
                const incoming = json.data || [];
                if (append) {
                    const seen = new Set(stockItems.map(x => x.product_id));
                    incoming.forEach(it => { if (!seen.has(it.product_id)) { seen.add(it.product_id); stockItems.push(it); } });
                } else {
                    stockItems = incoming;
                }
                stockPage = json.meta?.current_page || nextPage;
                stockMeta = json.meta || null;
            } catch (ex) {
                if (reqId !== stockReqSeq) return;
                showToast(ex.message, 'err');
            } finally {
                if (reqId === stockReqSeq) {
                    stockLoadingMore = false;
                    document.getElementById('stock-loading').classList.add('hidden');
                    renderStockProductList();
                }
            }
        }
        function loadMoreStockProducts() { loadStockProducts(true); }
        function jumpToProduct(productId) {
            switchTab('stock');
            openProductById(productId);
        }
        async function searchStock(code) {
            document.getElementById('stock-loading').classList.remove('hidden');
            document.getElementById('stock-error').classList.add('hidden');
            document.getElementById('stock-suggestions').classList.add('hidden');
            document.getElementById('stock-product-card').classList.add('hidden');
            document.getElementById('stock-browse-section').classList.add('hidden');
            try {
                const json = await apiPost('/scan', { code });
                document.getElementById('stock-loading').classList.add('hidden');
                if (json.type === 'product') {
                    haptic('success');
                    renderProductCard(json.data);
                } else if (json.type === 'suggestions') {
                    const box = document.getElementById('stock-suggestions');
                    box.innerHTML = `<div class="flex items-center justify-between px-1">
                            <button onclick="backToStockList()" class="text-[11px] font-bold brand-text">← Back to Products</button>
                            <p class="text-[11px] font-bold muted uppercase tracking-wider">${json.suggestions.length} matches</p>
                        </div>` +
                        json.suggestions.map(s => `
                            <button onclick="openProductById('${esc(s.product_id)}')" class="w-full card rounded-xl p-2.5 flex items-center gap-3 text-left active:scale-[0.98]">
                                ${s.image_url ? `<img src="${esc(s.image_url)}" class="w-11 h-11 rounded-lg object-cover shrink-0">` : `<div class="w-11 h-11 rounded-lg brand-soft flex items-center justify-center text-[10px] font-bold shrink-0">NO IMG</div>`}
                                <div class="flex-1 min-w-0">
                                    <p class="text-xs font-bold truncate">${esc(s.name)}</p>
                                    <p class="text-[10px] muted font-mono">${esc(s.barcode || s.sku || '')} • ${money(s.retail_price)}</p>
                                </div>
                                <span class="text-xs font-black tabular ${s.total_stock > 0 ? 'text-emerald-400' : 'text-rose-400'}">${s.total_stock}</span>
                            </button>`).join('');
                    box.classList.remove('hidden');
                }
            } catch (ex) {
                document.getElementById('stock-loading').classList.add('hidden');
                const err = document.getElementById('stock-error');
                err.innerHTML = `${esc(ex.message)} <button onclick="backToStockList()" class="underline font-bold ml-1">Back to Products</button>`;
                err.classList.remove('hidden');
                haptic('error');
            }
        }
        async function openProductById(productId) {
            document.getElementById('stock-loading').classList.remove('hidden');
            document.getElementById('stock-error').classList.add('hidden');
            document.getElementById('stock-suggestions').classList.add('hidden');
            document.getElementById('stock-product-card').classList.add('hidden');
            document.getElementById('stock-browse-section').classList.add('hidden');
            try {
                const json = await apiPost('/product', { product_id: productId });
                document.getElementById('stock-loading').classList.add('hidden');
                renderProductCard(json.data);
            } catch (ex) {
                document.getElementById('stock-loading').classList.add('hidden');
                document.getElementById('stock-browse-section').classList.remove('hidden');
                showToast(ex.message, 'err');
            }
        }
        function buildAvailabilityText(p) {
            const inStock = [];
            const outStock = [];
            (p.variants || []).forEach(v => {
                if (v.quantity_on_hand > 0) inStock.push(`${v.label} (${v.quantity_on_hand})`);
                else outStock.push(v.label);
            });
            let msg = `${p.name} — ${money(p.retail_price)}`;
            msg += inStock.length ? `\nIn stock: ${inStock.join(', ')}` : `\nCurrently out of stock`;
            if (outStock.length && inStock.length) msg += `\nOut: ${outStock.join(', ')}`;
            return msg;
        }
        function copyProductAvailability() {
            if (!currentProduct) return;
            copyText(buildAvailabilityText(currentProduct), 'Availability copied for chat!');
        }
        function renderProductCard(p) {
            currentProduct = p;
            const variants = p.variants || [];
            selectedAdjustVariantId = p.highlighted_variant_id || (variants[0]?.id ?? null);
            const card = document.getElementById('stock-product-card');

            card.innerHTML = `
                <button onclick="backToStockList()" class="inline-flex items-center gap-1 text-[11px] font-bold brand-text -mt-1">
                    ← Back to Products
                </button>
                <div class="flex items-start gap-3">
                    ${p.image_url ? `<img src="${esc(p.image_url)}" class="w-16 h-16 rounded-xl object-cover shrink-0 border" style="border-color: var(--border);">` : `<div class="w-16 h-16 rounded-xl brand-soft flex items-center justify-center text-xs font-bold shrink-0">IMG</div>`}
                    <div class="flex-1 min-w-0">
                        <h3 class="text-base font-black leading-tight">${esc(p.name)}</h3>
                        <p class="text-[11px] muted font-mono mt-0.5">${esc(p.barcode || p.sku || '')}</p>
                        <div class="flex items-center gap-2 mt-1">
                            <span class="text-sm font-black brand-text tabular">${money(p.retail_price)}</span>
                            <span class="text-[10px] px-2 py-0.5 rounded-full font-bold ${p.total_stock > 0 ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/15 text-rose-400'}">${p.total_stock} total</span>
                        </div>
                    </div>
                </div>

                <button onclick="copyProductAvailability()" class="w-full py-2.5 rounded-xl brand-bg font-bold text-xs active:scale-[0.98] transition flex items-center justify-center gap-1.5">
                    <span>Copy Availability for Chat</span>
                </button>

                <div>
                    <p class="text-[10px] font-bold uppercase tracking-wider muted mb-2">All Sizes (S → 5XL) • Tap to ${p.can_adjust_stock ? 'adjust stock' : 'highlight'}</p>
                    <div class="grid grid-cols-3 gap-1.5">
                        ${variants.map(v => {
                            const out = v.quantity_on_hand <= 0;
                            const low = !out && v.quantity_on_hand <= v.reorder_level;
                            const sel = v.id === selectedAdjustVariantId;
                            return `
                                <button onclick="selectAdjustVariant('${esc(v.id)}')" class="rounded-xl p-2 text-center transition border ${
                                    sel ? 'brand-soft ring-1 ring-teal-400' : 'subcard'
                                }">
                                    <p class="text-xs font-black">${esc(v.label)}</p>
                                    <p class="text-[11px] font-bold tabular ${out ? 'text-rose-400' : low ? 'text-amber-400' : 'text-emerald-400'}">
                                        ${out ? 'Out' : `${v.quantity_on_hand} left`}
                                    </p>
                                </button>`;
                        }).join('')}
                    </div>
                </div>

                ${p.can_adjust_stock ? `<div id="adjust-box" class="pt-3 border-t space-y-2.5" style="border-color: var(--border);"></div>` : ''}`;
            card.classList.remove('hidden');
            if (p.can_adjust_stock) renderAdjustBox();
        }
        function selectAdjustVariant(vid) {
            selectedAdjustVariantId = vid;
            if (currentProduct) renderProductCard(currentProduct);
        }
        function renderAdjustBox() {
            const box = document.getElementById('adjust-box');
            if (!box || !currentProduct) return;
            const v = (currentProduct.variants || []).find(x => x.id === selectedAdjustVariantId);
            if (!v) return;
            box.innerHTML = `
                <div class="flex items-center justify-between text-xs">
                    <span class="font-bold">Adjust ${esc(v.label)} Stock</span>
                    <span class="text-[10px] muted font-mono">${esc(v.sku)}${v.cost_price !== null ? ` • Cost ${money(v.cost_price)}` : ''}</span>
                </div>
                <div class="flex items-center justify-center gap-2">
                    <button onclick="stepAdj(-1)" class="w-10 h-9 rounded-xl subcard font-black">-</button>
                    <input type="number" id="adj-qty" min="0" value="${v.quantity_on_hand}" class="w-20 text-center py-1.5 rounded-xl input-box font-black text-base tabular">
                    <button onclick="stepAdj(1)" class="w-10 h-9 rounded-xl subcard font-black">+</button>
                </div>
                <select id="adj-reason" class="w-full px-3 py-2 rounded-xl input-box text-xs">
                    <option value="Audit">Physical Count Audit</option>
                    <option value="Restock">Manual Restock</option>
                    <option value="Return">Customer Return</option>
                    <option value="Damaged">Damaged Goods</option>
                    <option value="Shrinkage">Lost / Shrinkage</option>
                </select>
                <button onclick="saveStockAdjust()" id="btn-adj-save" class="w-full py-2 rounded-xl subcard brand-text font-bold text-xs active:scale-[0.98]">
                    Save ${esc(v.label)} Count
                </button>`;
        }
        function stepAdj(d) {
            const el = document.getElementById('adj-qty');
            el.value = Math.max(0, (parseInt(el.value) || 0) + d);
            haptic();
        }
        async function saveStockAdjust() {
            const qty = parseInt(document.getElementById('adj-qty').value);
            if (isNaN(qty) || qty < 0) return showToast('Enter valid qty', 'err');
            try {
                const json = await apiPost('/adjust-stock', {
                    variant_id: selectedAdjustVariantId,
                    new_quantity: qty,
                    reason: document.getElementById('adj-reason').value,
                });
                haptic('success');
                showToast(json.message);
                await openProductById(currentProduct.product_id);
            } catch (ex) {
                showToast(ex.message, 'err');
            }
        }

        // TAB 3: ORDERS & MONEY
        function setOrdersPeriod(p) {
            ordersPeriod = p;
            ['today', 'yesterday', '7d'].forEach(k => {
                document.getElementById(`ord-p-${k}`).className = k === p
                    ? 'flex-1 py-1.5 rounded-lg text-xs font-bold transition brand-bg'
                    : 'flex-1 py-1.5 rounded-lg text-xs font-semibold muted transition';
            });
            loadOrders(false);
        }
        function setOrdersStatus(s) {
            ordersStatus = s;
            ['ALL', 'COMPLETED', 'PENDING', 'CANCELLED'].forEach(k => {
                document.getElementById(`ord-s-${k}`).className = k === s
                    ? 'px-3 py-1 rounded-full text-[11px] font-bold brand-soft shrink-0'
                    : 'px-3 py-1 rounded-full text-[11px] font-semibold subcard muted shrink-0';
            });
            loadOrders(false);
        }
        function handleOrdersSearch(e) {
            e.preventDefault();
            loadOrders(false);
        }
        function renderOrdersList() {
            const list = document.getElementById('orders-list');
            list.innerHTML = ordersCache.length
                ? ordersCache.map(o => {
                    const stCls = o.status === 'CANCELLED' ? 'bg-rose-500/15 text-rose-400' : o.status === 'PENDING' ? 'bg-amber-500/15 text-amber-400' : 'bg-emerald-500/15 text-emerald-400';
                    return `
                        <button onclick="openOrderModal('${esc(o.id)}')" class="w-full card rounded-2xl p-3 text-left space-y-1.5 active:scale-[0.98]">
                            <div class="flex items-center justify-between gap-2">
                                <span class="text-xs font-mono font-bold brand-text">${esc(o.order_number)}</span>
                                <span class="text-[10px] px-2 py-0.5 rounded-full font-bold ${stCls}">${esc(o.status)}</span>
                            </div>
                            <div class="flex items-start justify-between gap-2">
                                <div class="min-w-0 flex-1">
                                    <p class="text-xs font-bold truncate">${esc(o.customer_name)}</p>
                                    ${o.location ? `<p class="text-[10px] muted truncate">📍 ${esc(o.location)}</p>` : ''}
                                    <p class="text-[10px] muted">${esc(o.created_at)} • ${esc(o.seller_name)}</p>
                                </div>
                                <div class="text-right shrink-0">
                                    <p class="text-sm font-black tabular">${money(o.total_amount)}</p>
                                    <span class="text-[10px] px-1.5 py-0.5 rounded brand-soft font-semibold">${esc(o.payment_method)}</span>
                                </div>
                            </div>
                        </button>`;
                }).join('')
                : `<p class="text-xs muted text-center py-8">No orders found.</p>`;
            document.getElementById('orders-pager').innerHTML = renderPagerHtml(ordersCache.length, ordersMeta, ordersLoadingMore, 'loadMoreOrders');
        }
        async function loadOrders(append = false) {
            if (append && (ordersLoadingMore || !ordersMeta || ordersMeta.current_page >= ordersMeta.last_page)) return;
            const reqId = ++ordersReqSeq;
            const nextPage = append ? ordersPage + 1 : 1;
            if (append) {
                ordersLoadingMore = true;
                renderOrdersList();
            } else {
                ordersCache = [];
                ordersMeta = null;
                document.getElementById('orders-loading').classList.remove('hidden');
                document.getElementById('orders-list').innerHTML = '';
                document.getElementById('orders-pager').innerHTML = '';
            }
            try {
                const json = await apiPost('/orders', {
                    period: ordersPeriod,
                    status: ordersStatus,
                    search: document.getElementById('orders-search-input').value.trim(),
                    page: nextPage,
                    per_page: 20,
                });
                if (reqId !== ordersReqSeq) return;
                if (json.data.payment_summary) {
                    const ps = json.data.payment_summary;
                    lastOrdersPay = { methods: ps.methods || [], total: Number(ps.total_amount || 0) };
                    document.getElementById('orders-payment-card').innerHTML = renderPaymentCardHtml(lastOrdersPay.methods, lastOrdersPay.total, ordersPayExpanded, 'toggleOrdersPay');
                }
                const incoming = json.data.orders || [];
                if (append) {
                    const seen = new Set(ordersCache.map(x => x.id));
                    incoming.forEach(o => { if (!seen.has(o.id)) { seen.add(o.id); ordersCache.push(o); } });
                } else {
                    ordersCache = incoming;
                }
                ordersPage = json.data.meta?.current_page || nextPage;
                ordersMeta = json.data.meta || null;
            } catch (ex) {
                if (reqId !== ordersReqSeq) return;
                showToast(ex.message, 'err');
            } finally {
                if (reqId === ordersReqSeq) {
                    ordersLoadingMore = false;
                    document.getElementById('orders-loading').classList.add('hidden');
                    renderOrdersList();
                }
            }
        }
        function loadMoreOrders() { loadOrders(true); }

        function openOrderModal(orderId) {
            const o = ordersCache.find(x => x.id === orderId);
            if (!o) return;
            activeOrder = o;
            document.getElementById('ord-modal-title').textContent = `#${o.order_number}`;
            document.getElementById('ord-modal-sub').textContent = `${o.customer_name} • ${o.created_at} • ${o.status}`;
            renderOrderModalMain();
            document.getElementById('order-modal').classList.remove('hidden');
        }
        function closeOrderModal() { document.getElementById('order-modal').classList.add('hidden'); }
        function openReceiptUrl(url) {
            if (tg?.openLink) tg.openLink(url);
            else window.open(url, '_blank');
        }
        function renderOrderModalMain() {
            const o = activeOrder;
            const body = document.getElementById('ord-modal-body');
            body.innerHTML = `
                <div class="subcard rounded-xl p-3 text-xs space-y-1">
                    <div class="flex justify-between"><span class="muted">Customer</span><span class="font-bold">${esc(o.customer_name)}</span></div>
                    ${o.customer_phone ? `<div class="flex justify-between"><span class="muted">Phone</span><span class="font-mono">${esc(o.customer_phone)}</span></div>` : ''}
                    ${o.location ? `<div class="flex justify-between gap-2"><span class="muted shrink-0">Location</span><span class="text-right">${esc(o.location)}</span></div>` : ''}
                    <div class="flex justify-between"><span class="muted">Payment</span><span class="font-bold brand-text">${esc(o.payment_method)}</span></div>
                    <div class="flex justify-between"><span class="muted">Seller</span><span>${esc(o.seller_name)}</span></div>
                </div>

                <div class="space-y-1.5">
                    <p class="text-[10px] font-bold uppercase tracking-wider muted">Items</p>
                    ${(o.items || []).map(it => `
                        <div class="subcard rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs">
                            <div class="min-w-0 flex-1">
                                <p class="font-bold truncate">${it.quantity}× ${esc(it.name)}</p>
                                <p class="text-[10px] muted font-mono">${esc(it.label)}${Object.keys(it.options || {}).length ? ' • ' + esc(Object.values(it.options).join(', ')) : ''}</p>
                            </div>
                            <div class="text-right shrink-0 space-y-1">
                                <p class="font-black tabular">${money(it.total_price)}</p>
                                ${o.can_swap_or_cancel ? `<button onclick="openSwapView('${esc(it.id)}')" class="text-[10px] px-2 py-0.5 rounded brand-soft font-bold">Swap</button>` : ''}
                            </div>
                        </div>`).join('')}
                </div>

                ${(o.returns || []).length ? `
                    <div class="rounded-xl p-2.5 bg-amber-500/10 border border-amber-500/25 space-y-1">
                        <p class="text-[10px] font-bold uppercase text-amber-400">Returns / Swaps History</p>
                        ${o.returns.map(r => `<p class="text-[11px]">${r.quantity_returned}× ${esc(r.product_name)} (${esc(r.variant_label)}) — <span class="muted">${esc(r.reason)}</span></p>`).join('')}
                    </div>` : ''}

                <div class="subcard rounded-xl p-3 text-xs space-y-1">
                    <div class="flex justify-between"><span class="muted">Subtotal</span><span class="tabular">${money(o.subtotal)}</span></div>
                    ${o.discount > 0 ? `<div class="flex justify-between"><span class="muted">Discount</span><span class="text-rose-400 tabular">-${money(o.discount)}</span></div>` : ''}
                    ${o.delivery_cost > 0 ? `<div class="flex justify-between"><span class="muted">Delivery</span><span class="tabular">${money(o.delivery_cost)}</span></div>` : ''}
                    <div class="flex justify-between text-sm font-black pt-1 border-t" style="border-color: var(--border);"><span>Total</span><span class="brand-text tabular">${money(o.total_amount)}</span></div>
                </div>

                <div class="grid grid-cols-2 gap-2">
                    <button onclick="openReceiptUrl('${esc(o.receipt_url)}')" class="py-2.5 rounded-xl subcard text-xs font-bold active:scale-[0.98]">View Receipt</button>
                    ${o.can_change_payment ? `<button onclick="openPaymentPicker()" class="py-2.5 rounded-xl brand-soft text-xs font-bold active:scale-[0.98]">Change Payment</button>` : `<button disabled class="py-2.5 rounded-xl subcard text-xs muted opacity-50">Payment Locked</button>`}
                </div>
                ${o.can_swap_or_cancel ? `<button onclick="openPartialCancelView()" class="w-full py-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 text-xs font-bold active:scale-[0.98]">Partial Return / Remove Item</button>` : ''}`;
        }

        function openPaymentPicker() {
            const body = document.getElementById('ord-modal-body');
            body.innerHTML = `
                <p class="text-xs font-bold">Select New Payment Method</p>
                <div class="grid grid-cols-2 gap-2">
                    ${BASE_METHODS.map(m => `
                        <button onclick="submitPaymentChange('${esc(m)}')" class="py-3 rounded-xl text-xs font-bold border ${activeOrder.payment_method.toLowerCase() === m.toLowerCase() ? 'brand-soft' : 'subcard'}">${esc(m)}</button>`).join('')}
                </div>
                <button onclick="renderOrderModalMain()" class="w-full py-2.5 rounded-xl subcard text-xs font-semibold muted">← Back</button>`;
        }
        async function submitPaymentChange(method) {
            try {
                await apiPost(`/orders/${activeOrder.id}/payment-method`, { payment_method: method });
                haptic('success');
                showToast(`Payment changed to ${method}`);
                closeOrderModal();
                loadOrders();
            } catch (ex) { showToast(ex.message, 'err'); }
        }

        async function openSwapView(itemId) {
            const item = (activeOrder.items || []).find(i => i.id === itemId);
            if (!item) return;
            const body = document.getElementById('ord-modal-body');
            body.innerHTML = `<div class="py-8 text-center text-xs muted">Loading sizes...</div>`;
            try {
                const json = await apiPost('/product', { product_id: item.product_id });
                const prod = json.data;
                window.__swapCtx = { item, prod, newVariantId: item.variant_id, qty: item.quantity };
                renderSwapView();
            } catch (ex) {
                showToast(ex.message, 'err');
                renderOrderModalMain();
            }
        }
        function renderSwapView() {
            const { item, prod, newVariantId, qty } = window.__swapCtx;
            const body = document.getElementById('ord-modal-body');
            body.innerHTML = `
                <p class="text-xs font-bold">Swap ${esc(item.name)} <span class="muted font-normal">(was ${esc(item.label)})</span></p>
                <div class="grid grid-cols-3 gap-1.5">
                    ${(prod.variants || []).map(v => {
                        const oos = v.id !== item.variant_id && v.quantity_on_hand < qty;
                        return `<button ${oos ? 'disabled' : ''} onclick="window.__swapCtx.newVariantId='${esc(v.id)}';renderSwapView();" class="p-2 rounded-xl text-center border ${v.id === newVariantId ? 'brand-soft ring-1 ring-teal-400' : 'subcard'} ${oos ? 'opacity-40' : ''}">
                            <p class="text-xs font-black">${esc(v.label)}</p>
                            <p class="text-[10px] ${v.quantity_on_hand > 0 ? 'text-emerald-400' : 'text-rose-400'}">${v.id === item.variant_id ? 'Current' : v.quantity_on_hand > 0 ? v.quantity_on_hand + ' left' : 'Out'}</p>
                        </button>`;
                    }).join('')}
                </div>
                <select id="swap-reason" class="w-full px-3 py-2 rounded-xl input-box text-xs">
                    <option value="Wrong size tapped at POS">Wrong size tapped at POS</option>
                    <option value="Customer exchanged size">Customer exchanged size</option>
                    <option value="Wrong color option">Wrong color option</option>
                </select>
                <div class="grid grid-cols-2 gap-2">
                    <button onclick="renderOrderModalMain()" class="py-2.5 rounded-xl subcard text-xs font-semibold muted">← Back</button>
                    <button onclick="submitSwapItem()" class="py-2.5 rounded-xl brand-bg text-xs font-bold">Confirm Swap</button>
                </div>`;
        }
        async function submitSwapItem() {
            const { item, newVariantId, qty } = window.__swapCtx;
            if (newVariantId === item.variant_id) return showToast('Select a different size', 'err');
            try {
                await apiPost(`/orders/${activeOrder.id}/items/${item.id}/swap`, {
                    new_variant_id: newVariantId,
                    quantity: qty,
                    reason: document.getElementById('swap-reason').value,
                });
                haptic('success');
                showToast('Size swapped & stock updated');
                closeOrderModal();
                loadOrders();
            } catch (ex) { showToast(ex.message, 'err'); }
        }

        function openPartialCancelView() {
            window.__pcState = {};
            renderPartialCancelView();
        }
        function renderPartialCancelView() {
            const o = activeOrder;
            const body = document.getElementById('ord-modal-body');
            const totalSel = Object.values(window.__pcState).reduce((s, n) => s + (n || 0), 0);
            body.innerHTML = `
                <p class="text-xs font-bold">Select Items to Return / Remove</p>
                <div class="space-y-1.5">
                    ${(o.items || []).map(it => {
                        const sel = window.__pcState[it.id] || 0;
                        return `<div class="subcard rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs">
                            <div class="min-w-0">
                                <p class="font-bold truncate">${esc(it.name)} (${esc(it.label)})</p>
                                <p class="text-[10px] muted">${money(it.unit_price)} ea • ${it.quantity} bought</p>
                            </div>
                            ${it.quantity === 1
                                ? `<button onclick="window.__pcState['${esc(it.id)}']=${sel ? 0 : 1};renderPartialCancelView();" class="px-3 py-1.5 rounded-full text-[11px] font-bold ${sel ? 'bg-rose-600 text-white' : 'subcard text-rose-400 border border-rose-500/30'}">${sel ? 'Removed' : 'Remove'}</button>`
                                : `<div class="flex items-center gap-1.5">
                                    <button onclick="window.__pcState['${esc(it.id)}']=Math.max(0,${sel - 1});renderPartialCancelView();" class="w-7 h-7 rounded-full subcard font-bold">-</button>
                                    <span class="w-5 text-center font-bold tabular">${sel}</span>
                                    <button onclick="window.__pcState['${esc(it.id)}']=Math.min(${it.quantity},${sel + 1});renderPartialCancelView();" class="w-7 h-7 rounded-full subcard font-bold">+</button>
                                </div>`}
                        </div>`;
                    }).join('')}
                </div>
                ${o.discount > 0 ? `
                    <select id="pc-disc-mode" class="w-full px-3 py-2 rounded-xl input-box text-xs">
                        <option value="prorate">Pro-rate remaining discount (was ${money(o.discount)})</option>
                        <option value="remove">Remove discount ($0.00)</option>
                        <option value="keep">Keep original discount</option>
                    </select>` : ''}
                <select id="pc-reason" class="w-full px-3 py-2 rounded-xl input-box text-xs">
                    <option value="Customer rejected on delivery">Customer rejected on delivery</option>
                    <option value="Wrong size / color ordered">Wrong size / color ordered</option>
                    <option value="Customer changed mind">Customer changed mind</option>
                    <option value="Ordered duplicate item">Ordered duplicate item</option>
                </select>
                <div class="grid grid-cols-2 gap-2">
                    <button onclick="renderOrderModalMain()" class="py-2.5 rounded-xl subcard text-xs font-semibold muted">← Back</button>
                    <button ${totalSel <= 0 ? 'disabled' : ''} onclick="submitPartialCancel()" class="py-2.5 rounded-xl bg-rose-600 text-white text-xs font-bold ${totalSel <= 0 ? 'opacity-40' : ''}">Return (${totalSel})</button>
                </div>`;
        }
        async function submitPartialCancel() {
            const items = Object.entries(window.__pcState).filter(([, q]) => q > 0).map(([order_item_id, quantity]) => ({ order_item_id, quantity }));
            if (!items.length) return showToast('Select at least 1 item', 'err');
            try {
                await apiPost(`/orders/${activeOrder.id}/partial-cancel`, {
                    items,
                    discount_mode: document.getElementById('pc-disc-mode')?.value || 'prorate',
                    refund_delivery: false,
                    reason: document.getElementById('pc-reason').value,
                });
                haptic('success');
                showToast('Partial return saved & stock restored');
                closeOrderModal();
                loadOrders();
            } catch (ex) { showToast(ex.message, 'err'); }
        }

        // TAB 4: RESTOCK PLANNER (Admin / Super Admin)
        async function loadRestock(force = false) {
            if (restockData && !force) return renderRestockList();
            document.getElementById('restock-loading').classList.remove('hidden');
            try {
                const json = await apiPost('/restock');
                document.getElementById('restock-loading').classList.add('hidden');
                restockData = json.data;
                const s = restockData.summary || {};
                document.getElementById('rst-cnt-now').textContent = s.restock_now_count ?? 0;
                document.getElementById('rst-cnt-plan').textContent = s.plan_ahead_count ?? 0;
                document.getElementById('rst-cnt-slow').textContent = s.slow_overstock_count ?? 0;
                document.getElementById('restock-budget').textContent = `Est. Reorder Budget: ${money(s.reorder_budget || 0)} • 30d velocity`;
                renderRestockList();
            } catch (ex) {
                document.getElementById('restock-loading').classList.add('hidden');
                showToast(ex.message, 'err');
            }
        }
        function setRestockFilter(f) {
            restockFilter = f;
            document.getElementById('rst-f-restock_now').className = f === 'restock_now' ? 'flex-1 py-1.5 rounded-lg text-[11px] font-bold transition bg-rose-500/20 text-rose-400' : 'flex-1 py-1.5 rounded-lg text-[11px] font-semibold muted transition';
            document.getElementById('rst-f-plan_ahead').className = f === 'plan_ahead' ? 'flex-1 py-1.5 rounded-lg text-[11px] font-bold transition bg-amber-500/20 text-amber-400' : 'flex-1 py-1.5 rounded-lg text-[11px] font-semibold muted transition';
            document.getElementById('rst-f-slow_overstock').className = f === 'slow_overstock' ? 'flex-1 py-1.5 rounded-lg text-[11px] font-bold transition subcard' : 'flex-1 py-1.5 rounded-lg text-[11px] font-semibold muted transition';
            renderRestockList();
        }
        function renderRestockList() {
            const items = (restockData?.restock_planner || []).filter(r => r.restock_priority === restockFilter);
            const el = document.getElementById('restock-list');
            el.innerHTML = items.length
                ? items.map(r => `
                    <button onclick="jumpToProduct('${esc(r.product_id)}')" class="w-full card rounded-2xl p-3 text-left space-y-1.5 active:scale-[0.98]">
                        <div class="flex items-center justify-between gap-2">
                            <span class="text-xs font-bold truncate">${esc(r.name)} <span class="font-mono muted text-[10px]">${esc(r.barcode || '')}</span></span>
                            <span class="text-[11px] font-black tabular ${r.restock_priority === 'restock_now' ? 'text-rose-400' : 'brand-text'}">${r.suggested_qty_total > 0 ? `+${r.suggested_qty_total} pcs` : `${r.current_stock} left`}</span>
                        </div>
                        <div class="flex items-center justify-between text-[10px] muted">
                            <span>Stock: ${r.current_stock} • ${r.daily_velocity}/d • ${r.days_left !== null ? r.days_left + 'd left' : '0 sold'}</span>
                            ${r.suggested_cost > 0 ? `<span class="tabular font-semibold">${money(r.suggested_cost)}</span>` : ''}
                        </div>
                        ${(r.zero_stock_sizes || []).length ? `<p class="text-[10px] text-rose-400">Zero sizes: ${esc(r.zero_stock_sizes.join(', '))}</p>` : ''}
                    </button>`).join('')
                : `<p class="text-xs muted text-center py-8">No products in this bucket.</p>`;
        }
        function copyReorderList() {
            const list = (restockData?.restock_planner || []).filter(r => r.restock_priority === 'restock_now' || r.restock_priority === 'plan_ahead');
            if (!list.length) return showToast('Nothing urgent to reorder!');
            const lines = ['KC Shop — Reorder List'];
            list.forEach(r => {
                const tag = r.restock_priority === 'restock_now' ? '[NOW]' : '[SOON]';
                const zeros = (r.zero_stock_sizes || []).length ? ` | Out: ${r.zero_stock_sizes.join(',')}` : '';
                lines.push(`${tag} ${r.name}${r.barcode ? ' (' + r.barcode + ')' : ''} — Order ${r.suggested_qty_total} pcs${zeros}`);
            });
            copyText(lines.join('\n'), 'Reorder list copied for supplier!');
        }

        // TAB 5: CUSTOMER LOOKUP (CRM)
        function handleCustomerSearch(e) {
            e.preventDefault();
            loadCustomers(false);
        }
        function renderCustomersList() {
            const tierCls = { Platinum: 'bg-purple-500/20 text-purple-300', Gold: 'bg-amber-500/20 text-amber-300', Silver: 'bg-sky-500/20 text-sky-300', Bronze: 'subcard muted' };
            document.getElementById('crm-list').innerHTML = crmCache.length
                ? crmCache.map(c => `
                    <div class="card rounded-2xl p-3.5 space-y-2">
                        <div class="flex items-start justify-between gap-2">
                            <div class="min-w-0">
                                <p class="text-sm font-bold truncate">${esc(c.name)}</p>
                                <p class="text-xs font-mono muted">${esc(c.phone || '—')}</p>
                                ${c.address ? `<p class="text-[11px] muted truncate mt-0.5">📍 ${esc(c.address)}</p>` : ''}
                            </div>
                            <span class="text-[10px] px-2 py-0.5 rounded-full font-bold shrink-0 ${tierCls[c.loyalty_tier] || tierCls.Bronze}">${esc(c.loyalty_tier)}</span>
                        </div>
                        <div class="flex items-center justify-between text-xs pt-1.5 border-t" style="border-color: var(--border);">
                            <span class="muted">${c.total_purchased} orders</span>
                            <span class="font-black brand-text tabular">${money(c.total_spent)}</span>
                        </div>
                        ${(c.recent_orders || []).length ? `
                            <div class="space-y-1 pt-1">
                                ${c.recent_orders.map(o => `
                                    <div class="subcard rounded-lg px-2.5 py-1.5 flex items-center justify-between text-[11px]">
                                        <span class="font-mono">${esc(o.order_number)} • <span class="muted">${esc(o.payment_method)}</span></span>
                                        <span class="font-bold tabular">${money(o.total_amount)}</span>
                                    </div>`).join('')}
                            </div>` : ''}
                    </div>`).join('')
                : `<p class="text-xs muted text-center py-8">No matching customers found.</p>`;
            document.getElementById('crm-pager').innerHTML = renderPagerHtml(crmCache.length, crmMeta, crmLoadingMore, 'loadMoreCustomers');
        }
        async function loadCustomers(append = false) {
            if (append && (crmLoadingMore || !crmMeta || crmMeta.current_page >= crmMeta.last_page)) return;
            const reqId = ++crmReqSeq;
            const nextPage = append ? crmPage + 1 : 1;
            if (append) {
                crmLoadingMore = true;
                renderCustomersList();
            } else {
                crmCache = [];
                crmMeta = null;
                document.getElementById('crm-loading').classList.remove('hidden');
                document.getElementById('crm-list').innerHTML = '';
                document.getElementById('crm-pager').innerHTML = '';
            }
            try {
                const json = await apiPost('/customers', {
                    search: document.getElementById('crm-search-input').value.trim(),
                    page: nextPage,
                    per_page: 20,
                });
                if (reqId !== crmReqSeq) return;
                const incoming = json.data || [];
                if (append) {
                    const seen = new Set(crmCache.map(x => x.id));
                    incoming.forEach(c => { if (!seen.has(c.id)) { seen.add(c.id); crmCache.push(c); } });
                } else {
                    crmCache = incoming;
                }
                crmPage = json.meta?.current_page || nextPage;
                crmMeta = json.meta || null;
            } catch (ex) {
                if (reqId !== crmReqSeq) return;
                showToast(ex.message, 'err');
            } finally {
                if (reqId === crmReqSeq) {
                    crmLoadingMore = false;
                    document.getElementById('crm-loading').classList.add('hidden');
                    renderCustomersList();
                }
            }
        }
        function loadMoreCustomers() { loadCustomers(true); }

        checkStatus();
    </script>
</body>
</html>
