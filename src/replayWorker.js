import { parentPort, workerData } from 'node:worker_threads';
import { replayLanguage } from './replayCore.js';

const result = {};
for (const task of workerData.tasks) {
  result[task.code] = replayLanguage(task);
}
parentPort.postMessage(result);
