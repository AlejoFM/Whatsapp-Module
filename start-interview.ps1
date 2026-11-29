# Arranque minimo para entrevista: Node (WhatsApp) -> Laravel -> Vue.
# Orden importa: Laravel proxea a Node. No exige RabbitMQ.

$root = $PSScriptRoot

# Liberar puertos si quedaron colgados
foreach ($port in 3000, 8000, 8080) {
  Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | ForEach-Object {
    Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue
  }
}
Start-Sleep -Seconds 1

Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\node-whatsapp-service'; npm run dev"
Start-Sleep -Seconds 2
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\laravel-whatsapp-api'; php artisan serve --host=127.0.0.1 --port=8000"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\vue-whatsapp-frontend'; npm run serve"

Write-Host "Levantando (espera ~30s a que Vue compile):"
Write-Host "  Vue:     http://localhost:8080"
Write-Host "  Laravel: http://127.0.0.1:8000"
Write-Host "  Node:    http://localhost:3000/health"
Write-Host ""
Write-Host "No uses start-whatsapp-system-local.bat (pide RabbitMQ)."
