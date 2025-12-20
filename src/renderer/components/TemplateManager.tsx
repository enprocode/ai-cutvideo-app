import React, { useState, useEffect } from 'react';
import { Template, TextStyle, ExportSettings } from '../../shared/types';

interface TemplateManagerProps {
  onTemplateLoad: (template: Template) => void;
}

export default function TemplateManager({ onTemplateLoad }: TemplateManagerProps) {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [templateName, setTemplateName] = useState('');

  useEffect(() => {
    loadTemplates();
  }, []);

  const loadTemplates = () => {
    const saved = localStorage.getItem('templates');
    if (saved) {
      setTemplates(JSON.parse(saved));
    }
  };

  const saveTemplate = (textStyle: TextStyle, exportSettings: ExportSettings) => {
    if (!templateName.trim()) {
      alert('テンプレート名を入力してください');
      return;
    }

    const template: Template = {
      id: `template_${Date.now()}`,
      name: templateName,
      textStyle,
      exportSettings,
      createdAt: Date.now(),
    };

    const updated = [...templates, template];
    setTemplates(updated);
    localStorage.setItem('templates', JSON.stringify(updated));
    setTemplateName('');
  };

  const deleteTemplate = (id: string) => {
    const updated = templates.filter(t => t.id !== id);
    setTemplates(updated);
    localStorage.setItem('templates', JSON.stringify(updated));
  };

  return (
    <div className="template-manager">
      <h3>テンプレート管理</h3>
      
      <div className="template-list">
        {templates.map((template) => (
          <div key={template.id} className="template-item">
            <span>{template.name}</span>
            <div>
              <button onClick={() => onTemplateLoad(template)} className="btn-small">
                読み込み
              </button>
              <button onClick={() => deleteTemplate(template.id)} className="btn-small btn-danger">
                削除
              </button>
            </div>
          </div>
        ))}
      </div>
      
      <div className="template-save">
        <input
          type="text"
          value={templateName}
          onChange={(e) => setTemplateName(e.target.value)}
          placeholder="テンプレート名"
        />
      </div>
    </div>
  );
}

