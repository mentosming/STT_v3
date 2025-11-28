import React, { useState, useRef, useEffect, useCallback } from 'react';
import { UserTier, UserProfile, TranscriptLine, AppConfig, UploadedFile, License } from './types';
import { authService } from './services/authService';
import { geminiService } from './services/geminiService';
import { validateFile, extractAudio, getGeminiMimeType, splitAudioFile, formatTimestamp, blobToBase64 } from './utils/audioUtils';
import { auth } from './services/firebaseConfig';
import { onAuthStateChanged } from 'firebase/auth';

// --- Icons ---
const Icon = ({ name, className = "" }: { name: string; className?: string }) => (
  <i className={`fa-solid fa-${name} ${className}`}></i>
);

// --- Sub-Components (Defined inline for single-file requirement simplicity, logically separated) ---

// 1. HEADER
const Header = ({ 
  user, 
  onLogin, 
  onLogout, 
  toggleAdmin, 
  toggleTools, 
  openInfo,
  onUpgrade // Added prop
}: { 
  user: UserProfile | null; 
  onLogin: () => void; 
  onLogout: () => void;
  toggleAdmin: () => void;
  toggleTools: () => void;
  openInfo: () => void;
  onUpgrade: () => void;
}) => (
  <header className="bg-white border-b border-slate-200 h-16 flex items-center justify-between px-6 sticky top-0 z-50 shadow-sm">
    <div className="flex items-center gap-4">
      <div className="flex items-center gap-2 text-indigo-600">
        <Icon name="wave-square" className="text-2xl" />
        <h1 className="text-xl font-bold tracking-tight text-slate-900">CantoScribe <span className="text-indigo-600">AI</span></h1>
      </div>
      <button onClick={openInfo} className="text-slate-400 hover:text-indigo-500 transition-colors">
        <Icon name="circle-info" />
      </button>
    </div>

    <div className="flex items-center gap-4">
      <button onClick={toggleTools} className="text-sm font-medium text-slate-600 hover:text-indigo-600 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200">
        <Icon name="toolbox" className="mr-2" />
        工具箱
      </button>

      {user ? (
        <div className="flex items-center gap-3">
          {user.tier === UserTier.ADMIN && (
            <button onClick={toggleAdmin} className="text-sm bg-slate-800 text-white px-3 py-1.5 rounded-lg hover:bg-slate-700">
              <Icon name="screwdriver-wrench" className="mr-2" />
              管理後台
            </button>
          )}
          
          <div className="flex items-center gap-2 pl-4 border-l border-slate-200">
            {user.tier !== UserTier.FREE ? (
               <span className="px-2 py-0.5 bg-amber-100 text-amber-700 text-xs font-bold rounded flex items-center gap-1 border border-amber-200">
                 <Icon name="crown" /> PRO
               </span>
            ) : (
              <button 
                onClick={onUpgrade}
                className="text-xs bg-indigo-50 text-indigo-700 px-2 py-1 rounded hover:bg-indigo-100 font-medium"
              >
                升級 Pro
              </button>
            )}
            <img src={user.photoURL || "https://ui-avatars.com/api/?name=" + user.name} alt={user.name} className="w-8 h-8 rounded-full border border-slate-200" />
            <button onClick={onLogout} className="text-slate-400 hover:text-red-500">
              <Icon name="arrow-right-from-bracket" />
            </button>
          </div>
        </div>
      ) : (
        <button onClick={onLogin} className="flex items-center gap-2 bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition shadow-sm font-medium text-sm">
          <Icon name="google" />
          Google 登入
        </button>
      )}
    </div>
  </header>
);

// 2. CONTROL PANEL (Left)
const ControlPanel = ({
  file,
  onFileChange,
  config,
  setConfig,
  isProcessing,
  onProcess,
  onStop,
  progress,
  status
}: {
  file: UploadedFile | null;
  onFileChange: (f: UploadedFile | null) => void;
  config: AppConfig;
  setConfig: React.Dispatch<React.SetStateAction<AppConfig>>;
  isProcessing: boolean;
  onProcess: () => void;
  onStop: () => void;
  progress: number;
  status: string;
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const processFile = (f: File) => {
    const error = validateFile(f);
    if (error) {
      alert(error);
      return;
    }
    const url = URL.createObjectURL(f);
    onFileChange({
      file: f,
      previewUrl: url,
      duration: 0,
      type: f.type.startsWith('video') || f.name.endsWith('.mp4') || f.name.endsWith('.mov') ? 'video' : 'audio'
    });
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      processFile(e.target.files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  return (
    <div className="w-full md:w-96 bg-white border-r border-slate-200 flex flex-col h-full overflow-y-auto z-10">
      <div className="p-6 border-b border-slate-100">
        <h2 className="text-sm font-bold text-slate-500 uppercase tracking-wider mb-4">檔案上傳</h2>
        
        {!file ? (
          <div 
            onClick={() => fileInputRef.current?.click()}
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            className="border-2 border-dashed border-slate-300 rounded-xl h-48 flex flex-col items-center justify-center text-slate-400 hover:border-indigo-400 hover:bg-indigo-50 hover:text-indigo-500 cursor-pointer transition-all"
          >
            <Icon name="cloud-arrow-up" className="text-3xl mb-3" />
            <p className="text-sm font-medium">點擊或拖放檔案</p>
            <p className="text-xs mt-1 text-slate-400">MP3, M4A, WAV, MP4, MOV</p>
          </div>
        ) : (
          <div className="bg-slate-50 rounded-xl p-4 border border-slate-200">
            <div className="flex items-center justify-between mb-3">
               <div className="flex items-center gap-3 overflow-hidden">
                 <div className="w-8 h-8 rounded bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
                    <Icon name={file.type === 'video' ? 'video' : 'music'} />
                 </div>
                 <div className="truncate">
                    <p className="text-sm font-medium text-slate-900 truncate">{file.file.name}</p>
                    <p className="text-xs text-slate-500">{(file.file.size / 1024 / 1024).toFixed(2)} MB</p>
                 </div>
               </div>
               <button onClick={() => onFileChange(null)} className="text-slate-400 hover:text-red-500">
                 <Icon name="xmark" />
               </button>
            </div>
            
            <audio 
              src={file.previewUrl} 
              controls 
              className="w-full h-8 mb-2" 
              onLoadedMetadata={(e) => {
                 // Ensure file exists before updating
                 if (file) {
                    onFileChange({...file, duration: e.currentTarget.duration});
                 }
              }}
            />
          </div>
        )}
        <input type="file" ref={fileInputRef} className="hidden" accept="audio/*,video/*" onChange={handleFileSelect} />
      </div>

      <div className="p-6 flex-1">
        <h2 className="text-sm font-bold text-slate-500 uppercase tracking-wider mb-4">轉錄設定</h2>
        
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <label className="text-sm font-medium text-slate-700">時間戳記</label>
            <button 
              onClick={() => setConfig({...config, enableTimestamps: !config.enableTimestamps})}
              className={`w-10 h-5 rounded-full relative transition-colors ${config.enableTimestamps ? 'bg-indigo-600' : 'bg-slate-200'}`}
            >
              <div className={`w-3 h-3 bg-white rounded-full absolute top-1 transition-all ${config.enableTimestamps ? 'left-6' : 'left-1'}`}></div>
            </button>
          </div>

          <div className="flex items-center justify-between">
            <label className="text-sm font-medium text-slate-700">辨識不同說話者</label>
            <button 
              onClick={() => setConfig({...config, enableDiarization: !config.enableDiarization})}
              className={`w-10 h-5 rounded-full relative transition-colors ${config.enableDiarization ? 'bg-indigo-600' : 'bg-slate-200'}`}
            >
               <div className={`w-3 h-3 bg-white rounded-full absolute top-1 transition-all ${config.enableDiarization ? 'left-6' : 'left-1'}`}></div>
            </button>
          </div>

          {config.enableDiarization && (
            <div className="mt-2">
              <label className="text-xs text-slate-500 block mb-1">已知講者 (逗號分隔)</label>
              <input 
                type="text" 
                value={config.knownSpeakers}
                onChange={(e) => setConfig({...config, knownSpeakers: e.target.value})}
                placeholder="例如: 大文, 小明"
                className="w-full text-sm border border-slate-300 rounded-lg p-2 focus:ring-2 focus:ring-indigo-500 outline-none"
              />
            </div>
          )}
        </div>
      </div>

      <div className="p-6 border-t border-slate-200 bg-slate-50">
         {isProcessing ? (
           <div className="space-y-3">
             <div className="flex justify-between text-xs font-medium text-slate-600">
               <span>{status}</span>
               <span>{progress}%</span>
             </div>
             <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
               <div className="bg-indigo-600 h-2 transition-all duration-300" style={{ width: `${progress}%` }}></div>
             </div>
             <button 
                onClick={onStop}
                className="w-full py-3 rounded-lg bg-red-50 text-red-600 font-bold hover:bg-red-100 transition border border-red-200 mt-2"
              >
                <Icon name="stop" className="mr-2" /> 停止生成
              </button>
           </div>
         ) : (
           <button 
             onClick={onProcess}
             disabled={!file}
             className={`w-full py-3 rounded-lg font-bold shadow-sm transition flex items-center justify-center
               ${!file ? 'bg-slate-200 text-slate-400 cursor-not-allowed' : 'bg-indigo-600 text-white hover:bg-indigo-700 hover:shadow-md'}`}
           >
             <Icon name="play" className="mr-2" /> 開始轉錄
           </button>
         )}
      </div>
    </div>
  );
};

// 3. RESULTS PANEL (Right)
const ResultsPanel = ({ 
  transcripts, 
  config,
  onManageSpeakers
}: { 
  transcripts: TranscriptLine[]; 
  config: AppConfig;
  onManageSpeakers: () => void;
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [transcripts]);

  const downloadCSV = () => {
    const header = "Time,Speaker,Content\n";
    const rows = transcripts.map(t => `${t.timestamp},${t.speaker},"${t.content.replace(/"/g, '""')}"`).join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `transcript_${new Date().toISOString()}.csv`;
    a.click();
  };

  const copyText = () => {
    const text = transcripts.map(t => `[${t.timestamp}] ${t.speaker}: ${t.content}`).join('\n');
    navigator.clipboard.writeText(text);
    alert("已複製所有內容");
  };

  return (
    <div className="flex-1 flex flex-col bg-slate-50 h-full overflow-hidden">
      {/* Toolbar */}
      <div className="h-14 bg-white border-b border-slate-200 flex items-center justify-between px-6">
        <h2 className="font-bold text-slate-700">轉錄內容 ({transcripts.length} 行)</h2>
        <div className="flex gap-2">
           <button onClick={onManageSpeakers} className="text-xs font-medium text-slate-600 hover:text-indigo-600 bg-white border border-slate-200 px-3 py-1.5 rounded hover:bg-slate-50">
             <Icon name="users" className="mr-1" /> 管理說話者
           </button>
           <button onClick={copyText} className="text-xs font-medium text-slate-600 hover:text-indigo-600 bg-white border border-slate-200 px-3 py-1.5 rounded hover:bg-slate-50">
             <Icon name="copy" className="mr-1" /> 複製
           </button>
           <button onClick={downloadCSV} className="text-xs font-medium text-slate-600 hover:text-emerald-600 bg-white border border-slate-200 px-3 py-1.5 rounded hover:bg-slate-50">
             <Icon name="file-csv" className="mr-1" /> 下載 CSV
           </button>
        </div>
      </div>

      {/* Table Header */}
      <div className="grid grid-cols-12 gap-4 px-6 py-3 bg-slate-100 border-b border-slate-200 text-xs font-bold text-slate-500 uppercase">
        {config.enableTimestamps && <div className="col-span-2">時間</div>}
        <div className={`${config.enableTimestamps ? 'col-span-2' : 'col-span-3'}`}>說話者</div>
        <div className={`${config.enableTimestamps ? 'col-span-8' : 'col-span-9'}`}>內容</div>
      </div>

      {/* Content */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-2">
        {transcripts.length === 0 ? (
           <div className="h-full flex flex-col items-center justify-center text-slate-300">
              <Icon name="file-lines" className="text-6xl mb-4" />
              <p>尚未有轉錄內容</p>
           </div>
        ) : (
          transcripts.map((line) => (
            <div key={line.id} className="grid grid-cols-12 gap-4 text-sm py-2 border-b border-slate-100 hover:bg-white transition-colors rounded px-2">
               {config.enableTimestamps && (
                 <div className="col-span-2 text-slate-400 font-mono text-xs pt-1">{line.timestamp}</div>
               )}
               <div className={`${config.enableTimestamps ? 'col-span-2' : 'col-span-3'} font-bold text-indigo-600 pt-1`}>
                 {line.speaker}
               </div>
               <div className={`${config.enableTimestamps ? 'col-span-8' : 'col-span-9'} text-slate-800 leading-relaxed`}>
                 {line.content}
               </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

// 4. ADMIN DASHBOARD MODAL
const AdminDashboard = ({ 
  isOpen, 
  onClose,
  licenses,
  onGenerate,
  onDelete
}: { 
  isOpen: boolean; 
  onClose: () => void;
  licenses: License[];
  onGenerate: (t: License['type']) => void;
  onDelete: (k: string) => void;
}) => {
  const [sharedCode, setSharedCode] = useState("");
  const [sharedExpiry, setSharedExpiry] = useState("");
  const [directEmail, setDirectEmail] = useState("");

  if (!isOpen) return null;

  const handleCreateShared = async () => {
    if (!sharedCode || !sharedExpiry) return alert("請輸入代碼與到期日");
    await authService.createSharedLicense(sharedCode, new Date(sharedExpiry).toISOString());
    alert("已建立通用密碼");
    // Reload licenses handled by parent update roughly, or we could trigger a refresh
  };

  const handleDirectUpgrade = async (tier: UserTier) => {
    if (!directEmail) return alert("請輸入 Email");
    try {
      await authService.adminUpdateUserTier(directEmail, tier);
      alert(`已將 ${directEmail} 設定為 ${tier}`);
    } catch(e) {
      alert("操作失敗，請確認權限");
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col">
        <div className="p-6 border-b border-slate-200 flex justify-between items-center bg-slate-800 text-white rounded-t-xl">
          <h2 className="text-lg font-bold"><Icon name="screwdriver-wrench" className="mr-2" /> 管理員後台</h2>
          <button onClick={onClose}><Icon name="xmark" /></button>
        </div>
        
        <div className="grid grid-cols-2 gap-6 p-6 border-b border-slate-100 bg-slate-50">
           {/* Section 1: Shared Passcodes */}
           <div className="space-y-3">
             <h3 className="text-sm font-bold text-slate-500 uppercase">建立每月通用密碼</h3>
             <div className="flex flex-col gap-2">
               <input 
                 type="text" 
                 placeholder="代碼 (例如: APRIL2025)" 
                 className="text-sm border p-2 rounded"
                 value={sharedCode}
                 onChange={e => setSharedCode(e.target.value)}
               />
               <input 
                 type="date" 
                 className="text-sm border p-2 rounded"
                 value={sharedExpiry}
                 onChange={e => setSharedExpiry(e.target.value)}
               />
               <button onClick={handleCreateShared} className="bg-indigo-600 text-white text-sm py-2 rounded font-bold hover:bg-indigo-700">建立通用密碼</button>
             </div>
           </div>

           {/* Section 2: Direct User Management */}
           <div className="space-y-3">
             <h3 className="text-sm font-bold text-slate-500 uppercase">直接管理使用者</h3>
             <div className="flex flex-col gap-2">
               <input 
                 type="email" 
                 placeholder="使用者 Email" 
                 className="text-sm border p-2 rounded"
                 value={directEmail}
                 onChange={e => setDirectEmail(e.target.value)}
               />
               <div className="flex gap-2">
                 <button onClick={() => handleDirectUpgrade(UserTier.PRO)} className="flex-1 bg-amber-500 text-white text-sm py-2 rounded font-bold hover:bg-amber-600">設為 PRO</button>
                 <button onClick={() => handleDirectUpgrade(UserTier.FREE)} className="flex-1 bg-slate-400 text-white text-sm py-2 rounded font-bold hover:bg-slate-500">設為 FREE</button>
               </div>
             </div>
           </div>
        </div>

        <div className="p-4 bg-slate-50 border-b border-slate-200">
           <h3 className="text-xs font-bold text-slate-400 uppercase mb-2">生成單次序號 (舊版功能)</h3>
           <div className="flex gap-2">
             <button onClick={() => onGenerate('1_MONTH')} className="bg-white border px-3 py-1 text-xs rounded">1 個月</button>
             <button onClick={() => onGenerate('3_MONTH')} className="bg-white border px-3 py-1 text-xs rounded">3 個月</button>
           </div>
        </div>

        <div className="flex-1 overflow-auto p-6">
           <table className="w-full text-sm text-left">
             <thead className="text-xs text-slate-500 uppercase bg-slate-50">
               <tr>
                 <th className="px-4 py-2">Key / Code</th>
                 <th className="px-4 py-2">Type</th>
                 <th className="px-4 py-2">Bound / Shared</th>
                 <th className="px-4 py-2">Expires</th>
                 <th className="px-4 py-2">Action</th>
               </tr>
             </thead>
             <tbody>
               {licenses.map(l => (
                 <tr key={l.key} className="border-b border-slate-100">
                   <td className="px-4 py-3 font-mono text-xs font-bold text-slate-700">{l.key}</td>
                   <td className="px-4 py-3">
                     <span className={`px-2 py-0.5 rounded-full text-xs ${l.isShared ? 'bg-purple-100 text-purple-700' : 'bg-slate-100'}`}>
                       {l.isShared ? 'SHARED' : l.type}
                     </span>
                   </td>
                   <td className="px-4 py-3 text-slate-600">
                     {l.isShared ? <span className="text-purple-600 font-bold">通用</span> : (l.boundEmail || '-')}
                   </td>
                   <td className="px-4 py-3 text-slate-500">{new Date(l.expiryDate).toLocaleDateString()}</td>
                   <td className="px-4 py-3">
                     <button onClick={() => onDelete(l.key)} className="text-red-500 hover:text-red-700"><Icon name="trash" /></button>
                   </td>
                 </tr>
               ))}
             </tbody>
           </table>
        </div>
      </div>
    </div>
  );
};

// 5. TOOLS MODAL (MP3 Converter)
const ToolsModal = ({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) => {
  const [file, setFile] = useState<File | null>(null);
  const [isConverting, setIsConverting] = useState(false);

  if (!isOpen) return null;

  const handleConvert = async () => {
    if (!file) return;
    setIsConverting(true);
    try {
      const wavBlob = await extractAudio(file);
      const url = URL.createObjectURL(wavBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name.replace(/\.[^/.]+$/, "") + ".wav";
      a.click();
      alert("轉換成功！(已下載為 WAV 格式，純前端相容性最佳)");
    } catch (e) {
      alert("轉換失敗");
    } finally {
      setIsConverting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-lg p-6">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-lg font-bold text-slate-800">純前端工具箱</h2>
          <button onClick={onClose}><Icon name="xmark" /></button>
        </div>
        
        <div className="space-y-6">
          <div className="bg-slate-50 p-4 rounded-lg border border-slate-200">
             <h3 className="font-bold text-slate-700 mb-2"><Icon name="video" className="mr-2"/>影片轉音訊</h3>
             <input type="file" accept="video/*" onChange={(e) => setFile(e.target.files?.[0] || null)} className="block w-full text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 mb-4"/>
             <button 
               onClick={handleConvert}
               disabled={!file || isConverting}
               className="w-full bg-indigo-600 text-white py-2 rounded-lg font-medium disabled:opacity-50"
             >
               {isConverting ? '處理中...' : '提取並下載音訊 (WAV)'}
             </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// 6. INFO MODAL (New)
const InfoModal = ({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col">
        <div className="p-6 border-b border-slate-200 flex justify-between items-center">
          <h2 className="text-xl font-bold text-indigo-600"><Icon name="circle-info" className="mr-2"/>關於 CantoScribe AI</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600"><Icon name="xmark" /></button>
        </div>
        
        <div className="p-6 overflow-y-auto space-y-6 text-slate-700">
          <section>
             <h3 className="font-bold text-lg mb-2">功能簡介</h3>
             <ul className="list-disc list-inside space-y-1 ml-1 text-sm">
               <li>專為廣東話設計：精準識別口語、正字修正 (如：喺、嘅)。</li>
               <li>中英夾雜：完美處理香港常見的 Code-mixing。</li>
               <li>智慧格式：自動生成時間戳與說話者區分。</li>
             </ul>
          </section>

          <section className="bg-amber-50 p-4 rounded-xl border border-amber-100">
             <h3 className="font-bold text-lg text-amber-900 mb-2"><Icon name="crown" className="mr-1"/> 訂閱與收費</h3>
             <p className="text-sm mb-3">免費版限制單次 3 分鐘。升級 Pro 版可解鎖無限制長度與優先處理。</p>
             <a 
               href="https://buymeacoffee.com/cantonese.ai.transcriber" 
               target="_blank" 
               rel="noopener noreferrer"
               className="inline-block bg-amber-500 text-white font-bold py-2 px-4 rounded-lg hover:bg-amber-600 transition"
             >
               前往訂閱獲取啟用碼 (BuyMeACoffee)
             </a>
          </section>

          <section>
             <h3 className="font-bold text-lg mb-2">常見問題</h3>
             <div className="space-y-3">
               <div className="text-sm">
                 <p className="font-bold text-slate-800">Q: 啟用碼如何使用？</p>
                 <p className="text-slate-600">A: 點擊右上角「升級 Pro」，輸入從 BuyMeACoffee 獲得的當月密碼即可。</p>
               </div>
               <div className="text-sm">
                 <p className="font-bold text-slate-800">Q: 檔案會被儲存嗎？</p>
                 <p className="text-slate-600">A: 您的音訊檔案僅用於即時轉錄，處理完成後會立即從伺服器記憶體中釋放，不會被永久儲存。</p>
               </div>
             </div>
          </section>
        </div>
      </div>
    </div>
  );
};

// 7. SPEAKER MANAGE MODAL (New)
const SpeakerManageModal = ({
  isOpen,
  onClose,
  transcripts,
  onSave
}: {
  isOpen: boolean;
  onClose: () => void;
  transcripts: TranscriptLine[];
  onSave: (mapping: Record<string, string>) => void;
}) => {
  const [speakerMap, setSpeakerMap] = useState<Record<string, string>>({});
  const [uniqueSpeakers, setUniqueSpeakers] = useState<string[]>([]);

  useEffect(() => {
    if (isOpen) {
      const speakers = Array.from(new Set(transcripts.map(t => t.speaker))).sort();
      setUniqueSpeakers(speakers);
      const initialMap: Record<string, string> = {};
      speakers.forEach(s => initialMap[s] = s);
      setSpeakerMap(initialMap);
    }
  }, [isOpen, transcripts]);

  if (!isOpen) return null;

  const handleChange = (original: string, newName: string) => {
    setSpeakerMap(prev => ({ ...prev, [original]: newName }));
  };

  const handleSave = () => {
    onSave(speakerMap);
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md flex flex-col max-h-[80vh]">
        <div className="flex justify-between items-center p-6 border-b border-slate-200">
          <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
            <Icon name="users" /> 管理說話者
          </h2>
          <button onClick={onClose}><Icon name="xmark" className="text-slate-400 hover:text-slate-600" /></button>
        </div>
        
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
           {uniqueSpeakers.length === 0 ? (
             <div className="text-center text-slate-500 py-8">
               <Icon name="microphone-slash" className="text-3xl mb-2 opacity-50"/>
               <p className="text-sm">尚未偵測到任何說話者</p>
               <p className="text-xs text-slate-400 mt-1">請先進行轉錄</p>
             </div>
           ) : (
             uniqueSpeakers.map(speaker => (
               <div key={speaker} className="flex items-center gap-3">
                 <div className="w-1/3 text-sm font-bold text-slate-600 truncate bg-slate-100 px-2 py-1.5 rounded" title={speaker}>
                   {speaker}
                 </div>
                 <div className="text-slate-400 text-xs"><Icon name="arrow-right" /></div>
                 <input 
                   type="text" 
                   value={speakerMap[speaker] || ''} 
                   onChange={(e) => handleChange(speaker, e.target.value)}
                   className="flex-1 border border-slate-300 rounded px-3 py-1.5 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                   placeholder="輸入新名稱..."
                 />
               </div>
             ))
           )}
        </div>
        
        <div className="flex justify-end gap-2 p-6 border-t border-slate-200 bg-slate-50 rounded-b-xl">
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-200 rounded-lg">取消</button>
          <button onClick={handleSave} className="px-4 py-2 text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg">
            儲存變更
          </button>
        </div>
      </div>
    </div>
  );
};

// 8. UPGRADE / LICENSE MODAL
const UpgradeModal = ({ isOpen, onClose, user, onRedeem }: { isOpen: boolean, onClose: () => void, user: UserProfile, onRedeem: (k: string) => void }) => {
  const [key, setKey] = useState('');
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
        <div className="bg-gradient-to-r from-amber-200 to-yellow-400 p-6 text-center">
           <Icon name="crown" className="text-4xl text-amber-800 mb-2" />
           <h2 className="text-2xl font-bold text-amber-900">升級至 Pro 版</h2>
           <p className="text-amber-800 text-sm opacity-90">解鎖無限制轉錄時長與優先處理</p>
        </div>
        <div className="p-6 space-y-4">
           <div className="bg-slate-50 p-3 rounded text-sm text-slate-600 border border-slate-100">
             <p className="mb-1"><span className="font-bold">當前帳號：</span> {user.email}</p>
             <p className="text-xs text-slate-400">輸入當月密碼即可啟用 Pro 功能</p>
           </div>
           
           <div>
             <label className="block text-sm font-bold text-slate-700 mb-2">輸入 License Key 或 當月密碼</label>
             <input 
               type="text" 
               value={key}
               onChange={(e) => setKey(e.target.value)}
               className="w-full border border-slate-300 rounded-lg px-3 py-2 text-center font-mono tracking-widest text-lg uppercase focus:ring-2 focus:ring-yellow-400 outline-none"
               placeholder="例如: APRIL2025"
             />
           </div>

           <button onClick={() => onRedeem(key)} className="w-full bg-slate-900 text-white font-bold py-3 rounded-lg hover:bg-slate-800 transition">
             立即啟用
           </button>
           
           <div className="text-center pt-2">
             <a 
               href="https://buymeacoffee.com/cantonese.ai.transcriber" 
               target="_blank" 
               rel="noopener noreferrer"
               className="text-xs text-indigo-600 font-bold hover:underline flex items-center justify-center gap-1"
             >
               查看本月密碼 (BuyMeACoffee) <Icon name="arrow-up-right-from-square" />
             </a>
           </div>
        </div>
        <button onClick={onClose} className="absolute top-4 right-4 text-amber-900 opacity-50 hover:opacity-100"><Icon name="xmark" /></button>
      </div>
    </div>
  );
};

// --- Main App Component ---

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [file, setFile] = useState<UploadedFile | null>(null);
  const [transcripts, setTranscripts] = useState<TranscriptLine[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0); 
  const [status, setStatus] = useState("就緒");
  
  const [config, setConfig] = useState<AppConfig>({
    enableTimestamps: true,
    enableDiarization: true,
    knownSpeakers: ''
  });

  // Modal States
  const [showAdmin, setShowAdmin] = useState(false);
  const [showTools, setShowTools] = useState(false);
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [showSpeakerManage, setShowSpeakerManage] = useState(false); // New State
  
  // Admin Data
  const [licenses, setLicenses] = useState<License[]>([]);

  // Abort Controller for stopping stream
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    // Listen for Auth State Changes (Firebase)
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
        const profile = await authService.getCurrentUserProfile(currentUser);
        setUser(profile);
        if (profile.tier === UserTier.ADMIN) {
           const l = await authService.getLicenses();
           setLicenses(l);
        }
      } else {
        setUser(null);
      }
    });

    return () => unsubscribe();
  }, []);

  const handleLogin = async () => {
    try {
      await authService.login();
    } catch (e: any) {
      console.error(e);
      let msg = "登入失敗: " + (e.message || "Unknown error");
      if (e.code === 'auth/unauthorized-domain') {
        msg = "登入失敗：網域未授權。\n請前往 Firebase Console > Authentication > Settings > Authorized Domains 新增目前網址。";
      } else if (e.code === 'auth/popup-closed-by-user') {
        msg = "登入已取消";
      }
      alert(msg);
    }
  };

  const handleLogout = async () => {
    await authService.logout();
    setUser(null);
    setTranscripts([]);
    setFile(null);
  };

  const handleStartTranscription = async () => {
    if (!file) return;

    // Determine user status
    const isPro = user?.tier === UserTier.PRO || user?.tier === UserTier.ADMIN;
    const durationLimit = 180; // 3 minutes

    // Check limits for Non-Pro users (Guests + Free Tier)
    if (!isPro && file.duration > durationLimit) { 
      const message = user 
        ? "免費版限制為 3 分鐘。請升級 Pro 版以解鎖限制。" 
        : "訪客試用限制為 3 分鐘。請登入並升級 Pro 版以使用完整功能。";
      
      alert(message);
      if (user) setShowUpgrade(true);
      return;
    }

    setIsProcessing(true);
    setStatus("準備檔案中...");
    setProgress(1);
    setTranscripts([]);

    abortControllerRef.current = new AbortController();

    try {
      // 1. Split File logic for all users to prevent timeout, 
      // but especially critical for long files.
      // We chunk into 2-minute segments (120s) as requested.
      const CHUNK_DURATION_SEC = 120;
      
      setStatus("正在分割並最佳化音訊 (Smart Splitting)...");
      const audioChunks = await splitAudioFile(file.file, CHUNK_DURATION_SEC);
      
      const totalChunks = audioChunks.length;
      setStatus(`準備完成，共 ${totalChunks} 個片段。開始轉錄...`);

      // 2. Loop through chunks
      for (let i = 0; i < totalChunks; i++) {
         if (abortControllerRef.current?.signal.aborted) break;

         const chunkBlob = audioChunks[i];
         const chunkOffsetSeconds = i * CHUNK_DURATION_SEC;
         
         setStatus(`正在轉錄片段 ${i + 1} / ${totalChunks}...`);
         
         // Convert chunk blob to base64
         const base64 = await blobToBase64(chunkBlob);
         const mimeType = 'audio/wav'; // We converted to WAV in splitAudioFile

         // Call Gemini
         const stream = geminiService.transcribeStream(base64, mimeType, config);

         for await (const lines of stream) {
            if (abortControllerRef.current?.signal.aborted) break;

            // Adjust timestamps relative to the chunk offset
            const adjustedLines = lines.map(line => {
               const newSeconds = line.seconds + chunkOffsetSeconds;
               return {
                  ...line,
                  seconds: newSeconds,
                  timestamp: formatTimestamp(newSeconds)
               };
            });

            setTranscripts(prev => [...prev, ...adjustedLines]);
         }
         
         // Update progress
         const progressPercent = Math.round(((i + 1) / totalChunks) * 100);
         setProgress(progressPercent);
      }

      setStatus("完成");
      setProgress(100);

    } catch (error) {
      console.error(error);
      if (!abortControllerRef.current?.signal.aborted) {
         setStatus("錯誤");
         alert("轉錄發生錯誤，請稍後再試。");
      } else {
         setStatus("已停止");
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const handleStop = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    setIsProcessing(false);
    setStatus("使用者停止");
  };

  // Speaker Renaming Logic
  const handleRenameSpeakers = (mapping: Record<string, string>) => {
    setTranscripts(prev => prev.map(line => ({
      ...line,
      speaker: mapping[line.speaker] || line.speaker
    })));
  };

  // Admin Actions
  const handleGenerateLicense = async (type: License['type']) => {
    await authService.generateLicense(type);
    setLicenses(await authService.getLicenses());
  };

  const handleDeleteLicense = async (key: string) => {
    await authService.deleteLicense(key);
    setLicenses(await authService.getLicenses());
  };

  const handleRedeem = async (key: string) => {
    if (!user) return;
    const res = await authService.redeemLicense(user.email, key);
    alert(res.message);
    if (res.success && res.tier) {
        // Refresh profile
        const u = await authService.getCurrentUserProfile(auth.currentUser!);
        setUser(u);
        setShowUpgrade(false);
    }
  };

  return (
    <div className="h-screen flex flex-col">
      <Header 
        user={user} 
        onLogin={handleLogin} 
        onLogout={handleLogout}
        toggleAdmin={() => setShowAdmin(true)}
        toggleTools={() => setShowTools(true)}
        openInfo={() => setShowInfo(true)}
        onUpgrade={() => setShowUpgrade(true)}
      />

      <div className="flex-1 flex overflow-hidden">
        <ControlPanel 
           file={file}
           onFileChange={setFile}
           config={config}
           setConfig={setConfig}
           isProcessing={isProcessing}
           onProcess={handleStartTranscription}
           onStop={handleStop}
           progress={progress}
           status={status}
        />
        <ResultsPanel 
          transcripts={transcripts} 
          config={config} 
          onManageSpeakers={() => setShowSpeakerManage(true)}
        />
      </div>

      {/* Modals */}
      <AdminDashboard 
        isOpen={showAdmin} 
        onClose={() => setShowAdmin(false)} 
        licenses={licenses}
        onGenerate={handleGenerateLicense}
        onDelete={handleDeleteLicense}
      />

      <ToolsModal 
        isOpen={showTools} 
        onClose={() => setShowTools(false)} 
      />
      
      {user && (
        <UpgradeModal 
          isOpen={showUpgrade}
          onClose={() => setShowUpgrade(false)}
          user={user}
          onRedeem={handleRedeem}
        />
      )}

      <InfoModal 
        isOpen={showInfo}
        onClose={() => setShowInfo(false)}
      />

      <SpeakerManageModal 
        isOpen={showSpeakerManage}
        onClose={() => setShowSpeakerManage(false)}
        transcripts={transcripts}
        onSave={handleRenameSpeakers}
      />
    </div>
  );
}