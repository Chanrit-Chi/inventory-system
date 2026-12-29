<?php

namespace App\Listeners;

use App\Events\LowStockDetected;
use App\Services\PushNotificationService;
use App\Services\TelegramNotificationService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Queue\InteractsWithQueue;

class SendLowStockNotificationsListener implements ShouldQueue
{
    use InteractsWithQueue;

    public string $queue = 'notifications';

    public function __construct(
        protected PushNotificationService $pushService,
        protected TelegramNotificationService $telegramService
    ) {}

    public function handle(LowStockDetected $event): void
    {
        $variant = $event->variant;
        if ($variant) {
            $variant->loadMissing(['product', 'attributeValues']);
        }

        try {
            $this->pushService->notifyLowStock($variant);
        } catch (\Throwable $e) {
            \Illuminate\Support\Facades\Log::warning('[SendLowStockNotificationsListener] Push failed: ' . $e->getMessage());
        }

        try {
            $this->telegramService->notifyLowStock($variant);
        } catch (\Throwable $e) {
            \Illuminate\Support\Facades\Log::warning('[SendLowStockNotificationsListener] Telegram failed: ' . $e->getMessage());
        }
    }
}