<?php

namespace App\Http\Controllers;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Http;

class WhatsAppProxyController extends Controller
{
    public function __invoke(Request $request, string $path = ''): Response|JsonResponse
    {
        $url = rtrim(config('services.whatsapp.url'), '/').'/api/whatsapp/'.$path;

        $options = ['query' => $request->query()];
        if (! in_array($request->method(), ['GET', 'HEAD'], true)) {
            $options['json'] = $request->json()->all() ?: new \stdClass;
        }

        try {
            $response = Http::timeout(60)->acceptJson()->send($request->method(), $url, $options);
        } catch (ConnectionException) {
            return response()->json(['success' => false, 'message' => 'El servicio de WhatsApp no responde'], 502);
        }

        // Body y status tal cual vienen de Node (contrato agnostico).
        return response($response->body(), $response->status())
            ->header('Content-Type', $response->header('Content-Type') ?: 'application/json');
    }
}
