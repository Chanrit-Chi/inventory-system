<?php

namespace Tests\Feature;

use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class BackupDownloadTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
    }

    public function test_unauthenticated_cannot_download_backup(): void
    {
        $this->getJson('/api/v1/admin/backups/download')->assertStatus(401);
    }

    public function test_seller_cannot_download_backup(): void
    {
        $seller = User::where('role', 'SELLER')->first();
        Sanctum::actingAs($seller);

        $this->getJson('/api/v1/admin/backups/download')->assertStatus(403);
    }

    public function test_invalid_backup_format_returns_422(): void
    {
        $admin = User::where('role', 'SUPER_ADMIN')->first();
        Sanctum::actingAs($admin);

        $this->getJson('/api/v1/admin/backups/download?format=xml')->assertStatus(422);
    }

    public function test_admin_can_download_gzipped_json_backup_and_audit_log_is_recorded(): void
    {
        $admin = User::where('role', 'ADMIN')->first() ?? User::where('role', 'SUPER_ADMIN')->first();
        Sanctum::actingAs($admin);

        $res = $this->get('/api/v1/admin/backups/download?format=json');
        $res->assertStatus(200);
        $this->assertSame('application/gzip', $res->headers->get('Content-Type'));
        $this->assertStringContainsString('.json.gz', (string) $res->headers->get('Content-Disposition'));
        $this->assertSame('json', $res->headers->get('X-Backup-Format'));

        // BinaryFileResponse serves from a temp file; capture streamed content
        $binary = $res->getFile() ? file_get_contents($res->getFile()->getPathname()) : $res->getContent();
        $jsonText = gzdecode($binary);
        $this->assertNotFalse($jsonText);

        $payload = json_decode($jsonText, true);
        $this->assertIsArray($payload);
        $this->assertArrayHasKey('meta', $payload);
        $this->assertArrayHasKey('tables', $payload);
        $this->assertArrayHasKey('users', $payload['tables']);
        $this->assertNotEmpty($payload['tables']['users']);

        $this->assertTrue(
            AuditLog::where('action', 'BACKUP_DOWNLOADED')->exists(),
            'Expected BACKUP_DOWNLOADED audit log entry.'
        );
    }
}
