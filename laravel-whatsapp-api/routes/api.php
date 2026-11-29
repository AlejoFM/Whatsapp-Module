<?php

use App\Http\Controllers\WhatsAppProxyController;
use Illuminate\Support\Facades\Route;

// Proxy transparente al servicio Node: /api/whatsapp/{path} -> {NODE}/api/whatsapp/{path}
Route::any('whatsapp/{path?}', WhatsAppProxyController::class)
    ->where('path', '.*')
    ->middleware('whatsapp.token');
