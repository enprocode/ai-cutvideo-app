import { EventEmitter } from 'events';
import { callPythonAPI, isServerReady } from '@/main/python-server';
import log from 'electron-log';

export interface BatchExportTask {
  id: string;
  inputPath: string;
  outputPath: string;
  startTime: number;
  endTime: number;
  textOverlayConfig?: any;
}

export class BatchExportManager extends EventEmitter {
  private queue: BatchExportTask[] = [];
  private currentTask: BatchExportTask | null = null;
  private isProcessing: boolean = false;
  private completed: number = 0;
  private failed: number = 0;

  addTasks(tasks: BatchExportTask[]): void {
    this.queue.push(...tasks);
    this.emit('queue-updated', this.queue.length);
  }

  async start(): Promise<void> {
    if (this.isProcessing) {
      return;
    }

    this.isProcessing = true;
    this.completed = 0;
    this.failed = 0;

    while (this.queue.length > 0 && this.isProcessing) {
      this.currentTask = this.queue.shift()!;
      
      try {
        await this.processTask(this.currentTask);
        this.completed++;
        
        this.emit('progress', {
          completed: this.completed,
          failed: this.failed,
          total: this.completed + this.failed + this.queue.length,
          current: this.currentTask.id,
        });
      } catch (error) {
        this.failed++;
        this.emit('error', {
          task: this.currentTask,
          error: error instanceof Error ? error.message : String(error),
        });
      }
      
      this.currentTask = null;
    }

    this.isProcessing = false;
    
    if (this.queue.length === 0) {
      this.emit('complete', {
        completed: this.completed,
        failed: this.failed,
        total: this.completed + this.failed,
      });
    }
  }

  stop(): void {
    this.isProcessing = false;
    this.currentTask = null;
  }

  private async processTask(task: BatchExportTask): Promise<void> {
    if (!isServerReady()) {
      throw new Error('Pythonサーバーが起動していません。アプリを再起動してください。');
    }

    // まず動画を切り抜き（Pythonバックエンド）
    let processedPath: string;
    try {
      const result = await callPythonAPI('/api/video/process', 'POST', {
        input_path: task.inputPath,
        output_path: task.outputPath,
        start_time: task.startTime,
        end_time: task.endTime
      });
      processedPath = result.path;
      log.info(`バッチ処理: 動画切り抜き完了 - ${processedPath}`);
    } catch (error: any) {
      log.error(`バッチ処理: 動画切り抜きエラー - ${error.message}`);
      throw error;
    }

    // テキストオーバーレイがある場合は適用（Pythonバックエンド）
    if (task.textOverlayConfig) {
      try {
        const result = await callPythonAPI('/api/video/text-overlay', 'POST', {
          input_path: processedPath,
          output_path: task.outputPath,
          text: task.textOverlayConfig.text,
          start_time: task.textOverlayConfig.startTime,
          end_time: task.textOverlayConfig.endTime,
          font_size: task.textOverlayConfig.fontSize || 24,
          font_color: task.textOverlayConfig.fontColor || 'white',
          position: task.textOverlayConfig.position || 'bottom'
        });
        // テキストオーバーレイが適用されたファイルが最終出力
        const fs = require('fs');
        if (fs.existsSync(processedPath) && processedPath !== result.path) {
          fs.unlinkSync(processedPath);
        }
        log.info(`バッチ処理: テキストオーバーレイ完了 - ${result.path}`);
      } catch (error: any) {
        log.error(`バッチ処理: テキストオーバーレイエラー - ${error.message}`);
        throw error;
      }
    }
  }

  getStatus() {
    return {
      isProcessing: this.isProcessing,
      queueLength: this.queue.length,
      completed: this.completed,
      failed: this.failed,
      currentTask: this.currentTask,
    };
  }
}

