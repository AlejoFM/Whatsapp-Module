# Arranque local: Node (WhatsApp, 3000) -> Laravel (gateway, 8000) -> Vue (8080).
# Laravel proxea a Node y Vite proxea /api y /socket.io, así que el orden importa poco, pero Node va primero.

$root = $PSScriptRoot

# Liberar puertos si quedaron colgados
foreach ($port in 3000, 8000, 8080) {
  Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | ForEach-Object {
    Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue
  }
}
Start-Sleep -Seconds 1

Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\node-whatsapp-service'; npm run dev"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\laravel-whatsapp-api'; php artisan serve --host=127.0.0.1 --port=8000"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\vue-whatsapp-frontend'; npm run dev"

Write-Host "Levantando:"
Write-Host "  App:     http://localhost:8080"
Write-Host "  Gateway: http://127.0.0.1:8000/api/whatsapp/sessions"
Write-Host "  Node:    http://127.0.0.1:3000/health"
