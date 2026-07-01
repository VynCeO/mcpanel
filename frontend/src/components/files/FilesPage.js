import React, { useEffect, useState, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ArrowLeft, FolderOpen, File, ChevronRight, Upload,
  Edit3, Trash2, Save, X, Home, RefreshCw, FolderUp
} from 'lucide-react';
import { getServer, listFiles, readFile, writeFile, uploadFile, deleteFile } from '../../utils/api';

const getFileIcon = (type, name) => {
  if (type === 'directory') return <FolderOpen size={15} className="text-yellow-400" />;
  if (name.endsWith('.jar')) return <File size={15} className="text-red-400" />;
  if (name.endsWith('.properties') || name.endsWith('.yml') || name.endsWith('.yaml') || name.endsWith('.json'))
    return <File size={15} className="text-blue-400" />;
  if (name.endsWith('.log')) return <File size={15} className="text-gray-400" />;
  return <File size={15} className="text-gray-500" />;
};

const formatSize = (bytes) => {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

export default function FilesPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [server, setServer] = useState(null);
  const [files, setFiles] = useState([]);
  const [currentPath, setCurrentPath] = useState('');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null); // { path, content }
  const [editContent, setEditContent] = useState('');
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    getServer(id).then(res => {
      setServer(res.data);
      setCurrentPath(res.data.minecraft_dir || '/opt/minecraft');
    }).catch(() => toast.error('Server tidak ditemukan'));
  }, [id]);

  useEffect(() => {
    if (currentPath) loadFiles(currentPath);
  }, [currentPath]);

  const loadFiles = async (path) => {
    setLoading(true);
    try {
      const res = await listFiles(id, path);
      setFiles(res.data.files || []);
    } catch (err) {
      toast.error('Gagal memuat file: ' + (err.response?.data?.error || err.message));
    } finally {
      setLoading(false);
    }
  };

  const handleOpen = (file) => {
    const fullPath = `${currentPath}/${file.name}`.replace('//', '/');
    if (file.type === 'directory') {
      setCurrentPath(fullPath);
    } else {
      // Buka file teks untuk edit
      const editable = ['.properties', '.yml', '.yaml', '.json', '.txt', '.log', '.conf', '.cfg', '.xml', '.sh'];
      if (editable.some(ext => file.name.endsWith(ext))) {
        readFile(id, fullPath).then(res => {
          setEditing({ path: fullPath, name: file.name });
          setEditContent(res.data.content);
        }).catch(err => toast.error('Gagal membuka file'));
      } else {
        toast('File biner tidak bisa diedit langsung', { icon: 'ℹ️' });
      }
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await writeFile(id, editing.path, editContent);
      toast.success('File disimpan!');
      setEditing(null);
    } catch (err) {
      toast.error('Gagal menyimpan: ' + (err.response?.data?.error || err.message));
    } finally {
      setSaving(false);
    }
  };

  const handleUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const remotePath = `${currentPath}/${file.name}`.replace('//', '/');
    try {
      await uploadFile(id, file, remotePath);
      toast.success(`${file.name} berhasil diupload`);
      loadFiles(currentPath);
    } catch (err) {
      toast.error('Upload gagal: ' + (err.response?.data?.error || err.message));
    }
    e.target.value = '';
  };

  const handleDelete = async (file) => {
    const fullPath = `${currentPath}/${file.name}`.replace('//', '/');
    if (!window.confirm(`Hapus "${file.name}"?`)) return;
    try {
      await deleteFile(id, fullPath);
      toast.success('Dihapus');
      loadFiles(currentPath);
    } catch (err) {
      toast.error('Gagal menghapus');
    }
  };

  const goUp = () => {
    const parts = currentPath.split('/').filter(Boolean);
    if (parts.length <= 1) return;
    parts.pop();
    setCurrentPath('/' + parts.join('/'));
  };

  const breadcrumbs = currentPath.split('/').filter(Boolean);

  // Editor mode
  if (editing) {
    return (
      <div className="flex flex-col h-full bg-gray-950">
        <div className="flex items-center gap-3 px-5 py-3.5 border-b border-gray-800 bg-gray-900 flex-shrink-0">
          <button onClick={() => setEditing(null)} className="text-gray-500 hover:text-gray-300">
            <X size={18} />
          </button>
          <Edit3 size={16} className="text-blue-400" />
          <span className="text-sm font-medium text-white flex-1 truncate">{editing.path}</span>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-1.5 text-sm bg-blue-500/20 text-blue-400 hover:bg-blue-500/30 px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50"
          >
            <Save size={14} /> {saving ? 'Menyimpan...' : 'Simpan'}
          </button>
        </div>
        <textarea
          value={editContent}
          onChange={e => setEditContent(e.target.value)}
          className="flex-1 bg-gray-950 text-gray-300 font-mono text-xs p-4 focus:outline-none resize-none"
          spellCheck={false}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center gap-3 px-5 py-3.5 border-b border-gray-800 bg-gray-900 flex-shrink-0">
        <button onClick={() => navigate('/servers')} className="text-gray-500 hover:text-gray-300">
          <ArrowLeft size={18} />
        </button>
        <FolderOpen size={18} className="text-yellow-400" />
        <span className="text-sm font-semibold text-white">{server?.name}</span>
        <span className="text-gray-600 text-sm">/ File Manager</span>
        <div className="ml-auto flex items-center gap-2">
          <button onClick={() => loadFiles(currentPath)} className="text-gray-500 hover:text-gray-300 p-1.5 rounded-lg hover:bg-gray-800 transition-colors">
            <RefreshCw size={15} />
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 text-xs bg-blue-500/20 text-blue-400 hover:bg-blue-500/30 px-3 py-1.5 rounded-lg transition-colors"
          >
            <Upload size={13} /> Upload
          </button>
          <input ref={fileInputRef} type="file" className="hidden" onChange={handleUpload} />
        </div>
      </div>

      {/* Breadcrumb */}
      <div className="flex items-center gap-1 px-5 py-2 bg-gray-900/50 border-b border-gray-800 flex-shrink-0 overflow-x-auto">
        <button onClick={() => setCurrentPath(server?.minecraft_dir || '/opt/minecraft')} className="text-gray-500 hover:text-gray-300 flex-shrink-0">
          <Home size={13} />
        </button>
        {breadcrumbs.map((part, i) => (
          <React.Fragment key={i}>
            <ChevronRight size={12} className="text-gray-700 flex-shrink-0" />
            <button
              onClick={() => setCurrentPath('/' + breadcrumbs.slice(0, i + 1).join('/'))}
              className="text-xs text-gray-400 hover:text-gray-200 flex-shrink-0 transition-colors"
            >
              {part}
            </button>
          </React.Fragment>
        ))}
      </div>

      {/* File list */}
      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <p className="p-5 text-gray-600 animate-pulse text-sm">Memuat...</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-gray-600 border-b border-gray-800">
                <th className="text-left px-5 py-2 font-medium">Nama</th>
                <th className="text-right px-5 py-2 font-medium hidden sm:table-cell">Ukuran</th>
                <th className="text-right px-5 py-2 font-medium hidden md:table-cell">Tanggal</th>
                <th className="px-5 py-2"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800/50">
              {currentPath !== (server?.minecraft_dir || '/opt/minecraft') && (
                <tr className="hover:bg-gray-800/30 cursor-pointer transition-colors" onClick={goUp}>
                  <td className="px-5 py-2.5 flex items-center gap-2.5">
                    <FolderUp size={15} className="text-gray-600" />
                    <span className="text-gray-500 text-xs">..</span>
                  </td>
                  <td /><td /><td />
                </tr>
              )}
              {files.map((file, i) => (
                <tr key={i} className="hover:bg-gray-800/30 transition-colors group">
                  <td className="px-5 py-2.5 cursor-pointer" onClick={() => handleOpen(file)}>
                    <div className="flex items-center gap-2.5">
                      {getFileIcon(file.type, file.name)}
                      <span className={`text-sm ${file.type === 'directory' ? 'text-white font-medium' : 'text-gray-300'}`}>
                        {file.name}
                      </span>
                    </div>
                  </td>
                  <td className="px-5 py-2.5 text-right text-xs text-gray-600 hidden sm:table-cell">
                    {file.type === 'directory' ? '—' : formatSize(file.size)}
                  </td>
                  <td className="px-5 py-2.5 text-right text-xs text-gray-600 hidden md:table-cell">
                    {file.date}
                  </td>
                  <td className="px-5 py-2.5 text-right">
                    <button
                      onClick={(e) => { e.stopPropagation(); handleDelete(file); }}
                      className="opacity-0 group-hover:opacity-100 text-gray-600 hover:text-red-400 transition-all p-1"
                    >
                      <Trash2 size={13} />
                    </button>
                  </td>
                </tr>
              ))}
              {files.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-5 py-8 text-center text-gray-700 text-sm">
                    Folder kosong
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
