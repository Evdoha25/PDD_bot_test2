/**
 * PDD Practice Bot - Cluster Manager
 * Implements Node.js clustering for better performance
 */

const cluster = require('cluster');
const os = require('os');

// Configuration
const NUM_WORKERS = Math.min(os.cpus().length, 4); // Max 4 workers
const RESTART_DELAY = 1000; // 1 second delay before restarting crashed worker
const MAX_RESTARTS = 10; // Maximum restarts within window
const RESTART_WINDOW = 60000; // 1 minute window for restart counting

class ClusterManager {
  constructor() {
    this.restartCounts = new Map();
    this.isShuttingDown = false;
  }

  /**
   * Start the cluster
   */
  start() {
    if (cluster.isMaster || cluster.isPrimary) {
      this.runMaster();
    } else {
      this.runWorker();
    }
  }

  /**
   * Run master process
   */
  runMaster() {
    console.log(`[Master ${process.pid}] Starting PDD Practice Bot Cluster`);
    console.log(`[Master] CPU cores available: ${os.cpus().length}`);
    console.log(`[Master] Workers to spawn: ${NUM_WORKERS}`);

    // Fork workers
    for (let i = 0; i < NUM_WORKERS; i++) {
      this.forkWorker();
    }

    // Handle worker exit
    cluster.on('exit', (worker, code, signal) => {
      if (this.isShuttingDown) {
        console.log(`[Master] Worker ${worker.process.pid} exited during shutdown`);
        return;
      }

      console.log(`[Master] Worker ${worker.process.pid} died (code: ${code}, signal: ${signal})`);
      
      // Check restart limits
      if (this.canRestart(worker.id)) {
        console.log(`[Master] Restarting worker in ${RESTART_DELAY}ms...`);
        setTimeout(() => {
          if (!this.isShuttingDown) {
            this.forkWorker();
          }
        }, RESTART_DELAY);
      } else {
        console.error(`[Master] Worker restart limit exceeded. Not restarting.`);
      }
    });

    // Handle worker online
    cluster.on('online', (worker) => {
      console.log(`[Master] Worker ${worker.process.pid} is online`);
    });

    // Handle messages from workers
    cluster.on('message', (worker, message) => {
      if (message.type === 'stats') {
        console.log(`[Master] Stats from worker ${worker.process.pid}:`, message.data);
      }
    });

    // Graceful shutdown
    this.setupGracefulShutdown();

    // Memory monitoring
    this.startMemoryMonitoring();

    console.log('[Master] Cluster started successfully');
  }

  /**
   * Fork a new worker
   */
  forkWorker() {
    const worker = cluster.fork();
    
    // Initialize restart count tracking
    const workerId = worker.id;
    if (!this.restartCounts.has(workerId)) {
      this.restartCounts.set(workerId, { count: 0, firstRestart: Date.now() });
    }

    return worker;
  }

  /**
   * Check if we can restart a worker
   * @param {number} workerId - Worker ID
   * @returns {boolean}
   */
  canRestart(workerId) {
    const data = this.restartCounts.get(workerId) || { count: 0, firstRestart: Date.now() };
    const now = Date.now();

    // Reset counter if outside window
    if (now - data.firstRestart > RESTART_WINDOW) {
      data.count = 0;
      data.firstRestart = now;
    }

    data.count++;
    this.restartCounts.set(workerId, data);

    return data.count <= MAX_RESTARTS;
  }

  /**
   * Run worker process
   */
  runWorker() {
    console.log(`[Worker ${process.pid}] Starting...`);
    
    // Load and run the bot
    require('./bot.js');

    // Report stats to master periodically
    setInterval(() => {
      const memUsage = process.memoryUsage();
      process.send({
        type: 'stats',
        data: {
          pid: process.pid,
          memory: {
            heapUsed: Math.round(memUsage.heapUsed / 1024 / 1024) + ' MB',
            heapTotal: Math.round(memUsage.heapTotal / 1024 / 1024) + ' MB',
            rss: Math.round(memUsage.rss / 1024 / 1024) + ' MB'
          },
          uptime: Math.round(process.uptime()) + 's'
        }
      });
    }, 60000); // Every minute
  }

  /**
   * Set up graceful shutdown
   */
  setupGracefulShutdown() {
    const shutdown = (signal) => {
      if (this.isShuttingDown) return;
      this.isShuttingDown = true;

      console.log(`\n[Master] Received ${signal}, shutting down...`);

      // Give workers time to finish
      const timeout = setTimeout(() => {
        console.log('[Master] Forcing shutdown after timeout');
        process.exit(1);
      }, 10000);

      // Disconnect all workers
      const workers = Object.values(cluster.workers);
      let disconnected = 0;

      workers.forEach((worker) => {
        worker.disconnect();
        worker.on('disconnect', () => {
          disconnected++;
          if (disconnected === workers.length) {
            clearTimeout(timeout);
            console.log('[Master] All workers disconnected, exiting');
            process.exit(0);
          }
        });
      });

      // If no workers, exit immediately
      if (workers.length === 0) {
        clearTimeout(timeout);
        process.exit(0);
      }
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  }

  /**
   * Start memory monitoring
   */
  startMemoryMonitoring() {
    const MEMORY_THRESHOLD = 0.8; // 80% of available memory

    setInterval(() => {
      const totalMemory = os.totalmem();
      const freeMemory = os.freemem();
      const usedPercent = (1 - freeMemory / totalMemory);

      if (usedPercent > MEMORY_THRESHOLD) {
        console.warn(`[Master] Warning: Memory usage at ${(usedPercent * 100).toFixed(1)}%`);
        
        // Trigger garbage collection hint in workers
        Object.values(cluster.workers).forEach((worker) => {
          worker.send({ type: 'gc_hint' });
        });
      }

      // Log memory stats every 5 minutes
      if (Date.now() % (5 * 60 * 1000) < 60000) {
        console.log(`[Master] System memory: ${(usedPercent * 100).toFixed(1)}% used, ${Math.round(freeMemory / 1024 / 1024)} MB free`);
      }
    }, 60000); // Check every minute
  }
}

// Start the cluster
const manager = new ClusterManager();
manager.start();
