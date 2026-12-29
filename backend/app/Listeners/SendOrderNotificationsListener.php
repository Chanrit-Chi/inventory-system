<?php

namespace App\Listeners;

use App\Events\OrderPlaced;
use App\Events\OrderStatusChanged;
use App\Services\TelegramNotificationService;
use Illuminate\Support\Facades\Log;

class SendOrderNotificationsListener
{
    public function __construct(
        protected TelegramNotificationService $telegramService
    ) {}

    public function handle(object $event): void
    {
        try {
            if ($event instanceof OrderPlaced) {
                $order = $event->order;
                if (!$order) {
                    return;
                }
                $order->loadMissing(['customer', 'channel', 'seller', 'user', 'payments', 'items.product', 'items.variant.attributeValues.attribute']);

                // No-double-spam rule: if created already COMPLETED at POS, send ONLY Order Completed
                if (strtoupper(trim((string) $order->status)) === 'COMPLETED') {
                    $this->telegramService->notifyOrderCompleted($order);
                } else {
                    $this->telegramService->notifyOrderPlaced($order);
                }
                return;
            }

            if ($event instanceof OrderStatusChanged) {
                $order = $event->order;
                if (!$order) {
                    return;
                }

                $oldStatus = strtoupper(trim((string) $event->oldStatus));
                $newStatus = strtoupper(trim((string) $event->newStatus));
                if ($oldStatus === $newStatus) {
                    return;
                }

                $order->loadMissing(['customer', 'channel', 'seller', 'user', 'payments', 'items.product', 'items.variant.attributeValues.attribute']);
                if ($newStatus === 'COMPLETED') {
                    $this->telegramService->notifyOrderCompleted($order);
                } else {
                    $actorName = function_exists('request') ? request()?->user()?->name : null;
                    $reason = function_exists('request') ? (request()?->input('reason') ?? request()?->input('notes')) : null;
                    $this->telegramService->notifyOrderStatusChanged($order, $oldStatus, $actorName, is_string($reason) ? $reason : null);
                }
            }
        } catch (\Throwable $e) {
            Log::warning('[SendOrderNotificationsListener] Telegram notification failed: ' . $e->getMessage());
        }
    }
}
