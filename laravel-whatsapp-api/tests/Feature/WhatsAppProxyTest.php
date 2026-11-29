<?php

namespace Tests\Feature;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class WhatsAppProxyTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['services.whatsapp.url' => 'http://node.test', 'services.whatsapp.token' => null]);
    }

    public function test_get_is_forwarded_with_query_and_returns_upstream_body_and_status(): void
    {
        Http::fake(['node.test/*' => Http::response(['success' => true, 'data' => ['s1']], 206)]);

        $this->getJson('/api/whatsapp/sessions?limit=5')
            ->assertStatus(206)
            ->assertExactJson(['success' => true, 'data' => ['s1']]);

        Http::assertSent(fn (Request $r) => $r->method() === 'GET'
            && $r->url() === 'http://node.test/api/whatsapp/sessions?limit=5');
    }

    public function test_post_json_body_is_forwarded(): void
    {
        Http::fake(['node.test/*' => Http::response(['success' => false, 'message' => 'bad'], 422)]);

        $this->postJson('/api/whatsapp/sessions/abc/messages', ['to' => '549', 'message' => 'hola'])
            ->assertStatus(422)
            ->assertExactJson(['success' => false, 'message' => 'bad']);

        Http::assertSent(fn (Request $r) => $r->method() === 'POST'
            && $r->url() === 'http://node.test/api/whatsapp/sessions/abc/messages'
            && $r->data() === ['to' => '549', 'message' => 'hola']);
    }

    public function test_token_is_required_when_configured(): void
    {
        config(['services.whatsapp.token' => 'secreto']);
        Http::fake(['node.test/*' => Http::response(['ok' => true])]);

        $this->getJson('/api/whatsapp/sessions')->assertStatus(401);
        $this->getJson('/api/whatsapp/sessions', ['Authorization' => 'Bearer otro'])->assertStatus(401);
        Http::assertNothingSent();

        $this->getJson('/api/whatsapp/sessions', ['Authorization' => 'Bearer secreto'])
            ->assertOk()
            ->assertExactJson(['ok' => true]);
        Http::assertSentCount(1);
    }

    public function test_unreachable_node_returns_502(): void
    {
        Http::fake(fn () => throw new ConnectionException('refused'));

        $this->getJson('/api/whatsapp/sessions')
            ->assertStatus(502)
            ->assertExactJson(['success' => false, 'message' => 'El servicio de WhatsApp no responde']);
    }
}
