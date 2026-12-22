import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  FileAudio,
  FileImage,
  FileText,
  FolderPlus,
  MessageSquare,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { FileCategory, ManagedFile } from '../types';
import { formatBytes, formatDateShort } from '../lib/deviceDefaults';

interface FilesViewProps {
  files: ManagedFile[];
  selectedFileId: string | null;
  onSelectFile: (id: string | null) => void;
  onUploadFiles: (files: FileList) => void;
  onCreateTextFile: (name: string, folder: string, content: string) => void;
  onDeleteFile: (id: string) => void;
  onAskAboutFile: (file: ManagedFile) => void;
}

const FILE_FILTERS: Array<{ id: 'all' | FileCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'document', label: 'Documents' },
  { id: 'note', label: 'Notes' },
  { id: 'image', label: 'Images' },
  { id: 'audio', label: 'Audio' },
];

export const FilesView: React.FC<FilesViewProps> = ({
  files,
  selectedFileId,
  onSelectFile,
  onUploadFiles,
  onCreateTextFile,
  onDeleteFile,
  onAskAboutFile,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | FileCategory>('all');
  const [isDragging, setIsDragging] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newFolder, setNewFolder] = useState('Documents');
  const [newContent, setNewContent] = useState('');
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const selectedFile = useMemo(
    () => files.find((f) => f.id === selectedFileId) || null,
    [files, selectedFileId]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return files.filter((f) => {
      const catOk = category === 'all' || f.category === category;
      const qOk =
        !q ||
        f.name.toLowerCase().includes(q) ||
        f.folder.toLowerCase().includes(q) ||
        (f.content || '').toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [category, files, query]);

  const handleDownload = (file: ManagedFile) => {
    const link = document.createElement('a');
    if (file.dataUrl) {
      link.href = file.dataUrl;
    } else {
      const blob = new Blob([file.content || ''], { type: file.mimeType || 'text/plain' });
      link.href = URL.createObjectURL(blob);
    }
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const renderIcon = (cat: FileCategory) => {
    if (cat === 'image') return <FileImage className="h-4 w-4 text-teal-600 dark:text-teal-400" />;
    if (cat === 'audio') return <FileAudio className="h-4 w-4 text-sky-600 dark:text-sky-400" />;
    return <FileText className="h-4 w-4 text-zinc-500 dark:text-zinc-400" />;
  };

  return (
    <div
      className="h-full overflow-y-auto bg-white dark:bg-[#111214] px-5 sm:px-8 py-6"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          onUploadFiles(e.dataTransfer.files);
        }
      }}
    >
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 dark:border-zinc-800 pb-5">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              Files
            </h1>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Upload real local files or manage voice-created documents. Ask Jervise to search, open, create, or summarize any file.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={uploadInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onUploadFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#191b1f] px-3.5 py-2 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              <span>New File</span>
            </button>
            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-700 transition-colors whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Upload</span>
            </button>
          </div>
        </div>

        {/* Search & filter bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search files by name or content..."
              className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#191b1f] pl-9 pr-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-teal-500"
            />
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 p-0.5 overflow-x-auto">
            {FILE_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setCategory(f.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  category === f.id
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {isDragging && (
          <div className="rounded-xl border-2 border-dashed border-teal-500 bg-teal-500/8 px-4 py-8 text-center text-sm font-medium text-teal-700 dark:text-teal-300">
            Drop files here to add them to Jervise File Manager
          </div>
        )}

        {/* Clean dense file table */}
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 px-6 py-12 text-center">
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              No files match your filter.
            </p>
            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-xs font-medium text-white hover:bg-teal-700"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload First File
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#17181c] text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  <th className="py-2.5 px-4">Name</th>
                  <th className="py-2.5 px-4 hidden sm:table-cell">Folder</th>
                  <th className="py-2.5 px-4 text-right hidden md:table-cell">Size</th>
                  <th className="py-2.5 px-4 text-right hidden sm:table-cell">Updated</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {filtered.map((file) => (
                  <tr
                    key={file.id}
                    onClick={() => onSelectFile(file.id)}
                    className="cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {renderIcon(file.category)}
                        <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate max-w-[260px]">
                          {file.name}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-zinc-500 dark:text-zinc-400 hidden sm:table-cell">
                      {file.folder}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400 hidden md:table-cell">
                      {formatBytes(file.sizeBytes)}
                    </td>
                    <td className="py-3 px-4 text-right text-xs tabular-nums text-zinc-500 dark:text-zinc-400 hidden sm:table-cell">
                      {formatDateShort(file.updatedAt)}
                    </td>
                    <td
                      className="py-3 px-4 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onAskAboutFile(file)}
                          title="Ask Jervise about this file"
                          aria-label="Ask Jervise about this file"
                          className="p-1.5 rounded-md text-zinc-500 hover:text-teal-600 dark:hover:text-teal-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownload(file)}
                          title="Download file"
                          aria-label="Download file"
                          className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteFile(file.id)}
                          title="Delete file"
                          aria-label="Delete file"
                          className="p-1.5 rounded-md text-zinc-500 hover:text-rose-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* File Preview Modal */}
      {selectedFile && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-4"
          onClick={() => onSelectFile(null)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#181a1e] text-zinc-900 dark:text-zinc-100 p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-zinc-200 dark:border-zinc-800">
              <div className="min-w-0">
                <h3 className="text-base font-semibold truncate">{selectedFile.name}</h3>
                <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                  {selectedFile.folder} · {formatBytes(selectedFile.sizeBytes)} ·{' '}
                  {selectedFile.source === 'local-upload' ? 'Uploaded' : 'Workspace'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onSelectFile(null)}
                aria-label="Close preview"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-4">
              {selectedFile.category === 'image' && selectedFile.dataUrl ? (
                <img
                  src={selectedFile.dataUrl}
                  alt={selectedFile.name}
                  className="mx-auto max-h-[55vh] rounded-xl object-contain"
                />
              ) : selectedFile.category === 'audio' && selectedFile.dataUrl ? (
                <audio controls src={selectedFile.dataUrl} className="w-full" />
              ) : (
                <pre className="whitespace-pre-wrap break-words rounded-xl bg-zinc-50 dark:bg-zinc-900 p-4 font-mono text-xs leading-relaxed text-zinc-800 dark:text-zinc-200">
                  {selectedFile.content || 'Binary file preview not available.'}
                </pre>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => handleDownload(selectedFile)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 px-3.5 py-2 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </button>
              <button
                type="button"
                onClick={() => {
                  const f = selectedFile;
                  onSelectFile(null);
                  onAskAboutFile(f);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs font-medium text-white hover:bg-teal-700"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Ask Jervise
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create File Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setShowCreateModal(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newName.trim()) return;
              const safeName = newName.includes('.') ? newName.trim() : `${newName.trim()}.txt`;
              onCreateTextFile(safeName, newFolder.trim() || 'Documents', newContent);
              setNewName('');
              setNewContent('');
              setShowCreateModal(false);
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-3 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#181a1e] p-5 shadow-xl"
          >
            <div className="flex items-center justify-between pb-2 border-b border-zinc-200 dark:border-zinc-800">
              <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Create Text File
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="File name (e.g. meeting-notes.txt)"
              required
              className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-teal-500"
            />
            <input
              type="text"
              value={newFolder}
              onChange={(e) => setNewFolder(e.target.value)}
              placeholder="Folder (e.g. Documents)"
              className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-teal-500"
            />
            <textarea
              rows={5}
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              placeholder="Write file content..."
              className="w-full resize-none rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-teal-500"
            />
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-lg border border-zinc-200 dark:border-zinc-700 px-4 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-teal-600 px-4 py-2 text-xs font-medium text-white hover:bg-teal-700"
              >
                Create File
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
