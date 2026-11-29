import { createCentralServer } from './infrastructure/runtime/server.node';
import { defaultCentralConfig, getConfig } from './config/env';
import { kioskHubService } from './infrastructure/realtime/kioskHub.service';
import { idempotencyService } from './infrastructure/cache/idempotency.service';
import { centralEscrowService } from './app/services/centralEscrow.service';
import app from './index';

export { createCentralServer, app };

// If executed directly via CLI or tsx
if (typeof require !== 'undefined' && require.main === module) {
  const config = getConfig();
  const { server } = createCentralServer();

  server.listen(config.PORT, '0.0.0.0', () => {
    console.log(`====================================================`);
    console.log(`  PRINTING ECOSYSTEM CENTRAL CONTROL PLANE`);
    console.log(`  Port:             ${config.PORT}`);
    console.log(`  Local URL:        http://127.0.0.1:${config.PORT}`);
    console.log(`  API Base:         http://127.0.0.1:${config.PORT}/api/v1`);
    console.log(`  Mock Gateway:     ${config.MOCK_GATEWAY_URL}`);
    console.log(`  WebSocket Stream: ws://127.0.0.1:${config.PORT}/api/v1/kiosks/stream`);
    console.log(`  Legacy Stream:    ws://127.0.0.1:${config.PORT}/v1/kiosks/stream`);
    console.log(`  Idempotency:      ${config.REDIS_ENABLED ? 'Redis' : 'In-Memory TTL'}`);
    console.log(`  Commission Cap:   ${config.COMMISSION_PERCENT * 100}% (max ₹${config.COMMISSION_MAX_CAP_PAISE / 100})`);
    console.log(`====================================================`);
  });

  const gracefulShutdown = () => {
    console.log('Shutting down Central Control Plane...');
    kioskHubService.stopHeartbeat();
    centralEscrowService.clearAll();
    idempotencyService.close();
    server.close(() => {
      console.log('Central Control Plane stopped.');
      process.exit(0);
    });
  };

  process.on('SIGINT', gracefulShutdown);
  process.on('SIGTERM', gracefulShutdown);
}
