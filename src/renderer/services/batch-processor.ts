import { VideoCut, TextOverlayConfig, ExportSettings } from '../../shared/types';

export interface BatchExportTask {
  id: string;
  inputPath: string;
  outputPath: string;
  cut: VideoCut;
  textOverlayConfig?: TextOverlayConfig;
  exportSettings?: ExportSettings;
}

export class BatchProcessor {
  private tasks: BatchExportTask[] = [];
  private onProgress?: (progress: { completed: number; total: number; current?: string }) => void;

  addTasks(tasks: BatchExportTask[]): void {
    this.tasks.push(...tasks);
  }

  clearTasks(): void {
    this.tasks = [];
  }

  getTasks(): BatchExportTask[] {
    return [...this.tasks];
  }

  setProgressCallback(callback: (progress: { completed: number; total: number; current?: string }) => void): void {
    this.onProgress = callback;
  }

  async processAll(): Promise<void> {
    const total = this.tasks.length;
    let completed = 0;

    for (const task of this.tasks) {
      try {
        await this.processTask(task);
        completed++;
        
        if (this.onProgress) {
          this.onProgress({
            completed,
            total,
            current: task.id,
          });
        }
      } catch (error) {
        console.error(`Task ${task.id} failed:`, error);
        completed++;
        
        if (this.onProgress) {
          this.onProgress({
            completed,
            total,
            current: task.id,
          });
        }
      }
    }
  }

  private async processTask(task: BatchExportTask): Promise<void> {
    // メインプロセスに処理を委譲
    const electronAPI = (window as any).electronAPI;
    
    // まず動画を切り抜き
    await electronAPI.processVideo(
      task.inputPath,
      task.outputPath,
      task.cut.start,
      task.cut.end
    );

    // テキストオーバーレイがある場合は適用
    if (task.textOverlayConfig) {
      const finalOutputPath = task.outputPath.replace('.mp4', '_with_text.mp4');
      await electronAPI.processTextOverlay(task.outputPath, finalOutputPath, task.textOverlayConfig);
      // 元のファイルを削除して、テキスト付きファイルをリネーム
      const fs = require('fs');
      fs.unlinkSync(task.outputPath);
      fs.renameSync(finalOutputPath, task.outputPath);
    }
  }
}

