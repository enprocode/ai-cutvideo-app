import React, { useState, useEffect } from 'react';
import { logger } from '@/renderer/utils/logger';

interface ProjectManagerProps {
  onProjectChange: (projectPath: string | null, projectInfo: any) => void;
}

export default function ProjectManager({ onProjectChange }: ProjectManagerProps) {
  const [currentProject, setCurrentProject] = useState<{ path: string; info: any } | null>(null);
  const [projectName, setProjectName] = useState('');
  const [showCreateDialog, setShowCreateDialog] = useState(false);

  useEffect(() => {
    // 保存されたプロジェクトパスを読み込む
    const savedProjectPath = localStorage.getItem('current_project_path');
    if (savedProjectPath) {
      loadProject(savedProjectPath);
    }
  }, []);

  const loadProject = async (projectPath: string) => {
    try {
      const result = await (window as any).electronAPI.getProjectFolders(projectPath);
      if (result.success) {
        // project.jsonを読み込む
        const projectInfoPath = projectPath.replace(/\\/g, '/').split('/').slice(0, -1).join('/') + '/' + projectPath.split(/[/\\]/).pop() + '/project.json';
        // 簡易的にproject.jsonから情報を取得
        const projectInfo = {
          name: projectPath.split(/[/\\]/).pop() || 'プロジェクト',
          path: projectPath
        };
        setCurrentProject({ path: projectPath, info: projectInfo });
        localStorage.setItem('current_project_path', projectPath);
        onProjectChange(projectPath, projectInfo);
        logger.info('[ProjectManager] プロジェクトを読み込みました:', projectPath);
      }
    } catch (error: any) {
      logger.error('[ProjectManager] プロジェクト読み込みエラー:', error);
    }
  };

  const handleCreateProject = async () => {
    if (!projectName.trim()) {
      alert('プロジェクト名を入力してください');
      return;
    }

    try {
      const result = await (window as any).electronAPI.createProject(projectName.trim());
      if (result.success && result.projectPath) {
        setCurrentProject({ path: result.projectPath, info: result.projectInfo });
        localStorage.setItem('current_project_path', result.projectPath);
        onProjectChange(result.projectPath, result.projectInfo);
        setShowCreateDialog(false);
        setProjectName('');
        alert(`プロジェクト「${projectName}」を作成しました`);
        logger.info('[ProjectManager] プロジェクトを作成しました:', result.projectPath);
      } else {
        alert(`プロジェクト作成に失敗しました: ${result.message}`);
        logger.error('[ProjectManager] プロジェクト作成エラー:', result.message);
      }
    } catch (error: any) {
      alert(`プロジェクト作成に失敗しました: ${error.message}`);
      logger.error('[ProjectManager] プロジェクト作成エラー:', error);
    }
  };

  const handleSelectProject = async () => {
    try {
      const result = await (window as any).electronAPI.selectProject();
      if (result.success && result.projectPath) {
        setCurrentProject({ path: result.projectPath, info: result.projectInfo });
        localStorage.setItem('current_project_path', result.projectPath);
        onProjectChange(result.projectPath, result.projectInfo);
        alert(`プロジェクト「${result.projectInfo?.name || result.projectPath}」を選択しました`);
        logger.info('[ProjectManager] プロジェクトを選択しました:', result.projectPath);
      } else if (!result.success && result.message && !result.message.includes('キャンセル')) {
        alert(`プロジェクト選択に失敗しました: ${result.message}`);
        logger.error('[ProjectManager] プロジェクト選択エラー:', result.message);
      }
    } catch (error: any) {
      alert(`プロジェクト選択に失敗しました: ${error.message}`);
      logger.error('[ProjectManager] プロジェクト選択エラー:', error);
    }
  };

  const handleCloseProject = () => {
    setCurrentProject(null);
    localStorage.removeItem('current_project_path');
    onProjectChange(null, null);
    logger.info('[ProjectManager] プロジェクトを閉じました');
  };

  return (
    <div className="project-manager">
      {currentProject ? (
        <div className="project-info">
          <div className="project-name">
            <span className="project-label">プロジェクト:</span>
            <span className="project-value">{currentProject.info?.name || currentProject.path.split(/[/\\]/).pop()}</span>
          </div>
          <div className="project-actions">
            <button onClick={handleSelectProject} className="btn-small btn-secondary">
              変更
            </button>
            <button onClick={handleCloseProject} className="btn-small btn-danger">
              閉じる
            </button>
          </div>
        </div>
      ) : (
        <div className="project-selector">
          <button onClick={() => setShowCreateDialog(true)} className="btn-primary">
            新規プロジェクト
          </button>
          <button onClick={handleSelectProject} className="btn-secondary">
            プロジェクトを開く
          </button>
        </div>
      )}

      {showCreateDialog && (
        <div className="project-create-dialog">
          <div className="dialog-content">
            <h3>新規プロジェクト</h3>
            <input
              type="text"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="プロジェクト名を入力"
              className="project-name-input"
              onKeyPress={(e) => {
                if (e.key === 'Enter') {
                  handleCreateProject();
                }
              }}
            />
            <div className="dialog-actions">
              <button onClick={handleCreateProject} className="btn-primary" disabled={!projectName.trim()}>
                作成
              </button>
              <button onClick={() => {
                setShowCreateDialog(false);
                setProjectName('');
              }} className="btn-secondary">
                キャンセル
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

