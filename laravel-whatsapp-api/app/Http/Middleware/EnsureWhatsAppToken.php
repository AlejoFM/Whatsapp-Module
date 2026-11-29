<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureWhatsAppToken
{
    public function handle(Request $request, Closure $next): Response
    {
        $token = (string) config('services.whatsapp.token');

        // Sin token configurado (dev local) no se exige auth.
        if ($token !== '' && ! hash_equals($token, (string) $request->bearerToken())) {
            return response()->json(['success' => false, 'message' => 'No autorizado'], 401);
        }

        return $next($request);
    }
}
