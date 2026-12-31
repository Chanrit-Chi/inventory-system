<?php

use App\Http\Controllers\Api\V1\AppVersionController;
use App\Http\Controllers\Api\V1\AttributeController;
use App\Http\Controllers\Api\V1\AuditLogController;
use App\Http\Controllers\Api\V1\AuthController;
use App\Http\Controllers\Api\V1\BankAccountController;
use App\Http\Controllers\Api\V1\BarcodeScannerController;
use App\Http\Controllers\Api\V1\CategoryController;
use App\Http\Controllers\Api\V1\CustomerController;
use App\Http\Controllers\Api\V1\DashboardController;
use App\Http\Controllers\Api\V1\DeliveryCompanyController;
use App\Http\Controllers\Api\V1\DeliveryZoneController;
use App\Http\Controllers\Api\V1\ExpenseController;
use App\Http\Controllers\Api\V1\ImportController;
use App\Http\Controllers\Api\V1\HealthController;
use App\Http\Controllers\Api\V1\InvoiceController;
use App\Http\Controllers\Api\V1\MediaController;
use App\Http\Controllers\Api\V1\NotificationController;
use App\Http\Controllers\Api\V1\OrderController;
use App\Http\Controllers\Api\V1\PermissionController;
use App\Http\Controllers\Api\V1\PriceCalculationController;
use App\Http\Controllers\Api\V1\PrinterController;
use App\Http\Controllers\Api\V1\ProductController;
use App\Http\Controllers\Api\V1\PushTokenController;
use App\Http\Controllers\Api\V1\QuotationController;
use App\Http\Controllers\Api\V1\ReportController;
use App\Http\Controllers\Api\V1\RestockController;
use App\Http\Controllers\Api\V1\RoleController;
use App\Http\Controllers\Api\V1\SalesChannelController;
use App\Http\Controllers\Api\V1\StockAdjustmentController;
use App\Http\Controllers\Api\V1\StoreSettingController;
use App\Http\Controllers\Api\V1\SupplierController;
use App\Http\Controllers\Api\V1\UserController;
use App\Http\Controllers\Api\V1\VariantController;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| API Routes — Omnichannel POS & Inventory Management System
|--------------------------------------------------------------------------
*/

// Top-level API status and health check (no auth required)
Route::get('/', function () {
    return response()->json([
        'success' => true,
        'message' => 'KC Shop POS and Inventory Management System API',
        'version' => 'v1',
    ]);
});

Route::get('/health', function () {
    return response()->json([
        'success' => true,
        'data'    => [
            'status'    => 'healthy',
            'app'       => config('app.name'),
            'timestamp' => now()->toIso8601String(),
            'database'  => config('database.default'),
        ],
    ]);
});

Route::prefix('v1')->group(function () {

    // ----------------------------------------------------------------
    // Public Endpoints (No Authentication Required)
    // ----------------------------------------------------------------
    Route::get('/', function () {
        return response()->json([
            'success' => true,
            'message' => 'KC Shop POS & Inventory API v1 is operational',
            'health_check' => url('/api/v1/health'),
        ]);
    });
    Route::get('/health', [HealthController::class, 'check']);
    Route::get('/app/version', [AppVersionController::class, 'check']);
    Route::post('/auth/login', [AuthController::class, 'login']);
    Route::get('/settings/branding', [StoreSettingController::class, 'getBranding']);
    Route::get('/orders/{id}/receipt', [OrderController::class, 'receipt']);
    Route::get('/invoices/{id}/receipt', [InvoiceController::class, 'receipt']);
    Route::get('/quotations/{id}/receipt', [QuotationController::class, 'receipt']);

    // ----------------------------------------------------------------
    // Authenticated API Pipeline (Requires Bearer Token via Sanctum)
    // ----------------------------------------------------------------
    Route::middleware('auth:sanctum')->group(function () {

        // ============================================================
        // 1. Account & Self-Service (All Authenticated Roles)
        // ============================================================
        Route::post('/auth/logout',    [AuthController::class, 'logout']);
        Route::patch('/auth/password', [AuthController::class, 'changePassword']);
        Route::get('/auth/me',         [AuthController::class, 'me']);

        // System Notifications & Alert Center (All Authenticated Roles)
        Route::get('/notifications',                  [NotificationController::class, 'index']);
        Route::get('/notifications/unread-count',     [NotificationController::class, 'unreadCount']);
        Route::patch('/notifications/{id}/read',      [NotificationController::class, 'markAsRead']);
        Route::post('/notifications/mark-all-read',   [NotificationController::class, 'markAllAsRead']);
        Route::delete('/notifications/{id}',          [NotificationController::class, 'dismiss']);

        // Push Notification Device Tokens (All Authenticated Roles)
        Route::post('/push-tokens',           [PushTokenController::class, 'store']);
        Route::delete('/push-tokens/{token}', [PushTokenController::class, 'destroy'])->where('token', '.*');

        // ============================================================
        // 2. POS & Point-of-Sale Core (All Authenticated Roles: Cashier/Seller, Manager, Admin)
        // ============================================================
        Route::get('/products/export',      [ProductController::class, 'export']);
        Route::get('/products',             [ProductController::class, 'index']);
        Route::get('/products/{id}',        [ProductController::class, 'show']);
        Route::get('/variants',             [VariantController::class, 'index']);
        Route::get('/variants/{id}',        [VariantController::class, 'show']);
        Route::get('/categories',           [CategoryController::class, 'index']);
        Route::get('/attributes',           [AttributeController::class, 'index']);
        Route::get('/inventory/scan',       [BarcodeScannerController::class, 'scan']);
        Route::get('/inventory/movements',  [StockAdjustmentController::class, 'index']);
        Route::post('/orders/checkout',     [OrderController::class, 'checkout']);
        Route::get('/orders/daily-payment-summary', [OrderController::class, 'dailyPaymentSummary']);
        Route::get('/orders',               [OrderController::class, 'index']);
        Route::get('/orders/{id}',          [OrderController::class, 'show']);
        Route::patch('/orders/{id}/status', [OrderController::class, 'updateStatus']);
        Route::post('/orders/{id}/partial-cancel', [OrderController::class, 'partialCancel']);
        Route::post('/orders/{id}/items/{itemId}/swap', [OrderController::class, 'swapItem']);
        Route::post('/orders/{id}/revise',         [OrderController::class, 'revise']);
        Route::match(['put', 'patch'], '/orders/{id}', [OrderController::class, 'update']);
        Route::get('/customers',            [CustomerController::class, 'index']);
        Route::get('/customers/{id}',       [CustomerController::class, 'show']);
        Route::get('/suppliers',            [SupplierController::class, 'index']);
        Route::get('/suppliers/{id}',       [SupplierController::class, 'show']);
        Route::get('/sales-channels',       [SalesChannelController::class, 'index']);
        Route::get('/delivery-companies',   [DeliveryCompanyController::class, 'index']);
        Route::get('/delivery-companies/{id}', [DeliveryCompanyController::class, 'show']);
        Route::get('/delivery-zones',       [DeliveryZoneController::class, 'index']);
        Route::get('/delivery-zones/{id}',  [DeliveryZoneController::class, 'show']);
        Route::get('/bank-accounts',        [BankAccountController::class, 'index']);
        Route::get('/bank-accounts/{id}',   [BankAccountController::class, 'show']);
        Route::get('/staff-members',        [UserController::class, 'staffList']);
        Route::post('/printer/raw-print',   [PrinterController::class, 'rawPrint']);

        // Quotations & Estimates Lifecycle
        Route::get('/quotations',                  [QuotationController::class, 'index']);
        Route::post('/quotations',                 [QuotationController::class, 'store']);
        Route::get('/quotations/{id}',             [QuotationController::class, 'show']);
        Route::patch('/quotations/{id}/status',    [QuotationController::class, 'updateStatus']);
        Route::post('/quotations/{id}/convert',    [QuotationController::class, 'convert']);

        // Invoices & Billing Lifecycle
        Route::get('/invoices',                    [InvoiceController::class, 'index']);
        Route::post('/invoices',                   [InvoiceController::class, 'store']);
        Route::get('/invoices/{id}',               [InvoiceController::class, 'show']);
        Route::post('/invoices/{id}/payments',     [InvoiceController::class, 'recordPayment']);

        // Privileged Invoice & Quotation Deletion (Strict Permission Enforcement)
        Route::middleware('role:quotations:delete,quotations:*')->group(function () {
            Route::delete('/quotations/{id}',      [QuotationController::class, 'destroy']);
        });
        Route::middleware('role:invoices:delete,invoices:*')->group(function () {
            Route::delete('/invoices/{id}',        [InvoiceController::class, 'destroy']);
        });

        // Individual Staff Personal Performance & Incentives
        Route::get('/my/performance',    [\App\Http\Controllers\Api\V1\StaffPerformanceController::class, 'myPerformance']);
        Route::get('/my/incentives',     [\App\Http\Controllers\Api\V1\StaffIncentiveController::class, 'myIncentives']);
        Route::get('/my/salary-history', [\App\Http\Controllers\Api\V1\PayrollController::class, 'mySalaryHistory']);
        Route::get('/my/savings',        [\App\Http\Controllers\Api\V1\PayrollController::class, 'mySavings']);

        // Seller Daily Settlement & Reconciliation Proof (Self-service + Team Reassign)
        Route::get('/seller-settlements/summary',         [\App\Http\Controllers\Api\V1\SellerDailySettlementController::class, 'summary']);
        Route::post('/seller-settlements/confirm',        [\App\Http\Controllers\Api\V1\SellerDailySettlementController::class, 'confirm']);
        Route::post('/seller-settlements/reassign-order', [\App\Http\Controllers\Api\V1\SellerDailySettlementController::class, 'reassignOrder']);

        // Team Daily Settlements & Store Analytics / Financial Reports
        Route::middleware('role:reports:view')->group(function () {
            Route::get('/dashboard/summary',           [DashboardController::class, 'summary']);
            Route::get('/dashboard/staff-performance', [DashboardController::class, 'staffPerformance']);
            Route::get('/reports/analytics',           [ReportController::class, 'analytics']);
            Route::get('/reports/inventory',           [ReportController::class, 'inventory']);
        });

        Route::middleware('role:settlements:view,settlements:manage,reports:view')->group(function () {
            Route::get('/seller-settlements/team-daily', [\App\Http\Controllers\Api\V1\SellerDailySettlementController::class, 'teamDailySummary']);
        });

        // ============================================================
        // 3. Store Operations & Inventory Management (Granular Capabilities)
        // ============================================================
        Route::middleware('role:products:create,products:update,products:*,settings:*')->group(function () {
            Route::post('/media/upload', [MediaController::class, 'upload']);
        });

        Route::middleware('role:products:create,products:*')->group(function () {
            Route::post('/products',                [ProductController::class, 'store']);
            Route::post('/import/products',         [ImportController::class, 'products']);
            Route::get('/import/template/products', [ImportController::class, 'productsTemplate']);
        });

        Route::middleware('role:products:update,products:*')->group(function () {
            Route::match(['put', 'patch'], '/products/{id}', [ProductController::class, 'update']);
            Route::match(['put', 'patch'], '/variants/{id}', [VariantController::class, 'update']);
        });

        Route::middleware('role:products:delete,products:*')->group(function () {
            Route::delete('/products/{id}', [ProductController::class, 'destroy']);
        });

        Route::middleware('role:sales:*,reports:export')->group(function () {
            Route::post('/import/sales',         [ImportController::class, 'sales']);
            Route::get('/import/template/sales', [ImportController::class, 'salesTemplate']);
        });

        Route::middleware('role:inventory:restock,inventory:*')->group(function () {
            Route::post('/inventory/restock', [RestockController::class, 'store']);
        });

        Route::middleware('role:inventory:adjust,inventory:*')->group(function () {
            Route::post('/inventory/adjust',     [StockAdjustmentController::class, 'adjust']);
            Route::post('/inventory/adjustment', [StockAdjustmentController::class, 'adjust']);
        });

        Route::middleware('role:expenses:view,expenses:manage,expenses:*')->group(function () {
            Route::get('/expenses', [ExpenseController::class, 'index']);
        });

        Route::middleware('role:expenses:manage,expenses:*')->group(function () {
            Route::post('/expenses',        [ExpenseController::class, 'store']);
            Route::delete('/expenses/{id}', [ExpenseController::class, 'destroy']);
        });

        Route::middleware('role:suppliers:manage,suppliers:*')->group(function () {
            Route::post('/suppliers',                         [SupplierController::class, 'store']);
            Route::match(['put', 'patch'], '/suppliers/{id}', [SupplierController::class, 'update']);
            Route::delete('/suppliers/{id}',                  [SupplierController::class, 'destroy']);
        });

        Route::middleware('role:categories:manage,products:*')->group(function () {
            Route::post('/categories',                         [CategoryController::class, 'store']);
            Route::match(['put', 'patch'], '/categories/{id}', [CategoryController::class, 'update']);
            Route::delete('/categories/{id}',                  [CategoryController::class, 'destroy']);
        });

        Route::middleware('role:attributes:manage,products:*')->group(function () {
            Route::post('/attributes',                         [AttributeController::class, 'store']);
            Route::match(['put', 'patch'], '/attributes/{id}', [AttributeController::class, 'update']);
            Route::delete('/attributes/{id}',                  [AttributeController::class, 'destroy']);
        });

        Route::middleware('role:channels:manage,channels:*')->group(function () {
            Route::post('/sales-channels',                       [SalesChannelController::class, 'store']);
            Route::match(['put', 'patch'], '/sales-channels/{id}', [SalesChannelController::class, 'update']);
            Route::delete('/sales-channels/{id}',                [SalesChannelController::class, 'destroy']);
        });

        Route::middleware('role:delivery:manage,delivery:*')->group(function () {
            Route::post('/delivery-companies',                        [DeliveryCompanyController::class, 'store']);
            Route::match(['put', 'patch'], '/delivery-companies/{id}', [DeliveryCompanyController::class, 'update']);
            Route::delete('/delivery-companies/{id}',                 [DeliveryCompanyController::class, 'destroy']);
            Route::post('/delivery-zones',                            [DeliveryZoneController::class, 'store']);
            Route::match(['put', 'patch'], '/delivery-zones/{id}',    [DeliveryZoneController::class, 'update']);
            Route::delete('/delivery-zones/{id}',                     [DeliveryZoneController::class, 'destroy']);
        });

        Route::middleware('role:payment-methods:manage,payment-methods:*')->group(function () {
            Route::post('/bank-accounts',                        [BankAccountController::class, 'store']);
            Route::match(['put', 'patch'], '/bank-accounts/{id}', [BankAccountController::class, 'update']);
            Route::delete('/bank-accounts/{id}',                 [BankAccountController::class, 'destroy']);
        });

        Route::middleware('role:settings:*')->group(function () {
            Route::post('/settings/branding', [StoreSettingController::class, 'updateBranding']);
        });

        // ============================================================
        // 4. Staff Roster, User Administration & Security Auditing
        // ============================================================
        Route::middleware('role:users:view,users:manage,users:manage-sellers,users:*')->group(function () {
            Route::get('/users',      [UserController::class, 'index']);
            Route::get('/users/{id}', [UserController::class, 'show']);
        });

        Route::middleware('role:users:manage,users:manage-sellers,users:*')->group(function () {
            Route::post('/users',              [UserController::class, 'store']);
            Route::patch('/users/{id}',        [UserController::class, 'update']);
            Route::patch('/users/{id}/status', [UserController::class, 'updateStatus']);
            Route::delete('/users/{id}',       [UserController::class, 'destroy']);
        });

        Route::middleware('role:audit:view')->group(function () {
            Route::get('/audit-logs', [AuditLogController::class, 'index']);
        });

        // ============================================================
        // 5. Staff Performance, Incentives & Payroll
        // ============================================================
        Route::middleware('role:users:view,users:manage,users:manage-sellers,payroll:view,payroll:manage')->group(function () {
            Route::get('/users/{userId}/performance', [\App\Http\Controllers\Api\V1\StaffPerformanceController::class, 'show']);
            Route::get('/users/{userId}/incentives',  [\App\Http\Controllers\Api\V1\StaffIncentiveController::class, 'show']);
        });

        Route::middleware('role:payroll:view,payroll:manage')->group(function () {
            Route::get('/payrolls',                                   [\App\Http\Controllers\Api\V1\PayrollController::class, 'index']);
            Route::get('/payrolls/13th-month-reserves',               [\App\Http\Controllers\Api\V1\PayrollController::class, 'getCompanyThirteenthMonthReserves']);
            Route::get('/payrolls/company-thirteenth-month-reserves', [\App\Http\Controllers\Api\V1\PayrollController::class, 'getCompanyThirteenthMonthReserves']);
            Route::get('/payrolls/reserves',                          [\App\Http\Controllers\Api\V1\PayrollController::class, 'getCompanyThirteenthMonthReserves']);
            Route::get('/payrolls/{id}',                              [\App\Http\Controllers\Api\V1\PayrollController::class, 'show'])->whereUuid('id');
            Route::get('/users/{userId}/savings',                     [\App\Http\Controllers\Api\V1\PayrollController::class, 'getThirteenthMonthSavings']);
        });

        Route::middleware('role:payroll:manage,users:manage')->group(function () {
            Route::get('/users/{userId}/salary',         [\App\Http\Controllers\Api\V1\PayrollController::class, 'getSalary']);
            Route::get('/users/{userId}/salary-history', [\App\Http\Controllers\Api\V1\PayrollController::class, 'getSalaryHistory']);
        });

        Route::middleware('role:payroll:manage')->group(function () {
            Route::post('/payrolls/generate',                [\App\Http\Controllers\Api\V1\PayrollController::class, 'generate']);
            Route::post('/payrolls/bulk-status',             [\App\Http\Controllers\Api\V1\PayrollController::class, 'bulkUpdateStatus']);
            Route::match(['put', 'patch'], '/payrolls/{id}', [\App\Http\Controllers\Api\V1\PayrollController::class, 'update'])->whereUuid('id');
            Route::delete('/payrolls/{id}',                  [\App\Http\Controllers\Api\V1\PayrollController::class, 'destroy'])->whereUuid('id');
            Route::match(['post', 'put', 'patch'], '/users/{userId}/salary', [\App\Http\Controllers\Api\V1\PayrollController::class, 'setSalary']);
            Route::post('/users/{userId}/savings/payout',    [\App\Http\Controllers\Api\V1\PayrollController::class, 'recordStandalonePayout']);
        });

        // ============================================================
        // 5. Role & Permission Management (Super Admin only)
        // ============================================================
        Route::middleware('role:SUPER_ADMIN')->group(function () {
            Route::get('/roles',                        [RoleController::class, 'index']);
            Route::get('/roles/{id}',                   [RoleController::class, 'show']);
            Route::put('/roles/{id}/permissions',       [RoleController::class, 'updatePermissions']);
            Route::get('/permissions',                  [PermissionController::class, 'index']);
        });

        // ============================================================
        // 5b. Price Calculator, Product Analytics & Manual Backups (Admin & Super Admin only)
        // ============================================================
        Route::middleware('role:ADMIN,SUPER_ADMIN')->group(function () {
            Route::get('/reports/products',                           [ReportController::class, 'products']);
            Route::get('/admin/backups/download',                     [\App\Http\Controllers\Api\V1\BackupController::class, 'download']);
            Route::get('/price-calculations',                         [PriceCalculationController::class, 'index']);
            Route::post('/price-calculations',                        [PriceCalculationController::class, 'store']);
            Route::match(['put', 'patch'], '/price-calculations/{id}', [PriceCalculationController::class, 'update'])->whereUuid('id');
            Route::delete('/price-calculations/{id}',                 [PriceCalculationController::class, 'destroy'])->whereUuid('id');
        });

        // ============================================================
        // 6. Telegram Bot Integration (Authenticated)
        // ============================================================
        Route::post('/telegram/link-token', [\App\Http\Controllers\Api\V1\TelegramBotController::class, 'generateLinkToken']);
    });

    // Telegram Bot Webhook (Unauthenticated - secured by VerifyTelegramWebhook middleware)
    Route::middleware([\App\Http\Middleware\VerifyTelegramWebhook::class, 'throttle:60,1'])
        ->post('/telegram/webhook', [\App\Http\Controllers\Api\V1\TelegramBotController::class, 'handleWebhook']);

    // Telegram Mini App API Endpoints (Secured by Telegram initData cryptographic signature)
    Route::prefix('telegram/miniapp')->middleware('throttle:90,1')->group(function () {
        Route::post('/status',                              [\App\Http\Controllers\Api\V1\TelegramBotController::class, 'getMiniAppStatus']);
        Route::post('/login',                               [\App\Http\Controllers\Api\V1\TelegramBotController::class, 'loginFromMiniApp']);
        Route::post('/unlink',                              [\App\Http\Controllers\Api\V1\TelegramBotController::class, 'unlinkFromMiniApp']);
        Route::post('/dashboard',                           [\App\Http\Controllers\Api\V1\TelegramBotController::class, 'getMiniAppDashboard']);
        Route::post('/scan',                                [\App\Http\Controllers\Api\V1\TelegramBotController::class, 'scanBarcodeFromMiniApp']);
        Route::post('/products',                            [\App\Http\Controllers\Api\V1\TelegramBotController::class, 'getMiniAppProducts']);
        Route::post('/product',                             [\App\Http\Controllers\Api\V1\TelegramBotController::class, 'getMiniAppProduct']);
        Route::post('/adjust-stock',                        [\App\Http\Controllers\Api\V1\TelegramBotController::class, 'adjustStockFromMiniApp']);
        Route::post('/orders',                              [\App\Http\Controllers\Api\V1\TelegramBotController::class, 'getMiniAppOrders']);
        Route::post('/orders/{id}/payment-method',          [\App\Http\Controllers\Api\V1\TelegramBotController::class, 'changeOrderPaymentFromMiniApp']);
        Route::post('/orders/{id}/items/{itemId}/swap',     [\App\Http\Controllers\Api\V1\TelegramBotController::class, 'swapOrderItemFromMiniApp']);
        Route::post('/orders/{id}/partial-cancel',          [\App\Http\Controllers\Api\V1\TelegramBotController::class, 'partialCancelFromMiniApp']);
        Route::post('/restock',                             [\App\Http\Controllers\Api\V1\TelegramBotController::class, 'getMiniAppRestock']);
        Route::post('/customers',                           [\App\Http\Controllers\Api\V1\TelegramBotController::class, 'searchMiniAppCustomers']);
    });
});
