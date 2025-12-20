import { EventEmitter } from 'events';
import { processVideo } from '@/main/video-processor';
import { processTextOverlay } from '@/main/text-overlay-processor';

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
    // まず動画を切り抜き
    let processedPath = await processVideo(
      task.inputPath,
      task.outputPath,
      task.startTime,
      task.endTime
    );

    // テキストオーバーレイがある場合は適用
    if (task.textOverlayConfig) {
      const finalOutputPath = task.outputPath.replace('.mp4', '_with_text.mp4');
      await processTextOverlay(processedPath, finalOutputPath, task.textOverlayConfig);
      // 元のファイルを削除して、テキスト付きファイルをリネーム
      const fs = require('fs');
      fs.unlinkSync(processedPath);
      fs.renameSync(finalOutputPath, task.outputPath);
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

