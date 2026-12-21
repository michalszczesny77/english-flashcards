import { useRef, type ChangeEvent } from 'react';

export interface BackupBarProps {
  onImportJson: (text: string) => void;
}

export function BackupBar({ onImportJson }: BackupBarProps) {
  const fileRef = useRef<HTMLInputElement>(null);

  const importFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    if (fileRef.current) fileRef.current.value = '';
    onImportJson(text);
  };

  return (
    <div className="backup-bar">
      <label className="import-label">
        wczytaj backup JSON
        <input
          ref={fileRef}
          data-testid="input-import"
          type="file"
          accept="application/json,.json"
          onChange={importFile}
        />
      </label>
    </div>
  );
}
