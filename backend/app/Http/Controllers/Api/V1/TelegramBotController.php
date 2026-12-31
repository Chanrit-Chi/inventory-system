<?php

namespace App\Http\Controllers\Api\V1;

use App\Events\StockAdjusted;
use App\Http\Controllers\Controller;
use App\Models\Customer;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\OrderReturn;
use App\Models\Payment;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\StockMovement;
use App\Models\TelegramChat;
use App\Models\User;
use App\Services\BarcodeScannerService;
use App\Services\TelegramNotificationService;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

class TelegramBotController extends Controller
{
    /**
     * Constructor
     */
    public function __construct(
        protected TelegramNotificationService $telegramService,
        protected BarcodeScannerService $scannerService
    ) {}

    /**
     * Generate a link token for the authenticated user to link their Telegram account
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\JsonResponse
     */
    public function generateLinkToken(Request $request)
    {
        $user = $request->user(); // Fixed: was $user = $user = Auth::user()

        $token = $this->telegramService->generateLinkToken($user);

        return response()->json([
            'success' => true,
            'data' => [
                'token'        => $token,
                'expires_in'   => 1800,
                'bot_username' => $this->telegramService->getBotUsername(),
            ],
        ]);
    }


    /**
     * Handle incoming Telegram webhook updates
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\JsonResponse
     */
    public function handleWebhook(Request $request)
    {
        $update = $request->json()->all();

        if (!isset($update['message'])) {
            // We only handle messages for now (could handle callback queries, etc.)
            return response()->json(['success' => true]);
        }

        $message = $update['message'];
        $chatId = (string) $message['chat']['id'];
        $text = $message['text'] ?? '';

        // Handle commands
        if (Str::startsWith($text, '/start')) {
            return $this->handleStartCommand($chatId, $text, $message); // Pass $message for chat info
        }

        if (Str::startsWith($text, '/help')) {
            return $this->handleHelpCommand($chatId);
        }

        if (Str::startsWith($text, '/unlink')) {
            return $this->handleUnlinkCommand($chatId, $text);
        }

        // If we get here, it's an unhandled message
        $this->telegramService->sendMessage($chatId, "Sorry, I don't understand that command. Use /help to see available commands.");

        return response()->json(['success' => true]);
    }

    /**
     * Handle the /start command with optional token for linking
     *
     * @param string $chatId
     * @param string $text
     * @return \Illuminate\Http\JsonResponse
     */
    protected function handleStartCommand(string $chatId, string $text, array $message = []) // Fixed: $message now in scope
    {
        // Extract token if present: /start TOKEN
        $parts = explode(' ', $text);
        $token = $parts[1] ?? null;

        if ($token) {
            $userId = $this->telegramService->verifyLinkToken($token);

            if ($userId) {
                $user = User::find($userId);

                if ($user) {
                    // Get chat info from the message (now properly in scope)
                    $chatInfo = [
                        'username'   => $message['from']['username'] ?? null,
                        'first_name' => $message['from']['first_name'] ?? null,
                        'last_name'  => $message['from']['last_name'] ?? null,
                        'type'       => $message['chat']['type'] ?? 'private',
                    ];

                    // Activate the chat for the user
                    $this->telegramService->activateChat($user, $chatId, $chatInfo);

                    // Invalidate the token (single-use)
                    $this->telegramService->invalidateLinkToken($token);

                    $this->telegramService->sendMessage($chatId, "Success! Your Telegram account has been linked to your inventory system account ({$user->name}).");

                    return response()->json(['success' => true]);
                }
            }

            // Invalid or expired token
            $this->telegramService->sendMessage($chatId, "Invalid or expired link token. Please generate a new one from the inventory system.");
        } else {
            // No token provided, guide user and provide Mini App button
            $miniappUrl = $this->telegramService->getMiniAppUrl();
            $options = [];
            if (!empty($miniappUrl)) {
                $options['reply_markup'] = [
                    'inline_keyboard' => [
                        [
                            ['text' => '📱 Open KC Shop Portal', 'web_app' => ['url' => $miniappUrl]]
                        ]
                    ]
                ];
            }
            $this->telegramService->sendMessage(
                $chatId,
                "<b>Welcome to KC Shop Bot!</b>\n\nTap the button below to log in and connect your account instantly, or link using <code>/start TOKEN</code>.",
                $options
            );
        }

        return response()->json(['success' => true]);
    }

    /**
     * Handle the /help command
     *
     * @param string $chatId
     * @return \Illuminate\Http\JsonResponse
     */
    protected function handleHelpCommand(string $chatId)
    {
        $miniappUrl = $this->telegramService->getMiniAppUrl();
        $options = [];
        if (!empty($miniappUrl)) {
            $options['reply_markup'] = [
                'inline_keyboard' => [
                    [
                        ['text' => '📱 Open KC Shop Portal', 'web_app' => ['url' => $miniappUrl]]
                    ]
                ]
            ];
        }

        $helpText = "<b>KC Shop Bot Commands:</b>\n\n"
                  . "📱 <b>Mini App:</b> Tap the button below to open the portal\n"
                  . "🔑 <code>/start [TOKEN]</code> - Link using a security token\n"
                  . "❓ <code>/help</code> - Show this help message\n"
                  . "🔌 <code>/unlink</code> - Disconnect Telegram from your account\n";

        $this->telegramService->sendMessage($chatId, $helpText, $options);

        return response()->json(['success' => true]);
    }

    /**
     * Handle the /unlink command with optional token for unlinking
     *
     * @param string $chatId
     * @param string $text
     * @return \Illuminate\Http\JsonResponse
     */
    protected function handleUnlinkCommand(string $chatId, string $text)
    {
        // Extract token if present: /unlink TOKEN
        $parts = explode(' ', $text);
        $token = $parts[1] ?? null;

        if ($token) {
            $userId = $this->telegramService->verifyLinkToken($token);

            if ($userId) {
                // Deactivate the chat for the user
                TelegramChat::where('user_id', $userId)
                            ->where('chat_id', $chatId)
                            ->update(['is_active' => false]);

                // Invalidate the token
                $this->telegramService->invalidateLinkToken($token);

                $this->telegramService->sendMessage($chatId, "Your Telegram account has been unlinked from your inventory system account.");

                return response()->json(['success' => true]);
            }
        }

        // If no token or invalid token, just deactivate the chat (if we can find it by chat_id)
        $chat = TelegramChat::where('chat_id', $chatId)->first();

        if ($chat) {
            $chat->update(['is_active' => false]);
            $this->telegramService->sendMessage($chatId, "Your Telegram account has been unlinked from your inventory system account.");
        } else {
            $this->telegramService->sendMessage($chatId, "Could not find an active link for this chat. If you believe this is an error, please try linking again with a token from the inventory system.");
        }

        return response()->json(['success' => true]);
    }

    /**
     * Authenticate and link account directly from Telegram Mini App.
     *
     * @param  Request  $request
     * @return \Illuminate\Http\JsonResponse
     */
    public function loginFromMiniApp(Request $request)
    {
        $request->validate([
            'login'     => 'required|string',
            'password'  => 'required|string',
            'init_data' => 'required|string',
        ]);

        // 1. Verify Telegram cryptographic signature
        $tgData = $this->telegramService->validateWebAppData($request->input('init_data'));
        if (!$tgData || empty($tgData['user_data']['id'])) {
            return response()->json([
                'success' => false,
                'message' => 'Invalid or expired Telegram session. Please re-open the app in Telegram.',
            ], 403);
        }

        $tgUser = $tgData['user_data'];
        $chatId = (string) $tgUser['id'];

        // 2. Authenticate User credentials
        $login    = trim($request->input('login'));
        $password = $request->input('password');

        $user = User::where('email', $login)
            ->orWhere('phone', $login)
            ->orWhere('name', $login)
            ->first();

        if (!$user || !Hash::check($password, $user->password)) {
            return response()->json([
                'success' => false,
                'message' => 'Invalid credentials. Please verify your email/username and password.',
            ], 401);
        }

        if (!$user->is_active) {
            return response()->json([
                'success' => false,
                'message' => 'This account has been deactivated. Please contact an administrator.',
            ], 403);
        }

        // 3. Bind Telegram chat with User
        $chatInfo = [
            'username'   => $tgUser['username'] ?? null,
            'first_name' => $tgUser['first_name'] ?? null,
            'last_name'  => $tgUser['last_name'] ?? null,
            'type'       => 'private',
        ];

        $this->telegramService->activateChat($user, $chatId, $chatInfo);

        // 4. Send welcoming notification in chat
        $roleLabel = ucwords(strtolower(str_replace('_', ' ', (string) $user->role)));
        $this->telegramService->sendMessage(
            $chatId,
            "<b>✅ Account Connected!</b>\n\nHello <b>{$user->name}</b>!\nYour Telegram is now linked as <b>{$roleLabel}</b>.\nYou will receive real-time inventory alerts here."
        );

        Log::info("[TelegramBot] User {$user->id} ({$user->name}) linked via Telegram Mini App (chat {$chatId})");

        return response()->json([
            'success' => true,
            'message' => 'Connected successfully!',
            'data'    => [
                'user_id' => $user->id,
                'name'    => $user->name,
                'role'    => $user->role,
                'email'   => $user->email,
            ],
        ]);
    }

    /**
     * Check if the Telegram user opening the Mini App is already linked.
     *
     * @param  Request  $request
     * @return \Illuminate\Http\JsonResponse
     */
    public function getMiniAppStatus(Request $request)
    {
        $request->validate([
            'init_data' => 'required|string',
        ]);

        $tgData = $this->telegramService->validateWebAppData($request->input('init_data'));
        if (!$tgData || empty($tgData['user_data']['id'])) {
            return response()->json([
                'success' => false,
                'message' => 'Invalid or expired Telegram session.',
            ], 403);
        }

        $tgUser = $tgData['user_data'];
        $chatId = (string) $tgUser['id'];

        $chat = TelegramChat::with('user')->where('chat_id', $chatId)->where('is_active', true)->first();

        if ($chat && $chat->user) {
            return response()->json([
                'success' => true,
                'linked'  => true,
                'data'    => [
                    'name'       => $chat->user->name,
                    'role'       => $chat->user->role,
                    'email'      => $chat->user->email,
                    'created_at' => $chat->created_at?->toIso8601String(),
                ],
            ]);
        }

        return response()->json([
            'success' => true,
            'linked'  => false,
        ]);
    }

    /**
     * Unlink account directly from Mini App.
     *
     * @param  Request  $request
     * @return \Illuminate\Http\JsonResponse
     */
    public function unlinkFromMiniApp(Request $request)
    {
        $request->validate([
            'init_data' => 'required|string',
        ]);

        $tgData = $this->telegramService->validateWebAppData($request->input('init_data'));
        if (!$tgData || empty($tgData['user_data']['id'])) {
            return response()->json([
                'success' => false,
                'message' => 'Invalid Telegram session.',
            ], 403);
        }

        $chatId = (string) $tgData['user_data']['id'];
        $this->telegramService->deactivateChat($chatId);

        $this->telegramService->sendMessage(
            $chatId,
            "👋 Your Telegram account has been unlinked from KC Shop. You can reconnect anytime via the portal."
        );

        return response()->json([
            'success' => true,
            'message' => 'Unlinked successfully.',
        ]);
    }

    /**
     * Authenticate and resolve the linked User from Telegram initData.
     *
     * @param  string  $initData
     * @return array{user: User, tgUser: array, chatId: string}|null
     */
    protected function resolveTelegramUser(string $initData): ?array
    {
        $tgData = $this->telegramService->validateWebAppData($initData);
        if (!$tgData || empty($tgData['user_data']['id'])) {
            return null;
        }

        $chatId = (string) $tgData['user_data']['id'];
        $chat = TelegramChat::with('user')
            ->where('chat_id', $chatId)
            ->where('is_active', true)
            ->first();

        if (!$chat || !$chat->user || !$chat->user->is_active) {
            return null;
        }

        return [
            'user'   => $chat->user,
            'tgUser' => $tgData['user_data'],
            'chatId' => $chatId,
        ];
    }

    /**
     * Compute Cambodia (Asia/Phnom_Penh) start/end bounds converted to UTC.
     *
     * @return array{startUtc: Carbon, endUtc: Carbon, label: string, dateFrom: string, dateTo: string}
     */
    protected function resolveMiniAppDateRange(string $period): array
    {
        $tz = 'Asia/Phnom_Penh';
        $nowKh = Carbon::now($tz);

        return match (strtolower(trim($period))) {
            'yesterday' => [
                'startUtc' => $nowKh->copy()->subDay()->startOfDay()->utc(),
                'endUtc'   => $nowKh->copy()->subDay()->endOfDay()->utc(),
                'label'    => 'Yesterday',
                'dateFrom' => $nowKh->copy()->subDay()->toDateString(),
                'dateTo'   => $nowKh->copy()->subDay()->toDateString(),
            ],
            '7d' => [
                'startUtc' => $nowKh->copy()->subDays(6)->startOfDay()->utc(),
                'endUtc'   => $nowKh->copy()->endOfDay()->utc(),
                'label'    => 'Last 7 Days',
                'dateFrom' => $nowKh->copy()->subDays(6)->toDateString(),
                'dateTo'   => $nowKh->toDateString(),
            ],
            default => [
                'startUtc' => $nowKh->copy()->startOfDay()->utc(),
                'endUtc'   => $nowKh->copy()->endOfDay()->utc(),
                'label'    => 'Today',
                'dateFrom' => $nowKh->toDateString(),
                'dateTo'   => $nowKh->toDateString(),
            ],
        };
    }

    protected function formatMiniAppProductPayload(Product $product, bool $canSeeCost, bool $canAdjustStock): array
    {
        $product->loadMissing(['variants' => fn ($q) => $q->where('is_active', true)->with('attributeValues.attribute')]);
        $sorted = $this->scannerService->sortVariants($product->variants);

        return [
            'product_id'     => (string) $product->id,
            'name'           => $product->name,
            'sku'            => $product->sku,
            'barcode'        => $product->barcode,
            'image_url'      => $product->image_url,
            'retail_price'   => (float) ($product->selling_price ?? 0),
            'custom_options' => $product->custom_options ?? [],
            'total_stock'    => (int) $sorted->sum('quantity_on_hand'),
            'can_adjust_stock' => $canAdjustStock,
            'variants'       => $sorted->values()->map(function (ProductVariant $v) use ($product, $canSeeCost, $canAdjustStock) {
                $attrs = $v->attributeValues
                    ->map(fn ($av) => [
                        'name'  => $av->attribute?->name ?? 'Attr',
                        'value' => $av->value_name ?? '',
                    ])
                    ->filter(fn ($a) => $a['value'] !== '')
                    ->values();
                $label = $attrs->pluck('value')->implode(' / ');
                if ($label === '') {
                    $label = $v->name ?: ($v->sku ?: 'Default');
                }
                return [
                    'id'               => (string) $v->id,
                    'product_id'       => (string) $product->id,
                    'name'             => $product->name,
                    'label'            => $label,
                    'sku'              => $v->sku,
                    'barcode'          => $v->barcode,
                    'quantity_on_hand' => (int) $v->quantity_on_hand,
                    'reorder_level'    => (int) $v->reorder_level,
                    'retail_price'     => (float) ($v->selling_price_override ?? $v->selling_price ?? $product->selling_price ?? 0),
                    'cost_price'       => $canSeeCost ? (float) ($v->cost_price_override ?? $v->cost_price ?? $product->cost_price ?? $product->purchase_price ?? 0) : null,
                    'can_adjust_stock' => $canAdjustStock,
                    'attributes'       => $attrs,
                ];
            })->all(),
        ];
    }

    protected function normalizeMiniAppPaymentLabel(string $raw): string
    {
        $clean = trim(str_replace('_', ' ', $raw));
        $lower = strtolower($clean);
        if ($lower === '' || $lower === 'cash') return 'Cash';
        if (str_contains($lower, 'aba') || str_contains($lower, 'khqr')) return 'ABA QR';
        if (str_contains($lower, 'acleda')) return 'ACLEDA';
        if (str_contains($lower, 'wing')) return 'Wing';
        if (str_contains($lower, 'card')) return 'Card';
        return ucwords($clean);
    }

    /**
     * Lightweight SQL-aggregated payment breakdown (scales to thousands of orders without loading rows).
     *
     * @return array{total_amount: float, total_orders: int, methods: array<int, array{method: string, count: int, total: float, percentage: float}>}
     */
    protected function computePaymentBreakdownSql(Carbon $startUtc, Carbon $endUtc, bool $completedOnly = false): array
    {
        $buckets = [];
        foreach (['Cash', 'ABA QR', 'ACLEDA', 'Wing', 'Card'] as $base) {
            $buckets[strtolower($base)] = ['method' => $base, 'count' => 0, 'total' => 0.0];
        }
        try {
            if (\Illuminate\Support\Facades\Schema::hasTable('bank_accounts')) {
                foreach (\App\Models\BankAccount::where('is_active', true)->pluck('bank_name') as $bn) {
                    $lbl = $this->normalizeMiniAppPaymentLabel((string) $bn);
                    $k = strtolower($lbl);
                    if ($k !== '' && !isset($buckets[$k])) {
                        $buckets[$k] = ['method' => $lbl, 'count' => 0, 'total' => 0.0];
                    }
                }
            }
        } catch (\Throwable) {
            // Keep baseline methods if table unavailable
        }

        $statusCond = $completedOnly
            ? "UPPER(TRIM(orders.status)) = 'COMPLETED'"
            : "UPPER(TRIM(orders.status)) != 'CANCELLED'";

        $totalOrders = (int) DB::table('orders')
            ->whereNull('orders.deleted_at')
            ->whereBetween('orders.created_at', [$startUtc, $endUtc])
            ->whereRaw($statusCond)
            ->count();

        $paymentRows = DB::table('payments')
            ->join('orders', 'payments.order_id', '=', 'orders.id')
            ->whereNull('orders.deleted_at')
            ->whereBetween('orders.created_at', [$startUtc, $endUtc])
            ->whereRaw($statusCond)
            ->where('payments.amount', '>', 0)
            ->selectRaw("COALESCE(NULLIF(TRIM(payments.payment_method), ''), 'Cash') as raw_method, COUNT(*) as cnt, SUM(payments.amount) as total")
            ->groupByRaw("COALESCE(NULLIF(TRIM(payments.payment_method), ''), 'Cash')")
            ->get();

        $grandTotal = 0.0;
        foreach ($paymentRows as $row) {
            $lbl = $this->normalizeMiniAppPaymentLabel((string) $row->raw_method);
            $k = strtolower($lbl);
            if (!isset($buckets[$k])) {
                $buckets[$k] = ['method' => $lbl, 'count' => 0, 'total' => 0.0];
            }
            $amt = round((float) $row->total, 2);
            $buckets[$k]['count'] += (int) $row->cnt;
            $buckets[$k]['total'] += $amt;
            $grandTotal += $amt;
        }

        // Orders without positive payment rows fall back to Cash
        $fallback = DB::table('orders')
            ->whereNull('orders.deleted_at')
            ->whereBetween('orders.created_at', [$startUtc, $endUtc])
            ->whereRaw($statusCond)
            ->where('orders.total_amount', '>', 0)
            ->whereNotExists(function ($sub) {
                $sub->select(DB::raw(1))
                    ->from('payments')
                    ->whereColumn('payments.order_id', 'orders.id')
                    ->where('payments.amount', '>', 0);
            })
            ->selectRaw('COALESCE(SUM(orders.total_amount), 0) as total, COUNT(*) as cnt')
            ->first();

        if ($fallback && (int) $fallback->cnt > 0) {
            $amt = round((float) $fallback->total, 2);
            $buckets['cash']['count'] += (int) $fallback->cnt;
            $buckets['cash']['total'] += $amt;
            $grandTotal += $amt;
        }

        $grandTotal = round($grandTotal, 2);
        $methods = array_values(array_map(function (array $row) use ($grandTotal) {
            $total = round((float) $row['total'], 2);
            return [
                'method'     => $row['method'],
                'count'      => (int) $row['count'],
                'total'      => $total,
                'percentage' => $grandTotal > 0 ? round(($total / $grandTotal) * 100, 1) : 0.0,
            ];
        }, $buckets));

        usort($methods, fn ($a, $b) => $b['total'] <=> $a['total']);

        return [
            'total_amount' => $grandTotal,
            'total_orders' => $totalOrders,
            'methods'      => $methods,
        ];
    }

    /**
     * Get real-time business pulse and inventory dashboard for Mini App.
     */
    public function getMiniAppDashboard(Request $request)
    {
        $request->validate([
            'init_data' => 'required|string',
            'period'    => 'nullable|string|in:today,yesterday,7d',
        ]);

        $auth = $this->resolveTelegramUser($request->input('init_data'));
        if (!$auth) {
            return response()->json([
                'success' => false,
                'message' => 'Unauthorized. Please link your account first.',
            ], 403);
        }

        $user      = $auth['user'];
        $roleUpper = strtoupper(trim((string) $user->role));
        $isSeller  = in_array($roleUpper, ['SELLER', 'CASHIER'], true);
        $isAdmin   = in_array($roleUpper, ['SUPER_ADMIN', 'ADMIN'], true);
        $isManagerOrAbove = in_array($roleUpper, ['SUPER_ADMIN', 'ADMIN', 'MANAGER'], true);
        $canSeeProducts = $isAdmin || $user->hasPermission('reports:products');

        $range = $this->resolveMiniAppDateRange((string) ($request->input('period') ?? 'today'));

        // SQL aggregate for whole-store completed orders (scales cleanly to thousands of orders)
        $orderAgg = DB::table('orders')
            ->whereNull('deleted_at')
            ->whereRaw("UPPER(TRIM(status)) = 'COMPLETED'")
            ->whereBetween('created_at', [$range['startUtc'], $range['endUtc']])
            ->selectRaw('COUNT(*) as cnt, COALESCE(SUM(total_amount), 0) as revenue, COALESCE(SUM(COALESCE(NULLIF(discount_amount, 0), discount, 0)), 0) as discounts')
            ->first();

        $ordersCount = (int) ($orderAgg->cnt ?? 0);
        $netRevenue  = round((float) ($orderAgg->revenue ?? 0), 2);
        $avgBasket   = $ordersCount > 0 ? round($netRevenue / $ordersCount, 2) : 0.0;

        $breakdown = $this->computePaymentBreakdownSql($range['startUtc'], $range['endUtc'], true);

        // Est. profit (Admin / Super Admin only)
        $estProfit = null;
        if ($isAdmin) {
            $grossProfit = (float) (DB::table('order_items')
                ->join('orders', 'order_items.order_id', '=', 'orders.id')
                ->leftJoin('product_variants', 'order_items.variant_id', '=', 'product_variants.id')
                ->leftJoin('products', 'product_variants.product_id', '=', 'products.id')
                ->whereNull('orders.deleted_at')
                ->whereBetween('orders.created_at', [$range['startUtc'], $range['endUtc']])
                ->whereRaw("UPPER(TRIM(orders.status)) = 'COMPLETED'")
                ->selectRaw('COALESCE(SUM((order_items.unit_price - COALESCE(product_variants.cost_price, products.cost_price, products.purchase_price, 0)) * order_items.quantity), 0) as gp')
                ->value('gp') ?? 0);
            $totalDiscounts = (float) ($orderAgg->discounts ?? 0);
            $estProfit = round($grossProfit - $totalDiscounts, 2);
        }

        // Returns / swaps count (Admin / Manager)
        $returnsCount = $isManagerOrAbove
            ? (int) OrderReturn::whereBetween('created_at', [$range['startUtc'], $range['endUtc']])->count()
            : null;

        // Low stock count & top 6 urgent variants
        $lowStockQuery = ProductVariant::where('is_active', true)
            ->whereNull('deleted_at')
            ->whereRaw('quantity_on_hand <= reorder_level');

        $lowStockCount = (clone $lowStockQuery)->count();

        $urgentItems = (clone $lowStockQuery)
            ->with(['product', 'attributeValues.attribute'])
            ->orderByRaw('(quantity_on_hand - reorder_level) ASC')
            ->take(6)
            ->get()
            ->map(function (ProductVariant $v) {
                $label = $v->attributeValues->pluck('value_name')->filter()->implode(' / ');
                return [
                    'id'               => (string) $v->id,
                    'product_id'       => (string) $v->product_id,
                    'name'             => $v->product?->name ?? 'Item',
                    'label'            => $label ?: ($v->name ?: $v->sku),
                    'sku'              => $v->sku,
                    'image_url'        => $v->product?->image_url,
                    'quantity_on_hand' => (int) $v->quantity_on_hand,
                    'reorder_level'    => (int) $v->reorder_level,
                    'retail_price'     => (float) ($v->selling_price_override ?? $v->selling_price ?? $v->product?->selling_price ?? 0),
                ];
            });

        // Top 5 selling products in period (grouped by product with revenue & photo)
        $topItems = OrderItem::whereHas('order', function ($q) use ($range) {
                $q->whereNull('deleted_at')
                  ->whereBetween('created_at', [$range['startUtc'], $range['endUtc']])
                  ->whereRaw("UPPER(TRIM(status)) = 'COMPLETED'");
            })
            ->selectRaw('product_id, sum(quantity) as total_sold, sum(total_price) as total_sales')
            ->groupBy('product_id')
            ->orderByDesc('total_sold')
            ->with(['product:id,name,sku,image_url'])
            ->take(5)
            ->get()
            ->map(fn ($item) => [
                'product_id'  => (string) $item->product_id,
                'name'        => $item->product?->name ?? 'Product',
                'sku'         => $item->product?->sku ?? '',
                'image_url'   => $item->product?->image_url,
                'total_sold'  => (int) $item->total_sold,
                'total_sales' => round((float) $item->total_sales, 2),
            ]);

        return response()->json([
            'success' => true,
            'data'    => [
                'period'            => strtolower($request->input('period') ?? 'today'),
                'period_label'      => $range['label'],
                'date_from'         => $range['dateFrom'],
                'date_to'           => $range['dateTo'],
                'is_seller'         => $isSeller,
                'is_admin'          => $isAdmin,
                'can_see_restock'   => $canSeeProducts,
                'user_name'         => $user->name,
                'user_role'         => $user->role,
                'net_revenue'       => $netRevenue,
                'est_profit'        => $estProfit,
                'orders_count'      => $ordersCount,
                'avg_basket'        => $avgBasket,
                'returns_count'     => $returnsCount,
                'payment_breakdown' => $breakdown['methods'],
                'total_payments_amount' => $breakdown['total_amount'],
                'low_stock_count'   => $lowStockCount,
                'urgent_items'      => $urgentItems,
                'top_items'         => $topItems,
                'updated_at'        => now()->setTimezone('Asia/Phnom_Penh')->format('H:i'),
            ],
        ]);
    }

    /**
     * Scan or search a barcode, SKU, or partial product name from the Mini App.
     * Always returns full sorted size list (S -> 5XL) + image + Copy Availability data.
     */
    public function scanBarcodeFromMiniApp(Request $request)
    {
        $request->validate([
            'init_data' => 'required|string',
            'code'      => 'required|string|max:200',
        ]);

        $auth = $this->resolveTelegramUser($request->input('init_data'));
        if (!$auth) {
            return response()->json([
                'success' => false,
                'message' => 'Unauthorized. Please link your account first.',
            ], 403);
        }

        $user = $auth['user'];
        $canSeeCost = strtoupper(trim((string) $user->role)) === 'SUPER_ADMIN'
            || $user->hasPermission('reports:view')
            || $user->hasPermission('products:create')
            || $user->hasPermission('products:update')
            || $user->hasPermission('inventory:restock');
        $canAdjustStock = strtoupper(trim((string) $user->role)) === 'SUPER_ADMIN'
            || $user->hasPermission('inventory:adjust');

        $code = trim((string) $request->input('code'));
        $like = '%' . $code . '%';

        try {
            $result = $this->scannerService->scan($code);
            if ($result['type'] === 'variant' || $result['type'] === 'product') {
                $product = $result['product'];
                $payload = $this->formatMiniAppProductPayload($product, $canSeeCost, $canAdjustStock);
                if ($result['type'] === 'variant' && isset($result['variant'])) {
                    $payload['highlighted_variant_id'] = (string) $result['variant']->id;
                }

                return response()->json([
                    'success' => true,
                    'type'    => 'product',
                    'data'    => $payload,
                ]);
            }
        } catch (\Throwable) {
            // Fall through to partial product/SKU/barcode search suggestions
        }

        $matches = Product::where('is_active', true)
            ->where(function ($q) use ($like) {
                $q->where('name', 'like', $like)
                  ->orWhere('sku', 'like', $like)
                  ->orWhere('barcode', 'like', $like)
                  ->orWhereHas('variants', function ($vq) use ($like) {
                      $vq->where('is_active', true)
                         ->where(function ($sub) use ($like) {
                             $sub->where('sku', 'like', $like)
                                 ->orWhere('barcode', 'like', $like);
                         });
                  });
            })
            ->with(['variants' => fn ($q) => $q->where('is_active', true)->with('attributeValues.attribute')])
            ->orderBy('name')
            ->take(10)
            ->get();

        if ($matches->count() === 1) {
            return response()->json([
                'success' => true,
                'type'    => 'product',
                'data'    => $this->formatMiniAppProductPayload($matches->first(), $canSeeCost, $canAdjustStock),
            ]);
        }

        if ($matches->isNotEmpty()) {
            return response()->json([
                'success'     => true,
                'type'        => 'suggestions',
                'suggestions' => $matches->map(fn (Product $p) => [
                    'product_id'   => (string) $p->id,
                    'name'         => $p->name,
                    'sku'          => $p->sku,
                    'barcode'      => $p->barcode,
                    'image_url'    => $p->image_url,
                    'retail_price' => (float) ($p->selling_price ?? 0),
                    'total_stock'  => (int) $p->variants->sum('quantity_on_hand'),
                    'variant_count' => $p->variants->count(),
                ])->values(),
            ]);
        }

        return response()->json([
            'success' => false,
            'message' => "No product found matching '{$code}'.",
        ], 404);
    }

    /**
     * Paginated browsable Product List for the Mini App Stock tab.
     * Active products only, in-stock first, out-of-stock at bottom.
     */
    public function getMiniAppProducts(Request $request)
    {
        $request->validate([
            'init_data' => 'required|string',
            'stock'     => 'nullable|string|in:all,in_stock,low,out',
            'search'    => 'nullable|string|max:120',
            'page'      => 'nullable|integer|min:1',
            'per_page'  => 'nullable|integer|min:1|max:50',
        ]);

        $auth = $this->resolveTelegramUser($request->input('init_data'));
        if (!$auth) {
            return response()->json(['success' => false, 'message' => 'Unauthorized.'], 403);
        }

        $perPage = (int) $request->input('per_page', 20);
        $page    = (int) $request->input('page', 1);
        $stockFilter = strtolower(trim((string) ($request->input('stock') ?? 'all')));
        $search = trim((string) ($request->input('search') ?? ''));

        $stockSumSql = "(SELECT COALESCE(SUM(pv.quantity_on_hand), 0) FROM product_variants pv WHERE pv.product_id = products.id AND pv.is_active = true AND pv.deleted_at IS NULL)";
        // SQLite stores boolean as 1/0 while Postgres stores true/false — use Laravel's DB driver check
        if (DB::getDriverName() === 'sqlite') {
            $stockSumSql = "(SELECT COALESCE(SUM(pv.quantity_on_hand), 0) FROM product_variants pv WHERE pv.product_id = products.id AND pv.is_active = 1 AND pv.deleted_at IS NULL)";
        }

        $query = Product::query()
            ->where('is_active', true)
            ->select('products.*')
            ->selectRaw("{$stockSumSql} as total_active_stock");

        if ($search !== '') {
            $like = '%' . strtolower($search) . '%';
            $query->where(function ($q) use ($like) {
                $q->whereRaw('LOWER(products.name) LIKE ?', [$like])
                  ->orWhereRaw("LOWER(COALESCE(products.sku, '')) LIKE ?", [$like])
                  ->orWhereRaw("LOWER(COALESCE(products.barcode, '')) LIKE ?", [$like])
                  ->orWhereHas('variants', function ($vq) use ($like) {
                      $vq->where('is_active', true)
                         ->where(fn ($sub) => $sub->whereRaw("LOWER(COALESCE(sku, '')) LIKE ?", [$like])
                                                   ->orWhereRaw("LOWER(COALESCE(barcode, '')) LIKE ?", [$like]));
                  });
            });
        }

        if ($stockFilter === 'in_stock') {
            $query->whereRaw("{$stockSumSql} > 0");
        } elseif ($stockFilter === 'out') {
            $query->whereRaw("{$stockSumSql} <= 0");
        } elseif ($stockFilter === 'low') {
            $query->whereHas('variants', function ($vq) {
                $vq->where('is_active', true)
                   ->whereNull('deleted_at')
                   ->whereRaw('quantity_on_hand > 0 AND quantity_on_hand <= reorder_level');
            });
        }

        $paginator = $query
            ->orderByRaw("CASE WHEN {$stockSumSql} > 0 THEN 0 ELSE 1 END ASC")
            ->orderBy('name', 'asc')
            ->orderBy('id', 'asc')
            ->paginate($perPage, ['*'], 'page', $page);

        $productIds = collect($paginator->items())->pluck('id')->all();
        $variantCounts = !empty($productIds)
            ? DB::table('product_variants')
                ->whereIn('product_id', $productIds)
                ->where('is_active', true)
                ->whereNull('deleted_at')
                ->selectRaw('product_id, COUNT(*) as cnt')
                ->groupBy('product_id')
                ->pluck('cnt', 'product_id')
            : collect();

        $items = collect($paginator->items())->map(fn (Product $p) => [
            'product_id'    => (string) $p->id,
            'name'          => $p->name,
            'sku'           => $p->sku,
            'barcode'       => $p->barcode,
            'image_url'     => $p->image_url,
            'retail_price'  => (float) ($p->selling_price ?? 0),
            'total_stock'   => (int) ($p->total_active_stock ?? 0),
            'variant_count' => (int) ($variantCounts->get($p->id) ?? 0),
        ])->values();

        return response()->json([
            'success' => true,
            'data'    => $items,
            'meta'    => [
                'current_page' => $paginator->currentPage(),
                'per_page'     => $paginator->perPage(),
                'total'        => $paginator->total(),
                'last_page'    => $paginator->lastPage(),
            ],
        ]);
    }

    /**
     * Fetch a single product's full sorted size matrix for the Mini App.
     */
    public function getMiniAppProduct(Request $request)
    {
        $request->validate([
            'init_data'  => 'required|string',
            'product_id' => 'required|uuid',
        ]);

        $auth = $this->resolveTelegramUser($request->input('init_data'));
        if (!$auth) {
            return response()->json(['success' => false, 'message' => 'Unauthorized.'], 403);
        }

        $user = $auth['user'];
        $canSeeCost = strtoupper(trim((string) $user->role)) === 'SUPER_ADMIN'
            || $user->hasPermission('reports:view')
            || $user->hasPermission('products:create')
            || $user->hasPermission('products:update')
            || $user->hasPermission('inventory:restock');
        $canAdjustStock = strtoupper(trim((string) $user->role)) === 'SUPER_ADMIN'
            || $user->hasPermission('inventory:adjust');

        $product = Product::findOrFail($request->input('product_id'));

        return response()->json([
            'success' => true,
            'type'    => 'product',
            'data'    => $this->formatMiniAppProductPayload($product, $canSeeCost, $canAdjustStock),
        ]);
    }

    /**
     * Whole-store paginated orders & SQL-aggregated Cash/ABA/Bank summary for the Mini App Orders tab.
     */
    public function getMiniAppOrders(Request $request)
    {
        $request->validate([
            'init_data' => 'required|string',
            'period'    => 'nullable|string|in:today,yesterday,7d',
            'status'    => 'nullable|string|in:ALL,COMPLETED,PENDING,CANCELLED',
            'search'    => 'nullable|string|max:100',
            'page'      => 'nullable|integer|min:1',
            'per_page'  => 'nullable|integer|min:1|max:50',
        ]);

        $auth = $this->resolveTelegramUser($request->input('init_data'));
        if (!$auth) {
            return response()->json(['success' => false, 'message' => 'Unauthorized.'], 403);
        }

        $user = $auth['user'];
        $roleUpper = strtoupper(trim((string) $user->role));
        $isPrivileged = in_array($roleUpper, ['SUPER_ADMIN', 'ADMIN', 'MANAGER'], true);
        $canCancel = $roleUpper === 'SUPER_ADMIN' || $user->hasPermission('orders:cancel') || $user->hasPermission('orders:*') || $user->hasPermission('sales:*') || $user->hasPermission('*');
        // 3-day reconciliation window in Cambodia time: today + previous 2 calendar days
        $cutoffDayKh = Carbon::now('Asia/Phnom_Penh')->subDays(2)->toDateString();
        $page = (int) $request->input('page', 1);
        $perPage = (int) $request->input('per_page', 20);

        $range = $this->resolveMiniAppDateRange((string) ($request->input('period') ?? 'today'));

        // SQL aggregate only on page 1 (fast even with thousands of orders)
        $paymentSummary = $page === 1
            ? $this->computePaymentBreakdownSql($range['startUtc'], $range['endUtc'], false)
            : null;

        $listQuery = Order::with([
            'customer:id,name,phone,address',
            'channel:id,name',
            'payments',
            'items.product:id,name,image_url',
            'items.variant.attributeValues.attribute',
            'returns.cancelledByUser:id,name',
            'seller:id,name',
            'user:id,name',
        ])
            ->whereNull('deleted_at')
            ->whereBetween('created_at', [$range['startUtc'], $range['endUtc']]);

        $statusFilter = strtoupper(trim((string) ($request->input('status') ?? 'ALL')));
        if ($statusFilter !== 'ALL') {
            $listQuery->whereRaw('UPPER(TRIM(status)) = ?', [$statusFilter]);
        }
        if ($request->filled('search')) {
            $like = '%' . strtolower(trim((string) $request->input('search'))) . '%';
            $listQuery->where(function ($q) use ($like) {
                $q->whereRaw('LOWER(order_number) LIKE ?', [$like])
                  ->orWhereRaw("LOWER(COALESCE(delivery_address, '')) LIKE ?", [$like])
                  ->orWhereHas('customer', fn ($cq) => $cq->whereRaw("LOWER(COALESCE(name, '')) LIKE ?", [$like])
                                                          ->orWhereRaw("LOWER(COALESCE(phone, '')) LIKE ?", [$like]));
            });
        }

        $paginator = $listQuery->orderByDesc('created_at')->orderBy('id')->paginate($perPage, ['*'], 'page', $page);
        $orders = collect($paginator->items());

        return response()->json([
            'success' => true,
            'data'    => [
                'period_label'    => $range['label'],
                'payment_summary' => $paymentSummary,
                'meta'            => [
                    'current_page' => $paginator->currentPage(),
                    'per_page'     => $paginator->perPage(),
                    'total'        => $paginator->total(),
                    'last_page'    => $paginator->lastPage(),
                ],
                'orders' => $orders->map(function (Order $o) use ($isPrivileged, $canCancel, $cutoffDayKh) {
                    $status = strtoupper((string) ($o->status instanceof \App\Enums\OrderStatus ? $o->status->value : $o->status));
                    $orderDay = $o->created_at?->copy()->setTimezone('Asia/Phnom_Penh')->toDateString();
                    $canChangePayment = $status !== 'CANCELLED' && $o->payments->isNotEmpty() && ($isPrivileged || ($orderDay && $orderDay >= $cutoffDayKh));
                    $disc = (float) ($o->discount ?? 0) > 0 ? (float) $o->discount : (float) ($o->discount_amount ?? 0);

                    return [
                        'id'                 => (string) $o->id,
                        'order_number'       => $o->order_number,
                        'status'             => $status,
                        'created_at'         => $o->created_at?->setTimezone('Asia/Phnom_Penh')->format('d M, H:i'),
                        'customer_name'      => $o->customer?->name ?? 'Walk-in Customer',
                        'customer_phone'     => $o->customer?->phone,
                        'location'           => trim((string) ($o->delivery_address ?: $o->region ?: $o->customer?->address ?: '')),
                        'channel_name'       => $o->channel?->name ?? 'POS',
                        'seller_name'        => $o->seller?->name ?? $o->user?->name ?? 'Staff',
                        'payment_method'     => $o->payments->first()?->payment_method ?: 'Cash',
                        'subtotal'           => round((float) $o->subtotal, 2),
                        'discount'           => round($disc, 2),
                        'delivery_cost'      => round((float) $o->delivery_cost, 2),
                        'tax_amount'         => round((float) $o->tax_amount, 2),
                        'total_amount'       => round((float) $o->total_amount, 2),
                        'notes'              => $o->notes,
                        'receipt_url'        => url("/api/v1/orders/{$o->id}/receipt"),
                        'can_change_payment' => $canChangePayment,
                        'can_swap_or_cancel' => $status !== 'CANCELLED' && $canCancel && $o->items->isNotEmpty(),
                        'items'              => $o->items->map(function (OrderItem $it) {
                            $label = $it->variant?->attributeValues?->pluck('value_name')->filter()->implode(' / ') ?: ($it->variant?->name ?: $it->variant?->sku ?: 'Default');
                            return [
                                'id'         => (string) $it->id,
                                'product_id' => (string) ($it->product_id ?? $it->variant?->product_id ?? ''),
                                'variant_id' => (string) ($it->variant_id ?? ''),
                                'name'       => $it->product?->name ?? $it->variant?->product?->name ?? 'Product',
                                'label'      => $label,
                                'sku'        => $it->variant?->sku ?? '',
                                'quantity'   => (int) $it->quantity,
                                'unit_price' => round((float) $it->unit_price, 2),
                                'total_price' => round((float) $it->total_price, 2),
                                'options'    => is_array($it->options) ? $it->options : [],
                            ];
                        })->values(),
                        'returns' => $o->returns->map(fn (OrderReturn $r) => [
                            'product_name'      => $r->product_name,
                            'variant_label'     => $r->variant_label ?: $r->sku,
                            'quantity_returned' => (int) $r->quantity_returned,
                            'line_refund'       => round((float) $r->line_refund, 2),
                            'reason'            => $r->reason,
                            'by'                => $r->cancelledByUser?->name,
                        ])->values(),
                    ];
                })->values(),
            ],
        ]);
    }

    public function changeOrderPaymentFromMiniApp(Request $request, string $id)
    {
        $request->validate([
            'init_data'      => 'required|string',
            'payment_method' => 'required|string|max:100',
        ]);
        $auth = $this->resolveTelegramUser($request->input('init_data'));
        if (!$auth) {
            return response()->json(['success' => false, 'message' => 'Unauthorized.'], 403);
        }

        $proxy = Request::create("/api/v1/orders/{$id}", 'PATCH', [
            'payment_method' => $request->input('payment_method'),
        ]);
        $proxy->setUserResolver(fn () => $auth['user']);
        return app(OrderController::class)->update($proxy, $id);
    }

    public function swapOrderItemFromMiniApp(Request $request, string $id, string $itemId)
    {
        $request->validate([
            'init_data'      => 'required|string',
            'new_variant_id' => 'required|uuid',
            'quantity'       => 'nullable|integer|min:1',
            'new_options'    => 'nullable|array',
            'reason'         => 'required|string|max:500',
        ]);
        $auth = $this->resolveTelegramUser($request->input('init_data'));
        if (!$auth) {
            return response()->json(['success' => false, 'message' => 'Unauthorized.'], 403);
        }

        $proxy = Request::create("/api/v1/orders/{$id}/items/{$itemId}/swap", 'POST', $request->only([
            'new_variant_id', 'quantity', 'new_options', 'reason',
        ]));
        $proxy->setUserResolver(fn () => $auth['user']);
        return app(OrderController::class)->swapItem($proxy, $id, $itemId);
    }

    public function partialCancelFromMiniApp(Request $request, string $id)
    {
        $request->validate([
            'init_data'       => 'required|string',
            'items'           => 'required|array|min:1',
            'discount_mode'   => 'nullable|string|in:prorate,remove,keep,manual',
            'new_discount'    => 'nullable|numeric|min:0',
            'refund_delivery' => 'nullable|boolean',
            'reason'          => 'required|string|max:500',
        ]);
        $auth = $this->resolveTelegramUser($request->input('init_data'));
        if (!$auth) {
            return response()->json(['success' => false, 'message' => 'Unauthorized.'], 403);
        }

        $proxy = Request::create("/api/v1/orders/{$id}/partial-cancel", 'POST', $request->only([
            'items', 'discount_mode', 'new_discount', 'refund_delivery', 'reason',
        ]));
        $proxy->setUserResolver(fn () => $auth['user']);
        return app(OrderController::class)->partialCancel($proxy, $id);
    }

    /**
     * Restock Planner proxy (Admin / Super Admin / reports:products only).
     */
    public function getMiniAppRestock(Request $request)
    {
        $request->validate([
            'init_data'     => 'required|string',
            'velocity_days' => 'nullable|integer|min:7|max:180',
            'lead_days'     => 'nullable|integer|min:1|max:90',
            'cover_days'    => 'nullable|integer|min:7|max:180',
        ]);

        $auth = $this->resolveTelegramUser($request->input('init_data'));
        if (!$auth) {
            return response()->json(['success' => false, 'message' => 'Unauthorized.'], 403);
        }

        $user = $auth['user'];
        $role = strtoupper(trim((string) $user->role));
        if (!in_array($role, ['SUPER_ADMIN', 'ADMIN'], true) && !$user->hasPermission('reports:products')) {
            return response()->json(['success' => false, 'message' => 'Admin access required for Restock Planner.'], 403);
        }

        $proxy = Request::create('/api/v1/reports/products', 'GET', [
            'period'        => '30d',
            'velocity_days' => $request->input('velocity_days', 30),
            'lead_days'     => $request->input('lead_days', 7),
            'cover_days'    => $request->input('cover_days', 30),
        ]);
        $proxy->setUserResolver(fn () => $user);
        return app(ReportController::class)->products($proxy, $this->scannerService);
    }

    /**
     * Quick paginated Customer Lookup by phone or name with Loyalty Tier and last 3 orders.
     */
    public function searchMiniAppCustomers(Request $request)
    {
        $request->validate([
            'init_data' => 'required|string',
            'search'    => 'nullable|string|max:100',
            'page'      => 'nullable|integer|min:1',
            'per_page'  => 'nullable|integer|min:1|max:50',
        ]);

        $auth = $this->resolveTelegramUser($request->input('init_data'));
        if (!$auth) {
            return response()->json(['success' => false, 'message' => 'Unauthorized.'], 403);
        }

        $q = trim((string) ($request->input('search') ?? ''));
        $page = (int) $request->input('page', 1);
        $perPage = (int) $request->input('per_page', 20);
        $query = Customer::query()->with(['orders' => fn ($oq) => $oq->with('payments')->latest()->limit(3)]);

        if ($q !== '') {
            $digits = preg_replace('/\D/', '', $q);
            $like = '%' . strtolower($q) . '%';
            $query->where(function ($sub) use ($like, $digits) {
                $sub->whereRaw("LOWER(COALESCE(name, '')) LIKE ?", [$like])
                    ->orWhereRaw("LOWER(COALESCE(phone, '')) LIKE ?", [$like]);
                if (!empty($digits)) {
                    $sub->orWhere('phone_normalized', 'like', "%{$digits}%");
                }
            });
        }

        $paginator = $query->orderByDesc('total_spent')->orderBy('id')->paginate($perPage, ['*'], 'page', $page);
        $customers = collect($paginator->items())->map(function (Customer $c) {
            $spent = round((float) $c->total_spent, 2);
            $ordersCount = (int) $c->total_purchased;
            $tier = 'Bronze';
            if ($spent >= 1000 || $ordersCount >= 20) $tier = 'Platinum';
            elseif ($spent >= 500 || $ordersCount >= 10) $tier = 'Gold';
            elseif ($spent >= 200 || $ordersCount >= 3) $tier = 'Silver';

            return [
                'id'               => (string) $c->id,
                'name'             => $c->name,
                'phone'            => $c->phone,
                'address'          => $c->address,
                'total_purchased'  => $ordersCount,
                'total_spent'      => $spent,
                'loyalty_tier'     => $tier,
                'last_purchase_at' => $c->last_purchase_at?->setTimezone('Asia/Phnom_Penh')->format('d M Y'),
                'recent_orders'    => $c->orders->take(3)->map(fn (Order $o) => [
                    'id'             => (string) $o->id,
                    'order_number'   => $o->order_number,
                    'status'         => strtoupper((string) ($o->status instanceof \App\Enums\OrderStatus ? $o->status->value : $o->status)),
                    'total_amount'   => round((float) $o->total_amount, 2),
                    'payment_method' => $o->payments->first()?->payment_method ?: 'Cash',
                    'created_at'     => $o->created_at?->setTimezone('Asia/Phnom_Penh')->format('d M, H:i'),
                ])->values(),
            ];
        })->values();

        return response()->json([
            'success' => true,
            'data'    => $customers,
            'meta'    => [
                'current_page' => $paginator->currentPage(),
                'per_page'     => $paginator->perPage(),
                'total'        => $paginator->total(),
                'last_page'    => $paginator->lastPage(),
            ],
        ]);
    }

    /**
     * Quick stock adjustment from Mini App (Managers/Admins only).
     *
     * @param  Request  $request
     * @return \Illuminate\Http\JsonResponse
     */
    public function adjustStockFromMiniApp(Request $request)
    {
        $request->validate([
            'init_data'    => 'required|string',
            'variant_id'   => 'required|string',
            'new_quantity' => 'required|integer|min:0',
            'reason'       => 'required|string',
            'notes'        => 'nullable|string|max:500',
        ]);

        $auth = $this->resolveTelegramUser($request->input('init_data'));
        if (!$auth) {
            return response()->json([
                'success' => false,
                'message' => 'Unauthorized.',
            ], 403);
        }

        $user = $auth['user'];
        if (strtoupper(trim((string) $user->role)) !== 'SUPER_ADMIN' && !$user->hasPermission('inventory:adjust')) {
            return response()->json([
                'success' => false,
                'message' => 'Permission denied. Inventory adjustment permission is required.',
            ], 403);
        }

        $variantId   = $request->input('variant_id');
        $newQuantity = (int) $request->input('new_quantity');
        $reason      = $request->input('reason');
        $notes       = $request->input('notes') ?? "Mini App adjustment ({$reason}) by {$user->name}";

        $movementType = match ($reason) {
            'Damaged'   => 'DAMAGE',
            'Audit'     => 'ADJUSTMENT',
            'Restock'   => 'RESTOCK',
            'Return'    => 'RETURN',
            'Shrinkage' => 'SHRINKAGE',
            default     => 'ADJUSTMENT',
        };

        try {
            $result = DB::transaction(function () use ($variantId, $newQuantity, $movementType, $notes, $user) {
                /** @var ProductVariant $variant */
                $variant = ProductVariant::lockForUpdate()->findOrFail($variantId);
                $qtyBefore = (int) $variant->quantity_on_hand;
                $diff = $newQuantity - $qtyBefore;

                $variant->quantity_on_hand = $newQuantity;
                $variant->save();

                $movement = null;
                if ($diff !== 0) {
                    $refId = 'TG-ADJ-' . strtoupper(Str::random(8));
                    $movement = StockMovement::create([
                        'product_id'      => $variant->product_id,
                        'variant_id'      => $variant->id,
                        'movement_type'   => $movementType,
                        'quantity_before' => $qtyBefore,
                        'quantity_after'  => $newQuantity,
                        'quantity_change' => $diff,
                        'reference_id'    => $refId,
                        'notes'           => $notes,
                        'user_id'         => $user->id,
                    ]);

                    StockAdjusted::dispatch($variant, $movement);
                }

                return [
                    'variant'    => $variant,
                    'qty_before' => $qtyBefore,
                    'qty_after'  => $newQuantity,
                    'difference' => $diff,
                ];
            });

            Log::info("[TelegramMiniApp] Stock adjusted for variant {$variantId} by {$user->name} ({$result['qty_before']} -> {$result['qty_after']})");

            return response()->json([
                'success' => true,
                'message' => "Stock updated to {$result['qty_after']} units.",
                'data'    => [
                    'variant_id'       => (string) $result['variant']->id,
                    'quantity_on_hand' => (int) $result['qty_after'],
                    'difference'       => (int) $result['difference'],
                ],
            ]);
        } catch (\Illuminate\Database\Eloquent\ModelNotFoundException $e) {
            return response()->json([
                'success' => false,
                'message' => 'Product variant not found.',
            ], 404);
        } catch (\Throwable $e) {
            Log::error("[TelegramMiniApp] adjustStock error: " . $e->getMessage());
            return response()->json([
                'success' => false,
                'message' => 'Failed to adjust stock: ' . $e->getMessage(),
            ], 500);
        }
    }
}